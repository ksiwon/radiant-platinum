// 원작 그림으로 그리는 방의 **색을 낮춘다** (감사 2026-12-25 V3)
//
// 원작 실내 그림은 DS 화면에 맞춘 원색이다. 대개는 BDSP 방이 대신 서지만, 방 생김이 달라 원작 그림으로 남긴 곳
// (`BdspRoom.MISFIT_ROOMS`) 가운데 포켓몬리그 로비는 벽이 순청 · 바닥 띠가 순적이라, 그 위에 선 BDSP 사람과 석상이 오려 붙인
// 것처럼 떴다. 그림을 새로 그리지 않고 **채도만** 낮춘다 — 무늬와 배치는 원작 그대로다.
//
// ⚠️ **묶음 그림(`TexSheet`)은 안 건드린다.** 레시피가 그림을 픽셀 해시로 찾으므로(`visual/recipes`의 `regionHashes`) 거기를
// 바꾸면 석상 · 화분을 못 알아본다. 재질이 제 몫으로 잘라 낸 조각(`ownMap`)만 바꾼다
import { DataTexture, type Color, type Material, type Texture } from 'three'

interface RoomTone {
  /** 남길 채도 (0 회색 · 1 그대로) */
  saturation: number
}

/** 행렬 번호 → 색. 144 = `C10R0101` 포켓몬리그 로비 */
const ROOM_TONES: ReadonlyMap<number, RoomTone> = new Map([
  [144, { saturation: 0.55 }],
])

export function roomToneOf(matrix: number): RoomTone | null {
  return ROOM_TONES.get(matrix) ?? null
}

/**
 * 한 색의 채도를 낮춘다. 밝기 축은 **휘도와 최댓값의 가운데**다 — 휘도만 쓰면 파랑(0.07)이 거의 검정으로 가라앉는다
 */
export function toneColor(r: number, g: number, b: number, tone: RoomTone): [number, number, number] {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const grey = (luma + Math.max(r, g, b)) / 2
  const s = tone.saturation
  return [grey + (r - grey) * s, grey + (g - grey) * s, grey + (b - grey) * s]
}

function tonePixels(data: Uint8Array | Uint8ClampedArray, tone: RoomTone): void {
  for (let i = 0; i + 3 < data.length; i += 4) {
    const [r, g, b] = toneColor(data[i]!, data[i + 1]!, data[i + 2]!, tone)
    data[i] = Math.round(r); data[i + 1] = Math.round(g); data[i + 2] = Math.round(b)
  }
}

/** 이미 낮춘 재질. 한 배치 안에서 여러 청크가 같은 재질을 나눠 쓴다 — 두 번 낮추지 않는다 */
const toned = new WeakSet<Material>()

/** 그 방의 재질들을 제자리에서 낮춘다. 제 그림(`userData.ownsMap`)이 아니면 그림은 안 건드린다 */
export function toneMaterials(materials: readonly Material[], tone: RoomTone): void {
  for (const m of materials) {
    if (toned.has(m)) continue
    toned.add(m)
    const { map, color } = m as { map?: Texture | null, color?: Color }
    if (map == null) {
      // 그림이 없으면 확산색이 유일한 색이다
      if (color) color.setRGB(...toneColor(color.r, color.g, color.b, tone))
      continue
    }
    if (m.userData.ownsMap !== true || !(map instanceof DataTexture)) continue
    const data = map.image.data as Uint8Array | Uint8ClampedArray | null
    if (data == null) continue
    tonePixels(data, tone)
    map.needsUpdate = true
  }
}

/** 소품의 벽 띠는 모델끼리 나눠 쓰는 그림이라 사본을 낮춘다 */
export function tonedStrip(strip: Texture, tone: RoomTone): Texture {
  if (!(strip instanceof DataTexture)) return strip
  const image = strip.image as { data: Uint8Array | Uint8ClampedArray | null, width: number, height: number }
  if (image.data == null) return strip
  const data = new Uint8Array(image.data)
  tonePixels(data, tone)
  const made = new DataTexture(data, image.width, image.height)
  made.name = strip.name
  made.colorSpace = strip.colorSpace
  made.wrapS = strip.wrapS
  made.wrapT = strip.wrapT
  made.magFilter = strip.magFilter
  made.minFilter = strip.minFilter
  made.generateMipmaps = false
  made.needsUpdate = true
  return made
}
