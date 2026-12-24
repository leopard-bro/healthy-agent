"""Automated architectural & functional verification suite covering UC_01~UC_08 and QA_01~QA_12."""
from __future__ import annotations

import asyncio

import pytest
from fastapi.testclient import TestClient

from app.gateway.pii_sanitizer import pii_sanitizer
from app.main import app
from app.orchestrator.core import ReflectionGuardrail
from app.tools.base import BaseHealthTool, ToolContext, ToolResult
from app.tools.registry import ToolRegistry
from app.tools.sandbox import ExecutionSandbox


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, username: str, password: str) -> str:
    r = client.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    # Isolate Bearer-header test cases from shared TestClient cookie jar
    client.cookies.clear()
    return r.json()["access_token"]


def test_health_probe_and_microkernel_plugins(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["orchestrator"] == "langgraph_stategraph"
    assert "chromadb" in body["middleware"]["vector_store"]
    assert body["middleware"]["vector_docs"] >= 25
    assert body["middleware"]["mcp_enabled"] is True
    expected = {
        "ehr_vitals_query",
        "vitals_trend_analyzer",
        "clinical_guideline_rag",
        "medication_interaction_checker",
        "health_report_generator",
        "bmi_cvd_risk_calculator",
    }
    assert expected.issubset(set(body["registered_tools"]))


def test_mcp_jsonrpc_protocol_and_live_invocation(client: TestClient):
    # 1. Verify standard MCP JSON-RPC 2.0 handshake & tools/list on built-in MCP server
    r_init = client.post("/api/mcp/demo", json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert r_init.status_code == 200
    assert r_init.json()["result"]["serverInfo"]["name"] == "opencha-clinical-mcp-server"

    r_list = client.post("/api/mcp/demo", json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}})
    assert r_list.status_code == 200
    assert any(t["name"] == "bmi_cvd_risk_calculator" for t in r_list.json()["result"]["tools"])

    # 2. Admin hot-discovers MCP tools & registers a remote webhook tool
    a_tok = _login(client, "admin", "admin123")
    headers = {"Authorization": f"Bearer {a_tok}"}
    r_disc = client.post(
        "/api/tools/register-mcp",
        json={"mcp_server_url": "/api/mcp/demo", "inprocess_demo": True},
        headers=headers,
    )
    assert r_disc.status_code == 200
    assert "bmi_cvd_risk_calculator" in r_disc.json()["discovered_tools"]

    # 3. Live LangGraph turn triggers MCP tool + records mcp_jsonrpc protocol in Execution Trace
    r_chat = client.post(
        "/api/chat/turn",
        json={"patient_id": "p002", "message": "请调用 MCP 专科工具评估我未来10年的心血管综合风险"},
        headers=headers,
    )
    assert r_chat.status_code == 200
    trace_id = r_chat.json()["final"]["trace_id"]
    tr = client.get(f"/api/traces/{trace_id}", headers=headers).json()
    mcp_calls = [tc for tc in tr["tool_calls"] if tc["tool_name"] == "bmi_cvd_risk_calculator"]
    assert len(mcp_calls) == 1
    assert mcp_calls[0]["protocol"] == "mcp_jsonrpc"
    assert mcp_calls[0]["status"] == "success"

    # 4. Verify LangChain StructuredTool bridge export works
    from app.tools.registry import tool_registry
    lc_tools = tool_registry.export_langchain_tools(
        db=type("D", (), {"get": lambda *_a: None})(),  # type: ignore[arg-type]
        ctx=ToolContext(db=None, patient_id="p001", session_id="s1", sanitized_query="test"),  # type: ignore[arg-type]
    )
    assert len(lc_tools) >= 6


def test_uc01_jwt_auth_and_rbac_data_isolation(client: TestClient):
    # Unauthenticated blocked
    assert client.get("/api/patients").status_code == 401

    p_tok = _login(client, "patient_zhang", "123456")
    d_tok = _login(client, "doctor_lin", "123456")
    a_tok = _login(client, "admin", "admin123")

    # Patient sees only self (p001) and is blocked from p002 & admin tool toggle
    r_list = client.get("/api/patients", headers={"Authorization": f"Bearer {p_tok}"})
    assert r_list.status_code == 200
    assert [p["id"] for p in r_list.json()] == ["p001"]

    assert client.get("/api/patients/p002/vitals", headers={"Authorization": f"Bearer {p_tok}"}).status_code == 403
    assert client.patch("/api/tools/ehr_vitals_query", json={"enabled": False}, headers={"Authorization": f"Bearer {p_tok}"}).status_code == 403

    # Clinician sees all 3 patients but cannot mutate plugins
    r_doc = client.get("/api/patients", headers={"Authorization": f"Bearer {d_tok}"})
    assert r_doc.status_code == 200
    assert len(r_doc.json()) == 3
    assert client.patch("/api/tools/ehr_vitals_query", json={"enabled": False}, headers={"Authorization": f"Bearer {d_tok}"}).status_code == 403

    # Admin can inspect and toggle
    r_tools = client.get("/api/tools", headers={"Authorization": f"Bearer {a_tok}"})
    assert r_tools.status_code == 200
    assert len(r_tools.json()) >= 5


