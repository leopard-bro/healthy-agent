/** Admin Microkernel Tools, External MCP & Remote HTTP Services Console — Glassmorphism UI */
import React, { useState } from "react";
import { Code2, Globe, Link2, PlugZap, Power, Terminal, Wrench } from "lucide-react";
import type { ToastItem, ToolMetadata, UserInfo } from "../services/types";

interface Props {
  user: UserInfo;
  tools: ToolMetadata[];
  onToggleTool: (toolName: string, enabled: boolean) => Promise<void>;
  onRegisterMcp: (url: string, inprocessDemo: boolean, transport?: string) => Promise<string>;
  onRegisterRemoteTool: (payload: {
    tool_name: string;
    display_name: string;
    skill_group: string;
    description: string;
    endpoint_url: string;
  }) => Promise<string>;
  onNotify?: (toast: Omit<ToastItem, "id">) => void;
}

const PROTOCOL_BADGE: Record<string, { label: string; cls: string }> = {
  builtin: { label: "内置能力", cls: "bg-slate-100/90 text-slate-700 ring-1 ring-slate-200/70" },
  mcp_jsonrpc: { label: "外部 MCP 服务", cls: "bg-purple-50/90 text-purple-800 ring-1 ring-purple-200/80" },
  http_webhook: { label: "远程 HTTP 服务", cls: "bg-sky-50/90 text-sky-800 ring-1 ring-sky-200/80" },
};

