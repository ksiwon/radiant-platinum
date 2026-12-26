// BDSP 지역 흐림 (`fieldFade`) — 카메라와 주인공 사이에 든 나무 · 건물
//
// ⚠️ **여기서 지키는 것은 「툭 바뀌지 않는다」와 「유령 집이 그림자를 안 남긴다」이다.** 한동안 집은 한 프레임에 25%가 됐고
// 그 유령 집이 짙은 그림자를 주인공 위에 드리웠으며, 나무는 0.05 단위 · 20Hz로 덜컥덜컥 작아졌다
import { describe, expect, it } from 'vitest'
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3,
} from 'three'
import { easeStep, fieldFade, GHOST, isBuilding, isGround } from './fieldFade'
import { EASE } from './PropFade'
import { ALWAYS_ASYNC } from './asyncPipelines'

/** 3인칭 카메라 — 주인공 뒤 8칸 · 위 4칸 */
const EYE = new Vector3(0, 5.2, 8)
const AIM = new Vector3(0, 1.2, 0)
const FRAME = 1 / 60

/** 카메라와 주인공 사이에 선 집 한 채 (3칸 사방 · 3칸 높이) */
function house(): { root: Group, mesh: Mesh, mat: () => MeshStandardMaterial } {
  const root = new Group()
  const mesh = new Mesh(new BoxGeometry(3, 3, 3), new MeshStandardMaterial({ name: 'M_T_001_House_01' }))
  mesh.position.set(0, 1.5, 4)
  mesh.castShadow = true
  root.add(mesh)
  return { root, mesh, mat: () => mesh.material as MeshStandardMaterial }
}

/** 그리는가 — 다 지워진 것은 층 표식을 비운다 */
const drawn = (o: Mesh): boolean => o.layers.mask !== 0

describe('BDSP 흐림 — 건물', () => {
  it('한 프레임에 사라지지 않는다 — `PropFade`의 비율로 옅어지다가 다 옅어지면 안 그린다', () => {
    const { root, mesh, mat } = house()
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    fade.step(FRAME)
    expect(mat().opacity).toBeCloseTo(1 - EASE, 6)
    expect(drawn(mesh)).toBe(true)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    // 유령을 안 남긴다 — 25%를 남겼더니 지붕이 화면 아래 절반을 덮었다 (꽃향기마을 상점 · 운하시티 센터)
    expect(drawn(mesh)).toBe(false)
    fade.aim(EYE, AIM, false)
    for (let i = 0; i < 4; i++) fade.step(FRAME)
    expect(drawn(mesh), '돌아올 때도 옅은 데서 시작한다').toBe(true)
    expect(mat().opacity).toBeLessThan(0.6)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    expect(mat().opacity).toBe(1)
  })

  it('집에 딸린 다른 메시는 같이 안 꺼진다 — 저마다 제 상자로 잰다', () => {
    const { root, mesh } = house()
    const sign = new Mesh(new BoxGeometry(1, 2, 1), new MeshStandardMaterial({ name: 'M_T_001_Kanban_01' }))
    sign.position.set(9, 0, 0)
    mesh.add(sign)
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    expect(drawn(mesh)).toBe(false)
    expect(drawn(sign)).toBe(true)
    expect(mesh.visible).toBe(true)
  })

  it('⚠️ 오려 낸 재질(MASK)은 문턱도 같은 몫으로 낮춘다 — 안 낮추면 흐림 대신 통째로 사라진다', () => {
    // 문턱 0.5를 그대로 두면 0.5 밑으로 옅어지는 순간 화소가 다 버려져 툭 사라진다
    const { root, mesh, mat } = house()
    ;(mesh.material as MeshStandardMaterial).alphaTest = 0.5
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 9; i++) fade.step(FRAME)
    expect(mat().opacity).toBeLessThan(0.5)
    expect(mat().alphaTest).toBeCloseTo(0.5 * mat().opacity, 9)
    // 그림 알파 1인 화소는 남는다
    expect(1 * mat().opacity).toBeGreaterThan(mat().alphaTest)
    fade.aim(new Vector3(30, 9, 30), AIM, true)
    for (let i = 0; i < 240; i++) fade.step(FRAME)
    expect(mat().alphaTest).toBe(0.5)
  })

  it('흐려지기 시작하면 그림자부터 떼고, 다 돌아와야 되돌린다', () => {
    const { root, mesh } = house()
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    fade.step(FRAME)
    expect(mesh.castShadow).toBe(false)
    fade.aim(EYE, AIM, false)
    fade.step(FRAME)
    // 돌아오는 중에는 아직 반투명이다 — 그림자도 아직이다
    expect(mesh.castShadow).toBe(false)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    expect(mesh.castShadow).toBe(true)
    expect((mesh.material as MeshStandardMaterial).transparent).toBe(false)
    expect((mesh.material as MeshStandardMaterial).depthWrite).toBe(true)
  })

  it('원래 그림자를 안 지던 것은 돌아와도 안 진다', () => {
    const { root, mesh } = house()
    mesh.castShadow = false
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    fade.aim(EYE, AIM, false)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    expect(mesh.castShadow).toBe(false)
  })

  it('반투명 깃발은 뒤집힐 때만 세운다 — 매 프레임 파이프라인을 다시 굽지 않는다', () => {
    const { root, mat } = house()
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    fade.step(FRAME)
    const v = mat().version
    fade.step(FRAME)
    fade.step(FRAME)
    expect(mat().version).toBe(v)
  })

  it('1인칭은 안 건드린다', () => {
    const { root, mat } = house()
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, false)
    fade.step(FRAME)
    expect(mat().opacity).toBe(1)
  })

  it('따라가는 몫은 시간으로 잰다 — 30Hz 한 프레임이 60Hz 두 프레임과 같다', () => {
    const two = 1 - (1 - easeStep(FRAME)) ** 2
    expect(easeStep(2 * FRAME)).toBeCloseTo(two, 9)
    expect(easeStep(FRAME)).toBeCloseTo(EASE, 9)
  })
})

