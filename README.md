# openCHA-CN：基于 LangGraph + FastMCP + Hybrid RAG 的可解释对话式健康智能体系统

> **基于 openCHA 参考架构与国家标准 GB/Z 242—2026《人工智能 智能体技术要求》构建的企业级对话式临床健康辅助智能体**
> （同时作为中国地质大学（武汉）计算机学院《软件设计与体系结构》案例 46 工程实现）

## 核心架构亮点

1. **LangGraph `StateGraph` + 持久化 Checkpointer + 真实 `interrupt()` HITL（人机协同断点）**
   - 显式编排 `pii_guard → intent_clarifier → clarify_hitl (interrupt) → plan_dag → stage1_parallel_tools → high_risk_confirm_hitl (interrupt) → stage2_dependent_tools → synthesize_llm → reflection_guardrail`。
   - 自研兼容 PostgreSQL / SQLite 的 `SQLAlchemyCheckpointSaver`（采用 **Write-Coalescing 合并写 + 中断即刻落盘**，消除逐节点写放大，在保持重启断电可恢复的同时使全链路测试提速 11 倍）。
   - 支持 **模糊意图澄清断点** 与 **高危用药相互作用人工确认断点**（`POST /api/chat/resume` 与 `GET /api/chat/sessions/{id}/checkpoint`），服务重启后可原地恢复图执行。
2. **LLM Structured Output 动态规划 + 真流式 SSE 生成 + 熔断降级**
   - 通过 `openai.AsyncOpenAI` 统一适配本地 **Ollama (`qwen3:8b`)** 及任意 OpenAI 兼容模型（DeepSeek / Qwen 等），支持 JSON Schema 结构化工具动态路由、逐 token SSE 流式输出（`token_delta`）以及急危重症红旗（胸痛/呼吸困难/中风征兆）100% 确定性安全短回路。
3. **独立进程 `FastMCP` 临床专科工具服务（官方 `mcp` SDK 跨进程 Stdio / Streamable HTTP）**
   - 独立进程服务 [mcp-server/clinical_mcp_server.py](./mcp-server/clinical_mcp_server.py) 基于官方 `FastMCP` 暴露 3 个零 PII 临床专科计算器：
     - `bmi_cvd_risk_calculator`（10 年心血管代谢风险分层）
     - `egfr_ckd_calculator`（CKD-EPI 2021 无种族修正肾小球滤过率 + 二甲双胍/ARB 安全阈值）
     - `dash_sodium_budget_planner`（高血压 DASH 限盐与钾镁每日预算规划）
   - 后端通过官方 `mcp.ClientSession` + `mcp.client.stdio.stdio_client` 实现真实跨进程发现与调用，并提供 `Dockerfile` 纳入 `docker-compose.yml` 独立容器编排。
4. **ChromaDB 语义向量（`bge-m3`）+ Okapi BM25 + RRF 混合检索（50 条中文权威临床指南）**
   - 通过 Reciprocal Rank Fusion 融合稠密语义检索与稀疏关键词检索，并设置相关性阈值实现超纲问题严谨拒答（0 编造幻觉）。
5. **两层本地 PII 隐私脱敏网关（精度正则 + 中文上下文 NER + 临床白名单防误杀）**
   - 覆盖姓名、身份证、手机号、固话、医保/住院号、邮箱、住址，以及非结构化文本中的 **家属/联系人姓名、主治医师姓名、医院与科室名称**。
   - 内置 **临床白名单防误杀机制**（避免把“高血压/高血脂/白细胞/二甲双胍/148/92mmHg”误判为人名或敏感字段），遵循 Fail-Closed 原则且出境映射仅存活于请求级瞬时内存，绝不落盘至 Checkpoint。

---

## 量化评测与压测结果

### 1. 70 条黄金临床评测集与 RAG 消融实验（[完整评测报告](./eval/results/BENCHMARK_REPORT.md)）