def test_uc08_pii_sanitizer_accuracy_and_safe_restore():
    sample = "我叫张建国，身份证420106197005142318，手机13871238821，医保卡YB2026001928，邮箱zhang@example.com，住湖北省武汉市洪山区鲁磨路388号院。"
    res = pii_sanitizer.sanitize(sample, known_names=["张建国"])
    assert not res.fail_closed_triggered
    assert res.masked_count >= 5
    assert res.latency_ms <= 50
    for secret in ("张建国", "420106197005142318", "13871238821", "YB2026001928", "zhang@example.com"):
        assert secret not in res.sanitized_text

    # Safe salutation restore should restore name ONLY, never phone/ID
    restored = pii_sanitizer.restore_safe_salutation(
        "您好 [PATIENT_NAME_1]，您的联系方式 [PHONE_1] 与证件 [ID_CARD_1] 已受保护。",
        res.mapping,
    )
    assert "张建国" in restored
    assert "13871238821" not in restored
    assert "420106197005142318" not in restored


def test_uc02_proactive_clarification_and_emergency_short_circuit(client: TestClient):
    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    # 1. Vague input -> GB/Z 242 6.2.2 clarification branch
    r1 = client.post("/api/chat/turn", json={"patient_id": "p001", "message": "我最近不太舒服"}, headers=headers)
    assert r1.status_code == 200
    final1 = r1.json()["final"]
    assert len(final1["clarification_options"]) >= 3
    assert final1["engine_mode"] == "clarifier_direct"

    # 2. Emergency red-flag input -> instant short-circuit
    r2 = client.post("/api/chat/turn", json={"patient_id": "p001", "message": "我突发剧烈胸痛并伴随呼吸困难"}, headers=headers)
    assert r2.status_code == 200
    final2 = r2.json()["final"]
    assert "120" in final2["content"]
    assert "急危重症" in final2["content"]


def test_uc02_uc03_uc04_uc05_parallel_dag_and_trace_retrieval(client: TestClient):
    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    r = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": "我是张建国，电话13871238821，帮我结合近14天血压和睡眠分析最近早晨头晕的原因",
        },
        headers=headers,
    )
    assert r.status_code == 200
    data = r.json()
    final = data["final"]
    trace_id = final["trace_id"]
    assert "免责声明" in final["content"]
    assert len(final["citations"]) >= 1

    # Retrieve explainability trace (UC_05)
    tr = client.get(f"/api/traces/{trace_id}", headers=headers)
    assert tr.status_code == 200
    trace = tr.json()
    assert trace["pii_summary"]["masked_count"] >= 2
    assert "13871238821" not in trace["sanitized_query"]
    assert trace["plan_dag"][0]["parallel"] is True
    called_tools = {tc["tool_name"] for tc in trace["tool_calls"]}
    assert {"ehr_vitals_query", "vitals_trend_analyzer", "clinical_guideline_rag"}.issubset(called_tools)


def test_uc04_medication_interaction_and_reflection_guardrail(client: TestClient):
    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    r = client.post(
        "/api/chat/turn",
        json={"patient_id": "p001", "message": "我今天牙疼，可以吃一颗布洛芬止痛吗？还能喝西柚汁吗？"},
        headers=headers,
    )
    assert r.status_code == 200
    content = r.json()["final"]["content"]
    assert "布洛芬" in content
    assert "西柚" in content
    assert "G-MED-02" in r.json()["final"]["citations"] or "G-MED-01" in r.json()["final"]["citations"]

    # Direct guardrail rewrite test (QA_02)
    guard = ReflectionGuardrail()
    refined, meta = guard.inspect_and_refine(
        "你已经确诊为2级高血压，建议立刻停服降压药。",
        citations=["G-HTN-01"],
        engine_mode="test",
        fallback_reason=None,
    )
    assert meta["guardrail_rewrites"] == 2
    assert "非临床确诊" in refined
    assert "请勿擅自停药" in refined
    assert "免责声明" in refined


