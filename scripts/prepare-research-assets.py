"""Copy only the research icons referenced by calculator data."""
import json
import re
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
target = root / "assets" / "research"
target.mkdir(parents=True, exist_ok=True)
data = json.loads((root / "data/research-trees.json").read_text(encoding="utf-8"))
names = {node["icon"].split("/")[-1] for tree in data["trees"] for node in tree["nodes"] if node.get("icon")}
for name in sorted(names):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", name):
        raise ValueError(f"Invalid research icon identifier: {name}")
    file = source / (name + ".png")
    if not file.is_file() or file.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Missing or invalid PNG: {file}")
    shutil.copyfile(file, target / file.name)
print(f"Verified and staged {len(names)} research icons.")
