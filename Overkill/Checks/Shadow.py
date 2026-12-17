"""Catch common UE C4458 declarations without needing the Unreal SDK."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[1] / "Source" / "Overkill"
header = (root / "Foundry.h").read_text(encoding="utf-8")
runner = header.split("class AFoundryRunner :", 1)[1].split("\n};", 1)[0]
# Known inherited fields plus direct, one-line data declarations in the runner.
members = {"Mesh", "Children", "RootComponent", "Owner", "Controller", "Role"}
for line in runner.replace("UPROPERTY() ", "").splitlines():
    if not re.match(r"^    \w", line) or "(" in line or ";" not in line:
        continue
    line = re.sub(r"<.*>", "", line)
    for declarator in line.split(";")[0].split(","):
        name = re.search(r"(\w+)\s*$", re.split(r"[={\[]", declarator)[0])
        if name:
            members.add(name[1])

decl = re.compile(
    r"\b(?:auto|bool|double|float|int|int32|uint32|V|F\w+|U\w+|TArray<[^;]+>)"
    r"\s*[*&]*\s+(\w+)\s*(?=[;=,):{])"
)

def conflicts(line):
    return [name for name in decl.findall(line.split("//")[0]) if name in members]

assert conflicts("FHitResult Nearby;") == ["Nearby"]
assert conflicts("for(auto* Mesh:Unit.Pieces)") == ["Mesh"]
assert conflicts("TArray<USceneComponent*> Children;") == ["Children"]
assert not conflicts("FHitResult PaintSurfaceHit;")
errors = []
for filename in ("Foundry.cpp", "DistrictZero.inl"):
    body = (root / filename).read_text(encoding="utf-8")
    if filename == "Foundry.cpp":
        body = body.split("void AFoundryHud::DrawHUD", 1)[0]
    for number, line in enumerate(body.splitlines(), 1):
        for name in conflicts(line):
            errors.append(f"{filename}:{number}: local '{name}' shadows a runner member")
if errors:
    raise SystemExit("\n".join(errors))
print("OVERKILL_SHADOW_CHECK_OK")
