/** Shared TypeScript DTO & Explainability Trace contracts matching backend/app/models/schemas.py */

export interface UserInfo {
  id: string;
  username: string;
  display_name: string;
  role: "PATIENT" | "CLINICIAN" | "ADMIN";
  linked_patient_id?: string | null;
}

export interface DemoAccount {
  username: string;
  password_hint: string;
  role: "PATIENT" | "CLINICIAN" | "ADMIN";
  label: string;
}

export interface Medication {
  id: number;
  drug_name: string;
  dosage: string;
  frequency: string;
  started_at: string;
  contraindications: string[];
  common_side_effects: string[];
}

export interface PatientSummary {
  id: string;
  name: string;
  gender: string;
  age: number;
  conditions: string[];
  allergies: string[];
  baseline_notes: string;
  masked_phone: string;
  masked_id_card: string;
  medications: Medication[];
}

export interface VitalPoint {
  id: number;
  recorded_at: string;
  systolic_bp: number;
  diastolic_bp: number;
  fasting_glucose: number;
  heart_rate: number;
  sleep_hours: number;
  notes: string;
}

export interface NodeSpanItem {
  node: string;
  label: string;
  start_ms: number;
  duration_ms: number;
  status: string;
}

export interface ChatSessionItem {
  id: string;
  patient_id: string;
  title: string;
  is_interrupted: boolean;
  message_count: number;
  updated_at?: string | null;
}

export interface ObservabilitySummary {
  uptime_seconds: number;
  kpis: {
    total_traces: number;
    avg_turn_latency_ms: number;
    p95_turn_latency_ms: number;
    total_pii_masked: number;
    total_guardrail_rewrites: number;
    hitl_interrupts: number;
    hitl_resumes: number;
    http_requests_since_boot: number;
    rate_limit_blocked: number;
  };
  checkpointer: {
    backend: string;
    persisted_threads: number;
    interrupted_threads: number;
  };
  intent_distribution: { name: string; value: number }[];
  engine_distribution: { name: string; value: number }[];
  pii_entity_breakdown: { entity: string; count: number }[];
  tool_metrics: {
    tool_name: string;
    display_name: string;
    skill_group: string;
    enabled: boolean;
    call_count: number;
    avg_latency_ms: number;
  }[];
  recent_traces: {
    trace_id: string;
    patient_id: string;
    intent_type: string;
    engine_mode: string;
    total_latency_ms: number;
    tool_count: number;
    pii_masked: number;
    hitl_interrupted: boolean;
    hitl_resumed_from?: string | null;
    node_spans: NodeSpanItem[];
    created_at?: string | null;
  }[];
  prometheus_endpoint: string;
}

export interface ExecutionStepSummary {
  key: string;
  label: string;
  detail?: string;
}

export interface LiveExecutionStep {
  key: string;
  label: string;
  status: "pending" | "active" | "done";
  detail?: string;
}

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: "success" | "info" | "warning" | "error";
}

export interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  trace_id?: string | null;
  follow_ups?: string[];
  clarification_options?: string[];
  citations?: string[];
  engine_mode?: string;
  interrupted?: boolean;
  interrupt_type?: string | null;
  total_latency_ms?: number;
  execution_steps?: ExecutionStepSummary[];
  created_at?: string;
}

export interface PlanStageItem {
  stage: number;
  label: string;
  parallel: boolean;
  tools: string[];
}

export interface ToolCallTrace {
  tool_name: string;
  display_name: string;
  skill_group: string;
  protocol?: string;
  status: "success" | "degraded" | "disabled" | "error";
  summary: string;
  citations: string[];
  duration_ms: number;
  retries: number;
  error_message?: string | null;
  stage?: number;
  parallel_batch?: boolean;
  data_preview?: Record<string, unknown>;
}

export interface ExecutionTraceDetail {
  trace_id: string;
  session_id: string;
  patient_id: string;
  engine_mode: string;
  sanitized_query: string;
  pii_summary: {
    masked_count?: number;
    entities?: string[];
    latency_ms?: number;
    fail_closed_triggered?: boolean;
    sanitized_preview?: string;
  };
  intent_info: {
    intent_type?: string;
    confidence?: number;
    is_emergency?: boolean;
    needs_clarification?: boolean;
    days_window?: number;
    focus_categories?: string[];
    skill_groups?: string[];
    reasoning?: string;
  };
  plan_dag: PlanStageItem[];
  tool_calls: ToolCallTrace[];
  reflection: {
    passed?: boolean;
    guardrail_rewrites?: number;
    citations?: string[];
    citation_count?: number;
    disclaimer_appended?: boolean;
    engine_mode?: string;
    hitl_interrupted?: boolean;
    interrupt_type?: string | null;
    hitl_resumed_from?: string | null;
    planner_mode?: string;
    ttft_ms?: number;
    node_spans?: NodeSpanItem[];
  };
  total_latency_ms: number;
  created_at?: string;
}

export interface ToolMetadata {
  tool_name: string;
  display_name: string;
  skill_group: string;
  protocol: string;
  source_endpoint?: string | null;
  description: string;
  enabled: boolean;
  timeout_sec: number;
  call_count: number;
  avg_latency_ms: number;
  input_schema: Record<string, unknown>;
}

export interface HealthProbeInfo {
  status: string;
  orchestrator: string;
  checkpointer?: {
    backend: string;
    serializer?: string;
    cached_threads: number;
    cache_limit?: number;
    persisted_threads: number;
    interrupted_threads: number;
  };
  llm_mode: string;
  middleware: {
    database: string;
    cache: string;
    rate_limiter?: string;
    field_encryption?: string;
    vector_store: string;
    embedding_model?: string;
    vector_docs: number;
    mcp_enabled: boolean;
  };
  registered_tools: string[];
}

export interface HealthReportItem {
  id: string;
  patient_id: string;
  period_days: number;
  risk_level: "LOW" | "MEDIUM" | "HIGH";
  health_score: number;
  summary_metrics: Record<string, unknown>;
  markdown_content: string;
  citations: string[];
  follow_ups: string[];
  trace_id?: string | null;
  created_at?: string;
}
