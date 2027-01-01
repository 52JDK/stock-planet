"""Publish a self-contained first load and atomic, versioned market updates."""
from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def atomic(path, payload):
    pending = path.with_suffix(".tmp")
    pending.write_bytes(payload)
    pending.replace(path)


def heartbeat(directory: Path, stamp: str) -> None:
    """The scheduler is progressing even when no markets have changed."""
    path = directory / "manifest.json"
    manifest = json.loads(path.read_bytes())
    manifest["heartbeatAt"] = stamp
    atomic(path, encode(manifest))


def publish(directory: Path, snapshot: dict) -> None:
    chunks = directory / "markets"
    chunks.mkdir(parents=True, exist_ok=True)
    manifest = {key: value for key, value in snapshot.items() if key != "markets"}
    # Do not expose upstream error messages or local paths on the public endpoint.
    manifest["marketMeta"] = {
        key: {**meta, "lastError": "unavailable" if meta.get("lastError") else None}
        for key, meta in snapshot["marketMeta"].items()
    }
    versions = {}
    for market, rows in snapshot["markets"].items():
        data = encode(rows)
        version = hashlib.sha256(data).hexdigest()[:24]
        versions[market] = version
        target = chunks / f"{market}-{version}.json"
        if not target.exists():
            atomic(target, data)
    manifest["versions"] = versions
    manifest["revision"] = hashlib.sha256(encode(manifest)).hexdigest()[:24]
    current = directory / "manifest.json"
    body = encode(manifest)
    if current.exists() and (directory / "snapshot.json").exists():
        try:
            if json.loads(current.read_bytes()).get("revision") == manifest["revision"]:
                return
        except (ValueError, AttributeError):
            pass  # Repair a corrupt manifest on the next publish.
    atomic(directory / "snapshot.json", encode({**manifest, "markets": snapshot["markets"]}))
    atomic(current, body)
    # Keep old chunks for clients already fetching the previous revision.
    active = {f"{key}-{value}.json" for key, value in versions.items()}
    cutoff = time.time() - 3600
    for path in chunks.glob("*-*.json"):
        if path.name not in active and path.stat().st_mtime < cutoff:
            path.unlink()
