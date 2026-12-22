/** Admin Microkernel Tools, External MCP & Remote HTTP Services Console — Quiet Graphite Governance UI */
import React, { useMemo, useState } from "react";
import { Code2, Globe, Link2, Terminal } from "lucide-react";
import type { ToastItem, ToolMetadata, UserInfo } from "../services/types";
import { formatDuration } from "../utils/humanize";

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

const PROTOCOL_LABEL: Record<string, string> = {
  builtin: "内置能力",
  mcp_jsonrpc: "MCP 协议",
  http_webhook: "远程 HTTP",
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

  const { builtinTools, externalTools } = useMemo(
    () => ({
      builtinTools: tools.filter((t) => t.protocol === "builtin"),
      externalTools: tools.filter((t) => t.protocol !== "builtin"),
    }),
    [tools]
  );

  const handleToggle = async (t: ToolMetadata) => {
    if (!isAdmin) return;
    setBusyTool(t.tool_name);
    const nextState = !t.enabled;
    try {
      await onToggleTool(t.tool_name, nextState);
      onNotify?.({
        title: `${t.display_name} 已${nextState ? "启用" : "停用"}`,
        description: nextState ? "规划器现可调度该工具" : "已从可用工具列表移除",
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
      const transport = trimmed.startsWith("stdio://")
        ? "stdio"
        : trimmed === "/api/mcp/demo"
        ? "inprocess_demo"
        : "http";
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
      onNotify?.({ title: "本地临床 MCP 已连接", description: msg, tone: "success" });
    } catch (err) {
      const errText = err instanceof Error ? `连接失败：${err.message}` : "连接失败";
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
      onNotify?.({ title: "远程 HTTP 工具已注册", description: msg, tone: "success" });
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

  const renderToolCard = (t: ToolMetadata) => {
    const protoLabel = PROTOCOL_LABEL[t.protocol] || "扩展服务";
    return (
      <div
        key={t.tool_name}
        className={`surface-card rounded-xl p-5 transition-opacity duration-150 ${
          t.enabled ? "" : "opacity-65"
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-[#161918]">{t.display_name}</h4>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[#6A716E]">
              <span className="rounded border border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] px-2 py-0.5 text-[#525856]">
                {t.skill_group}
              </span>
              <span className="font-mono text-[#6A716E]">{protoLabel}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={!isAdmin || busyTool === t.tool_name}
            onClick={() => handleToggle(t)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed ${
              t.enabled
                ? "border-[#15803D]/25 bg-[#F0FDF4] text-[#15803D] hover:bg-[#DCFCE7]"
                : "border-[rgba(22,25,24,0.12)] bg-[#F7F7F5] text-[#525856] hover:bg-[#EFEEEB]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${t.enabled ? "bg-[#15803D]" : "bg-[#9CA3AF]"}`}
            />
            <span>{busyTool === t.tool_name ? "切换中" : t.enabled ? "已启用" : "已停用"}</span>
          </button>
        </div>

        <p className="mt-3 text-sm leading-6 text-[#525856]">{t.description}</p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(22,25,24,0.08)] pt-3 text-xs text-[#6A716E]">
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
            <span>调用 {t.call_count} 次</span>
            <span>
              均值 {t.avg_latency_ms > 0 ? formatDuration(t.avg_latency_ms) : "0 ms"}
            </span>
            <span>超时 {t.timeout_sec} s</span>
          </div>

          <button
            type="button"
            onClick={() => setOpenSchema(openSchema === t.tool_name ? null : t.tool_name)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#161918] transition-colors duration-150 hover:text-[#525856]"
          >
            <Code2 className="h-3.5 w-3.5 text-[#6A716E]" strokeWidth={1.5} />
            <span>{openSchema === t.tool_name ? "收起接口定义" : "接口定义"}</span>
          </button>
        </div>

        {openSchema === t.tool_name && (
          <div className="animate-fade-rise mt-3 space-y-2 rounded-lg border border-[#27272A] bg-[#18181B] p-4 text-xs text-[#E4E4E7]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#27272A] pb-2 font-mono text-[#A1A1AA]">
              <span>ID: {t.tool_name}</span>
              {t.source_endpoint && <span className="truncate">Endpoint: {t.source_endpoint}</span>}
            </div>
            <pre className="clinical-scroll overflow-x-auto font-mono text-xs leading-5 text-[#D4D4D8]">
              {JSON.stringify(t.input_schema, null, 2)}
            </pre>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-[#F7F7F5] p-6 lg:p-8">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Quiet Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold text-[#161918]">工具与 MCP 服务治理</h2>
            <p className="mt-1 text-sm text-[#525856]">
              热启停内置临床能力、自动发现外部 MCP 专科服务，或注册自定义远程 HTTP 接口
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowRemoteForm((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-3 text-sm font-medium text-[#161918] transition-colors duration-150 hover:bg-[#F3F3F0]"
          >
            <Link2 className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
            <span>{showRemoteForm ? "收起 HTTP 注册" : "注册远程 HTTP 工具"}</span>
          </button>
        </div>

        {/* MCP Discovery Panel */}
        <form onSubmit={handleMcpDiscover} className="surface-card rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#161918]">接入外部 MCP 专科服务</h3>
            <span className="font-mono text-xs text-[#6A716E]">JSON-RPC 2.0 / Stdio &amp; HTTP</span>
          </div>
          <p className="mt-1 text-xs text-[#525856]">
            输入本地 Stdio 或远程 HTTP MCP 服务地址，自动完成能力握手与热注册。
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              value={mcpUrl}
              onChange={(e) => setMcpUrl(e.target.value)}
              disabled={!isAdmin}
              placeholder="stdio://clinical_mcp_server.py 或 http://localhost:8010/mcp"
              className="h-9 min-w-[260px] flex-1 rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 font-mono text-xs text-[#161918] outline-none transition-colors duration-150 placeholder:text-[#6A716E] focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12 disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!isAdmin || mcpBusy}
              onClick={handleQuickStdioConnect}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-3 text-xs font-medium text-[#161918] transition-colors duration-150 hover:bg-[#F3F3F0] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Terminal className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
              <span>连接本地临床服务</span>
            </button>
            <button
              type="submit"
              disabled={!isAdmin || mcpBusy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#18181B] px-4 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#27272A] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Globe className="h-4 w-4" strokeWidth={1.5} />
              <span>{mcpBusy ? "正在连接" : "发现并注册"}</span>
            </button>
          </div>

          {mcpNotice && (
            <div className="mt-3 rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] px-3 py-2 text-xs text-[#161918]">
              {mcpNotice}
            </div>
          )}
        </form>

        {/* Collapsible Remote HTTP Registration Form */}
        {showRemoteForm && (
          <form onSubmit={handleRemoteSubmit} className="surface-card animate-fade-rise rounded-xl p-5">
            <h3 className="mb-4 text-sm font-semibold text-[#161918]">动态注册远程 HTTP 健康工具</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="text-xs font-medium text-[#525856]">
                工具英文标识
                <input
                  value={remoteName}
                  onChange={(e) => setRemoteName(e.target.value)}
                  required
                  placeholder="sleep_apnea_screener"
                  className="mt-1 h-9 w-full rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 font-mono text-xs text-[#161918] outline-none focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12"
                />
              </label>
              <label className="text-xs font-medium text-[#525856]">
                中文显示名称
                <input
                  value={remoteDisplay}
                  onChange={(e) => setRemoteDisplay(e.target.value)}
                  required
                  placeholder="睡眠呼吸暂停筛查"
                  className="mt-1 h-9 w-full rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 text-xs text-[#161918] outline-none focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12"
                />
              </label>
              <label className="text-xs font-medium text-[#525856]">
                能力分类
                <input
                  value={remoteGroup}
                  onChange={(e) => setRemoteGroup(e.target.value)}
                  required
                  className="mt-1 h-9 w-full rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 text-xs text-[#161918] outline-none focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-[#525856]">
                远程 HTTP 接口地址
                <input
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  required
                  placeholder="https://api.example.com/tools/screen"
                  className="mt-1 h-9 w-full rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 font-mono text-xs text-[#161918] outline-none focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12"
                />
              </label>
              <label className="text-xs font-medium text-[#525856]">
                功能说明
                <input
                  value={remoteDesc}
                  onChange={(e) => setRemoteDesc(e.target.value)}
                  required
                  placeholder="供智能体规划器识别何时调用该工具"
                  className="mt-1 h-9 w-full rounded-lg border border-[rgba(22,25,24,0.14)] bg-[#FFFFFF] px-3 text-xs text-[#161918] outline-none focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#525856]">{remoteNotice}</div>
              <button
                type="submit"
                disabled={!isAdmin || remoteBusy}
                className="h-9 rounded-lg bg-[#18181B] px-5 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#27272A] active:scale-[0.98] disabled:opacity-50"
              >
                {remoteBusy ? "正在注册" : "确认注册"}
              </button>
            </div>
          </form>
        )}

        {/* Partitioned Registry: Builtin Core Tools vs External MCP / HTTP Services */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#161918]">内置核心临床能力</h3>
            <span className="font-mono text-xs text-[#6A716E] tabular-nums">
              {builtinTools.filter((t) => t.enabled).length} / {builtinTools.length} 已启用
            </span>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            {builtinTools.map(renderToolCard)}
          </div>
        </section>

        {externalTools.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#161918]">外部 MCP 与远程扩展服务</h3>
              <span className="font-mono text-xs text-[#6A716E] tabular-nums">
                {externalTools.filter((t) => t.enabled).length} / {externalTools.length} 已启用
              </span>
            </div>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {externalTools.map(renderToolCard)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
