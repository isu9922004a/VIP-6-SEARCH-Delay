"""Preserve the collected official snapshot before rolling latest."""
import datetime
import json
from pathlib import Path
import shutil

root = Path("data/fundamental-check")
archive = root / "archive"
latest = root / "latest.json"
doc = json.loads(latest.read_text(encoding="utf-8"))
if doc.get("schema") != "FUNDAMENTAL_CHECK_V953" or not isinstance(doc.get("rows"), dict):
    raise ValueError("unexpected official fundamentals snapshot shape")
date = datetime.date.fromisoformat(doc["asOf"]).isoformat()
if date != doc["asOf"]:
    raise ValueError("unqualified collection date")
archive.mkdir(exist_ok=True)
target = archive / (date + ".json")
if not target.exists():
    shutil.copyfile(latest, target)
dates = sorted(p.stem for p in archive.glob("????-??-??.json")
               if datetime.date.fromisoformat(p.stem).isoformat() == p.stem)
(root / "archive-index.json").write_text(
    json.dumps({"schema": "FUNDAMENTAL_CHECK_ARCHIVE_V1", "dates": dates},
               separators=(",", ":")) + "\n", encoding="utf-8")