describe('BDSP 흐림 — 관문은 실제 면으로 잰다', () => {
  /** 서쪽에 선 관문 몸채(x −6~−0.6)와 문 앞으로 나온 처마(높이 2.6 · x −0.6~1) */
  function gate(): { root: Group, body: Mesh, awning: Mesh, fade: ReturnType<typeof fieldFade> } {
    const root = new Group()
    const mat = (): MeshStandardMaterial => new MeshStandardMaterial({ name: 'M_C_001_BarrierGate_01' })
    const body = new Mesh(new BoxGeometry(5.4, 4, 7), mat())
    body.position.set(-3.3, 2, 0)
    // 디딤판 · 문틀까지 한 벌이라 상자가 문 앞을 덮는다
    const step = new BoxGeometry(1.6, 0.1, 7)
    step.translate(3.5, -1.95, 0)
    const merged = new BoxGeometry(5.4, 4, 7)
    const n = merged.getAttribute('position').count
    const all = new Float32Array([...merged.getAttribute('position').array, ...step.getAttribute('position').array])
    merged.setAttribute('position', new BufferAttribute(all, 3))
    merged.deleteAttribute('normal'); merged.deleteAttribute('uv')
    merged.setIndex([...merged.index!.array, ...[...step.index!.array].map((i) => i + n)])
    body.geometry = merged
    const awning = new Mesh(new BoxGeometry(1.6, 0.2, 2), mat())
    awning.position.set(0.2, 2.6, 0)
    awning.name = '처마'
    root.add(body, awning)
    return { root, body, awning, fade: fieldFade(root) }
  }
  const settle = (f: ReturnType<typeof fieldFade>, x: number, z = 0): void => {
    for (let i = 0; i < 120; i++) { f.aim(new Vector3(x, 5.2, z + 8), new Vector3(x, 1.2, z), true); f.step(FRAME) }
  }

  it('옆문 앞 디딤판에 서면 안 걷힌다 — 상자에는 들지만 안 가린다 (213번도로 · 장막시티)', () => {
    const { body, awning, fade } = gate()
    settle(fade, 0)
    expect(drawn(body)).toBe(true)
    expect(drawn(awning)).toBe(true)
  })

  it('뒤로 지나가거나 안에 서면 처마까지 같이 걷히고, 나오면 돌아온다', () => {
    const { body, awning, fade } = gate()
    for (const [x, z] of [[-3, -5], [-3, 0]] as const) {
      settle(fade, x, z)
      expect(drawn(body)).toBe(false)
      expect(drawn(awning), '처마만 공중에 남지 않는다').toBe(false)
      settle(fade, 3)
      expect(drawn(body)).toBe(true)
      expect(drawn(awning)).toBe(true)
    }
  })

  it('창으로 주인공이 비쳐도 몸채를 지나면 걷힌다 — 뒷문 (연고시티 · 파이트에리어)', () => {
    // 높이 1.5~3.4칸이 뚫린 벽 두 장(앞 · 뒤)
    const root = new Group()
    const g = new BufferGeometry()
    const at: number[] = []
    for (const z of [0, -7]) for (const [lo, hi] of [[0, 1.2], [3.9, 4]] as const) at.push(-3, lo, z, 3, lo, z, 3, hi, z, -3, lo, z, 3, hi, z, -3, hi, z)
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3))
    const body = new Mesh(g, new MeshStandardMaterial({ name: 'M_C_001_BarrierGate_01' }))
    root.add(body)
    const f = fieldFade(root)
    settle(f, 0, -8)
    expect(drawn(body)).toBe(false)
    settle(f, 0, 3)
    expect(drawn(body)).toBe(true)
  })

  it('몇 선만 막히면 그대로다 — 서 있던 것은 서 있고 걷힌 것은 걷혀 있다', () => {
    const { body, fade } = gate()
    // 몸의 서쪽 끝(−0.3)만 벽에 걸리는 자리다
    const edge = -0.5
    settle(fade, edge, -5)
    expect(drawn(body), '선 채로 다가오면 서 있다').toBe(true)
    settle(fade, -3, -5)
    expect(drawn(body)).toBe(false)
    settle(fade, edge, -5)
    expect(drawn(body), '걷힌 채로 다가오면 걷혀 있다').toBe(false)
    settle(fade, 3)
    expect(drawn(body)).toBe(true)
  })
})

