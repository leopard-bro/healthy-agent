"""Built-in health tool plugin registration (C12: T01~T05) + built-in MCP clinical tool proxy (T06)."""
from __future__ import annotations

from app.tools.mcp_adapter import DEMO_MCP_TOOLS, MCPToolProxy
from app.tools.plugins.ehr_query import EHRVitalsQueryTool
from app.tools.plugins.guideline_rag import ClinicalGuidelineRAGTool
from app.tools.plugins.med_checker import MedicationInteractionCheckerTool
from app.tools.plugins.report_gen import HealthReportGeneratorTool
from app.tools.plugins.trend_analyzer import VitalsTrendAnalyzerTool
from app.tools.registry import ToolRegistry


def register_builtin_plugins(registry: ToolRegistry) -> None:
    for plugin in (
        EHRVitalsQueryTool(),
        VitalsTrendAnalyzerTool(),
        ClinicalGuidelineRAGTool(),
        MedicationInteractionCheckerTool(),
        HealthReportGeneratorTool(),
    ):
        registry.register(plugin)

    # Register built-in MCP JSON-RPC 2.0 clinical risk calculator proxy (T06)
    demo_schema = DEMO_MCP_TOOLS[0]
    registry.register(
        MCPToolProxy(
            name=demo_schema.name,
            display_name="心血管10年综合风险评估 (MCP)",
            description=demo_schema.description or "遵循 MCP 标准协议的心血管综合风险评估工具",
            mcp_server_url="/api/mcp/demo (MCP JSON-RPC 2.0)",
            input_schema=demo_schema.inputSchema,
            skill_group="专科风险(MCP)",
            use_inprocess_demo=True,
        )
    )
