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
