"""Zero-dependency Prometheus 0.0.4 Telemetry & Observability Collector (P2-1)."""
from __future__ import annotations

import re
import threading
import time
from collections import Counter, defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import ExecutionTrace, ToolConfig

_LATENCY_BUCKETS_MS = (10.0, 50.0, 100.0, 250.0, 500.0, 1000.0, 3000.0, 10000.0)

_PATH_PATTERNS = [
    (re.compile(r"/api/patients/[^/]+"), "/api/patients/{id}"),
    (re.compile(r"/api/traces/[^/]+"), "/api/traces/{id}"),
    (re.compile(r"/api/chat/sessions/[^/]+"), "/api/chat/sessions/{id}"),
    (re.compile(r"/api/tools/(?!register-)[^/]+"), "/api/tools/{name}"),
]


def normalize_route_path(path: str) -> str:
    """Collapse dynamic path segments to prevent Prometheus label cardinality explosion."""
    clean = path.split("?", 1)[0]
    for pat, repl in _PATH_PATTERNS:
        clean = pat.sub(repl, clean)
    return clean


def _prom_escape(val: str) -> str:
    return str(val).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


class TelemetryCollector:
    """Thread-safe Prometheus + JSON observability collector for openCHA-CN."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._boot_ts = time.monotonic()
        self._http_requests: Counter[tuple[str, str, str]] = Counter()
        self._http_bucket_counts: dict[tuple[str, str], list[int]] = defaultdict(
            lambda: [0] * (len(_LATENCY_BUCKETS_MS) + 1)
        )
        self._http_duration_sum: defaultdict[tuple[str, str], float] = defaultdict(float)
        self._http_duration_count: defaultdict[tuple[str, str], int] = defaultdict(int)

        self._agent_turns: Counter[tuple[str, str]] = Counter()
        self._tool_calls: Counter[tuple[str, str, str]] = Counter()
        self._tool_duration_sum: defaultdict[str, float] = defaultdict(float)
        self._tool_duration_count: defaultdict[str, int] = defaultdict(int)
        self._pii_entities: Counter[str] = Counter()
        self._hitl_events: Counter[tuple[str, str]] = Counter()
        self._guardrail_rewrites: int = 0
        self._rate_limit_blocked: int = 0
        self._security_audit_events: Counter[tuple[str, str]] = Counter()

    def record_http_request(self, method: str, path: str, status_code: int, duration_ms: float) -> None:
        norm = normalize_route_path(path)
        key_req = (method.upper(), norm, str(status_code))
        key_dur = (method.upper(), norm)
        with self._lock:
            self._http_requests[key_req] += 1
            buckets = self._http_bucket_counts[key_dur]
            for i, bound in enumerate(_LATENCY_BUCKETS_MS):
                if duration_ms <= bound:
                    buckets[i] += 1
            buckets[-1] += 1  # +Inf
            self._http_duration_sum[key_dur] += duration_ms
            self._http_duration_count[key_dur] += 1

    def record_rate_limit_blocked(self) -> None:
        with self._lock:
            self._rate_limit_blocked += 1

    def record_security_audit_event(self, event_type: str, severity: str = "INFO") -> None:
        with self._lock:
            self._security_audit_events[(event_type or "UNKNOWN", severity or "INFO")] += 1

    def record_hitl_event(self, event_kind: str, interrupt_type: str) -> None:
        with self._lock:
            self._hitl_events[(event_kind, interrupt_type or "unknown")] += 1

    def record_agent_turn(
        self,
        engine_mode: str,
        intent_type: str,
        pii_entities: list[str] | None = None,
        tool_traces: list[dict[str, Any]] | None = None,
        guardrail_rewrites: int = 0,
    ) -> None:
        with self._lock:
            self._agent_turns[(engine_mode or "unknown", intent_type or "unknown")] += 1
            for ent in pii_entities or []:
                self._pii_entities[str(ent)] += 1
            for tc in tool_traces or []:
                t_name = str(tc.get("tool_name") or "unknown")
                proto = str(tc.get("protocol") or "builtin")
                st = str(tc.get("status") or "success")
                dur = float(tc.get("duration_ms") or 0.0)
                self._tool_calls[(t_name, proto, st)] += 1
                self._tool_duration_sum[t_name] += dur
                self._tool_duration_count[t_name] += 1
            self._guardrail_rewrites += max(0, int(guardrail_rewrites or 0))

    def render_prometheus(self, checkpointer_stats: dict[str, Any] | None = None) -> str:
        """Render standard Prometheus 0.0.4 text exposition format."""
        lines: list[str] = []
        uptime = round(time.monotonic() - self._boot_ts, 2)
        lines.append("# HELP opencha_uptime_seconds Process uptime in seconds.")
        lines.append("# TYPE opencha_uptime_seconds gauge")
        lines.append(f"opencha_uptime_seconds {uptime}")

        with self._lock:
            lines.append("# HELP opencha_http_requests_total Total HTTP requests handled by FastAPI.")
            lines.append("# TYPE opencha_http_requests_total counter")
            for (method, path, status), val in sorted(self._http_requests.items()):
                lines.append(
                    f'opencha_http_requests_total{{method="{_prom_escape(method)}",path="{_prom_escape(path)}",status="{status}"}} {val}'
                )

            lines.append("# HELP opencha_http_request_duration_ms HTTP request duration histogram in milliseconds.")
            lines.append("# TYPE opencha_http_request_duration_ms histogram")
            for (method, path), buckets in sorted(self._http_bucket_counts.items()):
                lbl = f'method="{_prom_escape(method)}",path="{_prom_escape(path)}"'
                for i, bound in enumerate(_LATENCY_BUCKETS_MS):
                    lines.append(f'opencha_http_request_duration_ms_bucket{{{lbl},le="{int(bound)}"}} {buckets[i]}')
                lines.append(f'opencha_http_request_duration_ms_bucket{{{lbl},le="+Inf"}} {buckets[-1]}')
                lines.append(
                    f"opencha_http_request_duration_ms_sum{{{lbl}}} {round(self._http_duration_sum[(method, path)], 3)}"
                )
                lines.append(
                    f"opencha_http_request_duration_ms_count{{{lbl}}} {self._http_duration_count[(method, path)]}"
                )

            lines.append("# HELP opencha_agent_turns_total Total LangGraph agent turns processed.")
            lines.append("# TYPE opencha_agent_turns_total counter")
            for (engine, intent), val in sorted(self._agent_turns.items()):
                lines.append(
                    f'opencha_agent_turns_total{{engine_mode="{_prom_escape(engine)}",intent_type="{_prom_escape(intent)}"}} {val}'
                )

            lines.append("# HELP opencha_tool_calls_total Microkernel and MCP tool invocations.")
            lines.append("# TYPE opencha_tool_calls_total counter")
            for (t_name, proto, st), val in sorted(self._tool_calls.items()):
                lines.append(
                    f'opencha_tool_calls_total{{tool_name="{_prom_escape(t_name)}",protocol="{_prom_escape(proto)}",status="{_prom_escape(st)}"}} {val}'
                )

            lines.append("# HELP opencha_tool_duration_ms_sum Cumulative execution latency per tool (ms).")
            lines.append("# TYPE opencha_tool_duration_ms_sum counter")
            for t_name, val in sorted(self._tool_duration_sum.items()):
                lines.append(f'opencha_tool_duration_ms_sum{{tool_name="{_prom_escape(t_name)}"}} {round(val, 2)}')

            lines.append("# HELP opencha_pii_entities_masked_total PII entity types masked before outbound LLM.")
            lines.append("# TYPE opencha_pii_entities_masked_total counter")
            for ent, val in sorted(self._pii_entities.items()):
                lines.append(f'opencha_pii_entities_masked_total{{entity_type="{_prom_escape(ent)}"}} {val}')

            lines.append("# HELP opencha_hitl_events_total LangGraph interrupt() HITL suspend/resume/abort events.")
            lines.append("# TYPE opencha_hitl_events_total counter")
            for (ev, itype), val in sorted(self._hitl_events.items()):
                lines.append(
                    f'opencha_hitl_events_total{{event="{_prom_escape(ev)}",interrupt_type="{_prom_escape(itype)}"}} {val}'
                )

            lines.append("# HELP opencha_guardrail_rewrites_total Reflection medical safety guardrail rewrites.")
            lines.append("# TYPE opencha_guardrail_rewrites_total counter")
            lines.append(f"opencha_guardrail_rewrites_total {self._guardrail_rewrites}")

            lines.append("# HELP opencha_rate_limit_blocked_total Requests rejected by sliding-window rate limiter.")
            lines.append("# TYPE opencha_rate_limit_blocked_total counter")
            lines.append(f"opencha_rate_limit_blocked_total {self._rate_limit_blocked}")

            lines.append("# HELP opencha_security_audit_events_total Persistent security & governance audit events.")
            lines.append("# TYPE opencha_security_audit_events_total counter")
            for (ev_type, sev), val in sorted(self._security_audit_events.items()):
                lines.append(
                    f'opencha_security_audit_events_total{{event_type="{_prom_escape(ev_type)}",severity="{_prom_escape(sev)}"}} {val}'
                )

        if checkpointer_stats:
            lines.append("# HELP opencha_checkpointer_threads Persisted and interrupted LangGraph threads.")
            lines.append("# TYPE opencha_checkpointer_threads gauge")
            lines.append(
                f'opencha_checkpointer_threads{{state="persisted"}} {int(checkpointer_stats.get("persisted_threads", 0))}'
            )
            lines.append(
                f'opencha_checkpointer_threads{{state="interrupted"}} {int(checkpointer_stats.get("interrupted_threads", 0))}'
            )

        return "\n".join(lines) + "\n"

    def build_dashboard_summary(
        self,
        db: Session,
        checkpointer_stats: dict[str, Any],
        patient_id_filter: str | None = None,
    ) -> dict[str, Any]:
        """Aggregate live telemetry + historical ExecutionTrace analytics for Observability Dashboard."""
        stmt = select(ExecutionTrace).order_by(ExecutionTrace.created_at.desc()).limit(200)
        if patient_id_filter:
            stmt = stmt.where(ExecutionTrace.patient_id == patient_id_filter)
        traces = list(db.scalars(stmt).all())

        intent_counts: Counter[str] = Counter()
        engine_counts: Counter[str] = Counter()
        pii_entity_counts: Counter[str] = Counter()
        total_pii_masked = 0
        total_guardrail_rewrites = 0
        hitl_interrupt_count = 0
        hitl_resume_count = 0
        latencies: list[int] = []
        recent_traces: list[dict[str, Any]] = []

        for tr in traces:
            latencies.append(int(tr.total_latency_ms or 0))
            engine_counts[tr.engine_mode or "unknown"] += 1
            intent_type = (tr.intent_info or {}).get("intent_type") or "unknown"
            intent_counts[intent_type] += 1

            pii = tr.pii_summary or {}
            total_pii_masked += int(pii.get("masked_count") or 0)
            for ent in pii.get("entities") or []:
                pii_entity_counts[str(ent)] += 1

            refl = tr.reflection or {}
            total_guardrail_rewrites += int(refl.get("guardrail_rewrites") or 0)
            if refl.get("hitl_interrupted"):
                hitl_interrupt_count += 1
            if refl.get("hitl_resumed_from"):
                hitl_resume_count += 1

            if len(recent_traces) < 12:
                recent_traces.append(
                    {
                        "trace_id": tr.trace_id,
                        "patient_id": tr.patient_id,
                        "intent_type": intent_type,
                        "engine_mode": tr.engine_mode,
                        "total_latency_ms": tr.total_latency_ms,
                        "tool_count": len(tr.tool_calls or []),
                        "pii_masked": int(pii.get("masked_count") or 0),
                        "hitl_interrupted": bool(refl.get("hitl_interrupted")),
                        "hitl_resumed_from": refl.get("hitl_resumed_from"),
                        "node_spans": refl.get("node_spans") or [],
                        "created_at": tr.created_at.isoformat() if tr.created_at else None,
                    }
                )

        # Tool config metrics from DB
        tool_rows = list(db.scalars(select(ToolConfig).order_by(ToolConfig.call_count.desc())).all())
        tool_metrics = [
            {
                "tool_name": t.tool_name,
                "display_name": t.display_name,
                "skill_group": t.skill_group,
                "enabled": t.enabled,
                "call_count": int(t.call_count or 0),
                "avg_latency_ms": round(float(t.avg_latency_ms or 0.0), 2),
            }
            for t in tool_rows
        ]

        sorted_lat = sorted(latencies)
        avg_lat = round(sum(sorted_lat) / len(sorted_lat), 1) if sorted_lat else 0.0
        p95_lat = sorted_lat[min(len(sorted_lat) - 1, int(len(sorted_lat) * 0.95))] if sorted_lat else 0

        with self._lock:
            http_total = sum(self._http_requests.values())
            rate_limited = self._rate_limit_blocked

        return {
            "uptime_seconds": round(time.monotonic() - self._boot_ts, 1),
            "kpis": {
                "total_traces": len(traces),
                "avg_turn_latency_ms": avg_lat,
                "p95_turn_latency_ms": p95_lat,
                "total_pii_masked": total_pii_masked,
                "total_guardrail_rewrites": total_guardrail_rewrites,
                "hitl_interrupts": hitl_interrupt_count,
                "hitl_resumes": hitl_resume_count,
                "http_requests_since_boot": http_total,
                "rate_limit_blocked": rate_limited,
            },
            "checkpointer": checkpointer_stats,
            "intent_distribution": [{"name": k, "value": v} for k, v in intent_counts.most_common()],
            "engine_distribution": [{"name": k, "value": v} for k, v in engine_counts.most_common()],
            "pii_entity_breakdown": [{"entity": k, "count": v} for k, v in pii_entity_counts.most_common()],
            "tool_metrics": tool_metrics,
            "recent_traces": recent_traces,
            "prometheus_endpoint": "/metrics",
        }


telemetry = TelemetryCollector()
