# openCHA-CN：基于 LangGraph + FastMCP + Hybrid RAG 的可解释对话式健康智能体

[![openCHA-CN CI](https://github.com/leopard-bro/healthy-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/leopard-bro/healthy-agent/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-StateGraph%20%2B%20HITL-1B365D)
![FastMCP](https://img.shields.io/badge/MCP-FastMCP%20Stdio%20%2F%20HTTP-7C3AED)
![React](https://img.shields.io/badge/React-18%20%2B%20TypeScript-61DAFB?logo=react&logoColor=black)
![License](https://img.shields.io/badge/License-MIT-green)

> **基于 openCHA 参考架构与国家标准 GB/Z 242—2026《人工智能 智能体技术要求》构建的准生产级对话式临床健康辅助智能体**  
> 集 **LangGraph Zero-Pickle + 有界 LRU Checkpointer 与 `interrupt()` 人机协同断点**、**AES-256-GCM 字段静态加密与 Alembic 版本化迁移**、**Redis Lua 分布式限流与持久化安全审计**、**双轨 `HttpOnly Cookie` 认证**、**独立进程 FastMCP 临床工具生态**、**`bge-m3` + BM25 + RRF 混合检索**、**两层本地 PII 脱敏网关** 及 **70 题临床评测 / 50 并发压测基准** 于一体。

---

## 系统架构全景

```mermaid
flowchart LR
    U["前端临床工作台<br/>React 18 + TS + Recharts<br/>现代医疗纯白风 DESIGN.md / 折叠会话历史 / Span 瀑布"] -->|HttpOnly Cookie / Bearer + SSE| GW["API 安全网关<br/>RBAC · Redis Lua 滑动窗口限流(429)<br/>OWASP 安全头 · 持久化审计表 · /metrics"]
    GW --> PII["两层本地 PII 脱敏网关<br/>正则 + 中文上下文 NER + 临床白名单<br/>脱敏即销毁 raw_message · 27.9k docs/s"]
    PII --> LG["LangGraph StateGraph 协调器<br/>Zero-Pickle JSON v2 Checkpointer (有界 LRU)<br/>interrupt() 意图澄清 / 高危用药断点"]
    LG --> S1["阶段 1 并发采集 (asyncio.gather)"]
    S1 --> T1["EHR 时序体征 & 加密对话<br/>PG(Alembic) · AES-256-GCM 静态加密"]
    S1 --> T2["Hybrid RAG (50篇指南)<br/>ChromaDB(bge-m3 · SHA-256增量) + BM25 + RRF"]
    S1 --> T3["用药相互作用核查"]
    S1 --> S2["阶段 2 确定性计算与外部协议"]
    S2 --> T4["本地趋势统计沙箱 & 健康报告"]
    S2 --> MCP["独立进程 FastMCP Server<br/>Stdio / Streamable HTTP<br/>CVD风险 · eGFR · DASH限盐"]
    S2 --> LLM["AsyncOpenAI 流式循证生成<br/>Ollama qwen3:8b / DeepSeek + 离线熔断"]
    LLM --> REF["反思安全护栏 (C09)<br/>幻觉改写 · 免责声明 · Span 瀑布落库"]
```

<details>
<summary>点击展开详细分层逻辑视图与运行时序图（SAD 架构视图）</summary>

![分层与微内核逻辑架构视图](./docs/assets/arch_overview.png)

![多阶段并发编排与隐私保护运行时序](./docs/assets/runtime_sequence.png)

</details>

---

## 实机交互界面展示（现代医疗纯白风 DESIGN.md + 三角色独立工作台）

> 全站基于 [frontend/DESIGN.md](./frontend/DESIGN.md) 现代医疗纯白风（Crisp Clinical White：`#F8FAFC` / `#F1F5F9` / `#FFFFFF` + 现代几何无衬线 `Noto Sans SC`）设计系统构建，按 `PATIENT`（临床深青绿）/ `CLINICIAN`（临床深蓝）/ `ADMIN`（炭墨黑）动态切换角色主题色与工作台信息架构。

### 1. 晨光静物 58/42 分屏登录与角色切换（双轨 `HttpOnly Cookie` 认证）
![登录工作台](./docs/assets/ui_login.png)

### 2. 患者端循证健康助手与可折叠历史记录面板
支持 **默认收起/展开的临床侧边历史面板**（时间分组、搜索、行内重命名与两步确认删除）、**零 PII 干净标题**、**740px 无框循证阅读流**、可点击指南角标 `[G-HTN-01]` 与 **分析依据 / 节点 Span 瀑布图抽屉**：

![患者端循证对话与可折叠历史面板](./docs/assets/ui_chat_waterfall.png)

### 3. 健康管理师端慢病随访总览与风险分层队列
提供 **签约患者风险自动分层**（重点随访 / 常规关注）、**14 天居家血压趋势 Sparkline 曲线**、空腹血糖与夜间睡眠指标一览，以及在服药物相互作用禁忌高亮：

![健康管理师随访总览与风险分层](./docs/assets/ui_clinician_cohort.png)

### 4. 系统管理员端平台运行监控与 Prometheus `/metrics`
实时展示 **本地模型 `qwen3:8b` + `bge-m3(CPU)` + `PostgreSQL / Redis`** 真中间件运行探针、4 列一体化运维指标带（咨询延迟、隐私脱敏、HITL 断点、护栏与限流）、**临床工具调用分布** 与 **意图/隐私实体统计**：

![平台运行与安全监控台](./docs/assets/ui_observability.png)

### 5. 微内核插件治理与独立进程 FastMCP (`Stdio` / `HTTP`) 一键热发现
管理员可一键握手独立子进程 [mcp-server/clinical_mcp_server.py](./mcp-server/clinical_mcp_server.py)，通过官方 `mcp.ClientSession` + `stdio_client` 动态注册 3 个零 PII 临床专科计算器，并支持内置插件热启停与接口定义查看：

![微内核插件治理与独立进程 FastMCP 热发现](./docs/assets/ui_fastmcp_plugins.png)

---

## 核心工程特性一览（P0 + P1 + P2 + P3）

1. **LangGraph `StateGraph` + Zero-Pickle 有界 LRU Checkpointer + 原生 `interrupt()` HITL**
   - 显式状态图编排 `pii_guard → intent_clarifier → clarify_hitl (interrupt) → plan_dag → stage1_parallel_tools → high_risk_confirm_hitl (interrupt) → stage2_dependent_tools → synthesize_llm → reflection_guardrail`。
   - 自研兼容 PostgreSQL / SQLite 的 `SQLAlchemyCheckpointSaver`（**Zero-Pickle UTF-8 JSON v2 封包 + Write-Coalescing 合并写 + 按需懒加载与有界 LRU 内存缓存**），彻底消除 `pickle` 反序列化风险与全量预热 OOM 隐患；支持进程重启后通过 `POST /api/chat/resume`（`Command(resume=...)`）原地恢复图执行，会话删除同步清理 Redis 与 Checkpointer 全量内存并保留追加式 `execution_traces`。
2. **独立进程 `FastMCP` 临床专科工具生态（官方 `mcp` SDK 跨进程 Stdio / Streamable HTTP）**
   - [mcp-server/clinical_mcp_server.py](./mcp-server/clinical_mcp_server.py) 作为独立进程/容器暴露 3 个零 PII 临床计算器：`bmi_cvd_risk_calculator`（10 年心血管风险）、`egfr_ckd_calculator`（CKD-EPI 2021 无种族修正 eGFR + 二甲双胍/ARB 阈值）、`dash_sodium_budget_planner`（高血压 DASH 限盐预算）。
   - 后端通过官方 `mcp.ClientSession` + `mcp.client.stdio.stdio_client` 完成真实跨进程发现与调用，并提供独立 `Dockerfile` 纳入 `docker-compose.yml` 五容器编排。
3. **LLM Structured Output 动态规划 + `bge-m3`/BM25/RRF 混合 RAG + 真流式 SSE**
   - 统一适配本地 **Ollama (`qwen3:8b`)** 及 OpenAI 兼容模型（DeepSeek / Qwen 等），支持 JSON Schema 工具规划、逐 token 流式推送（`token_delta`）、急危重症红旗（胸痛/呼吸困难/中风征兆）100% 确定性短回路以及超时熔断本地确定性回退。
   - ChromaDB 语义向量（`bge-m3` CPU 异构隔离释放 1.2GB 显存，**基于篇级 SHA-256 指纹精准增量同步**）+ Okapi BM25 + RRF 混合检索 50 篇权威中文指南，超纲问题自动触发严谨拒答。
4. **两层本地 PII 隐私脱敏网关（精度正则 + 中文上下文 NER + 临床白名单）**
   - 覆盖证件、手机/固话、医保/住院号、邮箱、详细住址及非结构化文本中的 **家属/联系人姓名、主治医师姓名、医院与科室名称**。
   - 临床白名单保护“高血压/高血脂/白细胞/二甲双胍/148/92mmHg/三甲医院”等医学术语 **0% 误杀**；原始输入 `raw_message` 与可逆映射仅存活于请求级瞬时内存，严禁落盘至 Checkpoint 或 Redis 短期缓存。
5. **生产级可观测性与分布式安全网关加固**
   - 标准 **Prometheus 0.0.4 `/metrics`** 暴露请求延迟直方图、工具调用与耗时、PII 脱敏实体分布、HITL 挂起/恢复计数、护栏改写、安全审计事件及 Checkpointer 持久化指标，配套 `/api/metrics/summary`、管理员专属 `GET /api/metrics/audit-logs` 与 **节点 Span 瀑布图**。
   - **Redis 原子 Lua ZSET 分布式滑动窗口限流（429 + `Retry-After`，无 Redis 自动降级内存桶）**、持久化 `security_audit_logs` 安全审计表、`X-Request-ID` 链路关联与 OWASP 安全响应头（`nosniff` / `X-Frame-Options: DENY` / `Referrer-Policy`）。
6. **准生产静态加密、Alembic 迁移与双轨 `HttpOnly Cookie` 认证（P3）**
   - 应用层 **AES-256-GCM 透明字段加密**（`EncryptedString` / `EncryptedText`，`enc:v1:...` 认证密文）保护 `patients` 敏感列与 `chat_messages.content` 静态落盘，配套幂等回填脚本 [encrypt_legacy_pii.py](./backend/scripts/encrypt_legacy_pii.py)。
   - 接入标准 **Alembic 数据库版本化迁移**（`0001_initial_schema` → `0002_storage_hardening`，原生 PostgreSQL DDL + SQLite 批量迁移双兼容，Docker 容器启动自动执行 `alembic upgrade head`）。
   - 升级为 **双轨认证**（浏览器端 `HttpOnly + SameSite=Lax` Cookie + `POST /api/auth/logout` 彻底消除 `localStorage` Token 暴露，CORS 收敛至白名单，同时保留 `Authorization: Bearer` 兼容 API 客户端与测试）。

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

> 单进程 `uvicorn` + SQLite WAL (`NullPool`) + Write-Coalescing Checkpointer（`OPENCHA_LLM_MODE=offline` 隔离模型推理抖动，精准测量框架编排吞吐上限）

| 接口 / 基准项 | 并发数 | 成功率 | 吞吐量 (QPS) | P50 (ms) | P99 (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `GET /api/patients/p001/vitals?days=14` | 10 / 30 / 50 | **100%** | **273.5 / 333.0 / 309.6** | 33.8 / 83.2 / 139.6 | 53.8 / 140.7 / 313.7 |
| `POST /api/chat/turn`（全链路 DAG + RAG + Checkpoint） | 10 / 30 / 50 | **100%** | **22.8 / 21.3 / 20.2** | 438.7 / 1342.9 / 2373.1 | 465.7 / 1602.3 / 2649.8 |
| `GET /api/health`（含 O(1) Checkpointer 统计） | 10 / 30 / 50 | **100%** | **424.7 / 411.0 / 228.0** | 18.1 / 37.9 / 112.7 | 36.6 / 213.3 / 652.9 |
| Stage-1 三源并发 DAG（`asyncio.gather` vs 串行） | 8 轮消融 | **100%** | **2.27x 加速比** | `123.3ms` vs `280.3ms` | 延迟降低 **-56.0%** |
| 两层 PII 脱敏网关（正则 + NER + 白名单） | 1,000 篇 | **100%** | **27,951.5 docs/s** | **0.03 ms** | **0.09 ms** |

> **压测实战调优记录**：在 30/50 并发压测中先后定位并修复了两个真实生产隐患——（1）LangGraph 逐节点写 Checkpoint 引发 SQLite 写放大与 `/api/health` 读取整表 blob，优化为 **Write-Coalescing 合并写 + O(1) SQL 聚合** 后，集成测试耗时从 `72.5s` 压缩至 **`6.6s~8.6s`**（提速 **10x+**）；（2）`async` 路由下 SQLAlchemy 默认 `QueuePool(5+10=15)` 引发事件循环连接池饥饿阻塞，通过 SQLite `NullPool` 与 PostgreSQL 连接池扩容实现 50 并发 **100% 成功率**。

---

## 工程目录结构

```text
opencha-project/
├── .github/workflows/ci.yml      # GitHub Actions CI（24 项 Pytest + Frontend Build + Docker Compose 校验）
├── docker-compose.yml            # PostgreSQL 16 + Redis 7 + FastMCP + FastAPI + Nginx 五容器编排
├── LICENSE                       # MIT License
├── start_dev.ps1                 # Windows 本地一键启动脚本
├── docs/
│   ├── 后端设计说明文档.md        # 后端全模块架构、数据与接口详细设计文档
│   └── assets/                   # 架构逻辑/时序图与最新 1440×900 实机交互截图
├── backend/
│   ├── Dockerfile                # 容器启动自动执行 alembic upgrade head && uvicorn
│   ├── requirements.txt
│   ├── .env.example
│   ├── alembic.ini               # Alembic 版本化迁移配置
│   ├── alembic/                  # 0001_initial_schema -> 0002_storage_hardening 迁移脚本
│   ├── scripts/
│   │   └── encrypt_legacy_pii.py # 历史明文 PII 字段幂等 AES-256-GCM 回填脚本
│   └── app/
│       ├── api/                  # REST / SSE / HITL 断点恢复 / 会话管理 / 审计日志 & /metrics 路由
│       ├── gateway/              # C05 双轨 HttpOnly+JWT / AES-256-GCM 静态加密 / Redis Lua 限流 / 持久化审计 / C06 PII 网关
│       ├── orchestrator/         # C07~C10 LangGraph StateGraph、Zero-Pickle LRU Checkpointer、Span 采集、AsyncOpenAI 适配器
│       ├── tools/                # C11~C12 微内核注册表、并发沙箱、官方 MCP Stdio/HTTP 客户端适配层
│       ├── memory/               # C13 Redis/TTL 缓存、零 PII 会话记忆、ChromaDB(SHA-256增量)+BM25+RRF 混合 RAG
│       ├── models/               # C14 PostgreSQL/SQLite(NullPool) 引擎与 12 张 ORM 实体表（含安全审计表）
│       └── seed/                 # 50 篇权威中文临床指南、3 名慢病模拟患者与 3 角色 RBAC 账号
├── mcp-server/
│   ├── clinical_mcp_server.py    # 独立进程 FastMCP 临床计算服务（支持 stdio 与 streamable-http）
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/                     # React 18 + TypeScript + Vite + TailwindCSS + Recharts（现代医疗纯白风 DESIGN.md + 默认收起历史面板 + HttpOnly 认证）
├── eval/
│   ├── dataset.json              # 70 条黄金临床评测数据集（RAG + PII + Agent）
│   ├── run_eval.py               # 自动化评测与消融实验脚本
│   └── results/                  # BENCHMARK_REPORT.md & LOAD_TEST_REPORT.md 实测报告
├── perf/
│   ├── locustfile.py             # Locust 标准临床工作台混合流量压测脚本
│   └── run_load_benchmark.py     # 零依赖 10/30/50 并发 + DAG 消融自动化压测脚本
└── tests/
    └── test_opencha_architecture.py  # 24 项全链路自动化测试（P0+P1+P2+P3 全覆盖）
```

---

## 快速启动与验证指南

### 方式 A：Docker Compose 五容器生产编排（PostgreSQL + Redis + FastMCP + Backend + Frontend）
```bash
docker compose up --build
```
访问 `http://localhost:5173` 进入临床工作台，后端 OpenAPI 位于 `http://localhost:8000/docs`，Prometheus 指标位于 `http://localhost:8000/metrics`，独立 FastMCP Streamable HTTP 位于 `http://localhost:8010/mcp`。

### 方式 B：本机零容器快速运行（自动接入本地 Ollama `qwen3:8b` / `bge-m3` 或纯离线确定性回退）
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

### 数据库迁移与加密回填（PostgreSQL 生产运维）
```powershell
cd backend
# 新库初始化 / 增量升级至最新表结构
python -m alembic upgrade head

# 若从旧版表结构升级，可先标记基线再迁移并执行幂等静态加密回填
python -m alembic stamp 0001_initial_schema
python -m alembic upgrade head
python scripts/encrypt_legacy_pii.py --dry-run   # 预检未加密行数
python scripts/encrypt_legacy_pii.py             # 原地 AES-256-GCM 加密回填
```

### 运行全量测试、评测与压测
```powershell
# 运行 24 项全链路测试（AES-GCM 静态加密 / Zero-Pickle LRU Checkpointer / Alembic / 持久化审计 / HttpOnly Cookie / FastMCP / 两层 PII / 限流）
$env:OPENCHA_LLM_MODE='offline'; $env:OPENCHA_EMBEDDING_MODE='deterministic'; $env:OPENCHA_CHROMA_EPHEMERAL='true'
pytest tests -v

# 运行 70 条黄金评测集与 RAG 消融
python eval/run_eval.py

# 运行 10/30/50 并发与 DAG 消融压测基准
python perf/run_load_benchmark.py --spawn-server --port 8019

# 或使用 Locust 运行自定义长时压测
locust -f perf/locustfile.py --host http://127.0.0.1:8000 --headless -u 50 -r 10 -t 30s
```

### 演示角色账号（登录页支持一键填充）
- **患者角色**：`patient_zhang` / `123456`（仅可访问本人档案，验证 RBAC 隔离、历史会话与 HITL 断点）
- **健康管理师**：`doctor_lin` / `123456`（跨患者复核、报告生成、执行轨迹瀑布溯源与监控台）
- **系统管理员**：`admin` / `admin123`（全权限 + 微内核插件热启停 + 一键发现独立进程 FastMCP 工具）
