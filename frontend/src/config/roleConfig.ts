/** Declarative RBAC UI Strategy Center — Role-Adaptive Navigation, Theme, Default Landing & Capabilities */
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
  logoBg: string;
  primaryBtn: string;
  navActive: string;
  navActiveIcon: string;
  userBubble: string;
  rolePill: string;
  loginCardSelected: string;
  loginBadgeSelected: string;
  accentText: string;
  softTag: string;
  ringFocus: string;
  ambientWash: string;
  heroGradient: string;
  accentHex: string;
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
    brandSubtitle: "您的居家慢病管理与健康咨询伙伴",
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
      logoBg: "bg-gradient-to-br from-teal-500 to-cyan-700 shadow-lg shadow-teal-600/25",
      primaryBtn: "bg-gradient-to-r from-teal-600 to-cyan-600 hover:from-teal-700 hover:to-cyan-700 text-white shadow-md shadow-teal-600/20",
      navActive: "bg-white/90 font-semibold text-teal-800 ring-1 ring-teal-300/70 shadow-sm shadow-teal-600/10 backdrop-blur-md",
      navActiveIcon: "text-teal-600",
      userBubble: "bg-gradient-to-br from-teal-600 to-cyan-700 text-white shadow-md shadow-teal-700/20",
      rolePill: "bg-teal-50/90 text-teal-800 ring-1 ring-teal-200/80 backdrop-blur-sm",
      loginCardSelected: "border-teal-400/90 bg-teal-50/75 ring-2 ring-teal-500/20 shadow-sm shadow-teal-500/10 backdrop-blur-md",
      loginBadgeSelected: "bg-gradient-to-r from-teal-600 to-cyan-600 text-white",
      accentText: "text-teal-700",
      softTag: "bg-teal-50/85 text-teal-800 ring-1 ring-teal-200/80",
      ringFocus: "focus:border-teal-500 focus:ring-teal-500/20",
      ambientWash: "from-teal-300/30 via-cyan-200/20 to-emerald-200/25",
      heroGradient: "from-teal-600 via-cyan-600 to-emerald-600",
      accentHex: "#0d9488",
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
    loginDesc: "多患者风险分层总览、临床辅助问诊、用药禁忌核查与随访报告",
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
      logoBg: "bg-gradient-to-br from-sky-500 to-blue-700 shadow-lg shadow-sky-600/25",
      primaryBtn: "bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-700 hover:to-blue-700 text-white shadow-md shadow-sky-600/20",
      navActive: "bg-white/90 font-semibold text-sky-900 ring-1 ring-sky-300/70 shadow-sm shadow-sky-600/10 backdrop-blur-md",
      navActiveIcon: "text-sky-600",
      userBubble: "bg-gradient-to-br from-sky-600 to-blue-700 text-white shadow-md shadow-sky-700/20",
      rolePill: "bg-sky-50/90 text-sky-800 ring-1 ring-sky-200/80 backdrop-blur-sm",
      loginCardSelected: "border-sky-400/90 bg-sky-50/75 ring-2 ring-sky-500/20 shadow-sm shadow-sky-500/10 backdrop-blur-md",
      loginBadgeSelected: "bg-gradient-to-r from-sky-600 to-blue-600 text-white",
      accentText: "text-sky-700",
      softTag: "bg-sky-50/85 text-sky-800 ring-1 ring-sky-200/80",
      ringFocus: "focus:border-sky-500 focus:ring-sky-500/20",
      ambientWash: "from-sky-300/30 via-blue-200/20 to-cyan-200/25",
      heroGradient: "from-sky-600 via-blue-600 to-cyan-600",
      accentHex: "#0284c7",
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
      logoBg: "bg-gradient-to-br from-indigo-500 to-violet-700 shadow-lg shadow-indigo-600/25",
      primaryBtn: "bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-md shadow-indigo-600/20",
      navActive: "bg-white/90 font-semibold text-indigo-900 ring-1 ring-indigo-300/70 shadow-sm shadow-indigo-600/10 backdrop-blur-md",
      navActiveIcon: "text-indigo-600",
      userBubble: "bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-md shadow-indigo-700/20",
      rolePill: "bg-indigo-50/90 text-indigo-800 ring-1 ring-indigo-200/80 backdrop-blur-sm",
      loginCardSelected: "border-indigo-400/90 bg-indigo-50/75 ring-2 ring-indigo-500/20 shadow-sm shadow-indigo-500/10 backdrop-blur-md",
      loginBadgeSelected: "bg-gradient-to-r from-indigo-600 to-violet-600 text-white",
      accentText: "text-indigo-700",
      softTag: "bg-indigo-50/85 text-indigo-800 ring-1 ring-indigo-200/80",
      ringFocus: "focus:border-indigo-500 focus:ring-indigo-500/20",
      ambientWash: "from-indigo-300/30 via-violet-200/20 to-blue-200/25",
      heroGradient: "from-indigo-600 via-violet-600 to-blue-600",
      accentHex: "#4f46e5",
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
