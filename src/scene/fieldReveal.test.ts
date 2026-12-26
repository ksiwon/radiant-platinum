// 먼 지역을 조금씩 내보이기 (`fieldReveal` 머리말)
import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three'
import { revealGradually } from './fieldReveal'

function area(n: number): { root: Group, meshes: Mesh[] } {
  const root = new Group()
  const meshes = Array.from({ length: n }, (_, i) => {
    const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
    m.position.set((n - i) * 10, 0, 0)
    root.add(m)
    return m
  })
  return { root, meshes }
}
const shown = (meshes: readonly Mesh[]): number => meshes.filter((m) => m.visible).length

describe('먼 지역을 조금씩 내보이기', () => {
  it('다 끄고 시작해 가까운 것부터 켠다', () => {
    const { root, meshes } = area(20)
    const r = revealGradually(root, 0, 0)
    expect(shown(meshes)).toBe(0)
    r.step(16)
    const on = meshes.filter((m) => m.visible)
    expect(on.length).toBeGreaterThan(0)
    expect(on.length).toBeLessThan(20)
    const nearest = [...meshes].sort((a, b) => a.position.x - b.position.x).slice(0, on.length)
    expect(new Set(on)).toEqual(new Set(nearest))
  })

  it('프레임이 길어지면 몫을 줄이고 짧으면 늘린다 · 하나는 꼭 켠다', () => {
    const { root } = area(60)
    const r = revealGradually(root, 0, 0)
    const took = (ms: number): number => { const was = r.left(); r.step(ms); return was - r.left() }
    const fast = [16, 16, 16, 16, 16, 16].map(took)
    expect(fast.at(-1)!).toBeGreaterThan(fast[0]!)
    expect([60, 60, 60, 60].map(took).at(-1)).toBe(1)
  })

  it('화면이 느려도 다섯 초 안에 다 켠다', () => {
    for (const ms of [16, 60, 150, 1200]) {
      const { root } = area(900)
      const r = revealGradually(root, 0, 0)
      let spent = 0
      while (r.left() > 0) { r.step(ms); spent += ms }
      expect(spent, `${ms}ms`).toBeLessThanOrEqual(5_000 + ms)
    }
  })

  it('원래 꺼져 있던 것과 판 표식은 안 건드리고, 마치면 다 켜져 있다', () => {
    const { root, meshes } = area(6)
    meshes[0]!.visible = false
    const r = revealGradually(root, 0, 0, [meshes[1]!])
    expect(meshes[1]!.visible).toBe(true)
    expect(r.left()).toBe(4)
    r.finish()
    expect(r.left()).toBe(0)
    expect(shown(meshes)).toBe(5)
    expect(meshes[0]!.visible).toBe(false)
  })
})
