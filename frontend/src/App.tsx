import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Cpu,
  Database,
  FileText,
  Gauge,
  GitBranch,
  HeartPulse,
  Lock,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pill,
  Server,
  ShieldCheck,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { ChatWorkspace } from "./components/ChatWorkspace";
import { ObservabilityDashboard } from "./components/ObservabilityDashboard";
import { PatientCohortOverview } from "./components/PatientCohortOverview";
import { PluginManager } from "./components/PluginManager";
import { ReportModal } from "./components/ReportModal";
import { TraceInspector } from "./components/TraceInspector";
import { VitalsDashboard } from "./components/VitalsDashboard";
import { ToastContainer } from "./components/ui/ToastContainer";
import { getRoleProfile, ROLE_PROFILES, type ActiveTab } from "./config/roleConfig";
import { apiClient, getStoredToken, setStoredToken } from "./services/apiClient";
import { streamChatTurn } from "./services/sseStream";
import type {
  ChatMessageItem,
  ChatSessionItem,
  DemoAccount,
  ExecutionStepSummary,
  ExecutionTraceDetail,
  HealthProbeInfo,
  HealthReportItem,
  LiveExecutionStep,
  PatientSummary,
  PlanStageItem,
  ToastItem,
  ToolCallTrace,
  ToolMetadata,
  UserInfo,
  VitalPoint,
} from "./services/types";
import { formatEngineLabel, formatIntentLabel, formatStageLabel } from "./utils/humanize";

const TAB_ICONS: Record<ActiveTab, React.ComponentType<{ className?: string }>> = {
  cohort: Users,
  chat: MessageSquare,
  vitals: Activity,
  reports: FileText,
  plugins: Wrench,
  observability: Gauge,
};

function createInitialSteps(): LiveExecutionStep[] {
  return [
    { key: "pii", label: "本地隐私安全脱敏", status: "active" },
    { key: "intent", label: "语义理解与工具规划", status: "pending" },
    { key: "tools", label: "档案查档与指南检索", status: "pending" },
    { key: "synthesize", label: "生成循证健康建议", status: "pending" },
  ];
}