export const PluginManager: React.FC<Props> = ({
  user,
  tools,
  onToggleTool,
  onRegisterMcp,
  onRegisterRemoteTool,
  onNotify,
}) => {
  const [busyTool, setBusyTool] = useState<string | null>(null);
  const [openSchema, setOpenSchema] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState("stdio://clinical_mcp_server.py");
  const [mcpNotice, setMcpNotice] = useState<string | null>(null);
  const [mcpBusy, setMcpBusy] = useState(false);

  const [showRemoteForm, setShowRemoteForm] = useState(false);
  const [remoteName, setRemoteName] = useState("");
  const [remoteDisplay, setRemoteDisplay] = useState("");
  const [remoteGroup, setRemoteGroup] = useState("专科评估");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [remoteDesc, setRemoteDesc] = useState("");
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteNotice, setRemoteNotice] = useState<string | null>(null);

  const isAdmin = user.role === "ADMIN";

  const handleToggle = async (t: ToolMetadata) => {
    if (!isAdmin) return;
    setBusyTool(t.tool_name);
    const nextState = !t.enabled;
    try {
      await onToggleTool(t.tool_name, nextState);
      onNotify?.({
        title: `${t.display_name} 已${nextState ? "启用" : "停用"}`,
        description: nextState ? "智能体规划器已可实时调度该能力" : "已从规划器可用工具列表中移除",
        tone: nextState ? "success" : "info",
      });
    } catch (err) {
      onNotify?.({
        title: "状态切换失败",
        description: err instanceof Error ? err.message : "请稍后重试",
        tone: "error",
      });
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
      onNotify?.({ title: "外部 MCP 服务已接入", description: msg, tone: "success" });
    } catch (err) {
      const errText = err instanceof Error ? `接入失败：${err.message}` : "外部服务接入失败";
      setMcpNotice(errText);
      onNotify?.({ title: "MCP 服务接入失败", description: errText, tone: "error" });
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
      onNotify?.({ title: "本地独立临床 MCP 已连接", description: msg, tone: "success" });
    } catch (err) {
      const errText = err instanceof Error ? `连接独立临床服务失败：${err.message}` : "连接失败";
      setMcpNotice(errText);
      onNotify?.({ title: "连接失败", description: errText, tone: "error" });
    } finally {
      setMcpBusy(false);
    }
  };

  const handleRemoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setRemoteBusy(true);
    setRemoteNotice(null);
    try {
      const msg = await onRegisterRemoteTool({
        tool_name: remoteName.trim(),
        display_name: remoteDisplay.trim(),
        skill_group: remoteGroup.trim(),
        description: remoteDesc.trim(),
        endpoint_url: remoteUrl.trim(),
      });
      setRemoteNotice(msg);
      onNotify?.({ title: "远程 HTTP 工具已热注册", description: msg, tone: "success" });
      setRemoteName("");
      setRemoteDisplay("");
      setRemoteUrl("");
      setRemoteDesc("");
    } catch (err) {
      const errText = err instanceof Error ? `注册失败：${err.message}` : "注册失败";
      setRemoteNotice(errText);
      onNotify?.({ title: "远程工具注册失败", description: errText, tone: "error" });
    } finally {
      setRemoteBusy(false);
    }
  };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-transparent p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-white shadow-md shadow-indigo-600/20">
                <Wrench className="h-5 w-5" />
              </div>
              工具与外部 MCP 服务治理
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              在线热启停内置分析能力、自动发现外部 MCP 专科服务，或动态注册自定义远程 HTTP 工具
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRemoteForm((v) => !v)}
            className="glass-pill inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-indigo-800 shadow-xs ring-1 ring-indigo-200/80 transition hover:bg-white"
          >
            <Link2 className="h-4 w-4" />
            {showRemoteForm ? "收起 HTTP 工具注册" : "注册远程 HTTP 工具"}
          </button>
        </div>

        {/* MCP Discovery Card */}
        <form onSubmit={handleMcpDiscover} className="card-soft rounded-3xl p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900">
              <PlugZap className="h-5 w-5 text-indigo-600" />
              <span>接入外部 MCP 专科服务</span>
            </div>
            <span className="rounded-full bg-indigo-50/90 px-3 py-1 text-xs font-medium text-indigo-800 ring-1 ring-indigo-200/70">
              支持标准 MCP 协议自动发现
            </span>
          </div>
          <p className="mb-4 text-sm text-slate-500">
            输入本地 Stdio 或远程 HTTP MCP 服务地址，系统将自动完成握手并热注册可用临床专科能力。
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              disabled={!isAdmin}
              placeholder="例如 stdio://clinical_mcp_server.py 或 http://localhost:8010/mcp"
              className="min-w-[260px] flex-1 rounded-2xl border border-slate-200/90 bg-white/75 px-4 py-2.5 font-mono text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15 disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!isAdmin || mcpBusy}
              onClick={handleQuickStdioConnect}
              className="inline-flex items-center gap-2 rounded-2xl border border-indigo-200/90 bg-indigo-50/85 px-4 py-2.5 text-sm font-semibold text-indigo-900 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Terminal className="h-4 w-4" />
              一键接入本地独立服务
            </button>
            <button
              type="submit"
              disabled={!isAdmin || mcpBusy}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Globe className="h-4 w-4" />
              {mcpBusy ? "正在连接..." : "发现并注册工具"}
            </button>
          </div>
          {mcpNotice && (
            <div className="mt-3 rounded-xl bg-indigo-50/90 px-4 py-2.5 text-sm font-medium text-indigo-900 ring-1 ring-indigo-200/70">
              {mcpNotice}
            </div>
          )}
        </form>

        {/* Collapsible Remote HTTP / Webhook Tool Registration */}
        {showRemoteForm && (
          <form onSubmit={handleRemoteSubmit} className="card-soft animate-fade-slide-up rounded-3xl p-6">
            <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
              <Link2 className="h-5 w-5 text-sky-600" />
              动态注册远程 HTTP / Webhook 健康工具
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="text-sm font-medium text-slate-700">
                工具英文标识
                <input
                  value={remoteName}
                  onChange={(e) => setRemoteName(e.target.value)}
                  required
                  placeholder="例如 sleep_apnea_screener"
                  className="mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                中文显示名称
                <input
                  value={remoteDisplay}
                  onChange={(e) => setRemoteDisplay(e.target.value)}
                  required
                  placeholder="例如 睡眠呼吸暂停筛查"
                  className="mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                能力分类
                <input
                  value={remoteGroup}
                  onChange={(e) => setRemoteGroup(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
              </label>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">
                远程 HTTP 接口地址
                <input
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  required
                  placeholder="https://api.example.com/tools/screen"
                  className="mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
              </label>
              <label className="text-sm font-medium text-slate-700">
                功能说明（供智能体规划器参考）
                <input
                  value={remoteDesc}
                  onChange={(e) => setRemoteDesc(e.target.value)}
                  required
                  placeholder="根据打鼾、夜间憋醒与血压趋势评估阻塞性睡眠呼吸暂停风险"
                  className="mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/15"
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-medium text-sky-800">{remoteNotice}</div>
              <button
                type="submit"
                disabled={!isAdmin || remoteBusy}
                className="rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
              >
                {remoteBusy ? "正在注册..." : "确认热注册"}
              </button>
            </div>
          </form>
        )}

        {/* Tool Cards Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {tools.map((t) => {
            const proto = PROTOCOL_BADGE[t.protocol] || PROTOCOL_BADGE.builtin;
            return (
              <div
                key={t.tool_name}
                className={`card-soft glass-card-hover rounded-3xl p-6 transition ${
                  t.enabled ? "" : "opacity-70 grayscale-[20%]"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900">{t.display_name}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-indigo-50/90 px-3 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200/70">
                        {t.skill_group}
                      </span>
                      <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${proto.cls}`}>
                        {proto.label}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!isAdmin || busyTool === t.tool_name}
                    onClick={() => handleToggle(t)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                      t.enabled
                        ? "bg-emerald-50/90 text-emerald-800 ring-1 ring-emerald-200/90 hover:bg-emerald-100"
                        : "bg-slate-100/90 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200"
                    } disabled:cursor-not-allowed`}
                  >
                    <Power className="h-4 w-4" />
                    {busyTool === t.tool_name ? "切换中" : t.enabled ? "已启用" : "已停用"}
                  </button>
                </div>

                <p className="mt-4 text-sm leading-relaxed text-slate-600">{t.description}</p>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-4 text-xs text-slate-500 tabular-nums">
                  <div className="flex flex-wrap items-center gap-4">
                    <span>调用次数：{t.call_count} 次</span>
                    <span>平均响应：{t.avg_latency_ms} ms</span>
                    <span>超时保护：{t.timeout_sec} 秒</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpenSchema(openSchema === t.tool_name ? null : t.tool_name)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
                  >
                    <Code2 className="h-4 w-4" />
                    {openSchema === t.tool_name ? "收起技术接口" : "查看技术接口"}
                  </button>
                </div>

                {openSchema === t.tool_name && (
                  <div className="animate-fade-slide-up mt-4 space-y-2 rounded-2xl border border-slate-700/80 bg-slate-950/92 p-4 text-xs text-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-2 font-mono text-slate-400">
                      <span>ID: {t.tool_name}</span>
                      {t.source_endpoint && <span>Endpoint: {t.source_endpoint}</span>}
                    </div>
                    <pre className="clinical-scroll overflow-x-auto font-mono text-xs leading-relaxed text-emerald-300">
                      {JSON.stringify(t.input_schema, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