def test_uc06_health_report_generation_and_archive(client: TestClient):
    tok = _login(client, "doctor_lin", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    r = client.post("/api/reports/generate", json={"patient_id": "p002", "period_days": 30}, headers=headers)
    assert r.status_code == 200
    rpt = r.json()
    assert rpt["patient_id"] == "p002"
    assert rpt["health_score"] >= 40
    assert "个性化居家健康评估报告" in rpt["markdown_content"]
    assert rpt["trace_id"] is not None

    r_list = client.get("/api/reports?patient_id=p002", headers=headers)
    assert r_list.status_code == 200
    assert len(r_list.json()) >= 1


def test_uc07_dynamic_tool_toggle_and_sandbox_retry_degradation(client: TestClient):
    a_tok = _login(client, "admin", "admin123")
    headers = {"Authorization": f"Bearer {a_tok}"}

    # Disable medication checker dynamically
    r_off = client.patch("/api/tools/medication_interaction_checker", json={"enabled": False}, headers=headers)
    assert r_off.status_code == 200 and r_off.json()["enabled"] is False

    # Chat still completes smoothly without disabled tool
    r_chat = client.post(
        "/api/chat/turn",
        json={"patient_id": "p001", "message": "分析我近7天血压趋势"},
        headers=headers,
    )
    assert r_chat.status_code == 200

    # Re-enable
    r_on = client.patch("/api/tools/medication_interaction_checker", json={"enabled": True}, headers=headers)
    assert r_on.status_code == 200 and r_on.json()["enabled"] is True

    # Test microkernel custom plugin extension (QA_05) + retry degradation (QA_01)
    class FlakyTool(BaseHealthTool):
        name = "flaky_demo_tool"
        display_name = "模拟异常外部插件"
        skill_group = "测试组"
        description = "模拟网络抖动并验证退避重试降级"
        timeout_sec = 0.2
        input_schema = {"type": "object", "properties": {}}

        async def execute(self, params, ctx):
            raise RuntimeError("Upstream 503 Unavailable")

    reg = ToolRegistry()
    reg.register(FlakyTool())

    class _DummyDB:
        def get(self, *_args, **_kwargs):
            return None

    sb = ExecutionSandbox(reg, max_retries=2)
    res = asyncio.run(
        sb.execute_one(
            "flaky_demo_tool",
            {},
            ToolContext(db=_DummyDB(), patient_id="p001", session_id="s1", sanitized_query="test"),
        )
    )
    assert res.status == "degraded"
    assert res.retries == 2


# ==================== P1 Engineering Upgrades Verification Suite ====================


def test_p1_pii_contextual_ner_and_clinical_whitelist():
    """Verify Layer-2 Chinese contextual NER masks unstructured PII while Clinical Whitelist enforces 0% FP."""
    raw = (
        "我叫张建国，我老伴王淑兰每天帮我量血压，主治医生李明远在武汉同济医院心内科，"
        "联系人赵大伟，住院号ZY20260089，座机027-87654321，高明医生说下周去湖北省人民医院内分泌科复查。"
    )
    res = pii_sanitizer.sanitize(raw, known_names=["张建国"])
    assert not res.fail_closed_triggered
    for secret in (
        "张建国",
        "王淑兰",
        "李明远",
        "武汉同济医院心内科",
        "赵大伟",
        "ZY20260089",
        "027-87654321",
        "高明",
        "湖北省人民医院内分泌科",
    ):
        assert secret not in res.sanitized_text, f"Failed to mask: {secret}"
    assert {"PATIENT_NAME", "RELATIVE_NAME", "DOCTOR_NAME", "HOSPITAL_ORG", "MEDICAL_CARD", "PHONE"}.issubset(
        set(res.entities)
    )

    # Safe salutation restore must restore PATIENT_NAME only, never relative/doctor/hospital
    restored = pii_sanitizer.restore_safe_salutation(
        "您好 [PATIENT_NAME_1]，家属 [RELATIVE_NAME_1]、医生 [DOCTOR_NAME_1] 及 [HOSPITAL_ORG_1] 均已受保护。",
        res.mapping,
    )
    assert "张建国" in restored
    for leak in ("王淑兰", "李明远", "武汉同济医院"):
        assert leak not in restored

    # Clinical Whitelist Anti-False-Positive Guard (e.g., surname '高' inside '高血压/高血脂/高尿酸')
    clean_clinical = (
        "我老伴高血压十年，高血脂高尿酸，每天吃二甲双胍和氨氯地平，"
        "今天测血压148/92mmHg，空腹血糖6.8mmol/L，肌酐96umol/L，请问三甲医院挂什么科？"
    )
    res_fp = pii_sanitizer.sanitize(clean_clinical, known_names=[])
    assert res_fp.masked_count == 0, f"Unexpected false positives: {res_fp.mapping}"
    assert res_fp.sanitized_text == clean_clinical


def test_p1_langgraph_checkpointer_hitl_clarify_resume_after_restart(client: TestClient):
    """Verify real LangGraph interrupt() suspends to SQLAlchemy DB, survives full RAM wipe, and resumes cleanly."""
    from app.orchestrator.core import orchestrator_core

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    # 1. Trigger clarification interrupt()
    r1 = client.post("/api/chat/turn", json={"patient_id": "p001", "message": "我最近不太舒服"}, headers=headers)
    assert r1.status_code == 200
    final1 = r1.json()["final"]
    sid = final1["session_id"]
    assert final1["interrupted"] is True
    assert final1["interrupt_type"] == "clarification"
    assert len(final1["clarification_options"]) >= 3

    # 2. Inspect checkpoint status BEFORE restart simulation
    ck1 = client.get(f"/api/chat/sessions/{sid}/checkpoint", headers=headers).json()
    assert ck1["is_interrupted"] is True
    assert "clarify_hitl" in ck1["next_nodes"]

    # 3. Simulate full backend crash & restart by wiping in-memory checkpointer cache
    orchestrator_core.checkpointer.clear_memory_cache_for_test()

    # 4. Verify checkpoint hydrates cleanly from SQLAlchemy persistence layer
    ck2 = client.get(f"/api/chat/sessions/{sid}/checkpoint", headers=headers).json()
    assert ck2["is_interrupted"] is True
    assert "clarify_hitl" in ck2["next_nodes"]

    # 5. Resume via explicit HITL endpoint -> Command(resume=...)
    r2 = client.post(
        "/api/chat/resume",
        json={
            "patient_id": "p001",
            "session_id": sid,
            "resume_value": "结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
        },
        headers=headers,
    )
    assert r2.status_code == 200
    final2 = r2.json()["final"]
    assert final2["interrupted"] is False
    assert "免责声明" in final2["content"]
    assert len(final2["citations"]) >= 1

    tr = client.get(f"/api/traces/{final2['trace_id']}", headers=headers).json()
    assert tr["reflection"].get("hitl_resumed_from") == "clarification"
    called = {tc["tool_name"] for tc in tr["tool_calls"]}
    assert {"ehr_vitals_query", "vitals_trend_analyzer", "clinical_guideline_rag"}.issubset(called)

    # 6. Thread is no longer interrupted after completion
    ck3 = client.get(f"/api/chat/sessions/{sid}/checkpoint", headers=headers).json()
    assert ck3["is_interrupted"] is False


def test_p1_langgraph_hitl_high_risk_med_confirm_and_abort(client: TestClient):
    """Verify mid-graph high-risk medication HITL interrupt() supports both confirm-resume and safety-abort paths."""
    from app.orchestrator.core import orchestrator_core

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    # Path A: Pause mid-graph after Stage 1 medication checker -> survive restart -> confirm & proceed
    r1 = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": "我今天牙疼可以吃一颗布洛芬止痛吗？还能喝西柚汁吗？",
            "hitl_confirm_high_risk": True,
        },
        headers=headers,
    )
    assert r1.status_code == 200
    f1 = r1.json()["final"]
    sid_a = f1["session_id"]
    assert f1["interrupted"] is True
    assert f1["interrupt_type"] == "high_risk_med_confirm"
    assert "高危用药" in f1["content"]

    orchestrator_core.checkpointer.clear_memory_cache_for_test()
    r2 = client.post(
        "/api/chat/resume",
        json={
            "patient_id": "p001",
            "session_id": sid_a,
            "resume_value": "我已知晓上述用药风险，继续生成完整循证建议",
        },
        headers=headers,
    )
    assert r2.status_code == 200
    f2 = r2.json()["final"]
    assert f2["interrupted"] is False
    assert "布洛芬" in f2["content"]
    tr_a = client.get(f"/api/traces/{f2['trace_id']}", headers=headers).json()
    assert tr_a["reflection"].get("hitl_resumed_from") == "high_risk_med_confirm"

    # Path B: Pause mid-graph -> user chooses safety abort
    r3 = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": "我吃降压药期间能吃布洛芬吗？",
            "hitl_confirm_high_risk": True,
        },
        headers=headers,
    )
    assert r3.status_code == 200
    sid_b = r3.json()["final"]["session_id"]
    assert r3.json()["final"]["interrupted"] is True

    r4 = client.post(
        "/api/chat/resume",
        json={
            "patient_id": "p001",
            "session_id": sid_b,
            "resume_value": "终止本次用药咨询，仅查看安全就医提醒",
        },
        headers=headers,
    )
    assert r4.status_code == 200
    f4 = r4.json()["final"]
    assert f4["engine_mode"] == "hitl_safety_abort"
    assert "终止" in f4["content"]