export default function App() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [username, setUsername] = useState("patient_zhang");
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [hasStreamedContent, setHasStreamedContent] = useState(false);
  const [liveStageLabel, setLiveStageLabel] = useState<string | null>(null);
  const [liveSteps, setLiveSteps] = useState<LiveExecutionStep[]>([]);
  const [activeTrace, setActiveTrace] = useState<ExecutionTraceDetail | null>(null);
  const [traceDrawerOpen, setTraceDrawerOpen] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [hitlConfirmHighRisk, setHitlConfirmHighRisk] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3300);
    },
    [dismissToast]
  );

  const refreshHealth = useCallback(() => {
    apiClient
      .getHealth()
      .then((h) => {
        setHealthInfo(h);
        setLlmMode(h.llm_mode);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshHealth();
    apiClient.getDemoAccounts().then((r) => setDemoAccounts(r.accounts)).catch(() => {});

    if (getStoredToken()) {
      apiClient
        .getMe()
        .then((u) => {
          setUser(u);
          setActiveTab(getRoleProfile(u.role).defaultTab);
        })
        .catch(() => setStoredToken(null));
    }
  }, [refreshHealth]);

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
      const prof = getRoleProfile(user.role);
      if (!prof.allowedTabs.includes(activeTab)) {
        setActiveTab(prof.defaultTab);
      }
    }
  }, [user, loadWorkspaceData, activeTab]);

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
      setTraceDrawerOpen(false);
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
      refreshHealth();
      const prof = getRoleProfile(resp.user.role);
      setActiveTab(prof.defaultTab);
      setHitlConfirmHighRisk(false);
      setTraceDrawerOpen(false);
      setSidebarCollapsed(false);
      pushToast({
        title: `欢迎回来，${resp.user.display_name.split("（")[0]}`,
        description: `已进入${prof.brandName}`,
        tone: "success",
      });
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "登录失败，请检查账号或密码");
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
    setTraceDrawerOpen(false);
  };

  const handleOpenPatientFromCohort = (patientId: string, tab: "chat" | "vitals" | "reports") => {
    setSelectedPatientId(patientId);
    setActiveTab(tab);
  };

  const handleInspectTrace = async (traceId: string) => {
    try {
      const detail = await apiClient.getTrace(traceId);
      setActiveTrace(detail);
      setActiveTab("chat");
      setTraceDrawerOpen(true);
    } catch {
      pushToast({
        title: "暂无溯源明细",
        description: "请稍后重试或重新发起咨询",
        tone: "warning",
      });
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
    setTraceDrawerOpen(false);
  };

  const handleSendMessage = async (text: string) => {
    if (!selectedPatientId || isStreaming) return;
    const prof = getRoleProfile(user?.role);
    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    setHasStreamedContent(false);
    setLiveStageLabel("正在为您加密连接健康助手...");

    let stepTracker: LiveExecutionStep[] = createInitialSteps();
    setLiveSteps(stepTracker);

    const updateStep = (
      key: string,
      status: LiveExecutionStep["status"],
      detail?: string
    ) => {
      stepTracker = stepTracker.map((s) =>
        s.key === key ? { ...s, status, detail: detail ?? s.detail } : s
      );
      setLiveSteps(stepTracker);
    };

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
          hitl_confirm_high_risk: prof.capabilities.canToggleHitl ? hitlConfirmHighRisk : false,
        },
        (evt) => {
          const d = evt.data;
          if (evt.event === "stage_update") {
            const stage = String(d.stage || "");
            setLiveStageLabel(formatStageLabel(stage, String(d.label || "")));
            if (d.trace_id) {
              draftTrace = {
                ...draftTrace,
                trace_id: String(d.trace_id),
                session_id: String(d.session_id || draftTrace.session_id),
              };
              setActiveTrace({ ...draftTrace });
            }
            if (stage.includes("intent")) {
              updateStep("pii", "done");
              updateStep("intent", "active");
            } else if (stage.includes("tool") || stage.includes("stage")) {
              updateStep("pii", "done");
              updateStep("intent", "done");
              updateStep("tools", "active");
            } else if (stage.includes("synth") || stage.includes("llm")) {
              updateStep("pii", "done");
              updateStep("intent", "done");
              updateStep("tools", "done");
              updateStep("synthesize", "active");
            }
          } else if (evt.event === "pii_audit") {
            draftTrace = {
              ...draftTrace,
              pii_summary: d as ExecutionTraceDetail["pii_summary"],
              sanitized_query: String(d.sanitized_preview || draftTrace.sanitized_query),
            };
            setActiveTrace({ ...draftTrace });
            const masked = Number(d.masked_count || 0);
            updateStep("pii", "done", masked > 0 ? `已隐藏 ${masked} 处敏感信息` : "无敏感字段");
            updateStep("intent", "active");
          } else if (evt.event === "intent_parsed") {
            draftTrace = { ...draftTrace, intent_info: d as ExecutionTraceDetail["intent_info"] };
            setActiveTrace({ ...draftTrace });
            updateStep("intent", "done", formatIntentLabel(String(d.intent_type || "")));
            updateStep("tools", "active");
          } else if (evt.event === "plan_created") {
            const stages = (d.stages as PlanStageItem[]) || [];
            draftTrace = { ...draftTrace, plan_dag: stages };
            setActiveTrace({ ...draftTrace });
            const toolCount = stages.reduce((acc, st) => acc + st.tools.length, 0);
            if (toolCount > 0) {
              updateStep("tools", "active", `正在调度 ${toolCount} 项工具`);
            }
          } else if (evt.event === "tool_result") {
            draftTrace = {
              ...draftTrace,
              tool_calls: [...draftTrace.tool_calls, d as unknown as ToolCallTrace],
            };
            setActiveTrace({ ...draftTrace });
            updateStep("tools", "active", `已完成 ${draftTrace.tool_calls.length} 项分析`);
          } else if (evt.event === "token_delta") {
            const deltaText = String(d.delta || "");
            if (!deltaText) return;
            if (!hasStreamedToken) {
              hasStreamedToken = true;
              setHasStreamedContent(true);
              updateStep("pii", "done");
              updateStep("intent", "done");
              updateStep("tools", "done");
              updateStep("synthesize", "active", "正在流式输出");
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

            stepTracker = stepTracker.map((s) => ({
              ...s,
              status: "done",
              detail:
                s.key === "tools" && !s.detail
                  ? draftTrace.tool_calls.length > 0
                    ? `共调用 ${draftTrace.tool_calls.length} 项工具`
                    : "直接安全响应"
                  : s.key === "synthesize"
                  ? "已完成护栏核验"
                  : s.detail,
            }));
            const completedSteps: ExecutionStepSummary[] = stepTracker.map(({ key, label, detail }) => ({
              key,
              label,
              detail,
            }));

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
              execution_steps: completedSteps,
            };
            setMessages((prev) =>
              hasStreamedToken ? prev.map((m) => (m.id === streamingMsgId ? finalMsg : m)) : [...prev, finalMsg]
            );
            apiClient.listTools().then(setTools).catch(() => {});
            apiClient.listSessions(selectedPatientId).then(setSessions).catch(() => {});
            if (d.report_id) {
              apiClient
                .listReports(selectedPatientId)
                .then((rpts) => {
                  setReports(rpts);
                  setSelectedReportId(String(d.report_id));
                  pushToast({
                    title: "已自动生成健康评估报告",
                    description: "可前往「健康报告」页查看完整评分与导出",
                    tone: "success",
                  });
                })
                .catch(() => {});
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
          content: `**请求暂时遇到问题**：${err instanceof Error ? err.message : "网络连接不稳定，请稍后重试"}`,
        },
      ]);
      pushToast({
        title: "请求发送异常",
        description: err instanceof Error ? err.message : "请检查后端服务状态",
        tone: "error",
      });
    } finally {
      setIsStreaming(false);
      setHasStreamedContent(false);
      setLiveStageLabel(null);
      setLiveSteps([]);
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
      pushToast({
        title: "近 30 天健康报告已生成",
        description: rpt?.health_score !== undefined ? `综合健康评分：${rpt.health_score} 分` : "已归档至报告中心",
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "报告生成失败",
        description: err instanceof Error ? err.message : "请稍后重试",
        tone: "error",
      });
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

  const handleRegisterRemoteTool = async (payload: {
    tool_name: string;
    display_name: string;
    skill_group: string;
    description: string;
    endpoint_url: string;
  }): Promise<string> => {
    const resp = await apiClient.registerRemoteTool(payload);
    const updated = await apiClient.listTools();
    setTools(updated);
    return resp.message;
  };

  // ==================== SPLIT-HERO GLASSMORPHISM LOGIN SCREEN ====================
  if (!user) {
    const matchedDemo = demoAccounts.find((a) => a.username === username);
    const previewProfile = getRoleProfile(matchedDemo?.role ?? "PATIENT");

    return (
      <div className="med-mesh-bg relative flex min-h-screen items-center justify-center overflow-hidden p-6 lg:p-10">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        {/* Dynamic Role-Reactive Ambient Light Orbs */}
        <div
          className={`animate-ambient-float pointer-events-none fixed -left-24 -top-24 h-96 w-96 rounded-full bg-gradient-to-br opacity-80 blur-3xl transition-all duration-700 ${previewProfile.theme.ambientWash}`}
        />
        <div
          className={`animate-ambient-float pointer-events-none fixed -bottom-24 -right-24 h-[28rem] w-[28rem] rounded-full bg-gradient-to-tl opacity-75 blur-3xl transition-all duration-700 ${previewProfile.theme.ambientWash}`}
          style={{ animationDelay: "-5s" }}
        />

        <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 items-center gap-7 lg:grid-cols-12">
          {/* Left Hero Glass Showcase */}
          <div className="card-soft animate-fade-slide-up overflow-hidden rounded-[2rem] p-8 sm:p-10 lg:col-span-7">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70 backdrop-blur-sm">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                本地引擎就绪 · {formatEngineLabel(llmMode)}
              </div>
              <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-slate-500 ring-1 ring-slate-200/70 tabular-nums">
                临床指南库 {healthInfo?.middleware.vector_docs ?? 50} 篇
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div
                className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-xl transition-all duration-500 ${previewProfile.theme.heroGradient}`}
              >
                <HeartPulse className="h-8 w-8" />
              </div>
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                  {previewProfile.brandName}
                </h1>
                <p className="mt-1.5 text-[15px] text-slate-600">{previewProfile.brandSubtitle}</p>
              </div>
            </div>

            {/* Decorative ECG Telemetry Glass Strip */}
            <div className="mt-7 overflow-hidden rounded-2xl border border-white/90 bg-gradient-to-r from-white/75 via-white/60 to-white/75 p-4 ring-1 ring-slate-200/60">
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500">
                <span>实时健康监测与循证分析链路</span>
                <span className={`font-semibold ${previewProfile.theme.accentText}`}>
                  当前视图：{previewProfile.roleLabel}
                </span>
              </div>
              <svg viewBox="0 0 480 64" className="h-14 w-full">
                <defs>
                  <linearGradient id="heroEcgGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={previewProfile.theme.accentHex} stopOpacity="0.15" />
                    <stop offset="50%" stopColor={previewProfile.theme.accentHex} stopOpacity="1" />
                    <stop offset="100%" stopColor={previewProfile.theme.accentHex} stopOpacity="0.25" />
                  </linearGradient>
                </defs>
                <path
                  d="M0 36 L62 36 L78 36 L88 22 L98 48 L108 10 L118 54 L128 32 L140 36 L210 36 L226 36 L236 20 L246 46 L256 8 L266 56 L276 30 L288 36 L360 36 L376 36 L386 24 L396 46 L406 14 L416 52 L426 34 L438 36 L480 36"
                  fill="none"
                  stroke="url(#heroEcgGrad)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* 3 Frosted Feature Tiles */}
            <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="rounded-2xl border border-white/85 bg-white/60 p-4 ring-1 ring-slate-200/50 backdrop-blur-md">
                <div className={`mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl ${previewProfile.theme.softTag}`}>
                  <Lock className="h-4.5 w-4.5" />
                </div>
                <div className="text-sm font-bold text-slate-900">本地隐私脱敏</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">身份信息自动隐藏，全链路安全审计</p>
              </div>
              <div className="rounded-2xl border border-white/85 bg-white/60 p-4 ring-1 ring-slate-200/50 backdrop-blur-md">
                <div className={`mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl ${previewProfile.theme.softTag}`}>
                  <BookOpen className="h-4.5 w-4.5" />
                </div>
                <div className="text-sm font-bold text-slate-900">循证指南检索</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">双路混合语义匹配与权威编号溯源</p>
              </div>
              <div className="rounded-2xl border border-white/85 bg-white/60 p-4 ring-1 ring-slate-200/50 backdrop-blur-md">
                <div className={`mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl ${previewProfile.theme.softTag}`}>
                  <GitBranch className="h-4.5 w-4.5" />
                </div>
                <div className="text-sm font-bold text-slate-900">多智能体编排</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">并发调度体征分析、用药与 MCP 工具</p>
              </div>
            </div>
          </div>

          {/* Right Auth Glass Card */}
          <div className="card-soft animate-fade-slide-up rounded-[2rem] p-7 sm:p-8 lg:col-span-5" style={{ animationDelay: "60ms" }}>
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">登录工作台</h2>
              <p className="mt-1 text-sm text-slate-500">选择体验身份或输入账号密码进入</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">登录账号</label>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  placeholder="请输入您的账号"
                  className={`w-full rounded-2xl border border-slate-200/90 bg-white/75 px-4 py-3 text-[15px] text-slate-900 outline-none transition focus:bg-white focus:ring-4 ${previewProfile.theme.ringFocus}`}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">登录密码</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="请输入登录密码"
                  className={`w-full rounded-2xl border border-slate-200/90 bg-white/75 px-4 py-3 text-[15px] text-slate-900 outline-none transition focus:bg-white focus:ring-4 ${previewProfile.theme.ringFocus}`}
                />
              </div>
              {loginError && (
                <div className="rounded-2xl bg-rose-50/90 px-4 py-3 text-sm font-medium text-rose-700 ring-1 ring-rose-200">
                  {loginError}
                </div>
              )}
              <button
                type="submit"
                disabled={loggingIn}
                className={`w-full rounded-2xl py-3.5 text-[15px] font-semibold transition disabled:opacity-60 ${previewProfile.theme.primaryBtn}`}
              >
                {loggingIn ? "正在安全登录..." : `以「${previewProfile.roleLabel}」身份进入工作台`}
              </button>
            </form>

            {demoAccounts.length > 0 && (
              <div className="mt-6 border-t border-slate-200/60 pt-5">
                <p className="mb-3 text-xs font-semibold text-slate-500">切换演示角色（实时预览三套玻璃主题）：</p>
                <div className="space-y-2.5">
                  {demoAccounts.map((acc) => {
                    const selected = username === acc.username;
                    const rp = ROLE_PROFILES[acc.role] || ROLE_PROFILES.PATIENT;
                    return (
                      <button
                        key={acc.username}
                        type="button"
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword(acc.password_hint);
                          setLoginError(null);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                          selected
                            ? `${rp.theme.loginCardSelected} scale-[1.01]`
                            : "border-white/80 bg-white/55 ring-1 ring-slate-200/60 hover:bg-white/90"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-800">{acc.label}</div>
                          <div className="mt-0.5 truncate text-xs text-slate-500">{rp.loginDesc}</div>
                        </div>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                            selected ? rp.theme.loginBadgeSelected : "bg-white/90 text-slate-600 ring-1 ring-slate-200"
                          }`}
                        >
                          {rp.roleLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const profile = getRoleProfile(user.role);
  const { capabilities, theme } = profile;
  const activePatient = patients.find((p) => p.id === selectedPatientId) || patients[0] || null;
  const latestVital = vitals.length > 0 ? vitals[vitals.length - 1] : undefined;

  const showPatientSwitcher =
    capabilities.canSwitchPatients &&
    patients.length > 1 &&
    (user.role === "CLINICIAN" || (user.role === "ADMIN" && activeTab === "chat"));

  const showSystemProbeCard = capabilities.showSystemProbeInSidebar && activeTab !== "chat";
  const showPatientCard = Boolean(activePatient) && !showSystemProbeCard;
  const enabledToolsCount = tools.filter((t) => t.enabled).length;

  // ==================== MAIN ROLE-ADAPTIVE GLASSMORPHISM WORKBENCH ====================
  return (
    <div className="med-mesh-bg relative flex h-screen flex-col overflow-hidden">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Subtle Ambient Role-Colored Light Washes behind frosted chrome */}
      <div
        className={`pointer-events-none fixed -right-32 -top-32 h-[30rem] w-[30rem] rounded-full bg-gradient-to-bl opacity-55 blur-3xl ${theme.ambientWash}`}
      />
      <div
        className={`pointer-events-none fixed -bottom-32 left-20 h-[26rem] w-[26rem] rounded-full bg-gradient-to-tr opacity-45 blur-3xl ${theme.ambientWash}`}
      />

      {/* Frosted Top Navigation Chrome */}
      <header className="glass-chrome relative z-20 flex h-16 shrink-0 items-center justify-between border-b border-white/80 px-5 shadow-[0_1px_16px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="glass-pill inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 ring-1 ring-slate-200/70 transition hover:bg-white hover:text-slate-900"
            title={sidebarCollapsed ? "展开导航栏" : "收起导航栏（沉浸宽屏）"}
            aria-label={sidebarCollapsed ? "展开导航栏" : "收起导航栏"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>

          <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-white ${theme.logoBg}`}>
            <HeartPulse className="h-5 w-5" />
          </div>
          <div className="text-lg font-bold tracking-tight text-slate-900">{profile.brandName}</div>
        </div>

        <div className="flex items-center gap-3.5">
          <div
            className="hidden items-center gap-2 rounded-full bg-emerald-50/85 px-3.5 py-1.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200/80 backdrop-blur-sm md:inline-flex"
            title={`当前引擎：${formatEngineLabel(llmMode)} · 临床指南库 ${healthInfo?.middleware.vector_docs ?? 50} 篇`}
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>{user.role === "ADMIN" ? `服务正常 · ${formatEngineLabel(llmMode)}` : "健康助手已就绪"}</span>
          </div>

          <div className="glass-pill flex items-center gap-2.5 rounded-full py-1.5 pl-2.5 pr-3.5 text-sm text-slate-700 ring-1 ring-slate-200/60">
            <div className={`flex h-7 w-7 items-center justify-center rounded-full ${theme.softTag}`}>
              <User className="h-4 w-4" />
            </div>
            <span className="font-semibold text-slate-800">{user.display_name.split("（")[0]}</span>
            {user.display_name.split("（")[0] !== profile.roleLabel && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${theme.rolePill}`}>
                {profile.roleLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 ring-1 ring-slate-200/70 transition hover:bg-white hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
            退出
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* Collapsible Frosted Glass Sidebar */}
        <aside
          className={`clinical-scroll glass-chrome flex shrink-0 flex-col overflow-y-auto border-r border-white/80 transition-[width] duration-300 ease-out ${
            sidebarCollapsed ? "w-[80px]" : "w-72"
          }`}
        >
          <nav className={`space-y-4 ${sidebarCollapsed ? "p-3" : "p-4"}`}>
            {profile.navGroups.map((group, gIdx) => (
              <div key={group.title} className={gIdx > 0 ? "border-t border-slate-200/60 pt-4" : ""}>
                {!sidebarCollapsed && (
                  <div className="px-3 pb-2 text-xs font-semibold text-slate-400">{group.title}</div>
                )}
                <div className="space-y-1.5">
                  {group.items.map((item) => {
                    const Icon = TAB_ICONS[item.id];
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={sidebarCollapsed ? item.label : undefined}
                        onClick={() => setActiveTab(item.id)}
                        className={`flex w-full items-center rounded-2xl text-[15px] font-medium transition ${
                          sidebarCollapsed ? "justify-center px-0 py-3" : "gap-3 px-4 py-3"
                        } ${
                          active
                            ? theme.navActive
                            : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
                        }`}
                      >
                        <Icon className={`h-5 w-5 shrink-0 ${active ? theme.navActiveIcon : "text-slate-400"}`} />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Multi-Patient Switcher */}
          {showPatientSwitcher && (
            <div className={`border-t border-slate-200/60 ${sidebarCollapsed ? "p-3" : "p-4"}`}>
              {!sidebarCollapsed && (
                <div className="mb-2.5 px-1 text-xs font-semibold text-slate-400">
                  {user.role === "ADMIN"
                    ? `选择沙箱测试档案（${patients.length} 位）`
                    : `当前接诊患者（${patients.length} 位）`}
                </div>
              )}
              <div className="space-y-2">
                {patients.map((p) => {
                  const isSel = selectedPatientId === p.id;
                  if (sidebarCollapsed) {
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={`${p.name} · ${p.conditions.join("、")}`}
                        onClick={() => setSelectedPatientId(p.id)}
                        className={`mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border text-sm font-bold transition ${
                          isSel
                            ? theme.loginCardSelected
                            : "border-white/80 bg-white/60 text-slate-600 hover:bg-white"
                        }`}
                      >
                        {p.name.slice(0, 1)}
                      </button>
                    );
                  }
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPatientId(p.id)}
                      className={`w-full rounded-2xl border p-3.5 text-left transition ${
                        isSel
                          ? theme.loginCardSelected
                          : "border-white/80 bg-white/55 ring-1 ring-slate-200/50 hover:bg-white/85"
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm font-semibold text-slate-900">
                        <span>{p.name}</span>
                        <span className="text-xs font-normal text-slate-500">
                          {p.gender} · {p.age}岁
                        </span>
                      </div>
                      <p className={`mt-1 truncate text-xs ${theme.accentText}`}>{p.conditions.join("、")}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Admin Ops Sidebar: Glass System Health Probe Card */}
          {showSystemProbeCard && !sidebarCollapsed && (
            <div className="mt-auto border-t border-slate-200/60 p-4">
              <div className="rounded-2xl border border-white/85 bg-gradient-to-br from-indigo-50/80 via-white/75 to-violet-50/60 p-4 shadow-xs ring-1 ring-indigo-200/60 backdrop-blur-md">
                <div className="mb-3 flex items-center gap-2 text-sm font-bold text-indigo-950">
                  <Server className="h-4 w-4 text-indigo-600" />
                  <span>平台运行探针</span>
                </div>
                <div className="space-y-2.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <Cpu className="h-3.5 w-3.5" />
                      推理模型
                    </span>
                    <span className="truncate font-semibold text-slate-800">{formatEngineLabel(llmMode)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <Database className="h-3.5 w-3.5" />
                      临床指南库
                    </span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {healthInfo?.middleware.vector_docs ?? 50} 篇
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">在线工具插件</span>
                    <span className="font-semibold text-emerald-700 tabular-nums">
                      {enabledToolsCount} / {tools.length} 已启用
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">存储后端</span>
                    <span className="font-medium text-slate-700">
                      {healthInfo?.middleware.database === "postgresql" ? "PostgreSQL" : "SQLite WAL"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Compact Probe Dot When Sidebar Collapsed */}
          {sidebarCollapsed && (
            <div className="mt-auto flex justify-center border-t border-slate-200/60 p-4">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-200/70"
                title={`服务正常 · ${formatEngineLabel(llmMode)}`}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </div>
            </div>
          )}

          {/* Patient & Clinician Sidebar: EHR Summary + Medication Card */}
          {showPatientCard && activePatient && !sidebarCollapsed && (
            <div className="mt-auto space-y-3 border-t border-slate-200/60 p-4">
              <div className="rounded-2xl border border-white/85 bg-white/60 p-4 ring-1 ring-slate-200/50 backdrop-blur-sm">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <ShieldCheck className={`h-4 w-4 ${theme.accentText}`} />
                  <span>{user.role === "PATIENT" ? "我的健康档案" : `${activePatient.name} · 档案摘要`}</span>
                </div>
                <div className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                  <div>
                    <span className="text-slate-400">过敏记录：</span>
                    <span className="font-medium text-slate-700">
                      {activePatient.allergies.join("、") || "无已知药物过敏"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">隐私保护：</span>
                    <span className="text-slate-600 tabular-nums">{activePatient.masked_phone}（已脱敏）</span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/85 bg-white/65 p-4 ring-1 ring-slate-200/50 backdrop-blur-sm">
                <div className="mb-2.5 flex items-center justify-between text-sm font-semibold text-slate-800">
                  <span className="flex items-center gap-2">
                    <Pill className="h-4 w-4 text-rose-500" />
                    {capabilities.showDrugClinicalDetails ? "在服药物与禁忌速查" : "当前在服药物"}
                  </span>
                  <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/70">
                    {activePatient.medications.length} 种
                  </span>
                </div>
                {activePatient.medications.length === 0 ? (
                  <p className="text-xs text-slate-400">暂无长期处方用药</p>
                ) : (
                  <ul className="space-y-2.5">
                    {activePatient.medications.map((m) => (
                      <li key={m.id} className="rounded-xl border border-white/80 bg-white/70 px-3 py-2.5 ring-1 ring-slate-100">
                        <div className="text-sm font-semibold text-slate-800">{m.drug_name}</div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {m.dosage} · {m.frequency}
                        </div>
                        {capabilities.showDrugClinicalDetails && m.contraindications.length > 0 && (
                          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50/90 px-2.5 py-1.5 text-xs text-rose-800 ring-1 ring-rose-200/60">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            <span>禁忌：{m.contraindications.join("；")}</span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace Content */}
        <main className="relative flex flex-1 overflow-hidden">
          {activeTab === "cohort" && capabilities.canViewCohort ? (
            <div className="flex-1 overflow-hidden">
              <PatientCohortOverview
                patients={patients}
                onOpenPatientTab={handleOpenPatientFromCohort}
              />
            </div>
          ) : activeTab === "observability" && capabilities.canViewObservability ? (
            <div className="flex-1 overflow-hidden">
              <ObservabilityDashboard
                healthInfo={healthInfo}
                onRefreshHealth={refreshHealth}
                onInspectTrace={handleInspectTrace}
              />
            </div>
          ) : activeTab === "plugins" && capabilities.canManageTools ? (
            <div className="flex-1 overflow-hidden">
              <PluginManager
                user={user}
                tools={tools}
                onToggleTool={handleToggleTool}
                onRegisterMcp={handleRegisterMcp}
                onRegisterRemoteTool={handleRegisterRemoteTool}
                onNotify={pushToast}
              />
            </div>
          ) : !activePatient ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <div className="card-soft w-full max-w-md space-y-3 rounded-3xl p-8">
                <div className="skeleton-shimmer mx-auto h-10 w-10 rounded-2xl" />
                <div className="skeleton-shimmer mx-auto h-4 w-40 rounded-lg" />
                <div className="skeleton-shimmer mx-auto h-3.5 w-56 rounded-lg" />
              </div>
            </div>
          ) : activeTab === "chat" ? (
            <div className="relative flex flex-1 overflow-hidden">
              <div className="h-full min-w-0 flex-1 overflow-hidden">
                <ChatWorkspace
                  patient={activePatient}
                  latestVital={latestVital}
                  capabilities={capabilities}
                  theme={theme}
                  messages={messages}
                  sessions={sessions}
                  activeSessionId={sessionId}
                  isStreaming={isStreaming}
                  hasStreamedContent={hasStreamedContent}
                  liveStageLabel={liveStageLabel}
                  liveSteps={liveSteps}
                  activeTraceId={activeTrace?.trace_id ?? null}
                  traceDrawerOpen={traceDrawerOpen}
                  hasTrace={Boolean(activeTrace)}
                  hitlConfirmHighRisk={hitlConfirmHighRisk}
                  onToggleHitlConfirm={setHitlConfirmHighRisk}
                  onToggleTraceDrawer={() => setTraceDrawerOpen((v) => !v)}
                  onSelectSession={handleSelectSession}
                  onNewSession={handleNewSession}
                  onSendMessage={handleSendMessage}
                  onInspectTrace={handleInspectTrace}
                  onNotify={pushToast}
                />
              </div>

              {traceDrawerOpen && (
                <>
                  <div
                    className="absolute inset-0 z-20 bg-slate-900/20 backdrop-blur-[2px] 2xl:hidden"
                    onClick={() => setTraceDrawerOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="animate-drawer-in absolute inset-y-0 right-0 z-30 h-full w-full max-w-[450px] overflow-hidden border-l border-white/90 shadow-2xl shadow-slate-900/15 2xl:static 2xl:z-auto 2xl:shrink-0 2xl:shadow-none">
                    <TraceInspector
                      trace={activeTrace}
                      liveStageLabel={liveStageLabel}
                      isStreaming={isStreaming}
                      canViewTechnical={capabilities.canViewTechnicalTrace}
                      defaultMode={capabilities.defaultTraceMode}
                      onClose={() => setTraceDrawerOpen(false)}
                    />
                  </div>
                </>
              )}
            </div>
          ) : activeTab === "vitals" ? (
            <div className="flex-1 overflow-hidden">
              <VitalsDashboard
                patient={activePatient}
                userRole={user.role}
                theme={theme}
                vitals={vitals}
                onAddVital={handleAddVital}
                onGenerateReport={handleGenerateReport}
                generatingReport={generatingReport}
                onNotify={pushToast}
              />
            </div>
          ) : (
            <div className="flex-1 overflow-hidden">
              <ReportModal
                patient={activePatient}
                userRole={user.role}
                theme={theme}
                reports={reports}
                selectedReportId={selectedReportId}
                onSelectReport={setSelectedReportId}
                onGenerateReport={handleGenerateReport}
                onInspectTrace={handleInspectTrace}
                generating={generatingReport}
                onNotify={pushToast}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
