// 방 벽 그림에 **구워진 얼룩**을 지운다 (docs/orders/VISUAL_20260929.md · GAPS E1)
//
// BDSP는 벽 그림 한 장에 창 둘레의 커튼 그림자 같은 것을 같이 구워 두었고, 북쪽 벽에서는 창 · 커튼 · 시계가 그 자리를 가린다.
// 우리가 남쪽 벽을 북쪽 벽의 거울로 세우면(`roomShell`) 가려지던 그림이 드러나 벽 한가운데 회색 삼각형 둘이 선다 —
// 주인공 방 2층(`t01r0202`)의 벽 그림 `M_RO_001_Wall_01_2F`(512²)의 (313~353, 63~140)이 그 삼각형이다.
//
// 지우는 길은 **한 판자 폭 옆의 깨끗한 그림을 덮어 쓰는 것**이다 — 판자 줄 간격이 37텍셀이라 한 폭(37) 왼쪽이 같은 판자 무늬다.
// 값의 근거: 벽 그림에서 판자 세로 줄이 x 315 · 352에 서고(간격 37), 삼각형은 그 두 줄 사이(x 313~353)에 y 63~140으로 든다.
//
// **바깥 건물의 뒷벽**도 같은 길로 메운다 (감사 2026-12-25 V6). BDSP는 고정 부감이라 봉신마을 사당과 집의 뒷벽을 무늬 없는 어두운
// 한 색으로 칠해 두었다. 1인칭으로 뒤에 서면 그늘까지 겹쳐 검은 구멍으로 보인다. 같은 그림 안의 나무 판자를 그 칸에 옮긴다.
// 값의 근거: `area005.glb`에서 북쪽을 보는 뒷벽 삼각형의 UV — 사당(z 527.46) u 0.760~0.883 · v 0.203~0.358, 집(z 513.31)
// u 0.289~0.384 · v 0.272~0.321에 512를 곱하고 밉맵이 번질 두 텍셀을 둘렀다. 두 칸 다 그 벽만 쓰는 조각이다.
// 옮기는 판자는 밝은 것(밝기 140쯤)을 고른다 — 뒷벽은 북쪽이라 늘 그늘이고, 중간 회색(90)을 옮겼더니 여전히 검은 면으로 보였다
import { CanvasTexture, Mesh, type Material, type MeshStandardMaterial, type Object3D, type Texture } from 'three'

interface Stain {
  /** 재질 이름 (정규식) */
  material: RegExp
  /** 지울 상자 — 텍셀 [x, y, 폭, 높이] */
  rect: readonly [number, number, number, number]
  /** 그 상자를 덮을 깨끗한 그림 — 텍셀 [x, y] 또는 [x, y, 폭, 높이]. 크기를 주면 상자에 맞춰 늘인다 */
  from: readonly [number, number, number?, number?]
}

/**
 * 여러 마을이 같이 쓰는 통나무집 — `area002` · `003` · `005`에 같은 그림으로 들어 있다. 뒷벽(z −2.68) UV가 x 472~508 · y 99~134의
 * 한 색(65,65,65)이다
 */
const LOG_HOUSE: Stain = { material: /_C_001_House_01$/, rect: [470, 97, 40, 39], from: [368, 345, 72, 72] }

/** 방 · 지역 이름 → 얼룩 */
const ROOM_STAINS: Readonly<Record<string, readonly Stain[]>> = {
  t01r0202: [{ material: /Wall_01_2F/, rect: [313, 63, 41, 78], from: [276, 63] }],
  area002: [LOG_HOUSE],
  area003: [LOG_HOUSE],
  area005: [
    LOG_HOUSE,
    { material: /_shrine_01$/, rect: [387, 102, 67, 84], from: [130, 19, 67, 56] },
    { material: /T_011_House_02$/, rect: [146, 137, 53, 30], from: [438, 262, 53, 60] },
  ],
}

/** 방 · 지역의 얼룩을 지운다. 지운 그림 수를 돌려준다 — 그림이 나눠 쓰이면 한 번만 지운다 */
export function repaintStains(root: Object3D, room: string): number {
  const stains = ROOM_STAINS[room]
  if (!stains || typeof document === 'undefined') return 0
  const done = new Set<Texture>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) {
      const map = (m as MeshStandardMaterial).map
      if (!map || done.has(map)) continue
      for (const s of stains) {
        if (!s.material.test(m.name)) continue
        const image = map.image as CanvasImageSource & { width: number, height: number }
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const g = canvas.getContext('2d')
        if (!g) continue
        g.drawImage(image, 0, 0)
        const [x, y, w, h] = s.rect
        g.drawImage(canvas, s.from[0], s.from[1], s.from[2] ?? w, s.from[3] ?? h, x, y, w, h)
        const painted = new CanvasTexture(canvas)
        painted.flipY = map.flipY
        painted.colorSpace = map.colorSpace
        painted.wrapS = map.wrapS
        painted.wrapT = map.wrapT
        painted.magFilter = map.magFilter
        painted.minFilter = map.minFilter
        painted.anisotropy = map.anisotropy
        ;(m as MeshStandardMaterial).map = painted
        m.needsUpdate = true
        done.add(map)
      }
    }
  })
  return done.size
}
