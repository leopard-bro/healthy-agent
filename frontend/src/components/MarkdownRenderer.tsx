import React from "react";

function renderInline(text: string): React.ReactNode[] {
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
        <code key={idx} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-700">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[G-[A-Z]+-\d+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-flex items-center rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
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
        <div key={`tbl-${i}`} className="my-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-[#1B365D] text-white">
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {rows.map((row, ri) => (
                <tr key={ri} className={ri % 2 === 1 ? "bg-slate-50/70" : ""}>
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-700">
                      {renderInline(cell)}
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
        <h1 key={i} className="mb-2 mt-1 text-lg font-bold text-[#1B365D]">
          {renderInline(line.slice(2))}
        </h1>
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h2 key={i} className="mb-1.5 mt-3 border-b border-slate-200 pb-1 text-sm font-bold text-[#1B365D]">
          {renderInline(line.slice(3))}
        </h2>
      );
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h3 key={i} className="mb-1 mt-2.5 text-sm font-bold text-teal-900">
          {renderInline(line.slice(4))}
        </h3>
      );
    } else if (line.startsWith("> ")) {
      blocks.push(
        <div
          key={i}
          className="my-2 rounded-r-md border-l-4 border-amber-500 bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-amber-950"
        >
          {renderInline(line.slice(2))}
        </div>
      );
    } else if (line.trim() === "---") {
      blocks.push(<hr key={i} className="my-2.5 border-slate-200" />);
    } else if (/^[-*]\s+/.test(line.trim())) {
      blocks.push(
        <div key={i} className="my-1 flex gap-2 pl-1 text-[13px] leading-relaxed text-slate-700">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
          <div>{renderInline(line.trim().replace(/^[-*]\s+/, ""))}</div>
        </div>
      );
    } else if (/^\d+\.\s+/.test(line.trim())) {
      const m = line.trim().match(/^(\d+\.)\s+(.*)$/);
      blocks.push(
        <div key={i} className="my-1 flex gap-2 pl-1 text-[13px] leading-relaxed text-slate-700">
          <span className="font-semibold text-[#1B365D]">{m?.[1]}</span>
          <div>{renderInline(m?.[2] || "")}</div>
        </div>
      );
    } else if (line.trim()) {
      blocks.push(
        <p key={i} className="my-1 text-[13px] leading-relaxed text-slate-700">
          {renderInline(line)}
        </p>
      );
    }
    i++;
  }

  return <div className="space-y-0.5">{blocks}</div>;
};
