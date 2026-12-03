// 플레이 시간 (`play_time.c`) — 흐른 초만큼 더하고 999:59:59에서 선다
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PLAYTIME_MAX_MS, addPlaytimeCapped, startPlayClock, type PlayClockDoc } from './playTime'
import { useSaveStore } from '../../state/saveStore'

afterEach(() => { vi.useRealTimers() })

/** 탭이 보이는지를 시험이 쥔 가짜 문서 — 리스너를 센다 */
function fakeDoc(): PlayClockDoc & { listeners: Set<() => void>; setHidden(h: boolean): void } {
  const listeners = new Set<() => void>()
  const doc = {
    hidden: false,
    listeners,
    addEventListener: (_type: 'visibilitychange', fn: () => void) => { listeners.add(fn) },
    removeEventListener: (_type: 'visibilitychange', fn: () => void) => { listeners.delete(fn) },
    setHidden(h: boolean) {
      doc.hidden = h
      for (const fn of [...listeners]) fn()
    },
  }
  return doc
}

describe('플레이 시간', () => {
  it('999:59:59에서 멈춘다', () => {
    expect(PLAYTIME_MAX_MS).toBe(3_599_999_000)
    expect(addPlaytimeCapped(PLAYTIME_MAX_MS - 1000, 5000)).toBe(PLAYTIME_MAX_MS)
    expect(addPlaytimeCapped(0, -5)).toBe(0)
  })

  it('초 단위로 더하고, 모자란 몫은 다음에 넘긴다', () => {
    vi.useFakeTimers()
    let t = 0
    const added: number[] = []
    const stop = startPlayClock((ms) => { added.push(ms) }, () => t, null)
    t = 900; vi.advanceTimersByTime(250)
    expect(added).toEqual([])
    t = 2400; vi.advanceTimersByTime(250)
    expect(added).toEqual([2000])
    t = 3100; stop()
    expect(added).toEqual([2000, 1000])
    // 끈 뒤로는 안 더한다
    t = 9000; vi.advanceTimersByTime(1000)
    expect(added).toEqual([2000, 1000])
  })

  it('탭이 숨은 동안은 안 센다 — 숨은 5분은 0초다', () => {
    vi.useFakeTimers()
    let t = 0
    const doc = fakeDoc()
    const added: number[] = []
    const stop = startPlayClock((ms) => { added.push(ms) }, () => t, doc)
    doc.setHidden(true)
    for (let i = 0; i < 1200; i++) { t += 250; vi.advanceTimersByTime(250) } // 5분
    expect(added).toEqual([])
    doc.setHidden(false)
    t += 1000; vi.advanceTimersByTime(250)
    expect(added).toEqual([1000])
    stop()
  })

  it('보이던 몫은 숨는 순간 더하고 모자란 몫은 돌아온 뒤로 넘긴다', () => {
    vi.useFakeTimers()
    let t = 0
    const doc = fakeDoc()
    const added: number[] = []
    const stop = startPlayClock((ms) => { added.push(ms) }, () => t, doc)
    t = 2600; doc.setHidden(true) // 숨기 직전까지 2.6초를 봤다
    expect(added).toEqual([2000])
    t = 100_000; vi.advanceTimersByTime(250) // 숨어 있는 동안
    expect(added).toEqual([2000])
    doc.setHidden(false) // 돌아옴 — 숨은 몫은 버리고 0.6초는 그대로 남는다
    t += 400; vi.advanceTimersByTime(250)
    expect(added).toEqual([2000, 1000])
    stop()
  })

  it('끄면 리스너가 떨어진다', () => {
    vi.useFakeTimers()
    const doc = fakeDoc()
    const stop = startPlayClock(() => undefined, () => 0, doc)
    expect(doc.listeners.size).toBe(1)
    stop()
    expect(doc.listeners.size).toBe(0)
  })

  it('리포트의 플레이 시간이 는다 (`addPlaytime`)', () => {
    const before = useSaveStore.getState().trainer.playtimeMs
    useSaveStore.getState().addPlaytime(61_000)
    expect(useSaveStore.getState().trainer.playtimeMs).toBe(addPlaytimeCapped(before, 61_000))
  })
})
