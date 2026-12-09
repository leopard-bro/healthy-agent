"""Pytest configuration adding backend/ to sys.path and isolating test DB."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Use an isolated SQLite DB for pytest runs so dev DB stays pristine
TEST_DB = ROOT / "tests" / "test_opencha.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["OPENCHA_DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["OPENCHA_LLM_MODE"] = "offline"
os.environ["OPENCHA_EMBEDDING_MODE"] = "deterministic"
os.environ["OPENCHA_CHROMA_EPHEMERAL"] = "true"
os.environ["OPENCHA_DEV_FALLBACK"] = "true"
