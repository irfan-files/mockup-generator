import json
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS device_profiles (
    id TEXT PRIMARY KEY,
    brand TEXT NOT NULL,
    series TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT '',
    validated INTEGER NOT NULL DEFAULT 0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    payload_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artworks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    filename TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Custom',
    tags_json TEXT NOT NULL DEFAULT '[]',
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS calibration_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id TEXT NOT NULL,
    version INTEGER NOT NULL,
    validated INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS render_jobs (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    artwork_id TEXT NOT NULL,
    status TEXT NOT NULL,
    output_path TEXT,
    error TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS batch_jobs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mode TEXT NOT NULL,
    status TEXT NOT NULL,
    total INTEGER NOT NULL,
    completed INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    log_text TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    finished_at TEXT
);

CREATE TABLE IF NOT EXISTS render_history (
    id TEXT PRIMARY KEY,
    batch_id TEXT,
    device_id TEXT NOT NULL,
    artwork_id TEXT NOT NULL,
    output_path TEXT NOT NULL,
    format TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    validated_profile INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS worker_status (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    worker_url TEXT NOT NULL,
    online INTEGER NOT NULL DEFAULT 0,
    last_checked TEXT,
    info_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL
);
"""


class StudioDatabase:
    def __init__(self, db_path: str = "./data/garskin.db") -> None:
        self.path = Path(db_path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.path))
        conn.row_factory = sqlite3.Row
        return conn

    def _init(self) -> None:
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)
            conn.commit()

    def upsert_device(self, device: Dict[str, Any]) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO device_profiles (id, brand, series, model, variant, validated, is_demo, version, payload_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    brand=excluded.brand,
                    series=excluded.series,
                    model=excluded.model,
                    variant=excluded.variant,
                    validated=excluded.validated,
                    is_demo=excluded.is_demo,
                    version=excluded.version,
                    payload_json=excluded.payload_json,
                    updated_at=excluded.updated_at
                """,
                (
                    device["id"],
                    device["brand"],
                    device.get("series", ""),
                    device["model"],
                    device.get("variant", ""),
                    1 if device.get("validated") else 0,
                    1 if device.get("is_demo") else 0,
                    int(device.get("version", 1)),
                    json.dumps(device),
                    device.get("updated_at", ""),
                ),
            )
            conn.commit()

    def list_devices(self) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT payload_json FROM device_profiles ORDER BY brand, model").fetchall()
            return [json.loads(r["payload_json"]) for r in rows]

    def get_device(self, device_id: str) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute("SELECT payload_json FROM device_profiles WHERE id = ?", (device_id,)).fetchone()
            return json.loads(row["payload_json"]) if row else None

    def backup_to(self, target_path: str) -> str:
        dest = Path(target_path)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as src, sqlite3.connect(str(dest)) as dst:
            src.backup(dst)
        return str(dest)
