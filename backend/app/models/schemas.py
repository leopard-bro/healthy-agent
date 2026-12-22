"""Pydantic request/response schemas for REST & SSE endpoints."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: str
    username: str
    display_name: str
    role: str
    linked_patient_id: str | None = None


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class MedicationOut(BaseModel):
    id: int
    drug_name: str
    dosage: str
    frequency: str
    started_at: str
    contraindications: list[str]
    common_side_effects: list[str]


class PatientSummary(BaseModel):
    id: str
    name: str
    gender: str
    age: int
    conditions: list[str]
    allergies: list[str]
    baseline_notes: str
    masked_phone: str
    masked_id_card: str
    medications: list[MedicationOut] = []


class VitalPoint(BaseModel):
    id: int
    recorded_at: datetime
    systolic_bp: float
    diastolic_bp: float
    fasting_glucose: float
    heart_rate: int
    sleep_hours: float
    notes: str = ""


class VitalCreateRequest(BaseModel):
    systolic_bp: float = Field(..., ge=60, le=260)
    diastolic_bp: float = Field(..., ge=40, le=160)
    fasting_glucose: float = Field(..., ge=2.0, le=30.0)
    heart_rate: int = Field(..., ge=35, le=220)
    sleep_hours: float = Field(..., ge=0.5, le=18.0)
    notes: str = ""


class ChatTurnRequest(BaseModel):
    patient_id: str
    session_id: str | None = None
    message: str = Field(..., min_length=1, max_length=2000)
    hitl_confirm_high_risk: bool = False


class ChatResumeRequest(BaseModel):
    patient_id: str
    session_id: str
    resume_value: str = Field(..., min_length=1, max_length=2000)


class SessionRenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class ToolToggleRequest(BaseModel):
    enabled: bool


class ReportGenerateRequest(BaseModel):
    patient_id: str
    period_days: int = Field(default=30, ge=7, le=90)


class ToolMetadataOut(BaseModel):
    tool_name: str
    display_name: str
    skill_group: str
    protocol: str = "builtin"
    source_endpoint: str | None = None
    description: str
    enabled: bool
    timeout_sec: float
    call_count: int
    avg_latency_ms: float
    input_schema: dict[str, Any]


class RemoteToolRegisterRequest(BaseModel):
    tool_name: str = Field(..., min_length=3, max_length=60)
    display_name: str = Field(..., min_length=2, max_length=100)
    skill_group: str = Field(default="外部Webhook")
    description: str = Field(..., min_length=4, max_length=400)
    endpoint_url: str
    timeout_sec: float = Field(default=4.0, ge=0.5, le=15.0)


class MCPServerRegisterRequest(BaseModel):
    mcp_server_url: str = "stdio://clinical_mcp_server.py"
    inprocess_demo: bool = False
    transport: str = Field(default="auto")  # auto | stdio | http | inprocess_demo
