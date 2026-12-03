// 시간대 검증 (DATA.md §2.19)
//
// 경계를 지어내면 안 된다. 원작 `src/rtc.c`의 `TimeOfDayForHour`가 24칸 표로
// 박아 두고 있고, 인카운터 표가 이 구분을 쓰므로 한 시간만 밀려도 잡히는
// 포켓몬이 달라진다.
import { describe, it, expect } from 'vitest'
import {
  BLEND_HOURS, BLEND_STEPS, TimeOfDay, quantizeBlend, steppedBlend, timeBlend, timeOfDayForHour,
} from './timeOfDay'

describe('시간대', () => {
  it('원작 rtc.c의 24칸 표 그대로다', () => {
    // 0~3 심야 · 4~9 아침 · 10~16 낮 · 17~19 해질녘 · 20~23 밤
    const want = [
      ...Array<number>(4).fill(TimeOfDay.LATE_NIGHT),
      ...Array<number>(6).fill(TimeOfDay.MORNING),
      ...Array<number>(7).fill(TimeOfDay.DAY),
      ...Array<number>(3).fill(TimeOfDay.TWILIGHT),
      ...Array<number>(4).fill(TimeOfDay.NIGHT),
    ]
    expect(want).toHaveLength(24)
    for (let h = 0; h < 24; h++) {
      expect(timeOfDayForHour(h), `${String(h)}시`).toBe(want[h])
    }
  })

  it('값 다섯의 순서가 원작 열거형과 같다', () => {
    // `generated/time_of_day.txt` — 아침 0 · 낮 1 · 해질녘 2 · 밤 3 · 심야 4.
    // 순서가 어긋나면 스크립트의 `GoToIfEq VAR_RESULT, TIMEOFDAY_MORNING`이
    // 엉뚱한 가지로 간다
    expect([
      TimeOfDay.MORNING, TimeOfDay.DAY, TimeOfDay.TWILIGHT,
      TimeOfDay.NIGHT, TimeOfDay.LATE_NIGHT,
    ]).toEqual([0, 1, 2, 3, 4])
  })

  it('하루를 넘어가도 돈다', () => {
    expect(timeOfDayForHour(24)).toBe(timeOfDayForHour(0))
    expect(timeOfDayForHour(-1)).toBe(timeOfDayForHour(23))
    expect(timeOfDayForHour(13.9)).toBe(TimeOfDay.DAY)
  })

  it('경계 앞 30분에서만 섞인다', () => {
    // 한낮에는 안 섞인다
    expect(timeBlend(12).k).toBe(0)
    expect(timeBlend(12).from).toBe(timeBlend(12).to)
    // 17시가 해질녘 시작이므로 16시 30분부터 섞인다
    expect(timeBlend(16.4).k).toBe(0)
    expect(timeBlend(16.5).k).toBeCloseTo(0, 5)
    expect(timeBlend(16.75).k).toBeCloseTo(0.5, 5)
    expect(timeBlend(16.99).k).toBeGreaterThan(0.9)
    expect(timeBlend(16.75).from).toBe(TimeOfDay.DAY)
    expect(timeBlend(16.75).to).toBe(TimeOfDay.TWILIGHT)
  })

  it('같은 시간대가 이어지는 경계에서는 안 섞는다', () => {
    // 11시→12시는 둘 다 낮이라 섞을 것이 없다
    expect(timeBlend(11.9).k).toBe(0)
    expect(BLEND_HOURS).toBeLessThan(1)
  })
})

describe('섞기 자르기 — 하늘·빛이 매 프레임 바뀌지 않게', () => {
  /** 한 프레임(1/60초)이 게임 시각으로 몇 시간인가. 게임 시각은 벽시계를 따른다 */
  const FRAME_HOURS = 1 / 60 / 3600

  /** `from`부터 `to`시까지 프레임마다 훑어 화면 키가 바뀐 횟수 */
  function changes(from: number, to: number): number {
    let last = ''
    let n = 0
    for (let h = from; h < to; h += FRAME_HOURS) {
      const b = steppedBlend(h)
      const key = `${String(b.from)}:${String(b.to)}:${String(b.k)}`
      if (last !== '' && key !== last) n++
      last = key
    }
    return n
  }

  it('0과 1은 그대로고 단조다', () => {
    expect(quantizeBlend(0)).toBe(0)
    expect(quantizeBlend(1)).toBe(1)
    let prev = -1
    for (let i = 0; i <= 1000; i++) {
      const q = quantizeBlend(i / 1000)
      expect(q).toBeGreaterThanOrEqual(prev)
      expect(q).toBeGreaterThanOrEqual(0)
      expect(q).toBeLessThanOrEqual(1)
      prev = q
    }
    // 칸 수만큼만 값이 있다
    const distinct = new Set(Array.from({ length: 1001 }, (_, i) => quantizeBlend(i / 1000)))
    expect(distinct.size).toBe(BLEND_STEPS + 1)
  })

  it('30분 창을 프레임마다 훑어도 바뀌는 것은 칸 수만큼이다 — 경계 다섯 전부', () => {
    // 4 · 10 · 17 · 20 · 24(=0)시. 창 앞뒤로 조금씩 더 훑어 들어서고 나가는 순간도 센다
    for (const edge of [4, 10, 17, 20, 24]) {
      const n = changes(edge - BLEND_HOURS - 0.01, edge + 0.01)
      expect(n, `${String(edge)}시`).toBeGreaterThan(0)
      expect(n, `${String(edge)}시`).toBeLessThanOrEqual(BLEND_STEPS + 1)
    }
  })

  it('창 밖에서는 한 번도 안 바뀐다', () => {
    // 한낮 한 시간 · 아침 한복판
    expect(changes(11, 12)).toBe(0)
    expect(changes(5.2, 6.2)).toBe(0)
  })

  it('양 끝은 앞뒤 시간대로 접힌다', () => {
    // 구간에 막 들어선 순간은 아직 낮이고, 경계 직전은 이미 해질녘이다
    expect(steppedBlend(16.5)).toEqual({ from: TimeOfDay.DAY, to: TimeOfDay.DAY, k: 0 })
    expect(steppedBlend(16.9999)).toEqual({
      from: TimeOfDay.TWILIGHT, to: TimeOfDay.TWILIGHT, k: 0,
    })
    const mid = steppedBlend(16.75)
    expect(mid.from).toBe(TimeOfDay.DAY)
    expect(mid.to).toBe(TimeOfDay.TWILIGHT)
    expect(mid.k).toBe(0.5)
  })
})
