import { describe, expect, it } from 'vitest'
import { newThunder, THUNDER_PEAK, tickThunder } from './thunder'

/** 정해 둔 값을 차례로 내는 주사위 */
const dice = (...values: number[]) => (): number => values.shift()!

describe('뇌우의 번개 (`ov5_021DA748`)', () => {
  it('천천히 꺼지는 번개는 첫 틱에 먼 천둥이 나고, 두 틱에 밝아져 36씩 꺼진다', () => {
    const t = newThunder()
    // 세기 200 + 100 · 셋 중 둘(1) · 쉬는 덤 5틱
    const roll = dice(100, 1, 5)
    expect(tickThunder(t, roll)).toBe('far')
    expect(t.level).toBe(0)
    tickThunder(t, roll)
    tickThunder(t, roll)
    expect(t.level).toBe(600)
    let ticks = 0
    while (t.stage === 'fall') { tickThunder(t, roll); ticks++ }
    expect(ticks).toBe(Math.ceil(600 / 36))
    expect(t.wait).toBe(155)
  })

  it('빨리 꺼지는 번개는 가까운 천둥이고 곧바로 하나가 더 온다', () => {
    const t = newThunder()
    const roll = dice(479, 0, 3, 0, 1)
    expect(tickThunder(t, roll)).toBe('near')
    tickThunder(t, roll); tickThunder(t, roll)
    expect(t.level).toBe(THUNDER_PEAK)
    let ticks = 0
    let next = null
    while (next === null) { next = tickThunder(t, roll); ticks++ }
    expect(next).toBe('far')
    expect(ticks).toBeLessThan(15)
  })
})
