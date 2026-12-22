"""A photo of the catalog for the browser build.

On a phone, Python needs a few seconds to wake up (Pyodide). The home
screen must not wait for it, so it first shows this photo of
``GET /api/catalog`` as a new player sees it. Rebuild after adding or
renaming a game::

    python -m strategy_lab.web.snapshot
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

SNAPSHOT = Path(__file__).resolve().parents[2] / "web" / "assets" / "catalog.json"


def build() -> dict:
    from strategy_lab.core import registry
    from strategy_lab.web.app import create_app

    with tempfile.TemporaryDirectory() as d:
        client = create_app(d).test_client()
        cat = client.get("/api/catalog").get_json()
        prof = client.get("/api/profile").get_json()
    cat["broken"] = {}
    # Games on OpenSpiel (C++) do not exist in the browser build.
    native = {g.id for g in registry.games() if hasattr(sys.modules[g.__module__], "pyspiel")}
    for ch in cat["chapters"]:
        for fam in ch["families"]:
            for g in fam["games"]:
                g["native"] = g["id"] in native
    prof["profile"]["created"] = 0
    return {"catalog": cat, "profile": {k: prof[k] for k in ("profile", "progress")}}


if __name__ == "__main__":
    SNAPSHOT.write_text(json.dumps(build(), ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"wrote {SNAPSHOT} ({SNAPSHOT.stat().st_size // 1024} KB)")