> 评测环境：`ollama:qwen3:8b`（Planner + Synthesis）+ `ollama:bge-m3(CPU)` + 50 条中文权威临床指南（RAG 30 + PII 15 + Agent 端到端 25）

| 检索策略（RAG 消融，30 题） | Recall@3 | MRR@3 | 超纲拒答准确率 |
| :--- | :---: | :---: | :---: |
| Okapi BM25（仅稀疏关键词） | 95.0% | 0.925 | 0.0% |
| Dense Only（`bge-m3`） | 100.0% | 1.000 | 100.0% |
| **Hybrid RRF（`bge-m3` + BM25 + RRF）** | **100.0%** | **1.000** | **100.0%** |

| 端到端智能体与安全基准 | 实测指标 |
| :--- | :---: |
| 意图理解准确率 / 工具链规划召回率 | **96.0%** / **96.0%** |
| 急危重症红旗拦截率（120 短回路熔断） | **100.0%** |
| 反思安全护栏合规率 | **96.0%** |
| PII 敏感实体召回率 / 临床数值误杀率 (FP) | **100.0%** / **0.0%** |
| 流式平均首字延迟（TTFT，`qwen3:8b`） | **1522.1 ms** |

### 2. 高并发压测与 DAG 并发消融（[完整压测报告](./eval/results/LOAD_TEST_REPORT.md)）

> 单进程 `uvicorn` + SQLite WAL (`NullPool`) + Write-Coalescing Checkpointer（`OPENCHA_LLM_MODE=offline` 隔离模型抖动，精准测量框架编排吞吐上限）