describe('BDSP 흐림 — 파이프라인 미리 굽기 (`warm`)', () => {
  /** 같은 재질을 쓰는 집 둘과 다른 재질의 집 하나 */
  function street(): Group {
    const root = new Group()
    const shared = new MeshStandardMaterial({ name: 'M_T_001_House_01' })
    const other = new MeshStandardMaterial({ name: 'M_T_001_Shop_01' })
    for (const [m, x] of [[shared, 0], [shared, 6], [other, 12]] as const) {
      const mesh = new Mesh(new BoxGeometry(3, 3, 3), m)
      mesh.position.set(x, 1.5, 4)
      root.add(mesh)
    }
    return root
  }
  const warmOnes = (root: Group): Mesh[] => {
    const out: Mesh[] = []
    root.traverse((o) => { if (o instanceof Mesh && o.parent?.name.startsWith('흐림 파이프라인')) out.push(o) })
    return out
  }

  it('같은 재질 · 같은 정점 배치는 한 벌이다 — 보통 쪽 · 흐린 쪽 둘씩', () => {
    const root = street()
    fieldFade(root).warm()
    expect(warmOnes(root)).toHaveLength(4)
  })

  it('두 번 불러도 더 안 는다', () => {
    const root = street()
    const fade = fieldFade(root)
    fade.warm()
    fade.warm()
    expect(warmOnes(root)).toHaveLength(4)
  })

  it('흐린 쪽 한 벌은 `transparent` · 깊이 안 씀, 보통 쪽은 원래 깃발이고 둘 다 늘 비동기다', () => {
    const root = street()
    fieldFade(root).warm()
    const normal = warmOnes(root).find((m) => m.name === '보통 쪽')!.material as MeshStandardMaterial
    const ghost = warmOnes(root).find((m) => m.name === '흐린 쪽')!.material as MeshStandardMaterial
    expect(normal.transparent).toBe(false)
    expect(normal.depthWrite).toBe(true)
    expect(ghost.transparent).toBe(true)
    expect(ghost.depthWrite).toBe(false)
    expect(normal.userData[ALWAYS_ASYNC]).toBe(true)
    expect(ghost.userData[ALWAYS_ASYNC]).toBe(true)
  })

  it('보이지 않고 · 그림자를 안 낸다 — 크기 0에 가깝고 컬링을 안 받는다', () => {
    const root = street()
    fieldFade(root).warm()
    for (const m of warmOnes(root)) {
      expect(m.scale.x).toBeLessThan(1e-3)
      expect(m.frustumCulled).toBe(false)
      expect(m.castShadow).toBe(false)
    }
  })

  it('진짜 건물의 재질은 안 건드린다 — 흐림은 원래대로 그 재질 하나를 뒤집는다', () => {
    const root = street()
    const fade = fieldFade(root)
    const first = root.children[0] as Mesh
    const mat = first.material as MeshStandardMaterial
    fade.warm()
    expect(first.material).toBe(mat)
    expect(mat.transparent).toBe(false)
    fade.aim(EYE, AIM, true)
    fade.step(FRAME)
    expect(first.material).toBe(mat)
    expect(mat.transparent).toBe(true)
  })
})

