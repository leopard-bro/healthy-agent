/** Fetch ReadableStream SSE client for real-time openCHA-CN Orchestrator explainability events */
import { getStoredToken } from "./apiClient";

export interface SSEEvent {
  event: string;
  data: Record<string, unknown>;
}

export async function streamChatTurn(
  payload: {
    patient_id: string;
    session_id?: string | null;
    message: string;
    hitl_confirm_high_risk?: boolean;
  },
  onEvent: (evt: SSEEvent) => void
): Promise<void> {
  const token = getStoredToken();
  const resp = await fetch("/api/chat/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!resp.ok || !resp.body) {
    let msg = `流式请求失败 (${resp.status})`;
    try {
      const err = await resp.json();
      if (err?.detail) msg = String(err.detail);
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      let eventName = "message";
      const dataLines: string[] = [];
      for (const rawLine of block.split("\n")) {
        const line = rawLine.trimEnd();
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length > 0) {
        try {
          const parsed = JSON.parse(dataLines.join("\n"));
          onEvent({ event: eventName, data: parsed });
        } catch {
          // ignore malformed chunk
        }
      }
    }
  }
}
