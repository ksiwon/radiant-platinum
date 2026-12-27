import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { projectGround, projectedUv } from './bdspProjection'
import { PROJECTED } from './bdspProjection.gen'

/** 45도 비탈의 두 변 — 아랫변에서 윗변까지 (x, z) */
const SLOPES: Record<string, [[number, number], [number, number]]> = {
  // glb에서 N은 +z를 보고(윗변이 z가 작다) · S는 −z · E는 −x · W는 +x를 본다 (`d05r0104` · `area003` 법선으로 잰 것)
  N: [[5, 9], [5, 8]],
  S: [[5, 8], [5, 9]],
  E: [[5, 8], [6, 8]],
  W: [[6, 8], [5, 8]],
}

describe('BDSP 땅 · 절벽의 월드 평면 UV', () => {
  it.each(['A', 'B', 'C', 'D', 'E'].flatMap((k) => Object.keys(SLOPES).map((d) => [k, d] as const)))(
    '절벽 %s · %s: 오르막이 그림 위로 띠 하나만큼 가고 윗변이 띠 경계에 온다', (kind, dir) => {
      const name = `M_C_001${kind}_Cliff_01_01${dir}`
      const [[lx, lz], [hx, hz]] = SLOPES[dir]!
      const low = projectedUv(name, lx, lz)!, high = projectedUv(name, hx, hz)!
      expect(low[1] - high[1]).toBeCloseTo(0.5) // glTF는 v 0이 위다
      expect(Math.abs((high[1] * 2) % 1)).toBeCloseTo(0)
      expect(high[0]).toBeCloseTo(low[0]) // 비탈을 따라 가로로는 안 민다
    })

  it('표에 없는 재질은 안 건드린다', () => {
    expect(projectedUv('M_C_001E_Cliff_01_01', 1, 1)).toBeNull()
    expect(projectedUv('toString', 1, 1)).toBeNull()
  })

  it('놓인 자리까지 쳐서 이웃한 두 메시의 무늬가 이어지고 · 오려 내기를 끈다', () => {
    const name = 'M_C_001_Ground_01_01'
    const quad = (): BufferGeometry => {
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0]), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array(4), 2))
      return g
    }
    const mat = new MeshStandardMaterial({ alphaTest: 0.5 })
    mat.name = name
    const a = new Mesh(quad(), mat), b = new Mesh(quad(), mat)
    a.position.set(3, 0, 7)
    b.position.set(4, 0, 7)
    const root = new Group()
    root.add(a, b)
    expect(projectGround(root)).toBe(2)
    const ua = a.geometry.getAttribute('uv'), ub = b.geometry.getAttribute('uv')
    expect(ua.getX(1)).toBeCloseTo(ub.getX(0))
    expect(ua.getY(1)).toBeCloseTo(ub.getY(0))
    expect(Math.abs(ua.getX(1) - ua.getX(0))).toBeCloseTo(Math.abs(PROJECTED[name]![0]))
    expect(mat.alphaTest).toBe(0)
  })

  it('절벽 위에 덧댄 눈 · 풀 조각은 제 법선 쪽으로 조금 뜬다', () => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([1, 2, 3]), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0]), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0.3, 0.4]), 2))
    const mat = new MeshStandardMaterial({ alphaTest: 0.5 })
    mat.name = 'M_C_001C_CliffSnow_01'
    const root = new Group()
    root.add(new Mesh(g, mat))
    projectGround(root)
    const y = g.getAttribute('position').getY(0)
    expect(y).toBeGreaterThan(2)
    expect(y).toBeLessThan(2.05)
    expect(g.getAttribute('uv').getX(0)).toBeCloseTo(0.3)
    expect(mat.alphaTest).toBe(0.5)
  })

  it('꼭짓점 묶음을 나눠 쓰는 밑의 땅은 안 뜨고, 조각이 둘이어도 한 번씩만 뜬다 — 이웃한 땅과 높이가 갈리면 하얀 줄이 선다', () => {
    const position = new BufferAttribute(new Float32Array([1, 2, 3]), 3)
    const normal = new BufferAttribute(new Float32Array([0, 1, 0]), 3)
    const uv = new BufferAttribute(new Float32Array(2), 2)
    const root = new Group()
    const [ground, snow, grass] = ['M_C_001_Ground_01_01', 'M_C_001C_CliffSnow_01', 'M_C_001C_CliffSnow_01'].map((name) => {
      const g = new BufferGeometry()
      g.setAttribute('position', position)
      g.setAttribute('normal', normal)
      g.setAttribute('uv', uv)
      const mat = new MeshStandardMaterial()
      mat.name = name
      root.add(new Mesh(g, mat))
      return g
    })
    projectGround(root)
    expect(ground!.getAttribute('position').getY(0)).toBe(2)
    expect(snow!.getAttribute('position').getY(0)).toBeCloseTo(2.01)
    expect(grass!.getAttribute('position').getY(0)).toBeCloseTo(2.01)
  })
})