def test_p1_standalone_fastmcp_stdio_cross_process(client: TestClient):
    """Verify genuine cross-process FastMCP server discovery & execution via official mcp.client.stdio."""
    import os

    a_tok = _login(client, "admin", "admin123")
    headers = {"Authorization": f"Bearer {a_tok}"}

    # 1. Discover all 3 tools from external process mcp-server/clinical_mcp_server.py via Stdio transport
    r_disc = client.post(
        "/api/tools/register-mcp",
        json={"mcp_server_url": "stdio://clinical_mcp_server.py", "transport": "stdio"},
        headers=headers,
    )
    assert r_disc.status_code == 200, r_disc.text
    body = r_disc.json()
    assert body["transport"] == "stdio"
    assert {"bmi_cvd_risk_calculator", "egfr_ckd_calculator", "dash_sodium_budget_planner"}.issubset(
        set(body["discovered_tools"])
    )

    # 2. Execute live LangGraph turn invoking cross-process eGFR CKD-EPI 2021 tool
    r_chat = client.post(
        "/api/chat/turn",
        json={"patient_id": "p002", "message": "我最近查血肌酐 118 umol/L，请评估我的 eGFR 肾功能分期和二甲双胍用药安全"},
        headers=headers,
    )
    assert r_chat.status_code == 200
    final = r_chat.json()["final"]
    assert "eGFR" in final["content"]
    tr = client.get(f"/api/traces/{final['trace_id']}", headers=headers).json()
    egfr_calls = [tc for tc in tr["tool_calls"] if tc["tool_name"] == "egfr_ckd_calculator"]
    assert len(egfr_calls) == 1
    assert egfr_calls[0]["status"] == "success"
    preview = egfr_calls[0]["data_preview"]
    assert preview.get("mcp_transport") == "stdio_subprocess"
    assert preview.get("server_pid") is not None and preview["server_pid"] != os.getpid()

    # 3. Execute live turn invoking cross-process DASH sodium budget planner
    r_dash = client.post(
        "/api/chat/turn",
        json={"patient_id": "p001", "message": "请帮我制定高血压 DASH 限盐每日预算方案"},
        headers=headers,
    )
    assert r_dash.status_code == 200
    tr_d = client.get(f"/api/traces/{r_dash.json()['final']['trace_id']}", headers=headers).json()
    dash_calls = [tc for tc in tr_d["tool_calls"] if tc["tool_name"] == "dash_sodium_budget_planner"]
    assert len(dash_calls) == 1
    assert dash_calls[0]["status"] == "success"


