/** Clinical label mapping, unified number formatting & restrained status badge helpers */

export interface StatusBadgeInfo {
  label: string;
  cls: string;
  dotCls: string;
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
      return "正在本地脱敏隐私信息";
    case "intent":
      return "正在解析健康问题意图";
    case "stage1":
      return "正在查阅体征记录与临床指南";
    case "stage2":
      return "正在计算趋势与综合风险";
    case "synthesis":
      return "正在生成循证健康建议";
    case "hitl_resumed":
      return "已收到确认，继续生成分析";
    default:
      break;
  }
  if (!rawLabel) return "正在分析健康信息";
  if (rawLabel.includes("PII") || rawLabel.includes("脱敏")) return "正在本地脱敏隐私信息";
  if (rawLabel.includes("意图")) return "正在解析健康问题意图";
  if (rawLabel.includes("阶段 1")) return "正在查阅体征记录与临床指南";
  if (rawLabel.includes("阶段 2")) return "正在计算趋势与综合风险";
  if (rawLabel.includes("生成") || rawLabel.includes("护栏")) return "正在生成循证健康建议";
  if (rawLabel.includes("HITL")) return "已收到确认，继续生成分析";
  return "正在分析健康信息";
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
  if (!engineMode) return "本地健康引擎";
  if (engineMode.startsWith("ollama:")) {
    const model = engineMode.slice(7);
    return `本地模型 ${model}`;
  }
  if (engineMode.startsWith("openai:") || engineMode === "llm_openai_compatible") {
    return "循证推理模型";
  }
  if (engineMode === "clarifier_direct") return "对话引导确认";
  if (engineMode === "hitl_interrupt_paused") return "等待人工确认";
  if (engineMode === "hitl_safety_abort") return "已按确认终止";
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

/** Unified clinical number formatting across all screens */
export function formatBpPair(sbp: number, dbp: number): string {
  if (!Number.isFinite(sbp) || !Number.isFinite(dbp)) return "-";
  return `${Math.round(sbp)}/${Math.round(dbp)}`;
}

export function formatGlucose(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return value.toFixed(2);
}

export function formatSleepHours(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return value.toFixed(1);
}

export function formatHeartRate(value: number): string {
  if (!Number.isFinite(value)) return "-";
  return String(Math.round(value));
}

export function formatDuration(ms?: number | null): string {
  if (!ms || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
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

/** Clean legacy or raw PII-placeholder session titles into calm human-readable copy */
export function formatSessionTitle(raw?: string | null): string {
  if (!raw) return "健康咨询";
  let text = raw.trim();
  text = text.replace(
    /(?:你好[，,。！!]?\s*)?(?:我叫|我是|本人|姓名[是为：:]?)\s*\[[A-Z0-9_]+\]/g,
    ""
  );
  text = text.replace(
    /(?:我的)?(?:手机(?:号|号码)?|电话(?:号码)?|联系方式|身份证(?:号)?|医保卡(?:号)?|住院号|邮箱|住址|家住)[是为：:]?\s*\[[A-Z0-9_]+\]/g,
    ""
  );
  text = text.replace(/\[[A-Z0-9_]+\]/g, "");
  text = text.replace(/\[[A-Z0-9_]*\.{0,3}$/g, "");
  text = text.replace(/[，,、；;：:\s]{2,}/g, "，");
  text = text.replace(/^[，,。、；;：:\s]+/, "");
  text = text.replace(/[，,、；;：:\s]+$/, "").trim();
  return text || "健康咨询";
}

/** Format ISO timestamp into calm Chinese relative timestamp for conversation history */
export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "刚刚";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60 && d.toDateString() === now.toDateString()) {
    return `${diffMin} 分钟前`;
  }
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemDayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((todayStart - itemDayStart) / 86400000);
  if (dayDiff === 0) return `${hh}:${mi}`;
  if (dayDiff === 1) return `昨天 ${hh}:${mi}`;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}-${dd}`;
}

export type SessionTimeBucket = "今天" | "昨天" | "近 7 天" | "更早";

export function getSessionTimeBucket(iso?: string | null): SessionTimeBucket {
  if (!iso) return "今天";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "更早";
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemDayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((todayStart - itemDayStart) / 86400000);
  if (dayDiff <= 0) return "今天";
  if (dayDiff === 1) return "昨天";
  if (dayDiff <= 7) return "近 7 天";
  return "更早";
}

export function evaluateBpStatus(sbp: number, dbp: number): StatusBadgeInfo {
  if (!Number.isFinite(sbp) || !Number.isFinite(dbp)) {
    return {
      label: "暂无数据",
      cls: "bg-[#F1F5F9] text-[#64748B] border border-[rgba(15,23,42,0.08)]",
      dotCls: "bg-[#9CA3AF]",
    };
  }
  if (sbp >= 140 || dbp >= 90) {
    return {
      label: "偏高",
      cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20",
      dotCls: "bg-[#DC2626]",
    };
  }
  if (sbp >= 130 || dbp >= 85) {
    return {
      label: "略偏高",
      cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20",
      dotCls: "bg-[#B45309]",
    };
  }
  return {
    label: "正常范围",
    cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20",
    dotCls: "bg-[#15803D]",
  };
}

export function evaluateGlucoseStatus(glu: number): StatusBadgeInfo {
  if (!Number.isFinite(glu)) {
    return {
      label: "暂无数据",
      cls: "bg-[#F1F5F9] text-[#64748B] border border-[rgba(15,23,42,0.08)]",
      dotCls: "bg-[#9CA3AF]",
    };
  }
  if (glu < 3.9) {
    return {
      label: "偏低",
      cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20",
      dotCls: "bg-[#DC2626]",
    };
  }
  if (glu > 7.0) {
    return {
      label: "偏高",
      cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20",
      dotCls: "bg-[#B45309]",
    };
  }
  return {
    label: "控制良好",
    cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20",
    dotCls: "bg-[#15803D]",
  };
}

export function evaluateSleepStatus(hours: number): StatusBadgeInfo {
  if (!Number.isFinite(hours)) {
    return {
      label: "暂无数据",
      cls: "bg-[#F1F5F9] text-[#64748B] border border-[rgba(15,23,42,0.08)]",
      dotCls: "bg-[#9CA3AF]",
    };
  }
  if (hours < 6.0) {
    return {
      label: "明显不足",
      cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20",
      dotCls: "bg-[#DC2626]",
    };
  }
  if (hours < 7.0) {
    return {
      label: "略偏少",
      cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20",
      dotCls: "bg-[#B45309]",
    };
  }
  return {
    label: "充足规律",
    cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20",
    dotCls: "bg-[#15803D]",
  };
}

export function evaluateHeartRateStatus(bpm: number): StatusBadgeInfo {
  if (!Number.isFinite(bpm)) {
    return {
      label: "暂无数据",
      cls: "bg-[#F1F5F9] text-[#64748B] border border-[rgba(15,23,42,0.08)]",
      dotCls: "bg-[#9CA3AF]",
    };
  }
  if (bpm > 100 || bpm < 55) {
    return {
      label: bpm > 100 ? "偏快" : "偏慢",
      cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20",
      dotCls: "bg-[#DC2626]",
    };
  }
  if (bpm > 90 || bpm < 60) {
    return {
      label: bpm > 90 ? "略偏快" : "略偏慢",
      cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20",
      dotCls: "bg-[#B45309]",
    };
  }
  return {
    label: "节律平稳",
    cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20",
    dotCls: "bg-[#15803D]",
  };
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
