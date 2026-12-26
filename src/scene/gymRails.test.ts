// 장막 체육관 천장 레일 (`gymRails` 머리말)
import { describe, expect, it } from 'vitest'
import { BufferGeometry, Float32BufferAttribute, MeshBasicMaterial, Vector3 } from 'three'
import { easeLane, findRails, hideLanes, lanesInWay, railPieces } from './gymRails'

const named = (name: string): MeshBasicMaterial => { const m = new MeshBasicMaterial(); m.name = name; return m }
const NONE = new Set<number>()

/** 바닥 한 장 + 남북 레일(x 23.5) + 동서 레일(z 7.5) + 둘이 만나는 이음매 */
function gym(): { g: BufferGeometry, materials: MeshBasicMaterial[] } {
  const quad = (x0: number, x1: number, y: number, z0: number, z1: number): number[] =>
    [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1]
  const at = [
    ...quad(0, 26, 0, 0, 31),
    ...quad(23.44, 23.56, 4.75, 7.5, 29.5), ...quad(6.8, 23.4, 4.75, 7.44, 7.56),
    ...quad(23.4, 23.6, 4.9, 7.4, 7.6),
  ]
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(at, 3))
  g.setIndex([...Array(at.length / 3).keys()])
  g.addGroup(0, 6, 0); g.addGroup(6, 12, 1); g.addGroup(18, 6, 2)
  return { g, materials: [named('gym07floor'), named('gym07sen'), named('gym07wall1')] }
}
/** 방 카메라 — 주인공 뒤 3.1칸 · 위 5.55칸 */
const eye = (x: number, z: number): Vector3 => new Vector3(x, 5.55, z + 3.1)
const flat = (g: BufferGeometry): number => {
  let n = 0
  for (let i = 0; i < g.index!.count; i += 3) if (g.index!.getX(i) === g.index!.getX(i + 1)) n++
  return n
}

describe('장막 체육관 레일', () => {
  it('곧은 줄마다 가르고, 레일 그림이 없는 땅은 건드리지 않는다', () => {
    const { g, materials } = gym()
    expect(findRails(g, materials)?.lanes).toHaveLength(2)
    expect(findRails(g, materials)?.tris).toHaveLength(6)
    expect(findRails(g, [named('a'), named('b'), named('c')])).toBeNull()
  })

  it('레일 밑에 서면 그 줄만 접고, 비키면 원래 색인으로 돌아온다', () => {
    const { g, materials } = gym()
    const before = [...g.index!.array]
    const rails = findRails(g, materials)!
    const under = lanesInWay(rails, eye(23.5, 12.5), new Vector3(23.5, 0, 12.5), NONE)
    expect(under.size).toBe(1)
    hideLanes(g, rails, under)
    expect(flat(g), '남북 줄 둘과 이음매 둘').toBe(4)
    const away = lanesInWay(rails, eye(21.5, 12.5), new Vector3(21.5, 0, 12.5), under)
    expect(away.size).toBe(0)
    hideLanes(g, rails, away)
    expect([...g.index!.array]).toEqual(before)
  })

  it('경계에서 깜빡이지 않는다 — 걷은 줄은 조금 더 비켜야 돌아온다', () => {
    const { g, materials } = gym()
    const rails = findRails(g, materials)!
    const x = 23.5 + 0.3
    // 카메라가 주인공과 같은 줄이라 옆으로 비킨 만큼 레일도 비킨다
    const at = [eye(x, 12.5), new Vector3(x, 0, 12.5)] as const
    const fresh = lanesInWay(rails, ...at, NONE)
    const kept = lanesInWay(rails, ...at, new Set([0]))
    expect([fresh.size, kept.size]).toEqual([0, 1])
  })
})

// 레일이 한 프레임에 사라졌다 나타났다 — 접은 자리에 반투명한 레일이 겹쳐 서서 옅어진다
describe('레일이 서서히 걷힌다', () => {
  it('겹쳐 그릴 조각이 레일 삼각형을 하나도 빠뜨리거나 겹치지 않는다', () => {
    const { g, materials } = gym()
    const rails = findRails(g, materials)!
    const pieces = railPieces(g, rails)
    expect(pieces.map((p) => p.lanes.length).sort(), '남북 줄 · 동서 줄 · 둘이 만나는 이음매').toEqual([1, 1, 2])
    const corners = pieces.flatMap((p) => [...p.geometry.index!.array]).sort((a, b) => a - b)
    const want = rails.tris.flatMap((t) => [0, 1, 2].map((k) => rails.index[t.at + k]!)).sort((a, b) => a - b)
    expect(corners).toEqual(want)
    for (const p of pieces) {
      expect(p.geometry.getAttribute('position'), '정점은 땅의 것을 나눠 쓴다').toBe(g.getAttribute('position'))
      expect(p.geometry.groups.reduce((n, q) => n + q.count, 0)).toBe(p.geometry.index!.count)
    }
  })
  it('1에서 0까지 여러 프레임에 걸쳐 가고 끝에 닿는다', () => {
    const steps: number[] = []
    for (let at = 1; at > 0 && steps.length < 200;) steps.push(at = easeLane(at, 0, 1 / 60))
    expect(steps.length).toBeGreaterThan(20)
    expect(Math.max(...steps.map((v, i) => (steps[i - 1] ?? 1) - v)), '한 프레임에 가장 크게 변한 몫').toBeLessThan(0.15)
    expect(steps.at(-1)).toBe(0)
    expect(easeLane(0.998, 1, 1 / 60)).toBe(1)
  })
})
