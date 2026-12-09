"""Locust concurrency load test script for openCHA-CN (P1-4).

Run headless against a live openCHA-CN FastAPI backend:
    locust -f perf/locustfile.py --host http://127.0.0.1:8000 --headless -u 50 -r 10 -t 30s
"""
from __future__ import annotations

import random

from locust import HttpUser, between, task

SAMPLE_QUERIES = [
    "结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
    "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
    "检查我近14天血糖和血压趋势，评估是否达标",
    "请调用 MCP 专科工具评估我未来10年的心血管综合代谢风险",
    "帮我看看最近30天静息心率和睡眠时长有没有异常波动",
]


class OpenCHAClinicalUser(HttpUser):
    wait_time = between(0.2, 0.8)

    def on_start(self) -> None:
        resp = self.client.post(
            "/api/auth/login",
            json={"username": "doctor_lin", "password": "123456"},
            name="/api/auth/login",
        )
        if resp.status_code == 200:
            token = resp.json().get("access_token", "")
            self.auth_headers = {"Authorization": f"Bearer {token}"}
        else:
            self.auth_headers = {}

    @task(4)
    def read_patient_vitals(self) -> None:
        pid = random.choice(["p001", "p002", "p003"])
        self.client.get(
            f"/api/patients/{pid}/vitals?days=14",
            headers=self.auth_headers,
            name="/api/patients/[id]/vitals",
        )

    @task(3)
    def run_orchestrator_chat_turn(self) -> None:
        pid = random.choice(["p001", "p002"])
        query = random.choice(SAMPLE_QUERIES)
        self.client.post(
            "/api/chat/turn",
            json={"patient_id": pid, "message": query},
            headers=self.auth_headers,
            name="/api/chat/turn",
        )

    @task(2)
    def query_execution_traces(self) -> None:
        self.client.get(
            "/api/traces?patient_id=p001&limit=5",
            headers=self.auth_headers,
            name="/api/traces",
        )

    @task(1)
    def probe_system_health(self) -> None:
        self.client.get("/api/health", name="/api/health")