describe('BDSP 흐림 — 땅인지는 이름으로 (I-p04-1)', () => {
  /** 탄광 B1F 석탄 더미만 한 한 벌 (`d01r0102` 노드 3 · 20.3 × 3.0 × 9.1칸) — 카메라와 주인공 사이 */
  function heap(name: string): { root: Group, mesh: Mesh, mat: () => MeshStandardMaterial } {
    const root = new Group()
    const mesh = new Mesh(new BoxGeometry(20.3, 3, 9.1), new MeshStandardMaterial({ name }))
    mesh.position.set(0, 1.5, 4)
    root.add(mesh)
    return { root, mesh, mat: () => mesh.material as MeshStandardMaterial }
  }
  const settle = (root: Group): void => {
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
  }

  it('16칸보다 넓은 석탄 더미도 흐린다 — 땅이 아니다', () => {
    const { root, mesh } = heap('M_D_001_Coal_01')
    settle(root)
    expect(drawn(mesh)).toBe(false)
  })

  it('같은 크기의 절벽 · 땅은 안 흐린다 — 발밑이 사라진다', () => {
    for (const name of ['M_D_001C_Cliff_01_01N', 'M_C_001_Ground_05_01', 'M_C_001_ComWall_09', 'M_C_001A_RockTop_01']) {
      const { root, mat } = heap(name)
      settle(root)
      expect(mat().opacity, name).toBe(1)
    }
  })

  it('40칸 넘는 한 벌은 땅이 아니어도 안 흐린다 — 상자가 늘 선분에 걸린다', () => {
    const root = new Group()
    const mesh = new Mesh(new BoxGeometry(41, 3, 9), new MeshStandardMaterial({ name: 'M_D_001_Coal_01' }))
    mesh.position.set(0, 1.5, 4)
    root.add(mesh)
    settle(root)
    expect((mesh.material as MeshStandardMaterial).opacity).toBe(1)
  })

  it('이름 갈래 — 재질이 다 땅이어야 땅이다', () => {
    const m = (name: string): MeshStandardMaterial => new MeshStandardMaterial({ name })
    expect(isGround([m('M_D_026_Floor_01'), m('M_D_028_Wall_01')])).toBe(true)
    expect(isGround([m('M_D_053_Ceil_01_C')])).toBe(true)
    expect(isGround([m('M_C_001_DungeonStair_01'), m('M_D_001_Stair_01')])).toBe(true)
    expect(isGround([m('M_C_001_Ground_05_01'), m('M_D_001_Coal_01')])).toBe(false)
    expect(isGround([m('M_D_048_Handrail_01')])).toBe(false)
    expect(isGround([])).toBe(false)
  })
})

