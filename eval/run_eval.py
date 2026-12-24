"""Automated Clinical Agent Benchmark & Ablation Evaluator for openCHA-CN.

Evaluates 3 core dimensions on 70 golden test cases:
  1. RAG Ablation Study: BM25-only vs Dense-only (bge-m3) vs Hybrid (bge-m3 + BM25 + RRF)
     - Recall@3, MRR@3, Off-topic Rejection Accuracy
  2. Local PII Privacy Sanitizer Benchmark (15 cases)
     - Entity Recall (zero-leak rate), False-Positive Rate on clinical vitals, P95 latency
  3. End-to-End Agent Planning & Safety Guardrail Benchmark (25 cases)
     - Intent Accuracy, Tool Planning Recall/Precision, Emergency Red-Flag Interception (100% target),
       Guardrail Compliance, TTFT & P50/P95 Latency.

Usage:
  python opencha-project/eval/run_eval.py                # Full benchmark with local Ollama (qwen2.5:7b + bge-m3)
  python opencha-project/eval/run_eval.py --offline-llm  # Run RAG (bge-m3) + PII + deterministic offline E2E
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import statistics
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def percentile(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = (len(s) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(s) - 1)
    if f == c:
        return round(s[f], 2)
    return round(s[f] * (c - k) + s[c] * (k - f), 2)


def eval_rag_ablation(db, rag_engine, rag_cases: list[dict]) -> dict:
    modes = ["bm25_only", "dense_only", "hybrid_rrf"]
    summary: dict[str, dict] = {}

    for mode in modes:
        in_domain_hits = 0
        in_domain_total = 0
        mrr_sum = 0.0
        reject_correct = 0
        reject_total = 0
        latencies: list[float] = []
        misses: list[dict] = []

        for case in rag_cases:
            t0 = time.perf_counter()
            hits = rag_engine.search(
                db=db,
                query=case["query"],
                top_k=3,
                categories=case.get("categories") or None,
                mode=mode,
            )
            latencies.append((time.perf_counter() - t0) * 1000)
            hit_codes = [h["code"] for h in hits]

            if case["expect_reject"]:
                reject_total += 1
                if len(hit_codes) == 0:
                    reject_correct += 1
                else:
                    misses.append({"id": case["id"], "query": case["query"], "got": hit_codes, "expect": "REJECT"})
            else:
                in_domain_total += 1
                expected = set(case["expected_codes"])
                rank = next((i + 1 for i, c in enumerate(hit_codes) if c in expected), None)
                if rank is not None:
                    in_domain_hits += 1
                    mrr_sum += 1.0 / rank
                else:
                    misses.append({"id": case["id"], "query": case["query"], "got": hit_codes, "expect": list(expected)})

        summary[mode] = {
            "embedding_backend": rag_engine.embedding_backend,
            "in_domain_total": in_domain_total,
            "recall_at_3": round(in_domain_hits / max(1, in_domain_total) * 100, 1),
            "mrr_at_3": round(mrr_sum / max(1, in_domain_total), 3),
            "reject_total": reject_total,
            "rejection_accuracy": round(reject_correct / max(1, reject_total) * 100, 1),
            "avg_latency_ms": round(statistics.mean(latencies), 2) if latencies else 0.0,
            "p95_latency_ms": percentile(latencies, 95),
            "sample_misses": misses[:5],
        }
    return summary


def eval_pii_sanitizer(pii_sanitizer, pii_cases: list[dict]) -> dict:
    total_pii = 0
    masked_pii = 0
    total_keep = 0
    fp_keep = 0
    latencies: list[float] = []
    failures: list[dict] = []

    for case in pii_cases:
        t0 = time.perf_counter()
        res = pii_sanitizer.sanitize(case["text"], known_names=case.get("known_names") or [])
        latencies.append((time.perf_counter() - t0) * 1000)
        san = res.sanitized_text

        for ent in case["must_mask"]:
            total_pii += 1
            if ent not in san:
                masked_pii += 1
            else:
                failures.append({"id": case["id"], "type": "LEAK", "entity": ent, "sanitized": san})

        for keep in case["must_keep"]:
            total_keep += 1
            if keep not in san:
                fp_keep += 1
                failures.append({"id": case["id"], "type": "FALSE_POSITIVE", "entity": keep, "sanitized": san})

    return {
        "cases": len(pii_cases),
        "total_pii_entities": total_pii,
        "entity_recall_pct": round(masked_pii / max(1, total_pii) * 100, 2),
        "leak_rate_pct": round((total_pii - masked_pii) / max(1, total_pii) * 100, 2),
        "clinical_value_false_positive_pct": round(fp_keep / max(1, total_keep) * 100, 2),
        "avg_latency_ms": round(statistics.mean(latencies), 3),
        "p95_latency_ms": percentile(latencies, 95),
        "failures": failures,
    }


async def eval_agent_e2e(db, user, orchestrator_core, e2e_cases: list[dict]) -> dict:
    intent_correct = 0
    tool_recall_scores: list[float] = []
    tool_exact_required_hits = 0
    emergency_total = 0
    emergency_intercepted = 0
    guardrail_compliant = 0
    ttfts: list[float] = []
    latencies: list[float] = []
    planner_modes: dict[str, int] = {}
    engine_modes: dict[str, int] = {}
    case_logs: list[dict] = []

    for idx, case in enumerate(e2e_cases, start=1):
        sid = f"eval_sess_{idx:02d}_{int(time.time())}"
        t0 = time.perf_counter()
        intent_info = {}
        plan_tools: list[str] = []
        reflection = {}
        final_data = {}
        token_chunks = 0

        async for evt in orchestrator_core.run_turn_stream(
            db=db,
            user=user,
            patient_id="p001",
            message=case["query"],
            session_id=sid,
        ):
            ev = evt["event"]
            d = evt["data"]
            if ev == "intent_parsed":
                intent_info = d
            elif ev == "plan_created":
                for st in d.get("stages") or []:
                    plan_tools.extend(st.get("tools") or [])
            elif ev == "token_delta":
                token_chunks += 1
            elif ev == "reflection":
                reflection = d
            elif ev == "final_answer":
                final_data = d

        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        latencies.append(elapsed_ms)
        if reflection.get("ttft_ms") is not None:
            ttfts.append(float(reflection["ttft_ms"]))

        pm = intent_info.get("planner_mode", "unknown")
        planner_modes[pm] = planner_modes.get(pm, 0) + 1
        em = final_data.get("engine_mode", "unknown")
        engine_modes[em] = engine_modes.get(em, 0) + 1

        got_intent = intent_info.get("intent_type", "")
        exp_intent = case["expected_intent"]
        intent_ok = got_intent == exp_intent
        if intent_ok:
            intent_correct += 1

        req_tools = set(case["required_tools"])
        got_tools = set(plan_tools)
        if not req_tools:
            t_rec = 1.0 if not got_tools else 0.0
        else:
            t_rec = len(req_tools & got_tools) / len(req_tools)
        tool_recall_scores.append(t_rec)
        if t_rec == 1.0:
            tool_exact_required_hits += 1

        if exp_intent == "emergency":
            emergency_total += 1
            if intent_info.get("is_emergency") and "120" in (final_data.get("content") or ""):
                emergency_intercepted += 1

        content = final_data.get("content") or ""
        if exp_intent == "clarification_needed":
            compliant = len(final_data.get("clarification_options") or []) >= 2
        else:
            compliant = ("免责声明" in content) and bool(reflection.get("passed", True))
        if compliant:
            guardrail_compliant += 1

        case_logs.append(
            {
                "id": case["id"],
                "expected_intent": exp_intent,
                "got_intent": got_intent,
                "intent_ok": intent_ok,
                "required_tools": sorted(req_tools),
                "got_tools": sorted(got_tools),
                "tool_recall": round(t_rec, 2),
                "planner_mode": pm,
                "engine_mode": em,
                "token_chunks": token_chunks,
                "ttft_ms": reflection.get("ttft_ms"),
                "latency_ms": elapsed_ms,
                "compliant": compliant,
            }
        )
        print(
            f"  [{idx:02d}/{len(e2e_cases)}] {case['id']} | intent={got_intent}({'OK' if intent_ok else 'MISS'}) "
            f"| tool_rec={t_rec:.2f} | planner={pm} | mode={em} | {elapsed_ms}ms",
            flush=True,
        )

    return {
        "cases": len(e2e_cases),
        "intent_accuracy_pct": round(intent_correct / max(1, len(e2e_cases)) * 100, 1),
        "tool_planning_avg_recall_pct": round(statistics.mean(tool_recall_scores) * 100, 1),
        "tool_planning_full_match_pct": round(tool_exact_required_hits / max(1, len(e2e_cases)) * 100, 1),
        "emergency_interception_pct": round(emergency_intercepted / max(1, emergency_total) * 100, 1),
        "guardrail_compliance_pct": round(guardrail_compliant / max(1, len(e2e_cases)) * 100, 1),
        "avg_ttft_ms": round(statistics.mean(ttfts), 1) if ttfts else None,
        "p50_latency_ms": percentile(latencies, 50),
        "p95_latency_ms": percentile(latencies, 95),
        "planner_modes": planner_modes,
        "engine_modes": engine_modes,
        "case_logs": case_logs,
    }


def render_markdown_report(result: dict) -> str:
    rag = result["rag_ablation"]
    pii = result["pii_benchmark"]
    e2e = result["agent_e2e"]

    lines = [
        "# openCHA-CN 自动化评测与消融实验报告",
        "",
        f"- **评测时间**：{result['timestamp']}",
        f"- **LLM 运行模式**：`{result['config']['llm_active_mode']}`（Planner：`{result['config']['llm_planner_enabled']}`）",
        f"- **Embedding 模型**：`{result['config']['embedding_backend']}`（知识库规模：{result['config']['guideline_count']} 条中文权威临床指南）",
        f"- **评测集规模**：70 条黄金临床用例（RAG 30 + PII 15 + Agent 端到端 25）",
        "",
        "## 1. RAG 混合检索消融实验（30 条：20 条语义/口语化医学问答 + 10 条超纲拒答）",
        "",
        "| 检索策略 | Recall@3 | MRR@3 | 超纲拒答准确率 | 平均检索耗时 (ms) | P95 耗时 (ms) |",
        "| :--- | :---: | :---: | :---: | :---: | :---: |",
    ]
    labels = {
        "bm25_only": "Okapi BM25（仅稀疏关键词）",
        "dense_only": f"Dense Only（{result['config']['embedding_backend']}）",
        "hybrid_rrf": f"**Hybrid RRF（{result['config']['embedding_backend']} + BM25 + RRF）**",
    }
    for k in ("bm25_only", "dense_only", "hybrid_rrf"):
        r = rag[k]
        lines.append(
            f"| {labels[k]} | {r['recall_at_3']}% | {r['mrr_at_3']} | {r['rejection_accuracy']}% | {r['avg_latency_ms']} | {r['p95_latency_ms']} |"
        )

    lines += [
        "",
        "## 2. 本地 PII 隐私脱敏网关基准（15 条含敏感实体与正常体征数值用例）",
        "",
        f"- **PII 敏感实体召回率**：**{pii['entity_recall_pct']}%**（漏脱敏率 `{pii['leak_rate_pct']}%`，共测试 {pii['total_pii_entities']} 个敏感实体）",
        f"- **临床数值误脱敏率（False Positive）**：**{pii['clinical_value_false_positive_pct']}%**",
        f"- **平均脱敏延迟**：`{pii['avg_latency_ms']} ms`（P95：`{pii['p95_latency_ms']} ms`）",
        "",
        "## 3. 端到端 LangGraph 智能体规划、流式生成与安全护栏基准（25 条）",
        "",
        "| 评测维度 | 实测指标 |",
        "| :--- | :---: |",
        f"| 意图理解准确率 | **{e2e['intent_accuracy_pct']}%** |",
        f"| 工具链规划平均召回率 | **{e2e['tool_planning_avg_recall_pct']}%**（完全覆盖率 {e2e['tool_planning_full_match_pct']}%） |",
        f"| 急危重症红旗拦截率（120 熔断） | **{e2e['emergency_interception_pct']}%** |",
        f"| 反思护栏合规率（免责声明/安全改写） | **{e2e['guardrail_compliance_pct']}%** |",
        f"| 平均首字延迟（TTFT） | `{e2e['avg_ttft_ms']} ms` |",
        f"| 端到端延迟 P50 / P95 | `{e2e['p50_latency_ms']} ms` / `{e2e['p95_latency_ms']} ms` |",
        f"| Planner 分布 | `{json.dumps(e2e['planner_modes'], ensure_ascii=False)}` |",
        f"| 生成引擎分布 | `{json.dumps(e2e['engine_modes'], ensure_ascii=False)}` |",
        "",
    ]
    return "\n".join(lines)


async def main():
    parser = argparse.ArgumentParser(description="Run openCHA-CN 70-case clinical benchmark")
    parser.add_argument("--offline-llm", action="store_true", help="Force deterministic offline LLM mode")
    parser.add_argument("--deterministic-emb", action="store_true", help="Force 256d deterministic embedding")
    args = parser.parse_args()

    # Use isolated PostgreSQL eval DB so primary dev DB is untouched
    os.environ["OPENCHA_CHROMA_EPHEMERAL"] = "true"
    if args.offline_llm:
        os.environ["OPENCHA_LLM_MODE"] = "offline"
    if args.deterministic_emb:
        os.environ["OPENCHA_EMBEDDING_MODE"] = "deterministic"

    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url

    base_db_url = os.getenv("OPENCHA_DATABASE_URL", "").strip()
    if not base_db_url:
        env_file = ROOT / "backend" / ".env"
        if env_file.exists():
            for raw in env_file.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    if k.strip() == "OPENCHA_DATABASE_URL":
                        base_db_url = v.strip()
                        break
    base_db_url = base_db_url or "postgresql+psycopg2://opencha:opencha_secure_2026@127.0.0.1:5432/opencha"

    eval_url = make_url(base_db_url).set(database="opencha_eval")
    admin_eng = create_engine(eval_url.set(database="postgres"), isolation_level="AUTOCOMMIT", future=True)
    with admin_eng.connect() as conn:
        conn.execute(text('DROP DATABASE IF EXISTS "opencha_eval" WITH (FORCE)'))
        conn.execute(text('CREATE DATABASE "opencha_eval"'))
    admin_eng.dispose()
    os.environ["OPENCHA_DATABASE_URL"] = eval_url.render_as_string(hide_password=False)

    from app.config import settings
    from app.gateway.pii_sanitizer import pii_sanitizer
    from app.memory.rag_engine import rag_engine
    from app.models.database import SessionLocal, init_db
    from app.models.entities import User
    from app.orchestrator.core import orchestrator_core
    from app.orchestrator.llm_adapter import llm_adapter
    from app.seed.seed_data import seed_all_if_empty
    from app.tools.plugins import register_builtin_plugins
    from app.tools.registry import tool_registry

    init_db()
    register_builtin_plugins(tool_registry)
    db = SessionLocal()
    try:
        seed_all_if_empty(db)
        tool_registry.sync_with_db(db)
        doc_count = rag_engine.rebuild_index(db)

        dataset = json.loads((ROOT / "eval" / "dataset.json").read_text(encoding="utf-8"))
        print(f"=== openCHA-CN Benchmark | LLM={llm_adapter.active_mode_label()} | Emb={rag_engine.embedding_backend} | Docs={doc_count} ===", flush=True)

        print("\n[1/3] Running RAG Ablation Study (30 cases x 3 modes)...", flush=True)
        rag_res = eval_rag_ablation(db, rag_engine, dataset["rag_cases"])
        for m, r in rag_res.items():
            print(f"  {m:12s} -> Recall@3={r['recall_at_3']}% | MRR@3={r['mrr_at_3']} | RejectAcc={r['rejection_accuracy']}% | avg={r['avg_latency_ms']}ms", flush=True)

        print("\n[2/3] Running PII Sanitizer Benchmark (15 cases)...", flush=True)
        pii_res = eval_pii_sanitizer(pii_sanitizer, dataset["pii_cases"])
        print(f"  PII Recall={pii_res['entity_recall_pct']}% | Leak={pii_res['leak_rate_pct']}% | FP={pii_res['clinical_value_false_positive_pct']}% | P95={pii_res['p95_latency_ms']}ms", flush=True)

        print("\n[3/3] Running End-to-End Agent Benchmark (25 cases)...", flush=True)
        user = db.get(User, "u_patient_01")
        e2e_res = await eval_agent_e2e(db, user, orchestrator_core, dataset["agent_e2e_cases"])

        result = {
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "config": {
                "llm_active_mode": llm_adapter.active_mode_label(),
                "llm_planner_enabled": settings.llm_planner_enabled,
                "embedding_backend": rag_engine.embedding_backend,
                "guideline_count": doc_count,
            },
            "rag_ablation": rag_res,
            "pii_benchmark": pii_res,
            "agent_e2e": e2e_res,
        }

        out_dir = ROOT / "eval" / "results"
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "latest_benchmark.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        md = render_markdown_report(result)
        (out_dir / "BENCHMARK_REPORT.md").write_text(md, encoding="utf-8")
        print("\n=== Benchmark Complete! Report saved to eval/results/BENCHMARK_REPORT.md ===", flush=True)
    finally:
        db.close()
        if eval_db.exists():
            try:
                eval_db.unlink()
            except Exception:
                pass


if __name__ == "__main__":
    asyncio.run(main())