# ==================== P2 Production Observability & Hardening Suite ====================


def test_p2_prometheus_metrics_and_observability_summary_and_spans(client: TestClient):
    """Verify Prometheus /metrics exposition, /api/metrics/summary analytics, and per-node span waterfall."""
    d_tok = _login(client, "doctor_lin", "123456")
    p_tok = _login(client, "patient_zhang", "123456")
    d_headers = {"Authorization": f"Bearer {d_tok}"}
    p_headers = {"Authorization": f"Bearer {p_tok}"}

    # 1. Execute a multi-tool turn and inspect OpenTelemetry-style node_spans in ExecutionTrace
    r_turn = client.post(
        "/api/chat/turn",
        json={"patient_id": "p001", "message": "结合近14天血压和睡眠趋势分析早晨头晕的原因"},
        headers=d_headers,
    )
    assert r_turn.status_code == 200
    tid = r_turn.json()["final"]["trace_id"]
    tr = client.get(f"/api/traces/{tid}", headers=d_headers).json()
    spans = tr["reflection"].get("node_spans") or []
    span_nodes = [s["node"] for s in spans]
    assert {"pii_guard", "intent_clarifier", "plan_dag", "stage1_parallel_tools", "synthesize_llm", "reflection_guardrail"}.issubset(
        set(span_nodes)
    )
    assert all(s["duration_ms"] > 0 for s in spans)

    # 2. Verify standard Prometheus 0.0.4 /metrics endpoint
    r_prom = client.get("/metrics")
    assert r_prom.status_code == 200
    assert "text/plain" in r_prom.headers.get("content-type", "")
    prom_text = r_prom.text
    for metric_name in (
        "opencha_uptime_seconds",
        "opencha_http_requests_total",
        "opencha_http_request_duration_ms_bucket",
        "opencha_agent_turns_total",
        "opencha_tool_calls_total",
        "opencha_checkpointer_threads",
    ):
        assert metric_name in prom_text, f"Missing Prometheus metric: {metric_name}"

    # 3. Verify authenticated /api/metrics/summary JSON + RBAC scoping
    r_sum_doc = client.get("/api/metrics/summary", headers=d_headers)
    assert r_sum_doc.status_code == 200
    doc_sum = r_sum_doc.json()
    assert doc_sum["kpis"]["total_traces"] >= 1
    assert len(doc_sum["tool_metrics"]) >= 5
    assert len(doc_sum["recent_traces"]) >= 1
    assert any(len(rt.get("node_spans") or []) >= 4 for rt in doc_sum["recent_traces"])

    r_sum_pat = client.get("/api/metrics/summary", headers=p_headers)
    assert r_sum_pat.status_code == 200
    pat_sum = r_sum_pat.json()
    assert all(rt["patient_id"] == "p001" for rt in pat_sum["recent_traces"])


def test_p2_session_history_list_and_interrupt_status_restore(client: TestClient):
    """Verify session history listing exposes HITL interrupt flag and message restoration preserves metadata."""
    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    r_turn = client.post("/api/chat/turn", json={"patient_id": "p001", "message": "我最近不太舒服"}, headers=headers)
    assert r_turn.status_code == 200
    sid = r_turn.json()["final"]["session_id"]

    r_list = client.get("/api/chat/sessions?patient_id=p001", headers=headers)
    assert r_list.status_code == 200
    sessions = r_list.json()
    matched = next((s for s in sessions if s["id"] == sid), None)
    assert matched is not None
    assert matched["is_interrupted"] is True
    assert matched["message_count"] >= 2

    r_msgs = client.get(f"/api/chat/sessions/{sid}/messages", headers=headers)
    assert r_msgs.status_code == 200
    msgs = r_msgs.json()
    assert len(msgs) >= 2
    last_msg = msgs[-1]
    assert last_msg["role"] == "assistant"
    assert last_msg["interrupted"] is True
    assert len(last_msg["clarification_options"]) >= 3


