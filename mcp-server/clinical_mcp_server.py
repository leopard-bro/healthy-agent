"""Standalone External Process Clinical FastMCP Server for openCHA-CN (P1-2).

Supports two official Model Context Protocol (MCP) transports:
  1. stdio (default): launched as a dedicated subprocess via `mcp.client.stdio.stdio_client`
  2. streamable-http: launched as an independent microservice container (Docker Compose port 8010)

Usage:
  python clinical_mcp_server.py --transport stdio
  python clinical_mcp_server.py --transport streamable-http --host 0.0.0.0 --port 8010
"""
from __future__ import annotations

import argparse
import math
import os
from typing import Any

from mcp.server.fastmcp import FastMCP


def create_clinical_mcp_server(host: str = "127.0.0.1", port: int = 8010) -> FastMCP:
    mcp = FastMCP(
        name="opencha-clinical-fastmcp-server",
        instructions=(
            "openCHA-CN 独立进程临床专科计算 FastMCP 服务：仅接收脱敏数值特征（零 PII），"
            "提供 10 年心血管代谢风险分层、CKD-EPI 2021 肾小球滤过率 (eGFR) 评估及高血压 DASH 钠钾膳食预算规划。"
        ),
        host=host,
        port=port,
        streamable_http_path="/mcp",
        json_response=True,
        stateless_http=True,
    )

    @mcp.tool()
    def bmi_cvd_risk_calculator(
        age: int = 55,
        systolic_bp: float = 135.0,
        has_diabetes: bool = False,
        avg_sleep_hours: float = 6.5,
    ) -> dict[str, Any]:
        """基于年龄、收缩压均值、糖尿病史及睡眠特征评估 10 年心血管综合代谢风险等级（Chinese-PAR 启发式模型）。"""
        score = 2.0
        factors: list[str] = []
        if age >= 55:
            score += 3.5
            factors.append(f"年龄因素({age}岁)")
        if systolic_bp >= 140:
            score += 5.2
            factors.append(f"收缩压偏高({systolic_bp:.1f}mmHg)")
        elif systolic_bp >= 130:
            score += 2.4
            factors.append(f"收缩压正常高值({systolic_bp:.1f}mmHg)")
        if has_diabetes:
            score += 4.8
            factors.append("合并2型糖尿病")
        if avg_sleep_hours < 6.0:
            score += 1.8
            factors.append(f"慢性睡眠不足({avg_sleep_hours:.1f}h)")

        risk_pct = round(min(38.0, score), 1)
        tier = "高危 (≥10%)" if risk_pct >= 10.0 else ("中危 (5%~9.9%)" if risk_pct >= 5.0 else "低危 (<5%)")
        summary_text = (
            f"FastMCP 独立进程专科评估：估算 10 年心血管综合风险约 {risk_pct}%（分层：{tier}），"
            f"主要驱动因子：{'、'.join(factors) or '无明显高危因子'} [G-DM-06]。"
        )
        return {
            "ten_year_cvd_risk_pct": risk_pct,
            "risk_tier": tier,
            "contributing_factors": factors,
            "citations": ["G-DM-06"],
            "summary": summary_text,
            "server_pid": os.getpid(),
            "server_name": "opencha-clinical-fastmcp-server",
        }

    @mcp.tool()
    def egfr_ckd_calculator(
        age: int = 55,
        gender: str = "男",
        serum_creatinine_umol_l: float = 82.0,
    ) -> dict[str, Any]:
        """基于 CKD-EPI 2021 无种族修正公式计算估算肾小球滤过率 (eGFR) 与慢性肾脏病分期，并给出二甲双胍/ARB 用药安全阈值。"""
        scr_mg_dl = max(0.3, float(serum_creatinine_umol_l) / 88.4)
        is_female = str(gender).strip() in ("女", "F", "female", "Female")
        kappa = 0.7 if is_female else 0.9
        alpha = -0.241 if is_female else -0.302
        sex_factor = 1.012 if is_female else 1.0

        ratio = scr_mg_dl / kappa
        egfr = 142.0 * (min(ratio, 1.0) ** alpha) * (max(ratio, 1.0) ** -1.200) * (0.9938 ** max(18, int(age))) * sex_factor
        egfr = round(egfr, 1)

        if egfr >= 90:
            stage, desc = "G1 (正常或高值)", "肾小球滤过功能正常"
            med_note = "二甲双胍及沙坦类降压药可按常规剂量使用，建议每年复查肾功能与尿微量白蛋白。"
        elif egfr >= 60:
            stage, desc = "G2 (轻度下降)", "轻度肾功能下降"
            med_note = "二甲双胍可常规使用；若合并糖尿病高血压建议每 6~12 个月复查血肌酐与血钾。"
        elif egfr >= 45:
            stage, desc = "G3a (轻中度下降)", "轻中度慢性肾脏病风险"
            med_note = "二甲双胍需谨慎评估并加强肾功能监测；避免联用布洛芬等 NSAIDs 肾毒性药物。"
        elif egfr >= 30:
            stage, desc = "G3b (中重度下降)", "中重度肾功能受损"
            med_note = "二甲双胍需减量（每日不超过 1000mg）且严禁新启动；沙坦类用药需密切监测血肌酐与高钾血症。"
        else:
            stage, desc = "G4-G5 (重度下降/肾衰)", "重度肾功能不全"
            med_note = "【红线警示】eGFR < 30 mL/min/1.73m² 禁用二甲双胍，请尽快至肾内科专科调整降糖与降压方案。"

        summary_text = (
            f"FastMCP 独立进程 CKD-EPI 2021 计算：血肌酐 {serum_creatinine_umol_l:.1f} μmol/L（{age}岁/{gender}），"
            f"eGFR = {egfr} mL/min/1.73m²，分期 {stage}（{desc}）。用药提示：{med_note} [G-DM-01][G-MED-03]。"
        )
        return {
            "egfr_ml_min_173m2": egfr,
            "serum_creatinine_umol_l": round(float(serum_creatinine_umol_l), 1),
            "ckd_stage": stage,
            "stage_description": desc,
            "medication_safety_guidance": med_note,
            "citations": ["G-DM-01", "G-MED-03"],
            "summary": summary_text,
            "server_pid": os.getpid(),
            "server_name": "opencha-clinical-fastmcp-server",
        }

    @mcp.tool()
    def dash_sodium_budget_planner(
        systolic_bp: float = 138.0,
        has_diabetes: bool = False,
        has_ckd: bool = False,
    ) -> dict[str, Any]:
        """根据近期收缩压均值及合并症制定中国版高血压 DASH 限盐与钾镁膳食每日预算方案。"""
        if systolic_bp >= 140 or has_ckd:
            salt_g = 4.5
            sodium_mg = 1800
            intensity = "强化限盐方案"
        else:
            salt_g = 5.0
            sodium_mg = 2000
            intensity = "标准限盐方案（《中国高血压防治指南》建议 <5g/日）"

        if has_ckd:
            potassium_note = "合并慢性肾病/肾功能不全者慎用低钠高钾盐，补钾前务必复查血钾。"
        else:
            potassium_note = "肾功能正常者可适量增加深绿叶蔬菜、香蕉、菌菇等富钾食物或合规低钠盐。"

        carb_note = "合并2型糖尿病建议全谷物替代 1/3~1/2 精制主食，优先低 GI 蔬菜蛋白搭配。" if has_diabetes else "主食粗细搭配，减少隐形钠调味品（酱油、榨菜、挂面）。"

        meal_tips = [
            f"每日烹调用盐上限 ≤ {salt_g}g（约折合钠 ≤ {sodium_mg}mg），使用 2g 限盐勺量化。",
            potassium_note,
            carb_note,
        ]
        summary_text = (
            f"FastMCP 独立进程 DASH 营养预算：{intensity}（每日食盐 ≤ {salt_g}g / 钠 ≤ {sodium_mg}mg），"
            f"{potassium_note} [G-HTN-04]。"
        )
        return {
            "plan_intensity": intensity,
            "daily_salt_limit_g": salt_g,
            "daily_sodium_limit_mg": sodium_mg,
            "potassium_guidance": potassium_note,
            "meal_plan_tips": meal_tips,
            "citations": ["G-HTN-04"],
            "summary": summary_text,
            "server_pid": os.getpid(),
            "server_name": "opencha-clinical-fastmcp-server",
        }

    return mcp


def main() -> None:
    parser = argparse.ArgumentParser(description="openCHA-CN Standalone Clinical FastMCP Server")
    parser.add_argument(
        "--transport",
        choices=["stdio", "streamable-http"],
        default="stdio",
        help="MCP transport protocol (default: stdio)",
    )
    parser.add_argument("--host", default="0.0.0.0", help="Bind host for streamable-http transport")
    parser.add_argument("--port", type=int, default=8010, help="Bind port for streamable-http transport")
    args = parser.parse_args()

    server = create_clinical_mcp_server(host=args.host, port=args.port)
    server.run(transport=args.transport)


if __name__ == "__main__":
    main()
