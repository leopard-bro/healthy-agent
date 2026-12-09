"""Plugin T02: Local Deterministic Physiological Trend & Clinical Anomaly Analyzer (ATAM NR3)."""
from __future__ import annotations

import statistics
from typing import Any

from app.tools.base import BaseHealthTool, ToolContext, ToolResult


class VitalsTrendAnalyzerTool(BaseHealthTool):
    name = "vitals_trend_analyzer"
    display_name = "本地体征趋势与临床异常沙箱分析"
    skill_group = "本地计算"
    description = "在本地确定性沙箱中计算血压、血糖、心率、睡眠均值/标准差/前后半段趋势斜率，并按中国临床指南阈值识别异常日期与风险等级。"
    timeout_sec = 3.0
    input_schema = {
        "type": "object",
        "properties": {
            "focus_metric": {"type": "string", "description": "关注指标：all/bp/glucose/sleep/hr", "default": "all"},
        },
    }

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        ehr_data = ctx.stage_outputs.get("ehr_vitals_query", {})
        records: list[dict[str, Any]] = ehr_data.get("records", [])
        if not records:
            return ToolResult(
                tool_name=self.name,
                display_name=self.display_name,
                skill_group=self.skill_group,
                status="degraded",
                summary="缺少有效体征记录，无法执行统计趋势计算（请先录入监测数据）",
                data={"has_data": False},
            )

        def _metric_stats(vals: list[float]) -> dict[str, float]:
            mid = max(1, len(vals) // 2)
            first_avg = statistics.mean(vals[:mid])
            second_avg = statistics.mean(vals[mid:]) if len(vals) > 1 else first_avg
            return {
                "mean": round(statistics.mean(vals), 2),
                "std": round(statistics.pstdev(vals), 2) if len(vals) > 1 else 0.0,
                "min": round(min(vals), 2),
                "max": round(max(vals), 2),
                "trend_delta": round(second_avg - first_avg, 2),
            }

        sbps = [r["systolic_bp"] for r in records]
        dbps = [r["diastolic_bp"] for r in records]
        glus = [r["fasting_glucose"] for r in records]
        hrs = [float(r["heart_rate"]) for r in records]
        slps = [r["sleep_hours"] for r in records]

        bp_high = [r for r in records if r["systolic_bp"] >= 140 or r["diastolic_bp"] >= 90]
        bp_severe = [r for r in records if r["systolic_bp"] >= 160 or r["diastolic_bp"] >= 100]
        glu_high = [r for r in records if r["fasting_glucose"] >= 7.0]
        glu_low = [r for r in records if r["fasting_glucose"] <= 3.9]
        slp_short = [r for r in records if r["sleep_hours"] < 6.0]
        hr_fast = [r for r in records if r["heart_rate"] > 90]

        n = len(records)
        sbp_s = _metric_stats(sbps)
        dbp_s = _metric_stats(dbps)
        glu_s = _metric_stats(glus)
        hr_s = _metric_stats(hrs)
        slp_s = _metric_stats(slps)

        anomalies: list[str] = []
        risk_points = 0
        if bp_severe:
            anomalies.append(f"出现 {len(bp_severe)} 次显著高血压（≥160/100mmHg，最高 {sbp_s['max']}/{dbp_s['max']}mmHg）")
            risk_points += 3
        elif bp_high:
            anomalies.append(
                f"血压超标 {len(bp_high)}/{n} 次（≥140/90mmHg），均值 {sbp_s['mean']}/{dbp_s['mean']}mmHg，近期趋势 {sbp_s['trend_delta']:+.1f}mmHg"
            )
            risk_points += 2 if len(bp_high) >= n * 0.35 else 1

        if glu_low:
            anomalies.append(f"监测到 {len(glu_low)} 次低血糖风险（≤3.9mmol/L）")
            risk_points += 3
        if glu_high:
            anomalies.append(
                f"空腹血糖偏高 {len(glu_high)}/{n} 次（≥7.0mmol/L），均值 {glu_s['mean']}mmol/L，最高 {glu_s['max']}mmol/L"
            )
            risk_points += 2 if len(glu_high) >= n * 0.35 else 1

        if slp_short:
            anomalies.append(f"夜间睡眠不足（<6小时）共 {len(slp_short)}/{n} 天，均值 {slp_s['mean']}小时")
            risk_points += 1

        if hr_fast:
            anomalies.append(f"静息心率偏快（>90bpm）共 {len(hr_fast)}/{n} 次，最高 {int(hr_s['max'])}bpm")
            risk_points += 1

        risk_level = "HIGH" if risk_points >= 4 else ("MEDIUM" if risk_points >= 2 else "LOW")
        health_score = max(42, min(98, 94 - risk_points * 8 - len(bp_severe) * 4))

        bp_in_target_rate = round((n - len(bp_high)) / n * 100, 1)
        glu_in_target_rate = round((n - len(glu_high) - len(glu_low)) / n * 100, 1)

        # Correlation hint: short sleep co-occurring with high BP or fast HR
        co_sleep_bp = sum(1 for r in records if r["sleep_hours"] < 6.0 and (r["systolic_bp"] >= 140 or r["heart_rate"] >= 85))
        correlation_note = (
            f"检测到 {co_sleep_bp} 天存在“睡眠<6h 与 血压升高/心率加快同步出现”现象，提示睡眠剥夺与交感神经激活高度相关。"
            if co_sleep_bp >= 2
            else "各体征间暂未发现显著叠加恶化聚集。"
        )

        summary = (
            f"风险等级：{risk_level}（综合评分 {health_score}/100）；"
            f"血压均值 {sbp_s['mean']}/{dbp_s['mean']}mmHg（达标率 {bp_in_target_rate}%），"
            f"空腹血糖均值 {glu_s['mean']}mmol/L（达标率 {glu_in_target_rate}%），"
            f"睡眠均值 {slp_s['mean']}h；发现 {len(anomalies)} 项异常趋势。"
        )
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            status="success",
            summary=summary,
            data={
                "has_data": True,
                "sample_days": n,
                "risk_level": risk_level,
                "health_score": health_score,
                "bp_in_target_rate": bp_in_target_rate,
                "glu_in_target_rate": glu_in_target_rate,
                "metrics": {
                    "systolic_bp": sbp_s,
                    "diastolic_bp": dbp_s,
                    "fasting_glucose": glu_s,
                    "heart_rate": hr_s,
                    "sleep_hours": slp_s,
                },
                "anomaly_counts": {
                    "bp_high": len(bp_high),
                    "bp_severe": len(bp_severe),
                    "glu_high": len(glu_high),
                    "glu_low": len(glu_low),
                    "slp_short": len(slp_short),
                    "hr_fast": len(hr_fast),
                },
                "anomalies": anomalies,
                "correlation_note": correlation_note,
            },
        )
