// 카메라에서 주인공 **몸**까지 그은 선이 실제 면에 막히는가
//
// 상자로 재면 처마 밑이나 디딤판 위에 선 것도 「가렸다」가 된다. 관문(`fieldFade`)과 장막 체육관의 레일(`gymRails`)은 몸의 여러 자리로
// 선을 긋고 삼각형에 맞춰 본다
import { Vector3, type Box3, type BufferGeometry, type Matrix4 } from 'three'

/** 겨눔점(발 + 1.2칸)에서 본 몸의 높이들 — 발목 · 가슴 · 머리 */
const HEIGHTS = [-0.9, -0.3, 0.3]
/** 몸의 좌우 자리 (칸) */
const SIDES = [-0.3, 0, 0.3]
/** 몸에 이만큼(칸) 안으로 붙은 면은 가린 것으로 안 친다 — 문설주 옆에 선 것이다 */
const TOUCH = 0.35
/** 재는 선의 수 */
export const BODY_LINES = HEIGHTS.length * SIDES.length

/** 지오메트리를 월드 삼각형으로 편다 — 삼각형마다 꼭짓점 셋(xyz) */
export function worldTriangles(g: BufferGeometry, matrix: Matrix4): Float32Array {
  const pos = g.getAttribute('position')
  const n = g.index?.count ?? pos.count
  const out = new Float32Array(n * 3)
  const v = new Vector3()
  for (let i = 0; i < n; i++) v.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i).applyMatrix4(matrix).toArray(out, i * 3)
  return out
}

/** 반직선이 삼각형 `tris[at..]`에 닿는 거리. 안 닿으면 음수 (Möller–Trumbore · 앞뒷면을 안 가린다) */
function reach(o: Vector3, d: Vector3, t: Float32Array, at: number): number {
  const ax = t[at]!, ay = t[at + 1]!, az = t[at + 2]!
  const ux = t[at + 3]! - ax, uy = t[at + 4]! - ay, uz = t[at + 5]! - az
  const wx = t[at + 6]! - ax, wy = t[at + 7]! - ay, wz = t[at + 8]! - az
  const px = d.y * wz - d.z * wy, py = d.z * wx - d.x * wz, pz = d.x * wy - d.y * wx
  const det = ux * px + uy * py + uz * pz
  if (Math.abs(det) < 1e-9) return -1
  const sx = o.x - ax, sy = o.y - ay, sz = o.z - az
  const u = (sx * px + sy * py + sz * pz) / det
  if (u < 0 || u > 1) return -1
  const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux
  const v = (d.x * qx + d.y * qy + d.z * qz) / det
  if (v < 0 || u + v > 1) return -1
  return (wx * qx + wy * qy + wz * qz) / det
}

/** 선분 a→b가 상자를 지나는가 */
export function crossesBox(b: Box3, from: Vector3, x: number, y: number, z: number): boolean {
  let t0 = 0, t1 = 1
  for (const [o, d, lo, hi] of [
    [from.x, x - from.x, b.min.x, b.max.x], [from.y, y - from.y, b.min.y, b.max.y], [from.z, z - from.z, b.min.z, b.max.z],
  ] as const) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue }
    const p = (lo - o) / d, q = (hi - o) / d
    t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q))
    if (t0 > t1) return false
  }
  return true
}

/** 몸으로 그은 선 가운데 상자를 지나는 수 — 창이 뚫린 건물은 면으로만 재면 창틈으로 새어 화면을 덮은 채 남는다 */
export function linesThrough(box: Box3, eye: Vector3, aim: Vector3): number {
  let n = 0
  for (const h of HEIGHTS) for (const s of SIDES) if (crossesBox(box, eye, aim.x + s, aim.y + h, aim.z)) n++
  return n
}

const dir = new Vector3()

/** 몸으로 그은 선 `BODY_LINES`개 중 `tris`에 막힌 수. `aim`은 겨눔점(발 + 1.2칸)이다 */
export function blockedLines(tris: Float32Array, eye: Vector3, aim: Vector3): number {
  let blocked = 0
  for (const h of HEIGHTS) {
    for (const s of SIDES) {
      dir.set(aim.x + s, aim.y + h, aim.z).sub(eye)
      const far = dir.length() - TOUCH
      dir.normalize()
      for (let i = 0; i < tris.length; i += 9) {
        const d = reach(eye, dir, tris, i)
        if (d > 0 && d < far) { blocked++; break }
      }
    }
  }
  return blocked
}
