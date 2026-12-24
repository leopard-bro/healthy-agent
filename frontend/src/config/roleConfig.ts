/** Declarative RBAC UI Strategy Center — Unified Warm Clinical-Parchment Shell + Role-Scoped Accent */
export type UserRole = "PATIENT" | "CLINICIAN" | "ADMIN";
export type ActiveTab = "cohort" | "chat" | "vitals" | "reports" | "plugins" | "observability";

export interface NavItemConfig {
  id: ActiveTab;
  label: string;
}

export interface NavGroupConfig {
  title: string;
  items: NavItemConfig[];
}

export interface RoleTheme {
  accentHex: string;
  brandMarkBg: string;
  primaryBtn: string;
  navActive: string;
  navActiveIcon: string;
  navIndicator: string;
  userBubble: string;
  roleDot: string;
  roleTag: string;
  selectedCard: string;
  accentText: string;
  softTag: string;
  focusInput: string;
  focusRing: string;
}

export interface RoleCapabilities {
  canViewCohort: boolean;
  canSwitchPatients: boolean;
  canToggleHitl: boolean;
  canViewTechnicalTrace: boolean;
  defaultTraceMode: "friendly" | "technical";
  canManageTools: boolean;
  canViewObservability: boolean;
  showDrugClinicalDetails: boolean;
  showSystemProbeInSidebar: boolean;
  promptPersona: "patient" | "clinician" | "admin_sandbox";
}

export interface RoleProfile {
  role: UserRole;
  brandName: string;
  brandSubtitle: string;
  roleLabel: string;
  loginDesc: string;
  defaultTab: ActiveTab;
  allowedTabs: ActiveTab[];
  navGroups: NavGroupConfig[];
  theme: RoleTheme;
  capabilities: RoleCapabilities;
}

