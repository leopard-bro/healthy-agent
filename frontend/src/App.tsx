import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Eye,
  EyeOff,
  FileText,
  Gauge,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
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
import { BrandMark } from "./components/ui/HealthVisuals";
import { ToastContainer } from "./components/ui/ToastContainer";
import loginHeroImg from "./assets/login-hero.jpg";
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

const TAB_ICONS: Record<ActiveTab, React.ComponentType<{ className?: string; strokeWidth?: number | string }>> = {
  cohort: Users,
  chat: MessageSquare,
  vitals: Activity,
  reports: FileText,
  plugins: Wrench,
  observability: Gauge,
};

const LOGIN_HEADLINE: Record<"PATIENT" | "CLINICIAN" | "ADMIN", [string, string]> = {
  PATIENT: ["居家慢病监测", "每条建议有据可循"],
  CLINICIAN: ["慢病风险分层", "循证随访一览清晰"],
  ADMIN: ["本地模型与工具", "全链路可控可溯"],
};

const LOGIN_SUBTITLE: Record<"PATIENT" | "CLINICIAN" | "ADMIN", string> = {
  PATIENT: "结合居家体征、在服药物与权威指南，本地脱敏可溯源。",
  CLINICIAN: "聚合居家体征、用药禁忌与临床指南，辅助随访决策。",
  ADMIN: "本地推理、隐私审计与外部 MCP 服务，一站式可观测。",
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
  const [showPassword, setShowPassword] = useState(false);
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
        title: `已进入 ${prof.brandName}`,
        description: `当前账号：${resp.user.display_name.split("（")[0]}`,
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

  const handleRenameSession = async (targetSid: string, newTitle: string) => {
    try {
      const updated = await apiClient.renameSession(targetSid, newTitle);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSid
            ? { ...s, title: updated.title, updated_at: updated.updated_at ?? s.updated_at }
            : s
        )
      );
      pushToast({
        title: "已更新对话标题",
        description: updated.title,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "重命名失败",
        description: err instanceof Error ? err.message : "请稍后重试",
        tone: "error",
      });
    }
  };

  const handleDeleteSession = async (targetSid: string) => {
    try {
      await apiClient.deleteSession(targetSid);
      setSessions((prev) => prev.filter((s) => s.id !== targetSid));
      if (sessionId === targetSid) {
        setSessionId(null);
        setMessages([]);
        setActiveTrace(null);
        setTraceDrawerOpen(false);
      }
      pushToast({
        title: "已删除历史对话",
        tone: "info",
      });
    } catch (err) {
      pushToast({
        title: "删除失败",
        description: err instanceof Error ? err.message : "请稍后重试",
        tone: "error",
      });
    }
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
    setLiveStageLabel("正在连接本地健康分析引擎");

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
              updateStep("tools", "active", `调度 ${toolCount} 项工具`);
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
                    title: "已生成健康评估报告",
                    description: "可在健康报告页查看完整评分与导出",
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

  // ==================== FULL-BLEED 58/42 EDITORIAL SPLIT LOGIN SCREEN ====================
  if (!user) {
    const matchedDemo = demoAccounts.find((a) => a.username === username);
    const previewProfile = getRoleProfile(matchedDemo?.role ?? "PATIENT");
    const roleOrder: ("PATIENT" | "CLINICIAN" | "ADMIN")[] = ["PATIENT", "CLINICIAN", "ADMIN"];

    const selectDemoRole = (targetRole: "PATIENT" | "CLINICIAN" | "ADMIN") => {
      const acc = demoAccounts.find((a) => a.role === targetRole);
      if (acc) {
        setUsername(acc.username);
        setPassword(acc.password_hint);
      } else {
        const defaults: Record<"PATIENT" | "CLINICIAN" | "ADMIN", [string, string]> = {
          PATIENT: ["patient_zhang", "123456"],
          CLINICIAN: ["doctor_lin", "123456"],
          ADMIN: ["admin", "admin123"],
        };
        setUsername(defaults[targetRole][0]);
        setPassword(defaults[targetRole][1]);
      }
      setLoginError(null);
    };

    return (
      <div
        data-role={previewProfile.role.toLowerCase()}
        className="grid min-h-screen grid-cols-1 bg-[#FFFFFF] lg:grid-cols-12"
      >
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        {/* Left 58% Full-Height Editorial Still-Life Visual Stage (Unobstructed) */}
        <section className="relative hidden overflow-hidden bg-[#E7E4DC] lg:col-span-7 lg:flex lg:flex-col lg:justify-between lg:p-8 xl:p-12">
          <img
            src={loginHeroImg}
            alt="清晨阳光下浅色石材桌面上的居家血压监测仪、浅亚麻临床手记与清水"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_74%]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-72"
            style={{
              background:
                "linear-gradient(to bottom, rgba(235, 232, 224, 0.72) 0%, rgba(235, 232, 224, 0.2) 60%, rgba(235, 232, 224, 0) 100%)",
            }}
          />

          {/* Top-Left Brand + Editorial Serif Copy Resting on Calm Sunlit Plaster Wall */}
          <div className="animate-fade-rise relative z-10">
            <div className="flex h-7 items-center gap-2.5">
              <BrandMark color={previewProfile.theme.accentHex} size={26} />
              <span className="text-base font-semibold text-[#1A1918]">openCHA-CN</span>
            </div>

            <div className="mt-10 max-w-xl">
              <h1 className="font-display text-3xl font-semibold leading-snug text-[#1A1918] xl:text-4xl">
                <span className="block">{LOGIN_HEADLINE[previewProfile.role][0]}</span>
                <span className="block">{LOGIN_HEADLINE[previewProfile.role][1]}</span>
              </h1>
              <p className="mt-4 text-base leading-7 text-[#43403B]">
                {LOGIN_SUBTITLE[previewProfile.role]}
              </p>
            </div>
          </div>
        </section>

        {/* Right 42% Full-Height Pure-White Auth Column (Zero Peripheral Small Text) */}
        <section className="flex min-h-screen flex-col bg-[#FFFFFF] lg:col-span-5 lg:border-l lg:border-[rgba(26,25,24,0.08)]">
          {/* Compact Mobile Still-Life Banner */}
          <div className="relative h-44 w-full overflow-hidden bg-[#E7E4DC] lg:hidden">
            <img
              src={loginHeroImg}
              alt="清晨阳光下浅色石材桌面上的居家血压监测仪与临床手记"
              className="h-full w-full object-cover object-[50%_72%]"
            />
          </div>

          <div className="flex flex-1 flex-col justify-center p-6 sm:p-10 xl:p-12">
            {/* Mobile-only Brand Header */}
            <div className="mb-8 flex items-center gap-2 lg:hidden">
              <BrandMark color={previewProfile.theme.accentHex} size={24} />
              <span className="text-base font-semibold text-[#1A1918]">openCHA-CN</span>
            </div>

            {/* Optically Centered Clean Auth Form */}
            <div className="mx-auto w-full max-w-[400px]">
              <h2 className="font-display text-2xl font-semibold text-[#1A1918]">登录工作台</h2>

              {/* Clean 3-Segment Role Switcher */}
              <div className="mt-6 grid grid-cols-3 gap-1 rounded-lg bg-[#F2F0EA] p-1 shadow-[0_0_0_1px_rgba(26,25,24,0.06)]">
                {roleOrder.map((roleKey) => {
                  const rp = ROLE_PROFILES[roleKey];
                  const selected = previewProfile.role === roleKey;
                  return (
                    <button
                      key={roleKey}
                      type="button"
                      onClick={() => selectDemoRole(roleKey)}
                      className={`flex h-10 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors duration-150 ${
                        selected
                          ? "bg-[#FFFFFF] text-[#1A1918] shadow-[0_0_0_1px_rgba(26,25,24,0.06),0_1px_2px_rgba(26,25,24,0.06)]"
                          : "text-[#57544F] hover:text-[#1A1918]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          selected ? rp.theme.roleDot : "bg-[#C2BEB5]"
                        }`}
                      />
                      <span>{rp.roleLabel}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleLogin} className="mt-6 space-y-5">
                <div>
                  <label className="mb-2 block text-sm font-medium text-[#57544F]">账号</label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    placeholder="输入账号"
                    className={`h-11 w-full rounded-lg border border-[rgba(26,25,24,0.12)] bg-[#F9F8F4] px-4 text-sm text-[#1A1918] outline-none transition-colors duration-150 placeholder:text-[#76726B] focus:bg-[#FFFFFF] ${previewProfile.theme.focusInput}`}
                  />
                </div>
                <div>
                  <label className="mb-2 block text-sm font-medium text-[#57544F]">密码</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      placeholder="输入密码"
                      className={`h-11 w-full rounded-lg border border-[rgba(26,25,24,0.12)] bg-[#F9F8F4] pl-4 pr-11 text-sm text-[#1A1918] outline-none transition-colors duration-150 placeholder:text-[#76726B] focus:bg-[#FFFFFF] ${previewProfile.theme.focusInput}`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#76726B] transition-colors duration-150 hover:bg-[#EAE7DF] hover:text-[#1A1918]"
                      aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      title={showPassword ? "隐藏密码" : "显示密码"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <div className="rounded-lg border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]">
                    {loginError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loggingIn}
                  className={`mt-2 h-11 w-full rounded-lg text-sm font-medium transition-[background-color,transform] duration-150 disabled:opacity-60 ${previewProfile.theme.primaryBtn}`}
                >
                  {loggingIn ? "正在验证登录" : `以${previewProfile.roleLabel}身份进入`}
                </button>
              </form>
            </div>
          </div>
        </section>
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
  const userShortName = user.display_name.split("（")[0];

  // ==================== WARM CLINICAL-PARCHMENT WORKBENCH SHELL ====================
  return (
    <div
      data-role={user.role.toLowerCase()}
      className="flex h-screen flex-col overflow-hidden bg-[#F9F8F4] text-[#1A1918]"
    >
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Quiet 56px Top Bar (Flush with Warm Parchment Canvas) */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between border-b border-[rgba(26,25,24,0.08)] bg-[#F9F8F4] px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#76726B] transition-colors duration-150 hover:bg-[#EAE7DF] hover:text-[#1A1918] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1918]"
            title={sidebarCollapsed ? "展开导航栏" : "收起导航栏"}
            aria-label={sidebarCollapsed ? "展开导航栏" : "收起导航栏"}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
            )}
          </button>

          <div className="flex items-center gap-2">
            <BrandMark color={theme.accentHex} size={22} />
            <span className="text-base font-semibold text-[#1A1918]">{profile.brandName}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div
            className="hidden items-center gap-2 font-mono text-xs text-[#57544F] md:inline-flex"
            title={`当前引擎：${formatEngineLabel(llmMode)} · 临床指南库 ${healthInfo?.middleware.vector_docs ?? 50} 篇`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
            <span>
              {user.role === "ADMIN" ? `服务正常 · ${formatEngineLabel(llmMode)}` : "服务就绪"}
            </span>
          </div>

          <span className="hidden h-4 w-px bg-[rgba(26,25,24,0.1)] md:inline-block" aria-hidden="true" />

          <div className="flex items-center gap-2 text-sm">
            <span className="font-medium text-[#1A1918]">{userShortName}</span>
            {userShortName !== profile.roleLabel && (
              <span className={`rounded px-2 py-0.5 text-xs font-medium ${theme.roleTag}`}>
                {profile.roleLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm text-[#57544F] transition-colors duration-150 hover:bg-[#EAE7DF] hover:text-[#1A1918] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A1918]"
          >
            <LogOut className="h-4 w-4 text-[#76726B]" strokeWidth={1.5} />
            <span>退出</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="print-scroll-reset flex flex-1 overflow-hidden">
        {/* Quiet 256px / 64px Recessed Warm-Stone Sidebar */}
        <aside
          className={`no-print clinical-scroll flex shrink-0 flex-col overflow-y-auto border-r border-[rgba(26,25,24,0.08)] bg-[#F2F0EA] ${
            sidebarCollapsed ? "w-16" : "w-64"
          }`}
        >
          <nav className={sidebarCollapsed ? "p-2 pt-4" : "p-4"}>
            {profile.navGroups.map((group, gIdx) => (
              <div
                key={group.title}
                className={gIdx > 0 ? "mt-6 border-t border-[rgba(26,25,24,0.08)] pt-6" : ""}
              >
                {!sidebarCollapsed && (
                  <div className="mb-2 px-3 text-xs font-medium text-[#76726B]">{group.title}</div>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = TAB_ICONS[item.id];
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={sidebarCollapsed ? item.label : undefined}
                        onClick={() => setActiveTab(item.id)}
                        className={`flex h-9 w-full items-center rounded-lg text-sm transition-colors duration-150 ${theme.focusRing} ${
                          sidebarCollapsed ? "justify-center px-0" : "gap-2 px-3"
                        } ${
                          active
                            ? theme.navActive
                            : "text-[#57544F] hover:bg-[#EAE7DF] hover:text-[#1A1918]"
                        }`}
                      >
                        <span className="flex w-5 shrink-0 items-center justify-center">
                          <Icon
                            className={`h-4 w-4 ${active ? theme.navActiveIcon : "text-[#76726B]"}`}
                            strokeWidth={1.5}
                          />
                        </span>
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
            <div className={`border-t border-[rgba(26,25,24,0.08)] ${sidebarCollapsed ? "p-2" : "p-4"}`}>
              {!sidebarCollapsed && (
                <div className="mb-2 flex items-center justify-between px-1 text-xs font-medium text-[#76726B]">
                  <span>{user.role === "ADMIN" ? "沙箱测试档案" : "当前接诊患者"}</span>
                  <span className="font-mono tabular-nums">{patients.length}</span>
                </div>
              )}
              <div className="space-y-1">
                {patients.map((p) => {
                  const isSel = selectedPatientId === p.id;
                  if (sidebarCollapsed) {
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={`${p.name} · ${p.conditions.join("、")}`}
                        onClick={() => setSelectedPatientId(p.id)}
                        className={`mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-xs font-medium transition-colors duration-150 ${
                          isSel
                            ? theme.selectedCard
                            : "bg-transparent text-[#57544F] hover:bg-[#EAE7DF]"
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
                      className={`w-full rounded-lg p-3 text-left transition-colors duration-150 ${
                        isSel
                          ? theme.selectedCard
                          : "bg-transparent hover:bg-[#EAE7DF]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-sm font-medium text-[#1A1918]">
                        <span>{p.name}</span>
                        <span className="font-mono text-xs font-normal text-[#76726B] tabular-nums">
                          {p.gender} · {p.age}岁
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#57544F]">{p.conditions.join("、")}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Admin Ops Sidebar: Flat System Probe Card */}
          {showSystemProbeCard && !sidebarCollapsed && (
            <div className="mt-auto border-t border-[rgba(26,25,24,0.08)] p-4">
              <div className="surface-card rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between text-xs font-medium text-[#1A1918]">
                  <span>平台运行探针</span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#76726B]">推理模型</dt>
                    <dd className="truncate font-mono text-[#1A1918]">{formatEngineLabel(llmMode)}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#76726B]">指南索引</dt>
                    <dd className="font-mono text-[#1A1918] tabular-nums">
                      {healthInfo?.middleware.vector_docs ?? 50} 篇
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#76726B]">在线工具</dt>
                    <dd className="font-mono text-[#15803D] tabular-nums">
                      {enabledToolsCount}/{tools.length}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[#76726B]">存储后端</dt>
                    <dd className="font-mono text-[#57544F]">
                      {healthInfo?.middleware.database === "postgresql" ? "PostgreSQL" : "SQLite"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          )}

          {/* Compact Status Dot When Collapsed */}
          {sidebarCollapsed && (
            <div className="mt-auto flex justify-center border-t border-[rgba(26,25,24,0.08)] p-3">
              <div
                className="surface-card flex h-8 w-8 items-center justify-center rounded-lg"
                title={`服务正常 · ${formatEngineLabel(llmMode)}`}
              >
                <span className="h-2 w-2 rounded-full bg-[#15803D]" />
              </div>
            </div>
          )}

          {/* Patient & Clinician Sidebar: Quiet EHR Summary & Active Medications */}
          {showPatientCard && activePatient && !sidebarCollapsed && (
            <div className="mt-auto space-y-3 border-t border-[rgba(26,25,24,0.08)] p-4">
              <div className="surface-card rounded-xl p-4">
                <div className="mb-2 text-xs font-medium text-[#1A1918]">
                  {user.role === "PATIENT" ? "个人健康档案" : `${activePatient.name} · 档案摘要`}
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="shrink-0 text-[#76726B]">过敏史</dt>
                    <dd className="truncate text-right text-[#1A1918]">
                      {activePatient.allergies.join("、") || "无已知过敏"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="shrink-0 text-[#76726B]">脱敏手机</dt>
                    <dd className="font-mono text-[#57544F] tabular-nums">{activePatient.masked_phone}</dd>
                  </div>
                </dl>
              </div>

              <div className="surface-card rounded-xl p-4">
                <div className="mb-2 flex items-center justify-between text-xs font-medium text-[#1A1918]">
                  <span>{capabilities.showDrugClinicalDetails ? "在服药物与禁忌" : "当前在服药物"}</span>
                  <span className="font-mono text-[#76726B] tabular-nums">
                    {activePatient.medications.length}
                  </span>
                </div>
                {activePatient.medications.length === 0 ? (
                  <p className="text-xs text-[#76726B]">暂无长期处方用药</p>
                ) : (
                  <ul className="divide-y divide-[rgba(26,25,24,0.06)]">
                    {activePatient.medications.map((m) => (
                      <li key={m.id} className="py-2 first:pt-0 last:pb-0">
                        <div className="text-xs font-medium text-[#1A1918]">{m.drug_name}</div>
                        <div className="mt-0.5 text-xs text-[#76726B]">
                          {m.dosage} · {m.frequency}
                        </div>
                        {capabilities.showDrugClinicalDetails && m.contraindications.length > 0 && (
                          <div className="mt-2 flex items-start gap-1.5 rounded border border-[#DC2626]/15 bg-[#FEF2F2] px-2 py-1 text-xs text-[#DC2626]">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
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
        <main className="print-scroll-reset relative flex flex-1 overflow-hidden">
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
              <div className="surface-card w-full max-w-md space-y-3 rounded-xl p-6">
                <div className="skeleton-block h-5 w-36 rounded-md" />
                <div className="skeleton-block h-4 w-56 rounded-md" />
                <div className="skeleton-block h-4 w-44 rounded-md" />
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
                  onRenameSession={handleRenameSession}
                  onDeleteSession={handleDeleteSession}
                  onSendMessage={handleSendMessage}
                  onInspectTrace={handleInspectTrace}
                  onNotify={pushToast}
                />
              </div>

              {traceDrawerOpen && (
                <>
                  <div
                    className="no-print absolute inset-0 z-20 bg-[#1A1918]/15 2xl:hidden"
                    onClick={() => setTraceDrawerOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="no-print animate-drawer-in surface-panel absolute inset-y-0 right-0 z-30 h-full w-full max-w-[448px] overflow-hidden 2xl:static 2xl:z-auto 2xl:shrink-0 2xl:border-l 2xl:border-[rgba(26,25,24,0.08)] 2xl:shadow-none">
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
