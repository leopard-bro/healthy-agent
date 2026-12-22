import React from "react";

function renderInline(
  text: string,
  onCitationClick?: (code: string) => void
): React.ReactNode[] {
  // Highlight bold **...**, emphasis *...* (no CJK italic), inline code `...`, and clinical citation ticks [G-XXX-01]
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[G-[A-Z]+-\d+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#161918]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <span key={idx} className="font-medium text-[#525856]">
          {part.slice(1, -1)}
        </span>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded border border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] px-1.5 py-0.5 font-mono text-xs text-[#161918]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[G-[A-Z]+-\d+\]$/.test(part)) {
      const code = part.slice(1, -1);
      if (onCitationClick) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onCitationClick(code)}
            className="evidence-tick mx-1 inline-flex cursor-pointer items-center focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0F766E]"
            title="点击查看权威临床指南溯源"
          >
            [{code}]
          </button>
        );
      }
      return (
        <span
          key={idx}
          className="evidence-tick mx-1 inline-flex items-center"
          title="权威临床指南循证编号"
        >
          [{code}]
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

interface MarkdownRendererProps {
  content: string;
  onCitationClick?: (code: string) => void;
  isStreaming?: boolean;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  onCitationClick,
  isStreaming = false,
}) => {
  const lines = content.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Markdown Table block
    if (line.trim().startsWith("|") && i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parseRow = (r: string) =>
        r
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(tableLines[0]);
      const rows = tableLines.slice(2).map(parseRow);
      blocks.push(
        <div
          key={`tbl-${i}`}
          className="my-4 overflow-x-auto rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF]"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] text-xs text-[#525856]">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="whitespace-nowrap px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(22,25,24,0.06)]">
              {rows.map((row, ri) => (
                <tr
                  key={ri}
                  className="bg-[#FFFFFF] transition-colors duration-150 hover:bg-[#F7F7F5]"
                >
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-sm text-[#161918] tabular-nums">
                      {renderInline(cell, onCitationClick)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (line.startsWith("# ")) {
      blocks.push(
        <h1 key={i} className="mb-3 mt-1 text-lg font-semibold text-[#161918]">
          {renderInline(line.slice(2), onCitationClick)}
        </h1>
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h2
          key={i}
          className="mb-2 mt-5 border-b border-[rgba(22,25,24,0.08)] pb-2 text-base font-semibold text-[#161918]"
        >
          {renderInline(line.slice(3), onCitationClick)}
        </h2>
      );
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={i} className="mb-2 mt-4 text-sm font-semibold text-[#161918]">
          {renderInline(line.slice(4), onCitationClick)}
        </h3>
      );
    } else if (line.startsWith("> ")) {
      blocks.push(
        <div
          key={i}
          className="my-3 rounded-r-lg border-l-2 border-[#0F766E]/60 bg-[#F7F7F5] px-4 py-3 text-sm leading-6 text-[#525856]"
        >
          {renderInline(line.slice(2), onCitationClick)}
        </div>
      );
    } else if (line.trim() === "---") {
      blocks.push(<hr key={i} className="my-4 border-[rgba(22,25,24,0.08)]" />);
    } else if (/^[-*]\s+/.test(line.trim())) {
      blocks.push(
        <div key={i} className="my-1 flex gap-2 pl-1 text-sm leading-6 text-[#161918]">
          <span className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-[#6A716E]" />
          <div className="min-w-0 flex-1">
            {renderInline(line.trim().replace(/^[-*]\s+/, ""), onCitationClick)}
          </div>
        </div>
      );
    } else if (/^\d+\.\s+/.test(line.trim())) {
      const m = line.trim().match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={i} className="my-1 flex gap-2 pl-1 text-sm leading-6 text-[#161918]">
          <span className="shrink-0 font-mono text-xs leading-6 text-[#525856] tabular-nums">
            {m?.[1]}
          </span>
          <div className="min-w-0 flex-1">{renderInline(m?.[2] || "", onCitationClick)}</div>
        </div>
      );
    } else if (line.trim()) {
      blocks.push(
        <p key={i} className="my-2 text-sm leading-6 text-[#161918]">
          {renderInline(line, onCitationClick)}
        </p>
      );
    }
    i++;
  }

  return (
    <div className="space-y-1">
      {blocks}
      {isStreaming && (
        <span className="inline-flex items-center text-[#0F766E]" aria-hidden="true">
          <span className="streaming-caret" />
        </span>
      )}
    </div>
  );
};