describe('BDSP 흐림 — 바위 뚜껑 (I-p13-1)', () => {
  /** 높이 `y`의 평평한 뚜껑 — x −4~4 · z `z0`~`z1` (카메라와 주인공 사이) */
  function cap(y: number, z0 = 2, z1 = 6): { root: Group, mesh: Mesh } {
    const root = new Group()
    const g = new PlaneGeometry(8, z1 - z0).rotateX(-Math.PI / 2).translate(0, y, (z0 + z1) / 2)
    const mesh = new Mesh(g, new MeshStandardMaterial({ name: 'M_C_001_Ground_05_02' }))
    mesh.userData.cap = true
    root.add(mesh)
    return { root, mesh }
  }
  const run = (root: Group, eye: Vector3, aim: Vector3): number => {
    const fade = fieldFade(root)
    fade.aim(eye, aim, true)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    const mesh = root.children[0] as Mesh
    return (mesh.material as MeshStandardMaterial).opacity
  }

  it('선분이 뚜껑 면을 지나면 흐린다 — 넓은 땅 이름이어도 뚜껑이면 잰다', () => {
    // 카메라 (0, 5.2, 8) → 겨눔점 (0, 1.2, 0): 높이 3을 z 3.6에서 지난다 — 뚜껑 위다
    const { root } = cap(3)
    expect(run(root, EYE, AIM)).toBe(GHOST)
  })

  it('선분이 그 높이를 뚜껑 밖에서 지나면 안 흐린다 — 상자가 아니라 면으로 잰다', () => {
    const { root } = cap(3)
    // 옆으로 비킨 주인공 — 높이 3을 x 10에서 지나서 뚜껑(x −4~4) 밖이다.
    expect(run(root, new Vector3(10, 5.2, 8), new Vector3(10, 1.2, 0))).toBe(1)
  })

  it('주인공보다 1.5칸 안쪽으로 높은 뚜껑은 안 흐린다 — 주인공이 선 단의 둘레다', () => {
    // 높이 1.4 — 선분이 z 0.4에서 지나고 그 자리도 뚜껑(z −1~6) 위지만 발에서 1.5칸이 안 된다
    const { root } = cap(1.4, -1, 6)
    expect(run(root, EYE, AIM)).toBe(1)
  })

  it('1인칭은 안 건드린다', () => {
    const { root, mesh } = cap(3)
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, false)
    fade.step(FRAME)
    expect((mesh.material as MeshStandardMaterial).opacity).toBe(1)
  })
})

