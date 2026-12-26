import { describe, expect, it } from 'vitest'
import { BoxGeometry, Matrix4, Vector3 } from 'three'
import { veiled } from './BagFade'
import { blockedLines, worldTriangles } from './bodyLine'

describe('샌드백이 주인공을 가릴 때만 옅어진다', () => {
  // 폭 1칸 · 높이 1.9칸 몸통. 방 카메라는 주인공 뒤 3.1칸 · 위 5.55칸이다
  const bag = worldTriangles(new BoxGeometry(1, 1.9, 1).translate(0, 0.95, 0), new Matrix4())
  const chain = worldTriangles(new BoxGeometry(0.3, 2.2, 0.3).translate(0, 3, 0), new Matrix4())
  const lines = (tris: Float32Array, x: number, z: number): number =>
    blockedLines(tris, new Vector3(x, 5.55, z + 3.1), new Vector3(x, 1.2, z))

  it('바로 북쪽에 서면 가린다', () => {
    expect(veiled(false, lines(bag, 0, -1))).toBe(true)
    expect(veiled(false, lines(chain, 0, -1.8))).toBe(true)
  })

  it('남쪽 · 옆 · 멀리에서는 그대로다', () => {
    for (const [x, z] of [[0, 1], [1.2, 0], [0, -4]] as const) expect(veiled(false, lines(bag, x, z))).toBe(false)
  })

  it('경계에서 안 깜빡인다 — 한 선만 막혔을 때는 하던 대로다', () => {
    expect(veiled(false, 1)).toBe(false)
    expect(veiled(true, 1)).toBe(true)
    expect(veiled(true, 0)).toBe(false)
  })
})
