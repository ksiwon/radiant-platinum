import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, type BufferGeometry } from 'three'
import { applyLayoutFixes, LAYOUT_FIXES } from './bdspLayoutFixes'

/** area014의 부두 셋을 굽힌 그대로 흉내 낸다 — 판 다섯(622~626) · 서쪽 끝 판(621) · 말뚝 둘(621, 435·436) */
function fightArea(): Group {
  const root = new Group()
  const put = (material: string, at: [number, number][]): InstancedMesh => {
    const m = new MeshBasicMaterial()
    m.name = material
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), m, at.length)
    at.forEach(([x, z], i) => { mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 1, z)) })
    root.add(mesh)
    return mesh
  }
  put('M_C_001_Pier_01', [[622, 436], [625, 436], [623, 436], [626, 436], [624, 436]])
  put('M_C_001_Pier_01', [[628, 434], [621, 436]])
  put('M_C_001_BlockPale_01', [[621, 435], [621, 436]])
  // 북쪽 관문의 area014 사본 — 바깥(다른 관문과 한 묶음)과 안쪽 벽, 벽 밑 풀
  put('M_C_001_BarrierGate_01', [[631, 419], [700, 430]])
  const inner = new Mesh(new BoxGeometry(5.5, 2, 8).translate(631, 2, 419), new MeshBasicMaterial())
  inner.material.name = 'M_C_001_RoomInner_13'
  root.add(inner)
  // 관문 앞뒤로 이어진 area014의 땅 — 남은 관문 자리(z < 421)만 걷힌다
  const ground = new Mesh(new PlaneGeometry(20, 20, 40, 40).rotateX(-Math.PI / 2).translate(631, 1, 420), new MeshBasicMaterial())
  ground.material.name = 'M_C_001_Ground_01_01'
  root.add(ground)
  put('M_C_001_GrassSeam_01', [[628, 419], [631, 422], [640, 419]])
  return root
}

function placed(root: Group, material: string): string[] {
  const out: string[] = []
  const m = new Matrix4()
  root.traverse((o) => {
    if (!(o instanceof InstancedMesh) || (o.material as MeshBasicMaterial).name !== material) return
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); out.push(`${String(m.elements[12])},${String(m.elements[14])}`) }
  })
  return out.sort()
}

describe('BDSP 지역을 원작 칸에 맞춘다', () => {
  it('파이트에리어 — 부두가 원작 칸 617~623을 덮고, 말뚝이 원작 말뚝 칸(617)에 선다', () => {
    const root = fightArea()
    // 관문(바깥 · 안쪽 벽)과 옮긴 풀 둘이 한 항목에 둘씩이다
    expect(applyLayoutFixes('area014', root)).toBe(LAYOUT_FIXES.area014!.length + 2)
    const pier = placed(root, 'M_C_001_Pier_01')
    for (let x = 617; x <= 626; x++) expect(pier).toContain(`${String(x)},436`)
    expect(placed(root, 'M_C_001_BlockPale_01')).toEqual(['617,435', '617,436'])
  })

  it('파이트에리어 북쪽 관문 — area014 사본만 걷히고 벽 밑 풀은 남은 관문에 맞춘다', () => {
    const root = fightArea()
    applyLayoutFixes('area014', root)
    let inner = 0
    root.traverse((o) => { if (o instanceof Mesh && (o.material as MeshBasicMaterial).name === 'M_C_001_RoomInner_13') inner++ })
    expect(inner, '감추지 않고 뗀다 — 뒤의 관문 손질이 다시 세운다').toBe(0)
    expect(placed(root, 'M_C_001_BarrierGate_01'), '같은 묶음의 다른 관문은 남는다').toEqual(['0,0', '700,430'])
    expect(placed(root, 'M_C_001_GrassSeam_01')).toEqual(['628,417', '631,420', '640,419'])
    const seats: number[][] = []
    root.traverse((o) => {
      if (!(o instanceof Mesh) || (o.material as MeshBasicMaterial).name !== 'M_C_001_Ground_01_01') return
      const { index, attributes } = o.geometry as BufferGeometry
      for (let i = 0; i < index!.count; i++) seats.push([attributes.position!.getX(index!.getX(i)), attributes.position!.getZ(index!.getX(i))])
    })
    expect(seats.some(([x, z]) => x! > 627.6 && x! < 634.4 && z! > 410.6 && z! < 420.4), '남은 관문 밑에 같은 높이의 땅이 없다').toBe(false)
    expect(seats.some(([x, z]) => x === 631 && z! > 422), '문 앞의 땅은 그대로다').toBe(true)
  })

  it('고칠 것이 없는 지역은 그대로 둔다', () => {
    const root = fightArea()
    expect(applyLayoutFixes('area001', root)).toBe(0)
    expect(placed(root, 'M_C_001_BlockPale_01')).toEqual(['621,435', '621,436'])
  })

  it('못 찾은 인스턴스는 안 센다 — 굽기가 바뀌면 여기서 드러난다', () => {
    const root = new Group()
    expect(applyLayoutFixes('area014', root)).toBe(0)
  })
})
