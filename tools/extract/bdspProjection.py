"""월드 평면에 펴는 땅 · 절벽 재질 표를 굽는다 (`src/scene/bdspProjection.gen.ts`).

    py -3.13 tools/extract/bdspProjection.py

BDSP 지형 셰이더(`Delphis/Map/Standard`)는 `_MainTex_ProjS`(「MainTex Projection Enable」) · `_LayerTex_ProjS`가 1인 재질의 그림을
메시 UV가 아니라 **월드 x · z**로 편다. 그런 재질의 메시 UV는 아무도 안 보므로 한 점에 몰려 있다 — 그대로 그리면 풀밭 · 흙길 · 절벽이
무늬 없는 한 색이 된다. 여기서 뽑는 것은 재질 이름마다의 배율 · 오프셋 · 축 바꿈(`_UVSwap`)뿐이다.

- 밑그림을 고르는 규칙은 굽는 쪽(`src/import/bdsp/arena.ts`의 `layered`)과 같다: `_MainTex`가 없거나 `_ColorIntensity`가 0이고
  더하는 재질이 아니면 `_LayerTex`가 색이다.
- `_ProjRGBOnly`(색만 펴고 알파는 메시 UV) 재질은 펴지 않는다 — 오려 낸 가장자리(`CliffSnow` · `PondGrass`)라 알파가 모양이고 색은 거의
  한 색이다. 이름만 따로 싣는다(`TRIMS`) — 밑의 절벽 · 땅과 같은 평면이라 실행 쪽이 살짝 띄운다.
- 같은 이름이 번들마다 다른 값을 들면 멈춘다 (2026-12-26 — 번들 631개 · 어긋난 이름 0).
"""
from __future__ import annotations

import sys
from pathlib import Path

import UnityPy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from tools.raw.sources import require_dir  # noqa: E402

sys.stdout.reconfigure(encoding="utf-8")

OUT = ROOT / "src" / "scene" / "bdspProjection.gen.ts"
#: 우리가 세우는 것만 — 지하통로(`underground` · `ugasset`)는 안 쓴다
FOLDERS = ("fields", "prefab_map")
ADD_SRC, ADD_DST = 5.0, 1.0

HEAD = """// `tools/extract/bdspProjection.py`가 굽는다 — 손으로 고치지 않는다
//
// 재질 이름 → [배율 x, 배율 y, 오프셋 x, 오프셋 y, 축 바꿈]. 뜻은 `bdspProjection.ts`가 적는다
export const PROJECTED: Readonly<Record<string, readonly [number, number, number, number, 0 | 1]>> = {
"""


def short(v: float) -> str:
    return f"{round(v, 4) + 0.0:g}"


def main() -> None:
    root = require_dir("bdsp.environments")
    table: dict[str, tuple] = {}
    trims: set[str] = set()
    files = [f for d in FOLDERS for f in sorted((root / d).rglob("*")) if f.is_file()]
    for f in files:
        for obj in UnityPy.load(str(f)).objects:
            if obj.type.name != "Material":
                continue
            d = obj.read_typetree()
            saved = d["m_SavedProperties"]
            fl, te = dict(saved["m_Floats"]), dict(saved["m_TexEnvs"])
            has = {k for k, v in te.items() if v["m_Texture"]["m_PathID"] != 0}
            if fl.get("_ProjRGBOnly"):
                trims.add(d["m_Name"])
                continue
            add = fl.get("_SrcBlend") == ADD_SRC and fl.get("_DstBlend") == ADD_DST
            layer = "_LayerTex" in has and ("_MainTex" not in has or fl.get("_ColorIntensity", 1.0) == 0) and not add
            slot = "_LayerTex" if layer else "_MainTex"
            if slot not in has or not fl.get(f"{slot}_ProjS"):
                continue
            s, o = te[slot]["m_Scale"], te[slot]["m_Offset"]
            row = (short(s["x"]), short(s["y"]), short(o["x"]), short(o["y"]), int(bool(fl.get("_UVSwap"))))
            name = d["m_Name"]
            if table.setdefault(name, row) != row:
                raise SystemExit(f"{name}: 번들마다 값이 다르다 {table[name]} ≠ {row} ({f.name})")
    body = "".join(f"  {n}: [{', '.join(map(str, r))}],\n" for n, r in sorted(table.items()))
    tail = "/** 땅 · 절벽 위에 덧댄 오려 낸 가장자리 */\nexport const TRIMS: ReadonlySet<string> = new Set([\n"
    tail += "".join(f"  '{n}',\n" for n in sorted(trims)) + "])\n"
    OUT.write_text(HEAD + body + "}\n" + tail, encoding="utf-8", newline="\n")
    print(f"{OUT.relative_to(ROOT)} — 번들 {len(files)}개 · 재질 {len(table)}개 · 가장자리 {len(trims)}개")


if __name__ == "__main__":
    main()
