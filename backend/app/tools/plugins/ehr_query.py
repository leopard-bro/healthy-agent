"""Plugin T01: Local Patient EHR & Time-Series Vitals Query Tool."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select

from app.models.entities import Patient, VitalRecord
from app.tools.base import BaseHealthTool, ToolContext, ToolResult


class EHRVitalsQueryTool(BaseHealthTool):
    name = "ehr_vitals_query"
    display_name = "患者 EHR 与时序体征查询"
    skill_group = "数据感知"
    description = "从本地可信数据库只读检索患者慢病基础档案、过敏史及近 N 天（7/14/30天）血压、空腹血糖、心率与睡眠监测序列。"
    timeout_sec = 3.0
    input_schema = {
        "type": "object",
        "properties": {
            "days": {"type": "integer", "description": "查询时间窗口（天）", "default": 14},
        },
    }

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        days = int(params.get("days", 14))
        days = max(3, min(days, 90))
        patient = ctx.db.get(Patient, ctx.patient_id)
        if not patient:
            return ToolResult(
                tool_name=self.name,
                display_name=self.display_name,
                skill_group=self.skill_group,
                status="error",
                summary=f"未找到患者档案 {ctx.patient_id}",
                error_message="PatientNotFound",
            )

        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        stmt = (
            select(VitalRecord)
            .where(VitalRecord.patient_id == ctx.patient_id, VitalRecord.recorded_at >= cutoff)
            .order_by(VitalRecord.recorded_at.asc())
        )
        rows = list(ctx.db.scalars(stmt).all())

        # Filter obvious sensor noise outliers (UC_03 Alt Flow A2)
        cleaned: list[dict[str, Any]] = []
        dropped = 0
        for r in rows:
            if r.heart_rate <= 0 or r.systolic_bp <= 0 or r.diastolic_bp <= 0:
                dropped += 1
                continue
            cleaned.append(
                {
                    "date": r.recorded_at.strftime("%Y-%m-%d"),
                    "systolic_bp": r.systolic_bp,
                    "diastolic_bp": r.diastolic_bp,
                    "fasting_glucose": r.fasting_glucose,
                    "heart_rate": r.heart_rate,
                    "sleep_hours": r.sleep_hours,
                    "notes": r.notes,
                }
            )

        # Notice: PII fields (phone/id_card/real name) are intentionally omitted from outbound tool payload!
        anonymized_profile = {
            "patient_alias": f"患者({patient.gender}, {patient.age}岁)",
            "conditions": patient.conditions,
            "allergies": patient.allergies,
            "baseline_notes": patient.baseline_notes,
        }

        summary = (
            f"已检索近 {days} 天体征共 {len(cleaned)} 条有效记录"
            + (f"（过滤 {dropped} 条传感器噪声）" if dropped else "")
            + f"，档案慢病：{'、'.join(patient.conditions) or '无'}"
        )
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            status="success",
            summary=summary,
            data={
                "days": days,
                "profile": anonymized_profile,
                "record_count": len(cleaned),
                "dropped_noise": dropped,
                "records": cleaned,
            },
        )
