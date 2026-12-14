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
# Original category sprite identifiers from pinned techtrees_final.json.
names.update(["researchcenters_pic_701","researchcenters_pic_702","researchcenters_pic_703","researchcenters_pic_709","researchcenters_pic_704","researchcenters_pic_801","researchcenters_pic_705","researchcenters_pic_710","researchcenters_pic_708","researchcenters_pic_711","researchcenters_pic_802","researchcenters_pic_804","researchcenters_pic_803","tech_amigo1_05","tech_4_17"])
for name in sorted(names):
    if not re.fullmatch(r"[a-zA-Z0-9_-]+", name):
        raise ValueError(f"Invalid research icon identifier: {name}")
    file = source / (name + ".png")
    if not file.is_file() or file.read_bytes()[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Missing or invalid PNG: {file}")
    shutil.copyfile(file, target / file.name)
print(f"Verified and staged {len(names)} research icons.")