export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
  PATIENT: {
    role: "PATIENT",
    brandName: "openCHA 健康助手",
    brandSubtitle: "居家慢病体征记录、循证问诊与复诊报告工作台",
    roleLabel: "个人用户",
    loginDesc: "查看个人体征趋势、发起健康咨询与导出复诊报告",
    defaultTab: "chat",
    allowedTabs: ["chat", "vitals", "reports"],
    navGroups: [
      {
        title: "我的健康服务",
        items: [
          { id: "chat", label: "健康咨询" },
          { id: "vitals", label: "我的体征" },
          { id: "reports", label: "健康报告" },
        ],
      },
    ],
    theme: {
      accentHex: "#0F766E",
      brandMarkBg: "bg-[#0F766E]",
      primaryBtn:
        "bg-[#0F766E] text-white hover:bg-[#115E59] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]",
      navActive:
        "bg-[#FFFFFF] text-[#0F172A] font-medium shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.04)]",
      navActiveIcon: "text-[#0F766E]",
      navIndicator: "bg-[#0F766E]",
      userBubble: "bg-[#E2E8F0] text-[#0F172A]",
      roleDot: "bg-[#0F766E]",
      roleTag: "bg-[#0F766E]/[0.08] text-[#0F766E] border border-[#0F766E]/20",
      selectedCard: "bg-[#FFFFFF] shadow-[0_0_0_1.5px_#0F766E,0_1px_2px_rgba(15,23,42,0.04)]",
      accentText: "text-[#0F766E]",
      softTag: "bg-[#F1F5F9] text-[#475569] border border-[rgba(15,23,42,0.08)]",
      focusInput: "focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15",
      focusRing: "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F766E]",
    },
    capabilities: {
      canViewCohort: false,
      canSwitchPatients: false,
      canToggleHitl: false,
      canViewTechnicalTrace: false,
      defaultTraceMode: "friendly",
      canManageTools: false,
      canViewObservability: false,
      showDrugClinicalDetails: false,
      showSystemProbeInSidebar: false,
      promptPersona: "patient",
    },
  },

  CLINICIAN: {
    role: "CLINICIAN",
    brandName: "openCHA 临床随访台",
    brandSubtitle: "签约慢病队列风险分层与循证随访辅助",
    roleLabel: "健康管理师",
    loginDesc: "多患者风险分层、临床辅助问诊、用药禁忌核查与随访报告",
    defaultTab: "cohort",
    allowedTabs: ["cohort", "chat", "vitals", "reports"],
    navGroups: [
      {
        title: "临床随访工作台",
        items: [
          { id: "cohort", label: "随访总览" },
          { id: "chat", label: "临床辅助问诊" },
          { id: "vitals", label: "体征曲线" },
          { id: "reports", label: "评估报告" },
        ],
      },
    ],
    theme: {
      accentHex: "#1E4E79",
      brandMarkBg: "bg-[#1E4E79]",
      primaryBtn:
        "bg-[#1E4E79] text-white hover:bg-[#173D60] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4E79]",
      navActive:
        "bg-[#FFFFFF] text-[#0F172A] font-medium shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.04)]",
      navActiveIcon: "text-[#1E4E79]",
      navIndicator: "bg-[#1E4E79]",
      userBubble: "bg-[#E2E8F0] text-[#0F172A]",
      roleDot: "bg-[#1E4E79]",
      roleTag: "bg-[#1E4E79]/[0.08] text-[#1E4E79] border border-[#1E4E79]/20",
      selectedCard: "bg-[#FFFFFF] shadow-[0_0_0_1.5px_#1E4E79,0_1px_2px_rgba(15,23,42,0.04)]",
      accentText: "text-[#1E4E79]",
      softTag: "bg-[#F1F5F9] text-[#475569] border border-[rgba(15,23,42,0.08)]",
      focusInput: "focus:border-[#1E4E79] focus:ring-2 focus:ring-[#1E4E79]/15",
      focusRing: "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E4E79]",
    },
    capabilities: {
      canViewCohort: true,
      canSwitchPatients: true,
      canToggleHitl: true,
      canViewTechnicalTrace: true,
      defaultTraceMode: "friendly",
      canManageTools: false,
      canViewObservability: false,
      showDrugClinicalDetails: true,
      showSystemProbeInSidebar: false,
      promptPersona: "clinician",
    },
  },

  ADMIN: {
    role: "ADMIN",
    brandName: "openCHA 平台治理中心",
    brandSubtitle: "可观测性监控、隐私审计与微内核 / MCP 服务治理",
    roleLabel: "系统管理员",
    loginDesc: "平台运行监控、Prometheus 指标、插件热启停与 MCP/HTTP 服务接入",
    defaultTab: "observability",
    allowedTabs: ["observability", "plugins", "chat"],
    navGroups: [
      {
        title: "平台治理与运维",
        items: [
          { id: "observability", label: "运行监控" },
          { id: "plugins", label: "工具与 MCP 服务" },
        ],
      },
      {
        title: "联调与验证沙箱",
        items: [{ id: "chat", label: "沙箱问诊测试" }],
      },
    ],
    theme: {
      accentHex: "#18181B",
      brandMarkBg: "bg-[#18181B]",
      primaryBtn:
        "bg-[#18181B] text-white hover:bg-[#27272A] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]",
      navActive:
        "bg-[#FFFFFF] text-[#0F172A] font-medium shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_1px_2px_rgba(15,23,42,0.04)]",
      navActiveIcon: "text-[#0F172A]",
      navIndicator: "bg-[#18181B]",
      userBubble: "bg-[#E2E8F0] text-[#0F172A]",
      roleDot: "bg-[#18181B]",
      roleTag: "bg-[#18181B]/[0.07] text-[#0F172A] border border-[rgba(15,23,42,0.16)]",
      selectedCard: "bg-[#FFFFFF] shadow-[0_0_0_1.5px_#18181B,0_1px_2px_rgba(15,23,42,0.04)]",
      accentText: "text-[#0F172A]",
      softTag: "bg-[#F1F5F9] text-[#475569] border border-[rgba(15,23,42,0.08)]",
      focusInput: "focus:border-[#18181B] focus:ring-2 focus:ring-[#18181B]/12",
      focusRing: "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]",
    },
    capabilities: {
      canViewCohort: false,
      canSwitchPatients: true,
      canToggleHitl: true,
      canViewTechnicalTrace: true,
      defaultTraceMode: "technical",
      canManageTools: true,
      canViewObservability: true,
      showDrugClinicalDetails: false,
      showSystemProbeInSidebar: true,
      promptPersona: "admin_sandbox",
    },
  },
};

export function getRoleProfile(role?: string | null): RoleProfile {
  if (role === "CLINICIAN" || role === "ADMIN" || role === "PATIENT") {
    return ROLE_PROFILES[role];
  }
  return ROLE_PROFILES.PATIENT;
}
