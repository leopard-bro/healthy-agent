/** Typed JWT REST API client matching backend/app/api/* endpoints */
import type {
  ChatMessageItem,
  ChatSessionItem,
  DemoAccount,
  ExecutionTraceDetail,
  HealthProbeInfo,
  HealthReportItem,
  ObservabilitySummary,
  PatientSummary,
  ToolMetadata,
  UserInfo,
  VitalPoint,
} from "./types";

const LEGACY_TOKEN_KEY = "opencha_cn_jwt";

/** One-time cleanup of any legacy localStorage JWT now superseded by HttpOnly Cookie auth. */
export function purgeLegacyStoredToken() {
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore storage access errors in restricted contexts
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  const resp = await fetch(path, { ...init, credentials: "include", headers });
  if (!resp.ok) {
    let detail = `请求失败 (${resp.status})`;
    try {
      const body = await resp.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore json parse errors
    }
    throw new Error(detail);
  }
  return resp.json() as Promise<T>;
}

export const apiClient = {
  getHealth: () => apiFetch<HealthProbeInfo>("/api/health"),

  getDemoAccounts: () => apiFetch<{ accounts: DemoAccount[] }>("/api/auth/demo-accounts"),

  login: (username: string, password: string) =>
    apiFetch<{ access_token: string; user: UserInfo }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    apiFetch<{ logged_out: boolean }>("/api/auth/logout", {
      method: "POST",
    }),

  getMe: () => apiFetch<UserInfo>("/api/auth/me"),

  listPatients: () => apiFetch<PatientSummary[]>("/api/patients"),

  getVitals: (patientId: string, days = 30) =>
    apiFetch<VitalPoint[]>(`/api/patients/${patientId}/vitals?days=${days}`),

  addVital: (
    patientId: string,
    payload: {
      systolic_bp: number;
      diastolic_bp: number;
      fasting_glucose: number;
      heart_rate: number;
      sleep_hours: number;
      notes: string;
    }
  ) =>
    apiFetch<VitalPoint>(`/api/patients/${patientId}/vitals`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getTrace: (traceId: string) => apiFetch<ExecutionTraceDetail>(`/api/traces/${traceId}`),

  listTraces: (patientId: string) => apiFetch<ExecutionTraceDetail[]>(`/api/traces?patient_id=${patientId}&limit=15`),

  listTools: () => apiFetch<ToolMetadata[]>("/api/tools"),

  toggleTool: (toolName: string, enabled: boolean) =>
    apiFetch<{ tool_name: string; enabled: boolean; message: string }>(`/api/tools/${toolName}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),

  registerMcpServer: (mcpServerUrl: string, inprocessDemo = false, transport = "auto") =>
    apiFetch<{ message: string; discovered_tools: string[]; transport?: string }>("/api/tools/register-mcp", {
      method: "POST",
      body: JSON.stringify({ mcp_server_url: mcpServerUrl, inprocess_demo: inprocessDemo, transport }),
    }),

  registerRemoteTool: (payload: {
    tool_name: string;
    display_name: string;
    skill_group: string;
    description: string;
    endpoint_url: string;
  }) =>
    apiFetch<{ message: string; tool_name: string }>("/api/tools/register-remote", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listSessions: (patientId: string) =>
    apiFetch<ChatSessionItem[]>(`/api/chat/sessions?patient_id=${patientId}`),

  getSessionMessages: (sessionId: string) =>
    apiFetch<ChatMessageItem[]>(`/api/chat/sessions/${sessionId}/messages`),

  renameSession: (sessionId: string, title: string) =>
    apiFetch<{ id: string; patient_id: string; title: string; updated_at?: string | null }>(
      `/api/chat/sessions/${sessionId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ title }),
      }
    ),

  deleteSession: (sessionId: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/chat/sessions/${sessionId}`, {
      method: "DELETE",
    }),

  getCheckpointStatus: (sessionId: string) =>
    apiFetch<{
      thread_id: string;
      is_interrupted: boolean;
      next_nodes: string[];
      interrupts: Record<string, unknown>[];
      checkpoint_id: string | null;
    }>(`/api/chat/sessions/${sessionId}/checkpoint`),

  getObservabilitySummary: () => apiFetch<ObservabilitySummary>("/api/metrics/summary"),

  getPrometheusMetricsText: async (): Promise<string> => {
    const resp = await fetch("/metrics", { credentials: "include" });
    if (!resp.ok) throw new Error(`拉取 Prometheus /metrics 失败 (${resp.status})`);
    return resp.text();
  },

  listReports: (patientId: string) => apiFetch<HealthReportItem[]>(`/api/reports?patient_id=${patientId}`),

  generateReport: (patientId: string, periodDays = 30) =>
    apiFetch<HealthReportItem>("/api/reports/generate", {
      method: "POST",
      body: JSON.stringify({ patient_id: patientId, period_days: periodDays }),
    }),
};
