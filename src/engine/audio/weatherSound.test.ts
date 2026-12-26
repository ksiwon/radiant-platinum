import { describe, expect, it } from 'vitest'
import { gust, renderWind, weatherAmbience, WIND_RMS, WIND_SECONDS, type WindKind } from './weatherSound'

const RATE = 22_050

describe('날씨마다 나는 소리', () => {
  it('비는 원작 번호 그대로다 (`Unk_ov5_02201D78`의 태스크가 부르는 1593 · 1595)', () => {
    expect(weatherAmbience(2)?.song).toBe(1593)
    expect(weatherAmbience(3)?.song).toBe(1595)
    expect(weatherAmbience(4)?.song).toBe(1595)
  })

  it('맑음 · 흐림 · 눈 · 재 · 혼령 · 안개 · 어둠은 조용하다', () => {
    for (const w of [0, 1, 5, 8, 9, 12, 13, 14, 15, 16]) expect(weatherAmbience(w)).toBeNull()
  })

  it('장대비와 뇌우는 이름이 같아 서로 바뀌어도 안 끊긴다', () => {
    expect(weatherAmbience(3)?.key).toBe(weatherAmbience(4)?.key)
  })
})

describe('만들어 내는 바람', () => {
  it.each<WindKind>(['blizzard', 'sand', 'hail'])('%s — 세기가 정한 값이고 안 넘친다', (kind) => {
    const { left, right } = renderWind(kind, RATE)
    expect(left.length).toBe(WIND_SECONDS * RATE)
    let sum = 0, peak = 0
    for (const ch of [left, right]) for (const v of ch) { sum += v * v; peak = Math.max(peak, Math.abs(v)) }
    expect(Math.sqrt(sum / (left.length * 2))).toBeCloseTo(WIND_RMS[kind], 4)
    expect(peak).toBeLessThan(0.5)
  })

  it('끝과 처음이 이어진다 — 이음새의 튐이 소리 안쪽의 튐보다 크지 않다', () => {
    for (const kind of ['blizzard', 'sand'] as const) {
      const { left } = renderWind(kind, RATE)
      let inside = 0
      for (let i = 1; i < left.length; i++) inside = Math.max(inside, Math.abs(left[i]! - left[i - 1]!))
      expect(Math.abs(left[0]! - left.at(-1)!)).toBeLessThanOrEqual(inside)
      // 이음새 둘레의 세기도 물결을 따라간다 — 꺼지거나 두 배가 되지 않는다
      const rms = (from: number): number => {
        let s = 0
        const n = Math.round(RATE / 4)
        for (let i = 0; i < n; i++) s += left[(from + i + left.length) % left.length]! ** 2
        return Math.sqrt(s / n)
      }
      const at = rms(-Math.round(RATE / 8)), before = rms(-RATE), after = rms(RATE)
      expect(at).toBeGreaterThan(Math.min(before, after) * 0.5)
      expect(at).toBeLessThan(Math.max(before, after) * 2)
    }
  })

  it('바람의 물결은 한 바퀴에 딱 떨어진다', () => {
    expect(gust(0)).toBeCloseTo(gust(1), 10)
    expect(Math.max(...Array.from({ length: 100 }, (_, i) => gust(i / 100)))).toBeGreaterThan(0.8)
    expect(Math.min(...Array.from({ length: 100 }, (_, i) => gust(i / 100)))).toBeLessThan(0.2)
  })
})
