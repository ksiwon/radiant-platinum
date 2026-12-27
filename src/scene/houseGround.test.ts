// 걷힌 건물의 밑 (`houseGround` 머리말)
import { describe, expect, it } from 'vitest'
import {
  BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3,
} from 'three'
import { fieldFade } from './fieldFade'

const named = (name: string): MeshBasicMaterial => { const m = new MeshBasicMaterial(); m.name = name; return m }

/** 4 × 3칸 집 한 채와 그 남쪽 땅, 벽 밑 풀 띠 셋(남쪽 벽 · 동쪽 벽 · 멀리 선 것) */
function town(house: string) {
  const root = new Group()
  const body = new Mesh(new BoxGeometry(4, 3, 3), named(house))
  body.position.set(10, 1.5, 10)
  root.add(body)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([9, 0, 11.5, 9, 0, 12.5, 11, 0, 11.5], 3))
  g.setAttribute('uv', new Float32BufferAttribute([4.5, 5.75, 4.5, 6.25, 5.5, 5.75], 2))
  g.setIndex([0, 1, 2])
  const ground = new Mesh(g, named('M_C_001_Ground_01_01'))
  root.add(ground)
  const seam = new InstancedMesh(new BoxGeometry(1, 0.25, 0.2), named('M_C_001_GrassSeam_01'), 2)
  seam.setMatrixAt(0, new Matrix4().makeTranslation(10, 0.12, 11.6))
  seam.setMatrixAt(1, new Matrix4().makeTranslation(30, 0.12, 11.6))
  root.add(seam)
  const side = new Mesh(new BoxGeometry(0.2, 0.25, 1), named('M_C_001_GrassSeam_01'))
  side.position.set(12.1, 0.12, 10)
  root.add(side)
  const door = new InstancedMesh(new BoxGeometry(1, 2, 0.1), named('M_T_005_DoorOuter_01'), 1)
  door.setMatrixAt(0, new Matrix4().makeTranslation(10, 1, 11.52))
  root.add(door)
  root.updateMatrixWorld(true)
  const sizeOf = (mesh: InstancedMesh, i: number): number => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return new Vector3().setFromMatrixScale(m).x }
  return { root, size: (i: number) => sizeOf(seam, i), door: () => sizeOf(door, 0), side, patch: () => root.getObjectByName('걷힌 건물 밑 땅') as Mesh | undefined }
}
const hide = (fade: ReturnType<typeof fieldFade>): void => {
  fade.aim(new Vector3(10, 5, 16), new Vector3(10, 1, 6), true)
  for (let i = 0; i < 200; i++) fade.step(1 / 60)
}
const back = (fade: ReturnType<typeof fieldFade>): void => {
  fade.aim(new Vector3(10, 5, 60), new Vector3(10, 1, 50), true)
  for (let i = 0; i < 200; i++) fade.step(1 / 60)
}

describe('걷힌 건물의 밑', () => {
  it('집이 걷히면 도려낸 자리에 문밖의 땅을 그림까지 이어 깔고, 돌아오면 치운다', () => {
    const t = town('M_T_005_House_01')
    const fade = fieldFade(t.root)
    expect(t.patch(), '가릴 때까지는 안 만든다').toBeUndefined()
    hide(fade)
    const p = t.patch()!
    expect(p.visible).toBe(true)
    p.geometry.computeBoundingBox()
    const b = p.geometry.boundingBox!
    expect([b.min.x, b.max.x, b.min.z, b.max.z].map((n) => +n.toFixed(2)), '집이 덮던 네모를 다 덮는다').toEqual([7.9, 12.1, 8.4, 11.6])
    expect(b.max.y, '땅과 겹쳐 떨리지 않게 조금 아래다').toBeLessThan(0)
    const at = p.geometry.getAttribute('position'), uv = p.geometry.getAttribute('uv')
    for (let i = 0; i < 4; i++) {
      expect(uv.getX(i)).toBeCloseTo(at.getX(i) / 2)
      expect(uv.getY(i)).toBeCloseTo(at.getZ(i) / 2)
    }
    back(fade)
    expect(p.visible).toBe(false)
  })

  it('벽 밑 풀은 집과 같이 접히고 같이 돌아온다 — 딴 데 선 풀은 그대로다', () => {
    const t = town('M_T_005_House_01')
    const fade = fieldFade(t.root)
    hide(fade)
    expect([t.size(0), t.size(1)]).toEqual([0, 1])
    expect(t.side.visible).toBe(false)
    back(fade)
    expect([t.size(0), t.size(1)]).toEqual([1, 1])
    expect(t.side.visible).toBe(true)
  })

  it('문짝만 홀로 남지 않는다', () => {
    const t = town('M_T_005_House_01')
    const fade = fieldFade(t.root)
    hide(fade)
    expect(t.door()).toBe(0)
    back(fade)
    expect(t.door()).toBe(1)
  })

  it('울타리 · 부두 밑에는 땅을 안 깐다 — 물 위에 풀밭이 뜬다', () => {
    const t = town('M_C_001_Pier_01')
    hide(fieldFade(t.root))
    expect(t.patch()).toBeUndefined()
  })
})
