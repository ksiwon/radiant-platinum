import { describe, expect, it } from 'vitest'
import { coverDim } from './splDraw'

// 은빛바람의 흰 물결: 반폭 8.8 × 0.4m, 카메라까지 8m, 화각 30도쯤
const TAN = Math.tan((30 * Math.PI) / 360)

describe('화면을 덮는 입자 옅게 하기', () => {
  it('원작대로면 아무것도 안 건드린다', () => {
    expect(coverDim(3.5, 8, TAN, 1)).toBe(1)
  })

  it('화면을 다 덮는 한 장은 정한 몫까지 옅어진다', () => {
    expect(coverDim(3.5, 8, TAN, 0.3)).toBeCloseTo(0.3, 5)
  })

  it('작은 알갱이는 그대로다', () => {
    expect(coverDim(0.1, 8, TAN, 0.3)).toBe(1)
    expect(coverDim(1, 8, TAN, 0.3)).toBe(1)
  })

  it('사이는 이어진다 — 커지다가 툭 옅어지지 않는다', () => {
    let before = 1
    for (let half = 0.5; half < 4; half += 0.05) {
      const now = coverDim(half, 8, TAN, 0.3)
      expect(now).toBeLessThanOrEqual(before)
      expect(before - now).toBeLessThan(0.05)
      before = now
    }
  })

  it('카메라 뒤에 있으면 손대지 않는다', () => {
    expect(coverDim(3, -2, TAN, 0.3)).toBe(1)
  })
})
