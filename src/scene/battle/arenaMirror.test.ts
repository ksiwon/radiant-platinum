// 무대 거울 바닥 (`arenaMirror.ts`)
import { describe, expect, it } from 'vitest'
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Texture } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { isMirrorFloor, liveMirrors, MIRROR_FLOORS } from './arenaMirror'

function arena(name: string): { root: Group, floor: Mesh, wall: Mesh } {
  const root = new Group()
  const geo = new PlaneGeometry(10, 10).rotateX(-Math.PI / 2)
  const floor = new Mesh(geo, new MeshStandardMaterial({ name, map: new Texture() }))
  const wall = new Mesh(new PlaneGeometry(10, 4), new MeshStandardMaterial({ name: 'M_CB_038_Wall_01' }))
  root.add(floor, wall)
  return { root, floor, wall }
}

describe('무대 거울 바닥', () => {
  it('비추는 재질은 스물다섯이다 — 마른 바닥 열하나는 안 비추고 늪과 얼음은 비춘다', () => {
    expect(MIRROR_FLOORS.size).toBe(25)
    const dry = [
      'M_B_011_Ground_06', 'M_B_011_Ground_17', 'M_B_020_Ground_54', 'M_B_020_Ground_55', 'M_CB_024_Floor_01', 'M_CB_024_Floor_06',
      'M_CB_028_Mark_03', 'M_B_029_Floor_19', 'M_B_029_Floor_20', 'M_CB_029_Floor_01', 'M_CB_031_Floor_06',
    ]
    for (const name of dry) expect(isMirrorFloor(new MeshStandardMaterial({ name })), name).toBe(false)
    for (const name of ['M_B_020_Ground_06', 'M_B_020_Ground_53', 'M_B_018_Floor_21', 'M_CB_030_Floor_06']) {
      expect(isMirrorFloor(new MeshStandardMaterial({ name })), name).toBe(true)
    }
    expect(isMirrorFloor(new MeshStandardMaterial({ name: 'M_CB_027_Wall_01' }))).toBe(false)
  })

  it('거울 바닥만 노드 재질로 바꾸고 거울 자리를 무대에 단다 — 벽은 그대로', () => {
    const { root, floor, wall } = arena('M_B_038_Floor_23')
    const wallWas = wall.material
    expect(liveMirrors(root)).toBe(1)
    expect(floor.material).toBeInstanceOf(MeshStandardNodeMaterial)
    expect((floor.material as MeshStandardNodeMaterial).colorNode).not.toBeNull()
    expect(wall.material).toBe(wallWas)
    // 거울 자리(`reflector`의 target)가 무대 아래에 하나 붙는다
    expect(root.children.length).toBe(3)
  })

  it('둘레가 솟은 늪과 모래밭도 거울을 언덕 꼭대기가 아니라 발밑에 둔다', () => {
    const { root, floor } = arena('M_B_020_Ground_06')
    floor.geometry.translate(0, -0.1, 0)
    const p = floor.geometry.getAttribute('position')
    p.setY(0, 5)
    liveMirrors(root)
    expect(root.children[2]!.position.y).toBe(0)
  })

  it('같은 무대 파일의 두 번째 배틀 — 재질과 거울은 그대로 쓰고 거울 자리를 새 무대로 옮긴다', () => {
    const first = arena('M_CB_027_Floor_01')
    const shared = first.floor.material
    liveMirrors(first.root)
    const mirrored = first.floor.material
    const second = new Group()
    const again = new Mesh(new PlaneGeometry(10, 10).rotateX(-Math.PI / 2), shared)
    second.add(again)
    expect(liveMirrors(second)).toBe(1)
    expect(again.material).toBe(mirrored)
    expect(second.children.length).toBe(2)
    expect(first.root.children.length).toBe(2)
  })
})