describe('BDSP 흐림 — 나무', () => {
  /** 카메라와 주인공 사이에 선 소나무 한 그루 (4칸 높이) */
  function tree(): { root: Group, mesh: InstancedMesh } {
    const root = new Group()
    const geometry = new BoxGeometry(1, 4, 1).translate(0, 2, 0)
    const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ name: 'M_C_001_Tree_01' }), 1)
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 4))
    root.add(mesh)
    return { root, mesh }
  }
  const scaleOf = (mesh: InstancedMesh): number => {
    const m = new Matrix4()
    mesh.getMatrixAt(0, m)
    return new Vector3().setFromMatrixScale(m).y
  }

  it('선분에 걸린 나무는 매 프레임 조금씩 줄어든다 — 0.05 계단이 아니다', () => {
    const { root, mesh } = tree()
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    fade.step(FRAME)
    const first = scaleOf(mesh)
    expect(first).toBeCloseTo(1 - EASE, 5)
    // 0.05 단위로 끊던 값이 아니다
    expect(Math.abs(first * 20 - Math.round(first * 20))).toBeGreaterThan(1e-3)
    fade.step(FRAME)
    expect(scaleOf(mesh)).toBeLessThan(first)
    for (let i = 0; i < 120; i++) fade.step(FRAME)
    expect(scaleOf(mesh)).toBeCloseTo(0, 6)
  })

  it('밑동의 눈 자국은 제 나무를 따라 줄고 돌아온다 — 다른 낮은 것은 그대로다 (선단시티)', () => {
    const { root, mesh } = tree()
    const low = (name: string, x: number): InstancedMesh => {
      const o = new InstancedMesh(new BoxGeometry(2, 0.4, 2), new MeshStandardMaterial({ name }), 2)
      o.setMatrixAt(0, new Matrix4().makeTranslation(x, 0, 4))
      // 짝이 되는 나무가 없는 것은 안 건드린다
      o.setMatrixAt(1, new Matrix4().makeTranslation(30, 0, 30))
      root.add(o)
      return o
    }
    const seam = low('M_C_001_TreeSeam_01', 0)
    const grass = low('M_C_001_GrassSeam_01', 0)
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 30; i++) fade.step(FRAME)
    expect(scaleOf(seam)).toBeCloseTo(scaleOf(mesh), 6)
    expect(scaleOf(seam)).toBeLessThan(0.1)
    expect(scaleOf(grass)).toBe(1)
    const m = new Matrix4()
    seam.getMatrixAt(1, m)
    expect(new Vector3().setFromMatrixScale(m).y).toBe(1)
    fade.aim(EYE, AIM, false)
    for (let i = 0; i < 200; i++) fade.step(FRAME)
    expect(scaleOf(seam)).toBe(1)
  })

  it('비키면 원래 행렬로 그대로 돌아온다', () => {
    const { root, mesh } = tree()
    const before = Float32Array.from(mesh.instanceMatrix.array)
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 30; i++) fade.step(FRAME)
    fade.aim(EYE, AIM, false)
    for (let i = 0; i < 200; i++) fade.step(FRAME)
    expect(Array.from(mesh.instanceMatrix.array)).toEqual(Array.from(before))
  })

  it('계단은 나무가 아니다 — 안 줄인다 (무쇠게이트 B1F 계단 · I-p04-8)', () => {
    // `d14r0102` 노드 11 — 단 테두리와 디딤판 두 재질이 인스턴스 넷으로 선다 (1.25칸)
    for (const name of ['M_C_001_DungeonStair_01', 'M_D_001_Stair_01']) {
      const { root, mesh } = tree()
      ;(mesh.material as MeshStandardMaterial).name = name
      const fade = fieldFade(root)
      fade.aim(EYE, AIM, true)
      for (let i = 0; i < 30; i++) fade.step(FRAME)
      expect(scaleOf(mesh), name).toBe(1)
    }
  })

  it('사본으로 선 건물은 나무처럼 안 줄인다 — 가리는 한 채만 따로 세워 흐리고, 걷히면 인스턴스로 돌린다 (연고시티 관문 · 떡잎마을 집)', () => {
    for (const names of [['M_C_001_BarrierGate_01'], ['M_C_001_BarrierGate_01', 'M_C_001_WindowOuter_01'], ['M_T_007_House_01']]) {
      const { root, mesh } = tree()
      mesh.material = names.map((name) => new MeshStandardMaterial({ name }))
      const fade = fieldFade(root)
      fade.aim(EYE, AIM, true)
      for (let i = 0; i < 120; i++) fade.step(FRAME)
      const proxy = mesh.children[0] as Mesh
      expect(proxy, names.join()).toBeInstanceOf(Mesh)
      expect(drawn(proxy)).toBe(false)
      // 인스턴스는 감춰 둔다 — 같은 자리에 두 벌이 겹치지 않게
      expect(scaleOf(mesh)).toBe(0)
      fade.aim(new Vector3(40, 9, 40), AIM, true)
      for (let i = 0; i < 240; i++) fade.step(FRAME)
      expect(mesh.children, names.join()).toHaveLength(0)
      expect(scaleOf(mesh)).toBe(1)
    }
    expect(isBuilding([new MeshStandardMaterial({ name: 'M_C_001_Tree_05' })])).toBe(false)
    expect(isBuilding([new MeshStandardMaterial({ name: 'M_C_001_Rock_01' })])).toBe(false)
  })

  it('문짝은 나무가 아니다 — 안 줄인다', () => {
    const { root, mesh } = tree()
    ;(mesh.material as MeshStandardMaterial).name = 'M_T_001_DoorOuter_01'
    const fade = fieldFade(root)
    fade.aim(EYE, AIM, true)
    for (let i = 0; i < 30; i++) fade.step(FRAME)
    expect(scaleOf(mesh)).toBe(1)
  })
})
