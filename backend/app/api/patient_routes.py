"""Patient EHR Profile & Time-Series Vitals Endpoints with RBAC Isolation (UC_01 / UC_03)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.gateway.auth import assert_patient_access, get_current_user, mask_id_card, mask_phone
from app.models.database import get_db
from app.models.entities import Medication, Patient, User, VitalRecord
from app.models.schemas import MedicationOut, PatientSummary, VitalCreateRequest, VitalPoint

router = APIRouter(prefix="/api/patients", tags=["Patients & Vitals"])


def _to_patient_summary(db: Session, p: Patient) -> PatientSummary:
    meds = list(db.scalars(select(Medication).where(Medication.patient_id == p.id)).all())
    return PatientSummary(
        id=p.id,
        name=p.name,
        gender=p.gender,
        age=p.age,
        conditions=p.conditions or [],
        allergies=p.allergies or [],
        baseline_notes=p.baseline_notes,
        masked_phone=mask_phone(p.phone),
        masked_id_card=mask_id_card(p.id_card),
        medications=[
            MedicationOut(
                id=m.id,
                drug_name=m.drug_name,
                dosage=m.dosage,
                frequency=m.frequency,
                started_at=m.started_at,
                contraindications=m.contraindications or [],
                common_side_effects=m.common_side_effects or [],
            )
            for m in meds
        ],
    )


@router.get("", response_model=list[PatientSummary])
def list_patients(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role == "PATIENT":
        p = db.get(Patient, user.linked_patient_id)
        return [_to_patient_summary(db, p)] if p else []
    rows = list(db.scalars(select(Patient).order_by(Patient.id.asc())).all())
    return [_to_patient_summary(db, p) for p in rows]


@router.get("/{patient_id}", response_model=PatientSummary)
def get_patient(patient_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    assert_patient_access(user, patient_id)
    p = db.get(Patient, patient_id)
    if not p:
        raise HTTPException(status_code=404, detail="患者档案不存在")
    return _to_patient_summary(db, p)


@router.get("/{patient_id}/vitals", response_model=list[VitalPoint])
def get_patient_vitals(
    patient_id: str,
    days: int = Query(default=30, ge=3, le=90),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, patient_id)
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    stmt = (
        select(VitalRecord)
        .where(VitalRecord.patient_id == patient_id, VitalRecord.recorded_at >= cutoff)
        .order_by(VitalRecord.recorded_at.asc())
    )
    rows = list(db.scalars(stmt).all())
    return [
        VitalPoint(
            id=r.id,
            recorded_at=r.recorded_at,
            systolic_bp=r.systolic_bp,
            diastolic_bp=r.diastolic_bp,
            fasting_glucose=r.fasting_glucose,
            heart_rate=r.heart_rate,
            sleep_hours=r.sleep_hours,
            notes=r.notes,
        )
        for r in rows
    ]


@router.post("/{patient_id}/vitals", response_model=VitalPoint)
def add_patient_vital(
    patient_id: str,
    req: VitalCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, patient_id)
    p = db.get(Patient, patient_id)
    if not p:
        raise HTTPException(status_code=404, detail="患者档案不存在")
    rec = VitalRecord(
        patient_id=patient_id,
        recorded_at=datetime.now(timezone.utc),
        systolic_bp=req.systolic_bp,
        diastolic_bp=req.diastolic_bp,
        fasting_glucose=req.fasting_glucose,
        heart_rate=req.heart_rate,
        sleep_hours=req.sleep_hours,
        notes=req.notes,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return VitalPoint(
        id=rec.id,
        recorded_at=rec.recorded_at,
        systolic_bp=rec.systolic_bp,
        diastolic_bp=rec.diastolic_bp,
        fasting_glucose=rec.fasting_glucose,
        heart_rate=rec.heart_rate,
        sleep_hours=rec.sleep_hours,
        notes=rec.notes,
    )
