"""Idempotent backfill script encrypting legacy plaintext PII columns & chat history with AES-256-GCM (P3-1).

Usage:
    cd backend
    python scripts/encrypt_legacy_pii.py            # apply encryption in-place
    python scripts/encrypt_legacy_pii.py --dry-run  # inspect counts without mutating DB
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.gateway.crypto import encrypt_field, is_encrypted
from app.models.database import active_db_backend, engine


def backfill_encryption(dry_run: bool = False) -> dict[str, int]:
    stats = {
        "patients_scanned": 0,
        "patients_encrypted": 0,
        "messages_scanned": 0,
        "messages_encrypted": 0,
    }

    with engine.begin() as conn:
        # 1. Patients table raw inspection (bypassing ORM TypeDecorator)
        pat_rows = conn.execute(text("SELECT id, phone, id_card, medical_card_no FROM patients")).fetchall()
        for pid, phone, id_card, med_no in pat_rows:
            stats["patients_scanned"] += 1
            needs_enc = any(
                val and not is_encrypted(val)
                for val in (phone, id_card, med_no)
            )
            if needs_enc:
                stats["patients_encrypted"] += 1
                if not dry_run:
                    conn.execute(
                        text(
                            "UPDATE patients SET phone = :p, id_card = :ic, medical_card_no = :mc WHERE id = :id"
                        ),
                        {
                            "p": encrypt_field(phone),
                            "ic": encrypt_field(id_card),
                            "mc": encrypt_field(med_no),
                            "id": pid,
                        },
                    )

        # 2. Chat messages raw inspection
        msg_rows = conn.execute(text("SELECT id, content FROM chat_messages")).fetchall()
        for mid, content in msg_rows:
            stats["messages_scanned"] += 1
            if content and not is_encrypted(content):
                stats["messages_encrypted"] += 1
                if not dry_run:
                    conn.execute(
                        text("UPDATE chat_messages SET content = :c WHERE id = :id"),
                        {"c": encrypt_field(content), "id": mid},
                    )

    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Encrypt legacy plaintext PII columns using AES-256-GCM.")
    parser.add_argument("--dry-run", action="store_true", help="Count unencrypted rows without modifying the database.")
    args = parser.parse_args()

    res = backfill_encryption(dry_run=args.dry_run)
    mode = "DRY-RUN" if args.dry_run else "APPLIED"
    print(f"[{mode}] backend={active_db_backend} result={res}")


if __name__ == "__main__":
    main()
