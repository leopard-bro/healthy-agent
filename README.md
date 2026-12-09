# openCHA-CN：基于 GB/Z 242—2026 的对话式健康智能体原型系统（V2.0）

> **中国地质大学（武汉）计算机学院软件工程系《软件设计与体系结构》（2026 秋）期末大作业源代码实现（案例 46）**

本原型系统与《01-ASRs-软件架构需求》、《02-SAD-软件架构设计》及《03-ATAM-软件架构评估》三份架构文档保持 **1:1 模块结构、接口契约与质量战术映射**，采用 **分层架构 + 微内核插件架构 + LangGraph 显式状态图协调器** 复合体系结构。

## 最终技术栈总览

- **后端与编排层**：`Python 3.10+` · `FastAPI` · `Uvicorn` · **`LangGraph` (`StateGraph`)** 显式状态图编排 · `Pydantic v2`
- **微内核与工具生态**：`BaseHealthTool` 统一契约 · **`LangChain StructuredTool`** 双向桥接 · **远程 HTTP/Webhook 适配器** · **MCP（Model Context Protocol）JSON-RPC 2.0 标准客户端适配层**（内置演示 MCP 服务端 `/api/mcp/demo`）
- **多中间件存储层**：**`PostgreSQL`**（SQLAlchemy 2.0 关系/JSONB 主库）+ **`ChromaDB`**（临床指南持久化向量检索库）+ **`Redis`**（短期会话窗口缓存与追问状态）—— 提供完整 `docker-compose.yml` 容器编排，并在本地无 Docker/中间件时通过抽象接口层自动优雅回退至 `SQLite WAL + 内存 TTL 缓存`
- **大模型适配层**：OpenAI 兼容统一协议（`openai.AsyncOpenAI`，支持 DeepSeek / 通义千问 / OpenAI 等）+ **8s 超时熔断本地确定性医学推理回退引擎**
- **前端临床工作台**：`React 18` · `TypeScript` · `Vite` · `TailwindCSS` · `Recharts`

## 工程目录（严格映射 SAD 开发视图）

```text
opencha-project/
├── docker-compose.yml       # PostgreSQL 16 + Redis 7 + FastAPI + Nginx 一键容器编排
├── start_dev.ps1            # Windows 本地免容器一键启动脚本
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── api/             # REST / SSE / 内置 MCP JSON-RPC 2.0 演示服务端 (/api/mcp/demo)
│       ├── gateway/         # C05 JWT+RBAC 安全网关 / C06 本地 PII 隐私脱敏拦截器 (Fail-Closed)
│       ├── orchestrator/    # C07 意图澄清 / C08 DAG 规划 / C09 LangGraph StateGraph 与反思护栏 / C10 AsyncOpenAI 适配器
│       ├── tools/           # C11 微内核契约、注册表、并发沙箱、mcp_adapter.py / plugins/ (C12: T01~T05 + MCP T06)
│       ├── memory/          # C13 Redis 缓存适配器、短期会话记忆与 ChromaDB 25条中文临床指南混合 RAG 检索
│       ├── models/          # C14 PostgreSQL/SQLite 自动适配引擎与 10 张 ORM 实体表
│       └── seed/            # 3 名慢病模拟患者（30天体征+用药）与 3 角色演示账号自动初始化
├── frontend/                # React 18 + TS + TailwindCSS + Recharts（C01~C04，含实时中间件状态与 MCP 治理台）
└── tests/                   # Pytest 架构与功能自动化验证套件（覆盖 UC_01~UC_08、QA_01~QA_12、LangGraph、ChromaDB、MCP）
```

## 快速启动指南

### 方式 A：Docker Compose 生产级多中间件一键启动（PostgreSQL + Redis + ChromaDB）
```bash
docker compose up --build
```
访问 `http://localhost:5173` 进入临床工作台，后端 OpenAPI 位于 `http://localhost:8000/docs`。

### 方式 B：本机零中间件一键演示模式（自动激活 ChromaDB + SQLite/内存回退）
1. **启动后端**：
   ```powershell
   cd backend
   pip install -r requirements.txt
   python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
2. **启动前端**：
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
3. **运行自动化架构验证测试**：
   ```powershell
   pytest tests -v
   ```

### 演示角色账号（界面支持一键填充）
- **患者角色**：`patient_zhang` / `123456`（仅可访问本人档案，验证 RBAC 隔离）
- **健康管理师**：`doctor_lin` / `123456`（跨患者复核、报告生成与溯源审计）
- **系统管理员**：`admin` / `admin123`（全权限 + 微内核插件启停 + MCP 协议工具热发现）
