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
    expect(floor.geometry.index?.count).toBe(6)
    expect(mesh.geometry.index?.count).toBe(6)
    expect(floor.position).toEqual(mesh.position)
  })

  it('사본으로 선 관문도 같은 자리에 바닥이 선다', () => {
    const one = gate()
    const many = new InstancedMesh(one.geometry, one.material as MeshBasicMaterial, 2)
    many.setMatrixAt(0, new Matrix4().makeTranslation(10, 0, 0))
    many.setMatrixAt(1, new Matrix4().makeTranslation(50, 0, 0))
    const root = new Group()
    root.add(many)
    expect(liftGateFloors(root)).toBe(1)
    const floor = root.children[1] as InstancedMesh
    expect([...floor.instanceMatrix.array]).toEqual([...many.instanceMatrix.array])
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
    const floor = root.children[1] as Mesh
    const f = fieldFade(root)
    f.aim(new Vector3(3, 3, 14), new Vector3(3, 1.2, 3), true)
    for (let i = 0; i < 200; i++) f.step(1 / 60)
    expect(mesh.layers.mask).toBe(0)
    expect(floor.layers.mask).toBe(1)
    expect((floor.material as MeshBasicMaterial).opacity).toBe(1)
  })
})
