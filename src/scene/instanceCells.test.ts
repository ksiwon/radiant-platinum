import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, SphereGeometry } from 'three'
import { CELL, HEAVY, roomFor, splitInstances } from './instanceCells'

const tree = new SphereGeometry(1, 16, 12)
const perTree = tree.index!.count / 3

/** `n`그루를 `gap`칸마다 한 줄로 심는다 */
function row(n: number, gap: number, geometry: SphereGeometry | BoxGeometry | PlaneGeometry = tree): { root: Group, mesh: InstancedMesh } {
  const mesh = new InstancedMesh(geometry, new MeshBasicMaterial({ name: 'M_C_001_Tree_01' }), n)
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, new Matrix4().makeTranslation(i * gap, 0, 5))
  mesh.name = '나무'
  const root = new Group()
  root.add(mesh)
  return { root, mesh }
}

const parts = (root: Group): InstancedMesh[] => {
  const out: InstancedMesh[] = []
  root.traverse((o) => { if (o instanceof InstancedMesh) out.push(o) })
  return out
}

/** 실제로 그려지는 사본들의 x — 차례는 안 본다 */
const xs = (root: Group): number[] => parts(root).flatMap((p) => {
  const m = new Matrix4()
  return Array.from({ length: p.count }, (_, i) => { p.getMatrixAt(i, m); return m.premultiply(p.matrixWorld).elements[12] })
}).sort((a, b) => a - b)

const many = Math.ceil(HEAVY / perTree) + 10

describe('사본 묶음을 칸으로 나눈다', () => {
  it('⚠️ 한 그루도 안 잃고 안 겹친다', () => {
    const { root } = row(many, 4)
    root.updateMatrixWorld(true)
    const before = xs(root)
    expect(splitInstances(root)).toBe(1)
    expect(parts(root).length).toBeGreaterThan(1)
    expect(xs(root)).toEqual(before)
  })

  it('나눈 묶음은 저마다 한 네모 안이라 화면 밖이면 통째로 빠진다', () => {
    const { root } = row(many, 4)
    splitInstances(root)
    for (const p of parts(root)) {
      p.computeBoundingSphere()
      expect(p.boundingSphere!.radius).toBeLessThan(CELL)
    }
  })

  it('놓인 자리(`matrixWorld`)로 나눈다 — 지역이 옮겨 서도 같은 네모다', () => {
    const { root, mesh } = row(many, 4)
    mesh.position.set(1000, 0, 0)
    mesh.rotation.y = Math.PI / 2
    root.updateMatrixWorld(true)
    const before = xs(root)
    splitInstances(root)
    expect(xs(root).map((x) => +x.toFixed(3))).toEqual(before.map((x) => +x.toFixed(3)))
  })

  it('가벼운 묶음과 한 네모에 모인 묶음은 안 나눈다', () => {
    const light = row(20, 40, new PlaneGeometry(1, 1))
    expect(splitInstances(light.root)).toBe(0)
    expect(parts(light.root)).toEqual([light.mesh])
    const close = row(many, 0.01)
    expect(splitInstances(close.root)).toBe(0)
  })

  it('걷어 낸 나무(크기 0)는 다시 안 선다', () => {
    const { root, mesh } = row(many, 4)
    mesh.setMatrixAt(3, new Matrix4().makeScale(0, 0, 0))
    splitInstances(root)
    expect(xs(root)).toHaveLength(many - 1)
    expect(xs(root)).not.toContain(12)
  })
})

describe('자리표 길이를 눈금에 맞춘다 — 수가 달라도 셰이더가 같다', () => {
  it('길이만 늘고 그리는 수와 자리는 그대로다', () => {
    const a = row(37, 1, new PlaneGeometry(1, 1)), b = row(38, 1, new PlaneGeometry(1, 1))
    const before = xs(a.root)
    splitInstances(a.root); splitInstances(b.root)
    expect([a.mesh.count, b.mesh.count]).toEqual([37, 38])
    expect([a.mesh.instanceMatrix.count, b.mesh.instanceMatrix.count]).toEqual([64, 64])
    expect(xs(a.root)).toEqual(before)
  })

  it('1024를 넘으면 그대로 둔다', () => {
    expect([1, 4, 5, 200, 1024, 1500].map(roomFor)).toEqual([4, 4, 16, 256, 1024, 1500])
  })
})
