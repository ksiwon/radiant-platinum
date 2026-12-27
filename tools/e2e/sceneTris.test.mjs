import { describe, expect, it } from 'vitest'
import { CHECKPOINTS } from '../../src/engine/dev/checkpoints.ts'
import { SCENE_TRIS, trisFloor } from './sceneTris.mjs'

describe('장면별 삼각형 하한', () => {
  it('확인 지점마다 잰 값이 있고, 없는 지점의 값은 안 남긴다', () => {
    expect(Object.keys(SCENE_TRIS).sort()).toEqual(CHECKPOINTS.map((c) => c.id).sort())
  })

  it('원작 지형만 선 201번도로 밤(0.6k)은 떨어지고, 다 선 것은 지나간다', () => {
    expect(600).toBeLessThan(trisFloor('grass-night'))
    expect(1_428_100).toBeGreaterThan(trisFloor('grass-night'))
  })

  it('운하 체육관은 빈 무대(53.7k)면 떨어지고, 상대만 나와도(59.5k) 지나간다', () => {
    expect(53_700).toBeLessThan(trisFloor('gym6'))
    expect(59_500).toBeGreaterThan(trisFloor('gym6'))
  })

  it('표에 없는 장면은 하나라도 그려졌는지만 본다', () => {
    expect(trisFloor('없는-장면')).toBe(1)
  })
})
