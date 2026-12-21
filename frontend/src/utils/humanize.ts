/** Human-friendly clinical label mapping & health status helpers (separates user-facing UX from backend technical jargon). */

export interface StatusBadgeInfo {
  label: string;
  cls: string;
}

export function formatRoleLabel(role: string): string {
  switch (role) {
    case "PATIENT":
      return "个人用户";
    case "CLINICIAN":
      return "健康管理师";
    case "ADMIN":
      return "系统管理员";
    default:
      return role;
  }
}

export function formatStageLabel(stage?: string | null, rawLabel?: string | null): string {
  switch (stage) {
    case "pii_guard":
      return "正在加密保护您的隐私信息...";
    case "intent":
      return "正在理解您的健康问题...";
    case "stage1":
      return "正在查阅近期体征记录与权威医学指南...";
    case "stage2":
      return "正在综合评估健康趋势与风险...";
    case "synthesis":
      return "正在为您整理专业健康建议...";
    case "hitl_resumed":
      return "已收到您的确认，继续为您分析...";
    default:
      break;
  }
  if (!rawLabel) return "正在为您分析健康信息...";
  // Fallback sanitization in case an unmapped backend label arrives
  if (rawLabel.includes("PII") || rawLabel.includes("脱敏")) return "正在加密保护您的隐私信息...";
  if (rawLabel.includes("意图")) return "正在理解您的健康问题...";
  if (rawLabel.includes("阶段 1")) return "正在查阅近期体征记录与权威医学指南...";
  if (rawLabel.includes("阶段 2")) return "正在综合评估健康趋势与风险...";
  if (rawLabel.includes("生成") || rawLabel.includes("护栏")) return "正在为您整理专业健康建议...";
  if (rawLabel.includes("HITL")) return "已收到您的确认，继续为您分析...";
  return "正在为您分析健康信息...";
}

export function formatIntentLabel(intentType?: string | null): string {
  switch (intentType) {
    case "vitals_analysis":
      return "体征趋势分析";
    case "medication_safety":
      return "用药安全核查";
    case "report_generation":
      return "健康报告生成";
    case "clarification_needed":
      return "补充信息确认";
    case "emergency":
      return "急症安全提醒";
    case "lifestyle_qa":
      return "日常健康咨询";
    case "high_risk_med_confirm":
      return "用药风险二次确认";
    default:
      return intentType || "综合健康咨询";
  }
}

export function formatEngineLabel(engineMode?: string | null): string {
  if (!engineMode) return "本地智能健康引擎";
  if (engineMode.startsWith("ollama:")) {
    const model = engineMode.slice(7);
    return `本地大模型 (${model})`;
  }
  if (engineMode.startsWith("openai:") || engineMode === "llm_openai_compatible") {
    return "智能循证模型";
  }
  if (engineMode === "clarifier_direct") return "对话引导确认";
  if (engineMode === "hitl_interrupt_paused") return "等待人工安全确认";
  if (engineMode === "hitl_safety_abort") return "已按确认安全终止";
  if (engineMode === "offline_fallback_timeout") return "本地应急规则引擎";
  if (engineMode === "offline_deterministic") return "本地临床规则引擎";
  return engineMode;
}

export function formatPiiEntityName(entity: string): string {
  const map: Record<string, string> = {
    PHONE: "手机号",
    ID_CARD: "身份证号",
    MEDICAL_CARD: "医保卡号",
    NAME: "姓名",
    EMAIL: "电子邮箱",
    ADDRESS: "家庭住址",
  };
  const upper = entity.toUpperCase();
  for (const [k, v] of Object.entries(map)) {
    if (upper.includes(k)) return v;
  }
  return entity;
}

export function formatDuration(ms?: number | null): string {
  if (!ms || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)} 毫秒`;
  return `${(ms / 1000).toFixed(1)} 秒`;
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd} ${hh}:${mi}`;
}

export function evaluateBpStatus(sbp: number, dbp: number): StatusBadgeInfo {
  if (!Number.isFinite(sbp) || !Number.isFinite(dbp)) {
    return { label: "暂无数据", cls: "bg-slate-100 text-slate-600" };
  }
  if (sbp >= 140 || dbp >= 90) {
    return { label: "偏高 · 需关注", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80" };
  }
  if (sbp >= 130 || dbp >= 85) {
    return { label: "略偏高", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80" };
  }
  return { label: "正常范围", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80" };
}

export function evaluateGlucoseStatus(glu: number): StatusBadgeInfo {
  if (!Number.isFinite(glu)) {
    return { label: "暂无数据", cls: "bg-slate-100 text-slate-600" };
  }
  if (glu < 3.9) {
    return { label: "偏低 · 注意低血糖", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80" };
  }
  if (glu > 7.0) {
    return { label: "偏高 · 需控糖", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80" };
  }
  return { label: "控制良好", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80" };
}

export function evaluateSleepStatus(hours: number): StatusBadgeInfo {
  if (!Number.isFinite(hours)) {
    return { label: "暂无数据", cls: "bg-slate-100 text-slate-600" };
  }
  if (hours < 6.0) {
    return { label: "明显不足", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200/80" };
  }
  if (hours < 7.0) {
    return { label: "略偏少", cls: "bg-amber-50 text-amber-800 ring-1 ring-amber-200/80" };
  }
  return { label: "充足规律", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80" };
}

export function formatToolFriendlyName(toolName: string, fallbackDisplay?: string): string {
  const map: Record<string, string> = {
    ehr_vitals_query: "个人健康档案查阅",
    vitals_trend_analyzer: "近期体征趋势分析",
    clinical_guideline_rag: "权威临床指南检索",
    medication_interaction_checker: "在服药物安全核查",
    health_report_generator: "综合健康报告生成",
    bmi_cvd_risk_calculator: "10年心血管风险评估",
    ckd_egfr_calculator: "肾脏功能指标评估",
    dash_sodium_planner: "高血压限盐膳食规划",
  };
  return map[toolName] || fallbackDisplay || toolName;
}

export function formatToolChartLabel(toolName: string, fallbackDisplay?: string): string {
  const map: Record<string, string> = {
    ehr_vitals_query: "档案查询",
    vitals_trend_analyzer: "趋势分析",
    clinical_guideline_rag: "指南检索",
    medication_interaction_checker: "用药核查",
    health_report_generator: "健康报告",
    bmi_cvd_risk_calculator: "心血管风险",
    ckd_egfr_calculator: "肾功能评估",
    dash_sodium_planner: "限盐膳食",
  };
  if (map[toolName]) return map[toolName];
  const low = `${toolName} ${fallbackDisplay || ""}`.toLowerCase();
  if (low.includes("ckd") || low.includes("egfr") || low.includes("肾")) return "肾功能评估";
  if (low.includes("dash") || low.includes("sodium") || low.includes("限盐")) return "限盐膳食";
  if (low.includes("cvd") || low.includes("心血管")) return "心血管风险";
  return fallbackDisplay ? fallbackDisplay.slice(0, 6) : toolName;
}