def test_p2_sliding_window_rate_limiter_and_security_headers(client: TestClient):
    """Verify OWASP security headers, request correlation ID, and 429 sliding-window enforcement."""
    from app.gateway.rate_limiter import rate_limiter

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    orig_limit = rate_limiter.max_requests
    orig_enabled = rate_limiter.enabled
    try:
        rate_limiter.enabled = True
        rate_limiter.max_requests = 3
        rate_limiter.reset()

        for expected_rem in ("2", "1", "0"):
            r_ok = client.get("/api/patients", headers=headers)
            assert r_ok.status_code == 200
            assert r_ok.headers.get("X-Content-Type-Options") == "nosniff"
            assert r_ok.headers.get("X-Frame-Options") == "DENY"
            assert r_ok.headers.get("X-Request-ID", "").startswith("req_")
            assert r_ok.headers.get("X-RateLimit-Limit") == "3"
            assert r_ok.headers.get("X-RateLimit-Remaining") == expected_rem

        # 4th request within window must trigger 429 Too Many Requests
        r_429 = client.get("/api/patients", headers=headers)
        assert r_429.status_code == 429
        assert int(r_429.headers.get("Retry-After", "0")) >= 1

        # Exempt observability probes must stay reachable even when client is rate-limited
        assert client.get("/api/health").status_code == 200
        assert client.get("/metrics").status_code == 200
    finally:
        rate_limiter.max_requests = orig_limit
        rate_limiter.enabled = orig_enabled
        rate_limiter.reset()


def test_p2_session_clean_title_rename_and_delete(client: TestClient):
    """Verify PII-free clean session title generation, PATCH rename (with RBAC & PII guard), and DELETE cleanup."""
    tok_p1 = _login(client, "patient_zhang", "123456")
    h_p1 = {"Authorization": f"Bearer {tok_p1}"}
    tok_doc = _login(client, "doctor_lin", "123456")
    h_doc = {"Authorization": f"Bearer {tok_doc}"}

    # 1. Start a session containing PII -> title must strip raw name/phone AND raw [PATIENT_NAME_1] placeholders
    r_turn = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
        },
        headers=h_p1,
    )
    assert r_turn.status_code == 200
    sid = r_turn.json()["final"]["session_id"]

    sessions = client.get("/api/chat/sessions?patient_id=p001", headers=h_p1).json()
    matched = next((s for s in sessions if s["id"] == sid), None)
    assert matched is not None
    assert "张建国" not in matched["title"]
    assert "13871238821" not in matched["title"]
    assert "[PATIENT_NAME" not in matched["title"]
    assert "[PHONE" not in matched["title"]
    assert "血压" in matched["title"]

    # 2. Rename session (also strips PII if entered)
    r_ren = client.patch(
        f"/api/chat/sessions/{sid}",
        json={"title": "晨起血压波动与头晕复盘"},
        headers=h_p1,
    )
    assert r_ren.status_code == 200
    assert r_ren.json()["title"] == "晨起血压波动与头晕复盘"

    # 3. Delete session -> removed from list, 404 on subsequent fetch
    r_del = client.delete(f"/api/chat/sessions/{sid}", headers=h_doc)
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] is True

    sessions_after = client.get("/api/chat/sessions?patient_id=p001", headers=h_p1).json()
    assert all(s["id"] != sid for s in sessions_after)
    assert client.get(f"/api/chat/sessions/{sid}/messages", headers=h_p1).status_code == 404


# ==================== P3 Production Storage & Security Hardening Suite ====================


def test_p3_aes_gcm_field_encryption_at_rest(client: TestClient):
    """Verify patients PII & chat_messages.content are stored as AES-256-GCM enc:v1:... ciphertext at SQL level."""
    from sqlalchemy import text

    from app.gateway.crypto import ENC_PREFIX
    from app.models.database import engine

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    secret_phone = "13912349876"
    r_turn = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": f"我叫张建国，手机{secret_phone}，帮我分析近14天血压趋势",
        },
        headers=headers,
    )
    assert r_turn.status_code == 200
    sid = r_turn.json()["final"]["session_id"]

    # Raw SQL inspection (bypassing ORM TypeDecorator) must show ciphertext only
    with engine.connect() as conn:
        pat_row = conn.execute(
            text("SELECT phone, id_card, medical_card_no FROM patients WHERE id = 'p001'")
        ).fetchone()
        assert pat_row is not None
        for col in pat_row:
            assert str(col).startswith(ENC_PREFIX), f"Expected encrypted PII column, got: {col!r}"
        assert "13871238821" not in str(pat_row[0])
        assert "420106197005142318" not in str(pat_row[1])

        msg_rows = conn.execute(
            text("SELECT role, content FROM chat_messages WHERE session_id = :sid"),
            {"sid": sid},
        ).fetchall()
        assert len(msg_rows) >= 2
        for _role, raw_content in msg_rows:
            assert str(raw_content).startswith(ENC_PREFIX)
            assert secret_phone not in str(raw_content)

    # Authorized ORM/API access still transparently decrypts & masks properly
    p_resp = client.get("/api/patients/p001", headers=headers)
    assert p_resp.status_code == 200
    assert "****" in p_resp.json()["masked_phone"]

    m_resp = client.get(f"/api/chat/sessions/{sid}/messages", headers=headers)
    assert m_resp.status_code == 200
    assert any(secret_phone in m["content"] for m in m_resp.json() if m["role"] == "user")


