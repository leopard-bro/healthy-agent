import React from "react";

function renderInline(
  text: string,
  onCitationClick?: (code: string) => void
): React.ReactNode[] {
  // Highlight bold **...**, italic *...*, inline code `...`, and clinical citation tags [G-XXX-01]
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[G-[A-Z]+-\d+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-slate-500">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded-md bg-slate-100/90 px-1.5 py-0.5 font-mono text-[13px] text-slate-700 ring-1 ring-slate-200/70"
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
            className="mx-0.5 inline-flex cursor-pointer items-center rounded-md bg-teal-50/90 px-2 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200/90 backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-teal-100/90 hover:shadow-xs"
            title="点击查看权威临床指南溯源"
          >
            指南 {code}
          </button>
        );
      }
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded-md bg-teal-50/90 px-2 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200/80"
          title="权威临床指南循证编号"
        >
          指南 {code}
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
          className="my-4 overflow-x-auto rounded-2xl border border-white/80 bg-white/70 shadow-xs ring-1 ring-slate-200/70 backdrop-blur-sm"
        >
          <table className="w-full border-collapse text-left text-[13.5px]">
            <thead className="bg-slate-100/80 text-slate-800">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="whitespace-nowrap px-3 py-2.5 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/90">
              {rows.map((row, ri) => (
                <tr key={ri} className={ri % 2 === 1 ? "bg-slate-50/50" : "bg-white/60"}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2.5 text-slate-700">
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
        <h1 key={i} className="mb-3 mt-1 text-xl font-bold text-slate-900">
          {renderInline(line.slice(2), onCitationClick)}
        </h1>
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={i} className="mb-2 mt-5 border-b border-slate-200/70 pb-2 text-[17px] font-bold text-slate-900">
          {renderInline(line.slice(3), onCitationClick)}
        </h2>
      );
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={i} className="mb-1.5 mt-4 text-base font-bold text-teal-900">
          {renderInline(line.slice(4), onCitationClick)}
        </h3>
      );
    } else if (line.startsWith("> ")) {
      blocks.push(
        <div
          key={i}
          className="my-3 rounded-2xl border border-slate-200/70 bg-slate-50/75 px-4 py-3 text-[13.5px] leading-relaxed text-slate-600 backdrop-blur-xs"
        >
          {renderInline(line.slice(2), onCitationClick)}
        </div>
      );
    } else if (line.trim() === "---") {
      blocks.push(<hr key={i} className="my-4 border-slate-200/70" />);
    } else if (/^[-*]\s+/.test(line.trim())) {
      blocks.push(
        <div key={i} className="my-1.5 flex gap-2.5 pl-1 text-[15px] leading-7 text-slate-700">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500" />
          <div className="min-w-0 flex-1">{renderInline(line.trim().replace(/^[-*]\s+/, ""), onCitationClick)}</div>
        </div>
      );
    } else if (/^\d+\.\s+/.test(line.trim())) {
      const m = line.trim().match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={i} className="my-1.5 flex gap-2.5 pl-1 text-[15px] leading-7 text-slate-700">
          <span className="shrink-0 font-semibold text-teal-800">{m?.[1]}</span>
          <div className="min-w-0 flex-1">{renderInline(m?.[2] || "", onCitationClick)}</div>
        </div>
      );
    } else if (line.trim()) {
      blocks.push(
        <p key={i} className="my-2 text-[15px] leading-7 text-slate-700">
          {renderInline(line, onCitationClick)}
        </p>
      );
    }
    i++;
  }

  return (
    <div className="space-y-0.5">
      {blocks}
      {isStreaming && (
        <span className="inline-flex items-center text-teal-600" aria-hidden="true">
          <span className="streaming-caret" />
        </span>
      )}
    </div>
  );
};
