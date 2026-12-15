import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  FileText,
  Gauge,
  HeartPulse,
  LogOut,
  MessageSquare,
  Pill,
  Shield,
  UserCheck,
  Wrench,
} from "lucide-react";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { ObservabilityDashboard } from "./components/ObservabilityDashboard";
import { PluginManager } from "./components/PluginManager";
import { ReportModal } from "./components/ReportModal";
import { TraceInspector } from "./components/TraceInspector";
import { VitalsDashboard } from "./components/VitalsDashboard";
import { apiClient, getStoredToken, setStoredToken } from "./services/apiClient";
import { streamChatTurn } from "./services/sseStream";
import type {
  ChatMessageItem,
  ChatSessionItem,
  DemoAccount,
  ExecutionTraceDetail,
  HealthProbeInfo,
  HealthReportItem,
  PatientSummary,
  PlanStageItem,
  ToolCallTrace,
  ToolMetadata,
  UserInfo,
  VitalPoint,
} from "./services/types";

type ActiveTab = "chat" | "vitals" | "reports" | "plugins" | "observability";

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [username, setUsername] = useState("doctor_lin");
  const [password, setPassword] = useState("123456");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [healthInfo, setHealthInfo] = useState<HealthProbeInfo | null>(null);
  const [llmMode, setLlmMode] = useState<string>("offline_deterministic");
  const [patients, setPatients] = useState<PatientSummary[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const [vitals, setVitals] = useState<VitalPoint[]>([]);
  const [reports, setReports] = useState<HealthReportItem[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [tools, setTools] = useState<ToolMetadata[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStageLabel, setLiveStageLabel] = useState<string | null>(null);
  const [activeTrace, setActiveTrace] = useState<ExecutionTraceDetail | null>(null);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [hitlConfirmHighRisk, setHitlConfirmHighRisk] = useState(false);

  // Check health + existing session on boot
  useEffect(() => {
    apiClient
      .getHealth()
      .then((h) => {
        setHealthInfo(h);
        setLlmMode(h.llm_mode);
      })
      .catch(() => {});
    apiClient.getDemoAccounts().then((r) => setDemoAccounts(r.accounts)).catch(() => {});

    if (getStoredToken()) {
      apiClient
        .getMe()
        .then((u) => setUser(u))
        .catch(() => setStoredToken(null));
    }
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    const [pts, tls] = await Promise.all([apiClient.listPatients(), apiClient.listTools()]);
    setPatients(pts);
    setTools(tls);
    if (pts.length > 0) {
      setSelectedPatientId((prev) => (pts.some((p) => p.id === prev) ? prev : pts[0].id));
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadWorkspaceData().catch(() => {});
    }
  }, [user, loadWorkspaceData]);

  const loadPatientDetails = useCallback(async (pid: string) => {
    if (!pid) return;
    const [vts, rpts, sessList] = await Promise.all([
      apiClient.getVitals(pid, 30),
      apiClient.listReports(pid),
      apiClient.listSessions(pid).catch(() => []),
    ]);
    setVitals(vts);
    setReports(rpts);
    setSessions(sessList);
    setSelectedReportId(rpts[0]?.id ?? null);
  }, []);

  useEffect(() => {
    if (user && selectedPatientId) {
      setSessionId(null);
      setMessages([]);
      setActiveTrace(null);
      loadPatientDetails(selectedPatientId).catch(() => {});
    }
  }, [user, selectedPatientId, loadPatientDetails]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const resp = await apiClient.login(username, password);
      setStoredToken(resp.access_token);
      setUser(resp.user);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setPatients([]);
    setMessages([]);
    setActiveTrace(null);
  };

  const handleInspectTrace = async (traceId: string) => {
    try {
      const detail = await apiClient.getTrace(traceId);
      setActiveTrace(detail);
      setActiveTab("chat");
    } catch {
      // ignore
    }
  };

  const handleSelectSession = async (targetSid: string) => {
    if (!targetSid || isStreaming) return;
    try {
      const restored = await apiClient.getSessionMessages(targetSid);
      setSessionId(targetSid);
      setMessages(restored);
      const lastTrace = [...restored].reverse().find((m) => m.trace_id)?.trace_id;
      if (lastTrace) {
        apiClient.getTrace(lastTrace).then(setActiveTrace).catch(() => setActiveTrace(null));
      } else {
        setActiveTrace(null);
      }
    } catch {
      // ignore
    }
  };

  const handleNewSession = () => {
    if (isStreaming) return;
    setSessionId(null);
    setMessages([]);
    setActiveTrace(null);
  };

  const handleSendMessage = async (text: string) => {
    if (!selectedPatientId || isStreaming) return;
    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    setLiveStageLabel("正在建立 SSE 安全通道...");

    // Create progressive live trace shell
    let draftTrace: ExecutionTraceDetail = {
      trace_id: "pending",
      session_id: sessionId || "new",
      patient_id: selectedPatientId,
      engine_mode: llmMode,
      sanitized_query: text,
      pii_summary: {},
      intent_info: {},
      plan_dag: [],
      tool_calls: [],
      reflection: {},
      total_latency_ms: 0,
    };
    setActiveTrace(draftTrace);

    const streamingMsgId = `a-stream-${Date.now()}`;
    let hasStreamedToken = false;

    try {
      await streamChatTurn(
        {
          patient_id: selectedPatientId,
          session_id: sessionId,
          message: text,
          hitl_confirm_high_risk: hitlConfirmHighRisk,
        },
        (evt) => {
          const d = evt.data;
          if (evt.event === "stage_update") {
            setLiveStageLabel(String(d.label || ""));
            if (d.trace_id) {
              draftTrace = { ...draftTrace, trace_id: String(d.trace_id), session_id: String(d.session_id || draftTrace.session_id) };
              setActiveTrace({ ...draftTrace });
            }
          } else if (evt.event === "pii_audit") {
            draftTrace = {
              ...draftTrace,
              pii_summary: d as ExecutionTraceDetail["pii_summary"],
              sanitized_query: String(d.sanitized_preview || draftTrace.sanitized_query),
            };
            setActiveTrace({ ...draftTrace });
          } else if (evt.event === "intent_parsed") {
            draftTrace = { ...draftTrace, intent_info: d as ExecutionTraceDetail["intent_info"] };
            setActiveTrace({ ...draftTrace });
          } else if (evt.event === "plan_created") {
            draftTrace = { ...draftTrace, plan_dag: (d.stages as PlanStageItem[]) || [] };
            setActiveTrace({ ...draftTrace });
          } else if (evt.event === "tool_result") {
            draftTrace = {
              ...draftTrace,
              tool_calls: [...draftTrace.tool_calls, d as unknown as ToolCallTrace],
            };
            setActiveTrace({ ...draftTrace });
          } else if (evt.event === "token_delta") {
            const deltaText = String(d.delta || "");
            if (!deltaText) return;
            if (!hasStreamedToken) {
              hasStreamedToken = true;
              setMessages((prev) => [
                ...prev,
                {
                  id: streamingMsgId,
                  role: "assistant",
                  content: deltaText,
                },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) => (m.id === streamingMsgId ? { ...m, content: m.content + deltaText } : m))
              );
            }
          } else if (evt.event === "reflection") {
            draftTrace = { ...draftTrace, reflection: d as ExecutionTraceDetail["reflection"] };
            setActiveTrace({ ...draftTrace });
          } else if (evt.event === "final_answer") {
            const newSid = String(d.session_id || "");
            const tid = String(d.trace_id || "");
            if (newSid) setSessionId(newSid);
            draftTrace = {
              ...draftTrace,
              trace_id: tid,
              engine_mode: String(d.engine_mode || draftTrace.engine_mode),
              total_latency_ms: Number(d.total_latency_ms || 0),
            };
            setActiveTrace({ ...draftTrace });
            const finalMsg: ChatMessageItem = {
              id: hasStreamedToken ? streamingMsgId : `a-${Date.now()}`,
              role: "assistant",
              content: String(d.content || ""),
              trace_id: tid,
              follow_ups: (d.follow_ups as string[]) || [],
              clarification_options: (d.clarification_options as string[]) || [],
              citations: (d.citations as string[]) || [],
              engine_mode: String(d.engine_mode || ""),
              interrupted: Boolean(d.interrupted),
              interrupt_type: (d.interrupt_type as string | null) ?? null,
              total_latency_ms: Number(d.total_latency_ms || 0),
            };
            setMessages((prev) =>
              hasStreamedToken ? prev.map((m) => (m.id === streamingMsgId ? finalMsg : m)) : [...prev, finalMsg]
            );
            // Refresh reports, session list & tool call stats silently
            apiClient.listTools().then(setTools).catch(() => {});
            apiClient.listSessions(selectedPatientId).then(setSessions).catch(() => {});
            if (d.report_id) {
              apiClient.listReports(selectedPatientId).then((rpts) => {
                setReports(rpts);
                setSelectedReportId(String(d.report_id));
              }).catch(() => {});
            }
          }
        }
      );
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `**请求异常**：${err instanceof Error ? err.message : "网络或服务异常"}`,
        },
      ]);
    } finally {
      setIsStreaming(false);
      setLiveStageLabel(null);
    }
  };

  const handleAddVital = async (payload: {
    systolic_bp: number;
    diastolic_bp: number;
    fasting_glucose: number;
    heart_rate: number;
    sleep_hours: number;
    notes: string;
  }) => {
    await apiClient.addVital(selectedPatientId, payload);
    const updated = await apiClient.getVitals(selectedPatientId, 30);
    setVitals(updated);
  };

  const handleGenerateReport = async () => {
    if (!selectedPatientId) return;
    setGeneratingReport(true);
    try {
      const rpt = await apiClient.generateReport(selectedPatientId, 30);
      const list = await apiClient.listReports(selectedPatientId);
      setReports(list);
      if (rpt?.id) setSelectedReportId(rpt.id);
      setActiveTab("reports");
      apiClient.listTools().then(setTools).catch(() => {});
    } finally {
      setGeneratingReport(false);
    }
  };

  const handleToggleTool = async (toolName: string, enabled: boolean) => {
    await apiClient.toggleTool(toolName, enabled);
    const updated = await apiClient.listTools();
    setTools(updated);
  };

  const handleRegisterMcp = async (url: string, inprocessDemo: boolean, transport = "auto"): Promise<string> => {
    const resp = await apiClient.registerMcpServer(url, inprocessDemo, transport);
    const updated = await apiClient.listTools();
    setTools(updated);
    return resp.message;
  };

  // ==================== LOGIN SCREEN ====================
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-100 via-sky-50/40 to-teal-50/40 p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/60">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1B365D] text-white shadow">
              <HeartPulse className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#1B365D]">openCHA-CN 对话式健康智能体</h1>
              <p className="text-xs text-slate-500">GB/Z 242—2026 标准对齐 · 可解释临床辅助工作台</p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700">登录账号</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">登录密码</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            {loginError && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
                {loginError}
              </div>
            )}
            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-[#1B365D] py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#142947] disabled:opacity-60"
            >
              {loggingIn ? "正在验证身份..." : "安全登录工作台"}
            </button>
          </form>

          {/* 1-Click Demo Role Switcher */}
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="mb-2 text-[11px] font-bold text-slate-500">RBAC 三角色演示账号（点击快速填充）：</p>
            <div className="space-y-1.5">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => {
                    setUsername(acc.username);
                    setPassword(acc.password_hint);
                    setLoginError(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left text-xs transition hover:border-teal-400 hover:bg-teal-50/40"
                >
                  <span className="font-medium text-slate-700">{acc.label}</span>
                  <span className="rounded bg-[#1B365D]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1B365D]">
                    {acc.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activePatient = patients.find((p) => p.id === selectedPatientId) || patients[0] || null;

  // ==================== MAIN CLINICAL WORKBENCH ====================
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-100">
      {/* Top Clinical Navigation Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between bg-[#1B365D] px-5 text-white shadow">
        <div className="flex items-center gap-3">
          <HeartPulse className="h-5 w-5 text-teal-300" />
          <span className="text-sm font-bold tracking-wide">openCHA-CN 对话式健康智能体工作台</span>
          <span className="hidden rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10px] text-teal-200 xl:inline-block">
            LangGraph · ChromaDB({healthInfo?.middleware.vector_docs ?? 25}) ·{" "}
            {healthInfo?.middleware.database === "postgresql" ? "PostgreSQL" : "PG/SQLite回退"} ·{" "}
            {healthInfo?.middleware.cache === "redis" ? "Redis" : "Redis/内存回退"} · MCP
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1">
            <UserCheck className="h-3.5 w-3.5 text-teal-300" />
            <span>{user.display_name}</span>
            <span className="rounded bg-teal-600/80 px-1.5 py-0.2 font-mono text-[10px] font-bold">{user.role}</span>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium hover:bg-white/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            退出
          </button>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar: Navigation + Patient EHR Card */}
        <aside className="clinical-scroll flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white overflow-y-auto">
          <nav className="space-y-1 border-b border-slate-100 p-3">
            {[
              { id: "chat", label: "智能对话与溯源", icon: MessageSquare },
              { id: "vitals", label: "体征监测看板", icon: Activity },
              { id: "reports", label: "健康评估报告", icon: FileText },
              { id: "plugins", label: "微内核插件治理", icon: Wrench },
              { id: "observability", label: "可观测性监控", icon: Gauge },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id as ActiveTab)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#1B365D] text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Patient Switcher (RBAC-filtered) */}
          <div className="border-b border-slate-100 p-3.5">
            <label className="text-[11px] font-bold text-slate-500">
              当前监测患者（{patients.length} 人已授权）
            </label>
            <div className="mt-2 space-y-1.5">
              {patients.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPatientId(p.id)}
                  className={`w-full rounded-xl border p-2.5 text-left transition ${
                    selectedPatientId === p.id
                      ? "border-teal-500 bg-teal-50/60"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-[#1B365D]">
                    <span>{p.name}</span>
                    <span className="font-normal text-slate-500">
                      {p.gender} · {p.age}岁
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] text-teal-800">{p.conditions.join(" / ")}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Active Patient EHR Snapshot */}
          {activePatient && (
            <div className="space-y-3 p-3.5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[#1B365D]">
                  <Shield className="h-3.5 w-3.5 text-teal-700" />
                  隐私脱敏档案摘要
                </div>
                <div className="space-y-1 text-[11px] text-slate-600">
                  <div>手机：{activePatient.masked_phone}</div>
                  <div>证件：{activePatient.masked_id_card}</div>
                  <div>过敏史：{activePatient.allergies.join("、") || "无已知过敏"}</div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[#1B365D]">
                  <Pill className="h-3.5 w-3.5 text-rose-700" />
                  当前在服药物 ({activePatient.medications.length})
                </div>
                {activePatient.medications.length === 0 ? (
                  <p className="text-[11px] text-slate-400">暂无长期处方用药</p>
                ) : (
                  <ul className="space-y-1.5 text-[11px]">
                    {activePatient.medications.map((m) => (
                      <li key={m.id} className="rounded bg-slate-50 p-1.5 text-slate-700">
                        <span className="font-semibold text-slate-900">{m.drug_name}</span>
                        <span className="block text-[10px] text-slate-500">
                          {m.dosage} · {m.frequency}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Center + Optional Right Explainability Pane */}
        <main className="flex flex-1 overflow-hidden">
          {!activePatient ? (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400">正在加载患者档案...</div>
          ) : activeTab === "chat" ? (
            <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
              <div className="h-full overflow-hidden lg:col-span-7 xl:col-span-8">
                <ChatWorkspace
                  patient={activePatient}
                  messages={messages}
                  sessions={sessions}
                  activeSessionId={sessionId}
                  isStreaming={isStreaming}
                  activeTraceId={activeTrace?.trace_id ?? null}
                  hitlConfirmHighRisk={hitlConfirmHighRisk}
                  onToggleHitlConfirm={setHitlConfirmHighRisk}
                  onSelectSession={handleSelectSession}
                  onNewSession={handleNewSession}
                  onSendMessage={handleSendMessage}
                  onInspectTrace={handleInspectTrace}
                />
              </div>
              <div className="hidden h-full overflow-hidden lg:col-span-5 lg:block xl:col-span-4">
                <TraceInspector
                  trace={activeTrace}
                  liveStageLabel={liveStageLabel}
                  isStreaming={isStreaming}
                />
              </div>
            </div>
          ) : activeTab === "vitals" ? (
            <div className="flex-1 overflow-hidden">
              <VitalsDashboard
                patient={activePatient}
                vitals={vitals}
                onAddVital={handleAddVital}
                onGenerateReport={handleGenerateReport}
                generatingReport={generatingReport}
              />
            </div>
          ) : activeTab === "reports" ? (
            <div className="flex-1 overflow-hidden">
              <ReportModal
                patient={activePatient}
                reports={reports}
                selectedReportId={selectedReportId}
                onSelectReport={setSelectedReportId}
                onGenerateReport={handleGenerateReport}
                onInspectTrace={handleInspectTrace}
                generating={generatingReport}
              />
            </div>
          ) : activeTab === "plugins" ? (
            <div className="flex-1 overflow-hidden">
              <PluginManager
                user={user}
                tools={tools}
                onToggleTool={handleToggleTool}
                onRegisterMcp={handleRegisterMcp}
              />
            </div>
          ) : (
            <div className="flex-1 overflow-hidden">
              <ObservabilityDashboard onInspectTrace={handleInspectTrace} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