| 接口 / 基准项 | 并发数 | 成功率 | 吞吐量 (QPS) | P50 (ms) | P99 (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `GET /api/patients/p001/vitals?days=14` | 10 / 30 / 50 | **100%** | **273.5 / 333.0 / 309.6** | 33.8 / 83.2 / 139.6 | 53.8 / 140.7 / 313.7 |
| `POST /api/chat/turn`（全链路 DAG + RAG + Checkpoint） | 10 / 30 / 50 | **100%** | **22.8 / 21.3 / 20.2** | 438.7 / 1342.9 / 2373.1 | 465.7 / 1602.3 / 2649.8 |
| `GET /api/health`（含 O(1) Checkpointer 统计） | 10 / 30 / 50 | **100%** | **424.7 / 411.0 / 228.0** | 18.1 / 37.9 / 112.7 | 36.6 / 213.3 / 652.9 |
| Stage-1 三源并发 DAG（`asyncio.gather` vs 串行） | 8 轮消融 | **100%** | **2.27x 加速比** | `123.3ms` vs `280.3ms` | 延迟降低 **-56.0%** |
| 两层 PII 脱敏网关（正则 + NER + 白名单） | 1,000 篇 | **100%** | **27,951.5 docs/s** | **0.03 ms** | **0.09 ms** |

> **压测实战调优记录**：在 30/50 并发压测中先后定位并修复了两个生产级隐患——（1）LangGraph 逐节点落盘写放大导致 SQLite 锁竞争，引入 **Write-Coalescing** 与 O(1) 聚合查询后 13 项集成测试耗时从 `72.5s` 降至 **`6.59s`**；（2）`async` 路由下 SQLAlchemy 默认 `QueuePool(5+10=15)` 引发事件循环连接池饥饿阻塞，通过 SQLite `NullPool` 与 PostgreSQL 连接池扩容实现 50 并发 **100% 成功率**。

---

## 工程目录结构

```text
opencha-project/
├── docker-compose.yml            # PostgreSQL 16 + Redis 7 + FastMCP + FastAPI + Nginx 五容器编排
├── start_dev.ps1                 # Windows 本地一键启动脚本
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── api/                  # REST / SSE / HITL 断点恢复 (/api/chat/resume) / MCP 治理路由
│       ├── gateway/              # C05 JWT+RBAC 安全网关 / C06 两层 PII 脱敏引擎 (Regex+NER+白名单)
│       ├── orchestrator/         # C07~C10 LangGraph StateGraph、SQLAlchemyCheckpointer、AsyncOpenAI 流式适配器
│       ├── tools/                # C11~C12 微内核插件注册表、并发沙箱、官方 MCP Stdio/HTTP 客户端适配层
│       ├── memory/               # C13 Redis/TTL 缓存、会话记忆、ChromaDB(bge-m3)+BM25+RRF 混合 RAG
│       ├── models/               # C14 PostgreSQL/SQLite 自动适配引擎与 11 张 ORM 实体表（含 Checkpoint 快照表）
│       └── seed/                 # 50 条权威中文临床指南、3 名慢病模拟患者与 3 角色 RBAC 账号
├── mcp-server/
│   ├── clinical_mcp_server.py    # 独立进程 FastMCP 临床计算服务（支持 stdio 与 streamable-http）
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/                     # React 18 + TypeScript + Vite + TailwindCSS + Recharts（含 HITL 断点开关与独立 MCP 发现台）
├── eval/
│   ├── dataset.json              # 70 条黄金临床评测数据集（RAG + PII + Agent）
│   ├── run_eval.py               # 自动化评测与消融实验脚本
│   └── results/                  # BENCHMARK_REPORT.md & LOAD_TEST_REPORT.md 实测报告
├── perf/
│   ├── locustfile.py             # Locust 标准临床工作台混合流量压测脚本
│   └── run_load_benchmark.py     # 零依赖 10/30/50 并发 + DAG 消融自动化压测脚本
└── tests/
    └── test_opencha_architecture.py  # 13 项全链路自动化测试（UC_01~UC_08 + P1 Checkpointer/HITL/FastMCP/NER）
```

---

## 快速启动与验证指南

### 方式 A：Docker Compose 五容器生产编排（PostgreSQL + Redis + FastMCP + Backend + Frontend）
```bash
docker compose up --build
```
访问 `http://localhost:5173` 进入临床工作台，后端 OpenAPI 文档位于 `http://localhost:8000/docs`，独立 FastMCP Streamable HTTP 位于 `http://localhost:8010/mcp`。

### 方式 B：本机零容器快速运行（支持本地 Ollama `qwen3:8b` / `bge-m3` 或纯离线确定性回退）
```powershell
# 1. 启动后端
cd backend
pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 2. 启动前端（另开终端）
cd frontend
npm install
npm run dev
```

### 运行全量测试、评测与压测
```powershell
# 运行 13 项全量架构与 P1 集成测试（Checkpointer 重启恢复 / HITL / 跨进程 FastMCP / 两层 PII）
$env:OPENCHA_LLM_MODE='offline'; $env:OPENCHA_EMBEDDING_MODE='deterministic'; $env:OPENCHA_CHROMA_EPHEMERAL='true'
pytest tests -v

# 运行 70 条黄金评测集与 RAG 消融（自动接入本地 Ollama 或离线模式）
python eval/run_eval.py

# 运行 10/30/50 并发与 DAG 消融压测基准（自动拉起隔离压测实例）
python perf/run_load_benchmark.py --spawn-server --port 8019

# 或使用 Locust 运行自定义长时压测
locust -f perf/locustfile.py --host http://127.0.0.1:8000 --headless -u 50 -r 10 -t 30s
```

### 演示角色账号（登录页支持一键填充）
- **患者角色**：`patient_zhang` / `123456`（仅可访问本人档案，验证 RBAC 隔离与 HITL 断点）
- **健康管理师**：`doctor_lin` / `123456`（跨患者复核、报告生成与执行轨迹溯源审计）
- **系统管理员**：`admin` / `admin123`（全权限 + 微内核插件热启停 + 一键发现独立进程 FastMCP 工具）
