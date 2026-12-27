// 관문 바닥 떼기 (`gateFloor` 머리말)
import { describe, expect, it } from 'vitest'
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { GATE_FLOOR, liftGateFloors } from './gateFloor'
import { fieldFade } from './fieldFade'

/** 바닥 두 면 + 남쪽 벽 두 면 */
function gate(name = 'M_C_001_RoomInner_13'): Mesh {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 6, 0, 0, 6, 0, 6, 0, 0, 6, 0, 2, 6, 6, 2, 6], 3))
  g.setIndex([0, 2, 1, 0, 3, 2, 3, 4, 5, 3, 5, 2])
  const m = new MeshBasicMaterial()
  m.name = name
  return new Mesh(g, m)
}

describe('관문 바닥 떼기', () => {
  it('눕힌 면만 따로 서고 벽은 남는다', () => {
    const root = new Group()
    const mesh = gate()
    mesh.position.set(640, 1, 810)
    root.add(mesh)
    expect(liftGateFloors(root)).toBe(1)
    const floor = root.children.find((o) => o.userData[GATE_FLOOR] === true) as Mesh
    const walls = root.children.filter((o) => o !== floor) as Mesh[]
    expect(floor.geometry.index?.count).toBe(6)
    expect(walls.map((w) => w.geometry.index?.count)).toEqual([6])
    expect(walls[0]!.position).toEqual(mesh.position)
    expect(floor.position).toEqual(mesh.position)
  })

  it('바닥 밑에 문밖의 땅을 그림까지 이어 깐다 — 디딤판의 투명한 귀로 하늘이 안 비친다', () => {
    const root = new Group()
    root.add(gate())
    // 문(z = 6) 바로 밖의 땅. 그림은 한 칸에 0.5씩 간다
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute([2, 0, 6, 2, 0, 7, 4, 0, 6], 3))
    g.setAttribute('uv', new Float32BufferAttribute([1, 3, 1, 3.5, 2, 3], 2))
    g.setIndex([0, 1, 2])
    const soil = new MeshBasicMaterial()
    soil.name = 'M_C_001_Ground_01_03'
    root.add(new Mesh(g, soil))
    liftGateFloors(root)
    const under = root.children.filter((o) => o.name === '관문 밑 땅') as Mesh[]
    expect(under, '북쪽 문밖에는 땅이 없어 남쪽 절반만 깔린다').toHaveLength(1)
    const at = under[0]!.geometry.getAttribute('position'), uv = under[0]!.geometry.getAttribute('uv')
    // 문간 끝(z = 6)에서 조금 더 내민다 — 문밖의 땅이 꼭 거기서 끝나지 않아 하얀 줄이 보였다
    const corners = [[0, 3], [0, 6.15], [6, 6.15], [6, 3]] as const
    corners.forEach(([x, z], i) => {
      expect(at.getX(i)).toBeCloseTo(x)
      expect(at.getZ(i)).toBeCloseTo(z)
    })
    expect(at.getY(0)).toBeLessThan(0)
    for (let i = 0; i < 4; i++) {
      expect(uv.getX(i)).toBeCloseTo(at.getX(i) / 2)
      expect(uv.getY(i)).toBeCloseTo(at.getZ(i) / 2)
    }
    expect(under[0]!.material).toBe(soil)
    expect(under[0]!.userData[GATE_FLOOR], '가릴 때 같이 안 걷힌다').toBe(true)
  })

  it('사본으로 선 관문도 같은 자리에 바닥이 선다', () => {
    const one = gate()
    const many = new InstancedMesh(one.geometry, one.material as MeshBasicMaterial, 2)
    many.setMatrixAt(0, new Matrix4().makeTranslation(10, 0, 0))
    many.setMatrixAt(1, new Matrix4().makeTranslation(50, 0, 0))
    const root = new Group()
    root.add(many)
    expect(liftGateFloors(root)).toBe(1)
    const floor = root.children.find((o) => o.userData[GATE_FLOOR] === true) as InstancedMesh
    expect([...floor.instanceMatrix.array]).toEqual([...many.instanceMatrix.array])
    // 벽은 사본이 아니라 관문마다 따로 선다 — 사본이면 나무처럼 줄어든다
    const walls = root.children.filter((o) => o !== floor) as Mesh[]
    expect(walls.map((w) => w.position.x)).toEqual([10, 50])
    expect(walls.some((w) => w instanceof InstancedMesh)).toBe(false)
  })

  it('놓인 방향과 상관없이 카메라 쪽(남쪽) 벽을 따로 세운다', () => {
    // 바닥 + 남쪽 벽 + 북쪽 벽
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(
      [0, 0, 0, 6, 0, 0, 6, 0, 6, 0, 0, 6, 0, 2, 6, 6, 2, 6, 0, 2, 0, 6, 2, 0], 3))
    g.setIndex([0, 2, 1, 0, 3, 2, 3, 4, 5, 3, 5, 2, 0, 1, 7, 0, 7, 6])
    for (const turn of [0, Math.PI]) {
      const root = new Group()
      const mesh = new Mesh(g, gate().material)
      mesh.rotation.y = turn
      root.add(mesh)
      liftGateFloors(root)
      root.updateMatrixWorld(true)
      const walls = root.children.filter((o) => o.userData[GATE_FLOOR] !== true) as Mesh[]
      const z = walls.map((w) => new Vector3().fromBufferAttribute(g.getAttribute('position'), w.geometry.index!.getX(0)).applyMatrix4(w.matrixWorld).z)
      expect(walls).toHaveLength(2)
      expect(z[0], '앞의 것이 카메라 쪽이다').toBeGreaterThan(z[1]!)
    }
  })

  it('다른 안쪽 벽과 바닥뿐인 것은 그대로 둔다', () => {
    const root = new Group()
    root.add(gate('M_C_001_RoomInner_01'), new Mesh(new BoxGeometry(1, 0.01, 1), gate().material))
    expect(liftGateFloors(root)).toBe(0)
    expect(root.children).toHaveLength(2)
  })

  it('가려도 바닥은 안 걷히고 벽은 걷힌다', () => {
    const root = new Group()
    const mesh = gate()
    root.add(mesh)
    liftGateFloors(root)
    const floor = root.children.find((o) => o.userData[GATE_FLOOR] === true) as Mesh
    const wall = root.children.find((o) => o !== floor) as Mesh
    const f = fieldFade(root)
    f.aim(new Vector3(3, 3, 14), new Vector3(3, 1.2, 3), true)
    for (let i = 0; i < 200; i++) f.step(1 / 60)
    expect(wall.layers.mask).toBe(0)
    expect(floor.layers.mask).toBe(1)
    expect((floor.material as MeshBasicMaterial).opacity).toBe(1)
  })
})
