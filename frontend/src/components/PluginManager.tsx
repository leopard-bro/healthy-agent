/** Component C04: Microkernel Plugin Console + MCP JSON-RPC 2.0 & Remote HTTP Dynamic Discovery (UC_07 / C11) */
import React, { useState } from "react";
import { Code2, Globe, PlugZap, Power, ShieldAlert, Terminal, Wrench } from "lucide-react";
import type { ToolMetadata, UserInfo } from "../services/types";

interface Props {
  user: UserInfo;
  tools: ToolMetadata[];
  onToggleTool: (toolName: string, enabled: boolean) => Promise<void>;
  onRegisterMcp: (url: string, inprocessDemo: boolean, transport?: string) => Promise<string>;
}

const PROTOCOL_BADGE: Record<string, { label: string; cls: string }> = {
  builtin: { label: "微内核内置", cls: "bg-slate-100 text-slate-700 ring-slate-200" },
  mcp_jsonrpc: { label: "MCP JSON-RPC 2.0", cls: "bg-purple-50 text-purple-800 ring-purple-200" },
  http_webhook: { label: "HTTP Webhook", cls: "bg-sky-50 text-sky-800 ring-sky-200" },
};

export const PluginManager: React.FC<Props> = ({ user, tools, onToggleTool, onRegisterMcp }) => {
  const [busyTool, setBusyTool] = useState<string | null>(null);
  const [openSchema, setOpenSchema] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState("stdio://clinical_mcp_server.py");
  const [mcpNotice, setMcpNotice] = useState<string | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);
  const isAdmin = user.role === "ADMIN";

  const handleToggle = async (t: ToolMetadata) => {
    if (!isAdmin) return;
    setBusyTool(t.tool_name);
    try {
      await onToggleTool(t.tool_name, !t.enabled);
    } finally {
      setBusyTool(null);
    }
  };

  const handleMcpDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setMcpBusy(true);
    setMcpNotice(null);
    try {
      const trimmed = mcpUrl.trim();
      const transport = trimmed.startsWith("stdio://") ? "stdio" : trimmed === "/api/mcp/demo" ? "inprocess_demo" : "http";
      const msg = await onRegisterMcp(trimmed, transport === "inprocess_demo", transport);
      setMcpNotice(msg);
    } catch (err) {
      setMcpNotice(err instanceof Error ? `发现失败：${err.message}` : "MCP 发现失败");
    } finally {
      setMcpBusy(false);
    }
  };

  const handleQuickStdioConnect = async () => {
    if (!isAdmin) return;
    setMcpBusy(true);
    setMcpNotice(null);
    setMcpUrl("stdio://clinical_mcp_server.py");
    try {
      const msg = await onRegisterMcp("stdio://clinical_mcp_server.py", false, "stdio");
      setMcpNotice(msg);
    } catch (err) {
      setMcpNotice(err instanceof Error ? `独立进程 FastMCP 连接失败：${err.message}` : "连接失败");
    } finally {
      setMcpBusy(false);
    }
  };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-slate-50/70 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#1B365D]">
            <Wrench className="h-5 w-5 text-indigo-700" />
            微内核健康工具插件 &amp; MCP 协议治理台（C04 / C11）
          </h2>
          <p className="text-xs text-slate-500">
            支持 BaseHealthTool 本地插件、LangChain StructuredTool 桥接、远程 HTTP Webhook 与标准 MCP 协议工具热发现
          </p>
        </div>
        {!isAdmin && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            <ShieldAlert className="h-4 w-4 text-amber-700" />
            当前角色 ({user.role}) 为只读视图；请切换 ADMIN 账号体验热启停与 MCP 服务注册
          </div>
        )}
      </div>

      {/* MCP Server Hot Discovery Panel (ADMIN) */}
      <form onSubmit={handleMcpDiscover} className="mb-4 rounded-xl border border-purple-200 bg-white p-4 shadow-sm">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-900">
            <PlugZap className="h-4 w-4 text-purple-700" />
            Model Context Protocol (MCP) 外部工具服务热发现与注册
          </div>
          <span className="font-mono text-[10px] text-purple-700">initialize → tools/list → MCPToolProxy</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={mcpUrl}
            onChange={(e) => setMcpUrl(e.target.value)}
            disabled={!isAdmin}
            placeholder="支持 stdio://clinical_mcp_server.py 或 http://mcp-server:8010/mcp"
            className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-purple-500 focus:bg-white"
          />
          <button
            type="button"
            disabled={!isAdmin || mcpBusy}
            onClick={handleQuickStdioConnect}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3.5 py-2 text-xs font-semibold text-purple-900 hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Terminal className="h-3.5 w-3.5" />
            一键发现独立 FastMCP (Stdio)
          </button>
          <button
            type="submit"
            disabled={!isAdmin || mcpBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-purple-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Globe className="h-3.5 w-3.5" />
            {mcpBusy ? "握手中..." : "MCP 握手并发现工具"}
          </button>
        </div>
        {mcpNotice && <p className="mt-2 text-xs font-medium text-purple-800">{mcpNotice}</p>}
      </form>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
        {tools.map((t) => {
          const proto = PROTOCOL_BADGE[t.protocol] || PROTOCOL_BADGE.builtin;
          return (
            <div
              key={t.tool_name}
              className={`rounded-xl border bg-white p-4 shadow-sm transition ${
                t.enabled ? "border-slate-200" : "border-slate-200 bg-slate-50/80 opacity-75"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-bold text-[#1B365D]">{t.display_name}</h3>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                      {t.skill_group}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ring-1 ${proto.cls}`}>
                      {proto.label}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {t.tool_name}
                    {t.source_endpoint ? ` · ${t.source_endpoint}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isAdmin || busyTool === t.tool_name}
                  onClick={() => handleToggle(t)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    t.enabled
                      ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                      : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                  } disabled:cursor-not-allowed`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {t.enabled ? "已启用" : "已禁用"}
                </button>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-slate-700">{t.description}</p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                <div className="flex items-center gap-3 font-mono">
                  <span>超时上限：{t.timeout_sec}s</span>
                  <span>累计调用：{t.call_count} 次</span>
                  <span>平均耗时：{t.avg_latency_ms}ms</span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenSchema(openSchema === t.tool_name ? null : t.tool_name)}
                  className="inline-flex items-center gap-1 font-semibold text-indigo-700 hover:underline"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {openSchema === t.tool_name ? "收起 Schema" : "查看接口契约"}
                </button>
              </div>

              {openSchema === t.tool_name && (
                <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                  {JSON.stringify(t.input_schema, null, 2)}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
