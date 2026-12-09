"""Plugin T04: Medication Interaction & Safety Risk Checker."""
from __future__ import annotations

from typing import Any

from sqlalchemy import select

from app.models.entities import Medication
from app.tools.base import BaseHealthTool, ToolContext, ToolResult

KNOWN_INTERACTION_RULES = [
    ("缬沙坦", "布洛芬", "中重度相互作用：布洛芬等NSAIDs可削弱缬沙坦降压作用并增加急性肾损伤与高钾风险，止痛前务必咨询医师。", "G-MED-02"),
    ("阿司匹林", "布洛芬", "中重度相互作用：布洛芬可能竞争性拮抗阿司匹林抗血小板保护作用并显著升高胃肠道出血风险。", "G-MED-04"),
    ("氨氯地平", "西柚", "食物-药物相互作用：西柚/葡萄柚汁抑制CYP3A4代谢酶，可升高氨氯地平血药浓度诱发低血压或头晕。", "G-MED-01"),
    ("氨氯地平", "葡萄柚", "食物-药物相互作用：葡萄柚汁会干扰氨氯地平代谢，服药期间建议避免饮用。", "G-MED-01"),
    ("二甲双胍", "酒", "代谢风险警告：服用二甲双胍期间饮酒会增加乳酸酸中毒及低血糖风险，应严格限酒/戒酒。", "G-MED-03"),
    ("二甲双胍", "造影", "检查前注意事项：行含碘造影剂增强CT前应提前向医师说明正在服用二甲双胍，评估暂停与复查肾功能时机。", "G-MED-03"),
]


class MedicationInteractionCheckerTool(BaseHealthTool):
    name = "medication_interaction_checker"
    display_name = "患者用药禁忌与相互作用核查"
    skill_group = "用药安全"
    description = "读取患者当前在服药物清单，结合用户咨询中的新药、食物或症状核查药物相互作用、不良反应与用药禁忌。"
    timeout_sec = 3.0
    input_schema = {
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "咨询文本或待核查药名"},
        },
    }

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        query = params.get("query") or ctx.sanitized_query
        meds = list(ctx.db.scalars(select(Medication).where(Medication.patient_id == ctx.patient_id)).all())

        med_list = [
            {
                "drug_name": m.drug_name,
                "dosage": m.dosage,
                "frequency": m.frequency,
                "contraindications": m.contraindications,
                "common_side_effects": m.common_side_effects,
            }
            for m in meds
        ]

        warnings: list[dict[str, str]] = []
        citations: list[str] = []
        side_effect_matches: list[str] = []

        for m in meds:
            for d_kw, target_kw, warn_msg, cite in KNOWN_INTERACTION_RULES:
                if d_kw in m.drug_name and target_kw in query:
                    warnings.append({"drug": m.drug_name, "trigger": target_kw, "warning": warn_msg, "citation": cite})
                    if cite not in citations:
                        citations.append(cite)

            for se in m.common_side_effects or []:
                # Match symptom keywords like 头晕 / 水肿 / 恶心 / 腹胀
                for sym in ("头晕", "水肿", "潮红", "恶心", "腹胀", "乏力", "胃部不适"):
                    if sym in se and sym in query:
                        side_effect_matches.append(f"在服药物【{m.drug_name}】已知常见不良反应含“{se}”，与咨询症状存在关联可能")

        if any(k in query for k in ("停药", "不吃药", "减半", "自行换药")):
            warnings.append(
                {
                    "drug": "全部慢病长期用药",
                    "trigger": "自行停药/调量意图",
                    "warning": "严禁在未咨询主治医师的情况下自行停用或更改慢病处方剂量，以免引发血压/血糖反跳波动。",
                    "citation": "G-MED-05",
                }
            )
            if "G-MED-05" not in citations:
                citations.append("G-MED-05")

        summary = (
            f"核查在服药物 {len(meds)} 种"
            + (f"，检出 {len(warnings)} 项用药风险提示" if warnings else "，暂未检出直接药物禁忌冲突")
            + (f"，匹配 {len(side_effect_matches)} 条潜在不良反应线索" if side_effect_matches else "")
        )
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            status="success",
            summary=summary,
            data={
                "medications": med_list,
                "warnings": warnings,
                "side_effect_matches": side_effect_matches,
            },
            citations=citations,
        )
