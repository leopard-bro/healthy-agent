"""Plugin T05: Structured Personalized Health Evaluation Report Generator (UC_06)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from app.models.entities import HealthReport
from app.tools.base import BaseHealthTool, ToolContext, ToolResult


class HealthReportGeneratorTool(BaseHealthTool):
    name = "health_report_generator"
    display_name = "个性化结构化健康评估报告生成器"
    skill_group = "报告合成"
    description = "综合体征趋势统计、异常告警、用药安全与权威临床指南证据，生成标准化 Markdown 健康评估报告并归档，同时产出后续随访追问。"
    timeout_sec = 4.0
    input_schema = {
        "type": "object",
        "properties": {
            "period_days": {"type": "integer", "default": 30},
        },
    }

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        ehr = ctx.stage_outputs.get("ehr_vitals_query", {})
        trend = ctx.stage_outputs.get("vitals_trend_analyzer", {})
        rag = ctx.stage_outputs.get("clinical_guideline_rag", {})
        med = ctx.stage_outputs.get("medication_interaction_checker", {})

        days = int(params.get("period_days") or ehr.get("days", 30))
        profile = ehr.get("profile", {})
        risk_level = trend.get("risk_level", "LOW")
        health_score = int(trend.get("health_score", 82))
        metrics = trend.get("metrics", {})
        anomalies = trend.get("anomalies", [])
        hits = rag.get("hits", [])
        citations = [h["code"] for h in hits]
        if "G-GEN-01" not in citations:
            citations.append("G-GEN-01")

        risk_cn = {"HIGH": "中高风险（建议近期专科门诊复核）", "MEDIUM": "中度关注（需加强监测与作息干预）", "LOW": "总体平稳（维持当前良好习惯）"}.get(risk_level, "常规关注")
        generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

        sample_note = ""
        if int(trend.get("sample_days", 0)) < 7:
            sample_note = "> **样本量提示**：当前监测数据不足 7 天，本报告采用“短期初筛模板”，建议持续打卡满 14 天以提升趋势判断精度。\n\n"

        alert_banner = ""
        if risk_level == "HIGH":
            alert_banner = "> **⚠ 临床复诊预警**：近期监测存在多次显著超标或多重风险叠加，建议携带本趋势报告尽快前往心血管/内分泌专科门诊评估方案。\n\n"

        sbp = metrics.get("systolic_bp", {})
        dbp = metrics.get("diastolic_bp", {})
        glu = metrics.get("fasting_glucose", {})
        hr = metrics.get("heart_rate", {})
        slp = metrics.get("sleep_hours", {})

        med_lines = "\n".join(
            f"- **{m['drug_name']}**（{m['dosage']}，{m['frequency']}）"
            for m in med.get("medications", [])
        ) or "- 当前档案暂无长期处方用药记录。"

        warn_lines = "\n".join(
            f"- **[{w['citation']}]** {w['warning']}" for w in med.get("warnings", [])
        )

        anom_lines = "\n".join(f"- {a}" for a in anomalies) or "- 本周期核心生理指标均在常规参考范围内。"
        guide_lines = "\n".join(
            f"- **[{h['code']}] {h['title']}**（{h['source_org']}）：{h['content']}" for h in hits
        ) or "- **[G-GEN-01]** 建议保持规律早晚监测并每 14～30 天复盘一次体征达标率。"

        md = (
            f"# 个性化居家健康评估报告（近 {days} 天）\n\n"
            f"- **评估对象**：{profile.get('patient_alias', '慢病监测用户')} | **基础慢病**：{'、'.join(profile.get('conditions', [])) or '无'}\n"
            f"- **生成时间**：{generated_at} | **综合健康评分**：**{health_score} / 100** | **风险分层**：**{risk_cn}**\n\n"
            f"{alert_banner}{sample_note}"
            f"## 一、核心生理指标统计摘要（本地沙箱确定性计算）\n\n"
            f"| 监测指标 | 周期均值 | 波动范围（最小～最大） | 近期趋势变化 | 临床达标/关注状态 |\n"
            f"| :--- | :---: | :---: | :---: | :--- |\n"
            f"| 收缩压 / 舒张压 (mmHg) | {sbp.get('mean', '-')} / {dbp.get('mean', '-')} | {sbp.get('min', '-')}~{sbp.get('max', '-')} / {dbp.get('min', '-')}~{dbp.get('max', '-')} | {sbp.get('trend_delta', 0):+.1f} mmHg | 达标率 {trend.get('bp_in_target_rate', '-')}% |\n"
            f"| 空腹血糖 (mmol/L) | {glu.get('mean', '-')} | {glu.get('min', '-')} ~ {glu.get('max', '-')} | {glu.get('trend_delta', 0):+.2f} mmol/L | 达标率 {trend.get('glu_in_target_rate', '-')}% |\n"
            f"| 静息心率 (bpm) | {hr.get('mean', '-')} | {int(hr.get('min', 0))} ~ {int(hr.get('max', 0))} | {hr.get('trend_delta', 0):+.1f} bpm | 异常偏快 {trend.get('anomaly_counts', {}).get('hr_fast', 0)} 次 |\n"
            f"| 夜间睡眠 (小时) | {slp.get('mean', '-')} | {slp.get('min', '-')} ~ {slp.get('max', '-')} | {slp.get('trend_delta', 0):+.1f} h | 睡眠不足(<6h) {trend.get('anomaly_counts', {}).get('slp_short', 0)} 天 |\n\n"
            f"## 二、异常趋势与联动特征发现\n\n"
            f"{anom_lines}\n"
            f"- **关联洞察**：{trend.get('correlation_note', '')}\n\n"
            f"## 三、在服药物与安全提示\n\n"
            f"{med_lines}\n"
            + (f"\n**重点用药风险提醒**：\n{warn_lines}\n" if warn_lines else "")
            + f"\n## 四、循证临床指南建议\n\n{guide_lines}\n\n"
            f"---\n"
            f"*临床辅助免责声明：本报告由 openCHA-CN 对话式健康智能体基于您的本地监测数据与公开临床指南辅助生成，仅供健康管理与门诊随访参考，不能替代执业医师临床诊断或处方调整。*\n"
        )

        follow_ups = [
            "针对报告中的偏高指标，未来 7 天我的饮食与运动应该如何微调？",
            "我在服的药物有哪些常见不良反应或饮食禁忌需要注意？",
            "去医院复诊前，我需要重点向医生汇报哪些体征变化？",
        ]

        report_id = f"rpt_{uuid.uuid4().hex[:10]}"
        rpt = HealthReport(
            id=report_id,
            patient_id=ctx.patient_id,
            period_days=days,
            risk_level=risk_level,
            health_score=health_score,
            summary_metrics={
                "bp_mean": f"{sbp.get('mean', '-')}/{dbp.get('mean', '-')}",
                "glucose_mean": glu.get("mean"),
                "sleep_mean": slp.get("mean"),
                "bp_in_target_rate": trend.get("bp_in_target_rate"),
                "glu_in_target_rate": trend.get("glu_in_target_rate"),
            },
            markdown_content=md,
            citations=citations,
            follow_ups=follow_ups,
        )
        ctx.db.add(rpt)
        ctx.db.flush()

        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            status="success",
            summary=f"已生成并归档近 {days} 天健康评估报告（编号 {report_id}，综合评分 {health_score}/100，风险等级 {risk_level}）",
            data={
                "report_id": report_id,
                "risk_level": risk_level,
                "health_score": health_score,
                "markdown_content": md,
                "follow_ups": follow_ups,
            },
            citations=citations,
        )
