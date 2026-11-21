"""Inject custom splash into build settings.json (CLI may skip customSplash)."""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

ROOT = Path(r"D:\Workspace\taptap-games\merge-pets")
SPLASH = ROOT / "design" / "xinghe-splash.png"
TARGETS = [
    ROOT / "build" / "android" / "assets" / "src" / "settings.json",
    ROOT / "build" / "android" / "data" / "src" / "settings.json",
]

BG = {
    "x": 0.08627450980392157,
    "y": 0.10980392156862745,
    "z": 0.16470588235294117,
    "w": 1.0,
}


def main() -> int:
    raw = SPLASH.read_bytes()
    b64 = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
    splash = {
        "displayRatio": 1,
        "totalTime": 2000,
        "logo": {"type": "none"},
        "background": {"type": "custom", "color": BG, "base64": b64},
        "watermarkLocation": "default",
        "autoFit": True,
    }
    ok = 0
    for path in TARGETS:
        if not path.is_file():
            print("skip missing", path)
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        data["splashScreen"] = splash
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        print("patched", path)
        ok += 1
    if ok == 0:
        print("no settings.json patched", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