def test_p3_zero_pickle_checkpointer_lru_and_pii_scrub(client: TestClient):
    """Verify Checkpointer writes safe UTF-8 JSON v2 (zero pickle), scrubs raw PII, and enforces bounded LRU."""
    import json
    from sqlalchemy import text

    from app.models.database import engine
    from app.orchestrator.core import orchestrator_core

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    secret_phone = "13766668888"
    secret_id = "42010619880101999X"
    r1 = client.post(
        "/api/chat/turn",
        json={
            "patient_id": "p001",
            "message": f"我叫张建国，手机{secret_phone}，身份证{secret_id}，今天牙疼可以吃布洛芬吗？",
            "hitl_confirm_high_risk": True,
        },
        headers=headers,
    )
    assert r1.status_code == 200
    assert r1.json()["final"]["interrupted"] is True
    sid = r1.json()["final"]["session_id"]

    # Raw payload_blob in DB must be valid UTF-8 JSON v2 and contain ZERO raw PII
    with engine.connect() as conn:
        row = conn.execute(
            text(
                "SELECT payload_blob, serializer_version, payload_size_bytes FROM langgraph_checkpoints WHERE thread_id = :sid"
            ),
            {"sid": sid},
        ).fetchone()
    assert row is not None
    blob, ser_ver, size_bytes = row
    assert ser_ver == 2
    assert size_bytes == len(blob) and size_bytes > 0
    decoded_text = bytes(blob).decode("utf-8")
    envelope = json.loads(decoded_text)
    assert envelope["v"] == 2
    assert envelope["format"] == "langgraph_json_typed_v2"
    assert secret_phone not in decoded_text
    assert secret_id not in decoded_text

    # Bounded LRU eviction test: shrink limit temporarily, hydrate multiple threads, confirm eviction & re-hydration
    cp = orchestrator_core.checkpointer
    orig_limit = cp._max_cached_threads
    try:
        cp._max_cached_threads = 2
        sids: list[str] = [sid]
        for _ in range(2):
            rx = client.post("/api/chat/turn", json={"patient_id": "p001", "message": "我最近不太舒服"}, headers=headers)
            assert rx.status_code == 200
            sids.append(rx.json()["final"]["session_id"])

        assert len(cp._lru) <= 2
        assert sid not in cp.storage  # oldest thread evicted from RAM

        # Re-querying evicted thread lazily re-hydrates from JSON v2 DB snapshot
        ck = client.get(f"/api/chat/sessions/{sid}/checkpoint", headers=headers)
        assert ck.status_code == 200
        assert ck.json()["is_interrupted"] is True
        assert sid in cp.storage
    finally:
        cp._max_cached_threads = orig_limit


def test_p3_session_delete_evicts_cache_and_checkpointer_memory(client: TestClient):
    """Verify DELETE /api/chat/sessions/{id} clears Redis/memory cache and all checkpointer dicts while retaining audit trace."""
    from app.memory.redis_cache import cache_adapter
    from app.memory.session_memory import session_memory
    from app.orchestrator.core import orchestrator_core

    tok = _login(client, "patient_zhang", "123456")
    headers = {"Authorization": f"Bearer {tok}"}

    r = client.post(
        "/api/chat/turn",
        json={"patient_id": "p001", "message": "帮我分析近14天血压和睡眠趋势"},
        headers=headers,
    )
    assert r.status_code == 200
    sid = r.json()["final"]["session_id"]
    tid = r.json()["final"]["trace_id"]

    # Confirm cache & checkpointer populated
    assert cache_adapter.get_json(session_memory._hist_key(sid)) is not None
    assert sid in orchestrator_core.checkpointer.storage

    r_del = client.delete(f"/api/chat/sessions/{sid}", headers=headers)
    assert r_del.status_code == 200

    # Cache and all in-memory checkpointer structures for sid must be evicted
    assert cache_adapter.get_json(session_memory._hist_key(sid)) is None
    assert sid not in orchestrator_core.checkpointer.storage
    assert not any(k[0] == sid for k in orchestrator_core.checkpointer.blobs.keys())
    assert not any(k[0] == sid for k in orchestrator_core.checkpointer.writes.keys())

    # Append-only ExecutionTrace audit record must remain intact
    tr = client.get(f"/api/traces/{tid}", headers=headers)
    assert tr.status_code == 200
    assert tr.json()["trace_id"] == tid


def test_p3_security_audit_log_persistence_and_rbac(client: TestClient):
    """Verify security events persist in security_audit_logs and /api/metrics/audit-logs enforces ADMIN RBAC."""
    p_tok = _login(client, "patient_zhang", "123456")
    d_tok = _login(client, "doctor_lin", "123456")
    a_tok = _login(client, "admin", "admin123")

    # Non-admins must be blocked (403)
    assert client.get("/api/metrics/audit-logs", headers={"Authorization": f"Bearer {p_tok}"}).status_code == 403
    assert client.get("/api/metrics/audit-logs", headers={"Authorization": f"Bearer {d_tok}"}).status_code == 403

    # Trigger a failed login event
    r_bad = client.post("/api/auth/login", json={"username": "nonexistent_user", "password": "wrong"})
    assert r_bad.status_code == 401

    r_logs = client.get("/api/metrics/audit-logs?limit=30", headers={"Authorization": f"Bearer {a_tok}"})
    assert r_logs.status_code == 200
    logs = r_logs.json()
    ev_types = {row["event_type"] for row in logs}
    assert {"LOGIN_SUCCESS", "LOGIN_FAILED"}.issubset(ev_types)

    # Prometheus must expose security audit metric
    prom = client.get("/metrics").text
    assert "opencha_security_audit_events_total" in prom


def test_p3_rag_content_hash_incremental_resync(client: TestClient):
    """Verify modifying a guideline's content (without changing total doc count) triggers SHA-256 incremental RAG update."""
    from app.memory.rag_engine import rag_engine
    from app.models.database import SessionLocal
    from app.models.entities import ClinicalGuideline

    db = SessionLocal()
    try:
        g = db.get(ClinicalGuideline, "G-HTN-01")
        assert g is not None
        orig_content = g.content
        orig_hash = g.content_hash
        marker = "【P3内容指纹校验标记XYZ99】"
        try:
            g.content = orig_content + marker
            db.add(g)
            db.commit()

            rag_engine.rebuild_index(db)
            db.refresh(g)
            assert g.content_hash != orig_hash
            got = rag_engine._collection.get(ids=["G-HTN-01"], include=["documents", "metadatas"])
            assert marker in got["documents"][0]
            assert got["metadatas"][0]["content_hash"] == g.content_hash
        finally:
            g.content = orig_content
            db.add(g)
            db.commit()
            rag_engine.rebuild_index(db)
    finally:
        db.close()


def test_p3_alembic_upgrade_head_on_clean_db():
    """Verify Alembic migrations 0001 -> 0002 run cleanly from scratch on an empty PostgreSQL database."""
    import os
    import subprocess
    import sys
    from pathlib import Path
    from sqlalchemy import create_engine, inspect, text
    from sqlalchemy.engine import make_url

    backend_dir = Path(__file__).resolve().parent.parent / "backend"
    base_url = make_url(os.environ["OPENCHA_DATABASE_URL"])
    alembic_db_name = "opencha_alembic_test"
    alembic_url = base_url.set(database=alembic_db_name).render_as_string(hide_password=False)
    admin_url = base_url.set(database="postgres")

    admin_eng = create_engine(admin_url, isolation_level="AUTOCOMMIT", future=True)
    with admin_eng.connect() as conn:
        conn.execute(text(f'DROP DATABASE IF EXISTS "{alembic_db_name}" WITH (FORCE)'))
        conn.execute(text(f'CREATE DATABASE "{alembic_db_name}"'))

    try:
        proc = subprocess.run(
            [sys.executable, "-m", "alembic", "-x", f"db_url={alembic_url}", "upgrade", "head"],
            cwd=str(backend_dir),
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, f"Alembic upgrade failed:\nSTDOUT:{proc.stdout}\nSTDERR:{proc.stderr}"

        eng = create_engine(alembic_url)
        try:
            insp = inspect(eng)
            tables = set(insp.get_table_names())
            assert {
                "users",
                "patients",
                "vital_records",
                "medications",
                "clinical_guidelines",
                "chat_sessions",
                "chat_messages",
                "execution_traces",
                "health_reports",
                "tool_configs",
                "langgraph_checkpoints",
                "security_audit_logs",
                "alembic_version",
            }.issubset(tables)

            ckpt_cols = {c["name"] for c in insp.get_columns("langgraph_checkpoints")}
            assert {"serializer_version", "payload_size_bytes"}.issubset(ckpt_cols)
        finally:
            eng.dispose()
    finally:
        with admin_eng.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{alembic_db_name}" WITH (FORCE)'))
        admin_eng.dispose()


def test_p3_postgres_only_rejects_sqlite_url():
    """Verify strict PostgreSQL-only policy rejects SQLite URLs with no fallback."""
    from app.models.database import active_db_backend, validate_postgres_url

    assert active_db_backend == "postgresql"
    with pytest.raises(ValueError):
        validate_postgres_url("sqlite:///./opencha.db")
    with pytest.raises(ValueError):
        validate_postgres_url("mysql+pymysql://root:pass@127.0.0.1/db")


def test_p3_httponly_cookie_auth_and_logout():
    """Verify dual-track HttpOnly Cookie auth works without Authorization header and logout revokes the cookie."""
    with TestClient(app) as cookie_client:
        r_login = cookie_client.post("/api/auth/login", json={"username": "patient_zhang", "password": "123456"})
        assert r_login.status_code == 200
        set_cookie = r_login.headers.get("set-cookie", "")
        assert "opencha_session=" in set_cookie
        assert "HttpOnly" in set_cookie or "httponly" in set_cookie.lower()

        # Authenticated request using HttpOnly cookie only (no Authorization header)
        r_me = cookie_client.get("/api/auth/me")
        assert r_me.status_code == 200
        assert r_me.json()["username"] == "patient_zhang"

        # Logout clears cookie -> subsequent /api/auth/me must return 401
        r_out = cookie_client.post("/api/auth/logout")
        assert r_out.status_code == 200
        assert r_out.json()["logged_out"] is True

        r_after = cookie_client.get("/api/auth/me")
        assert r_after.status_code == 401




