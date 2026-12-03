// 복구 시간 초과는 보이는 동안만 센다 (`recoveryTimer.ts` · REPAIR §184)
//
// 숨은 탭은 프레임을 안 돌려 첫 화면이 못 나가는데, 시간 초과가 벽시계로만 세어 숨은 채 잃은 장치의 자동 복구가 늘
// 실패로 끝났다(코드로 따진 것이다). 여기서는 가짜 시계와 가짜 문서로 타이머의 규칙만 잰다
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { armRecoveryTimeout } from './recoveryTimer'

/** `hidden`과 `visibilitychange`만 있는 문서 */
function fakeDoc(hidden = false) {
  const listeners = new Set<() => void>()
  return {
    hidden,
    addEventListener(_type: string, fn: () => void) { listeners.add(fn) },
    removeEventListener(_type: string, fn: () => void) { listeners.delete(fn) },
    /** 탭을 숨기거나 보인다 */
    show(visible: boolean) {
      this.hidden = !visible
      for (const fn of [...listeners]) fn()
    },
    count: () => listeners.size,
  }
}
type Doc = Parameters<typeof armRecoveryTimeout>[0]
const MS = 20_000

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('복구 시간 초과', () => {
  it('보이는 채로 `ms`가 지나면 한 번 울린다', () => {
    const doc = fakeDoc()
    const fired = vi.fn()
    armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    vi.advanceTimersByTime(MS - 1)
    expect(fired).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fired).toHaveBeenCalledOnce()
    // 울린 뒤에는 리스너도 뗀다 — 탭을 오가도 다시 안 울린다
    expect(doc.count()).toBe(0)
    doc.show(false)
    doc.show(true)
    vi.advanceTimersByTime(MS * 3)
    expect(fired).toHaveBeenCalledOnce()
  })

  it('⚠️ 숨은 채로는 아무리 지나도 안 울린다 — 숨은 탭은 첫 프레임을 못 낸다', () => {
    const doc = fakeDoc(true)
    const fired = vi.fn()
    armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    vi.advanceTimersByTime(MS * 30)
    expect(fired).not.toHaveBeenCalled()
  })

  it('세던 중에 숨으면 멈추고, 다시 보이면 그때부터 온전히 `ms`를 센다', () => {
    const doc = fakeDoc()
    const fired = vi.fn()
    armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    vi.advanceTimersByTime(MS - 1000)
    doc.show(false)
    vi.advanceTimersByTime(MS * 5)
    expect(fired).not.toHaveBeenCalled()

    doc.show(true)
    // 숨기 전에 흐른 19초를 이어 세지 않는다
    vi.advanceTimersByTime(MS - 1)
    expect(fired).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fired).toHaveBeenCalledOnce()
  })

  it('숨은 채 걸렸다가 보이면 그때부터 센다', () => {
    const doc = fakeDoc(true)
    const fired = vi.fn()
    armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    vi.advanceTimersByTime(MS * 2)
    doc.show(true)
    vi.advanceTimersByTime(MS - 1)
    expect(fired).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fired).toHaveBeenCalledOnce()
  })

  it('해제하면 안 울리고 리스너도 안 남는다 — 복구가 끝났거나 단계가 바뀌었다', () => {
    const doc = fakeDoc()
    const fired = vi.fn()
    const off = armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    expect(doc.count()).toBe(1)
    vi.advanceTimersByTime(MS / 2)
    off()
    expect(doc.count()).toBe(0)
    vi.advanceTimersByTime(MS * 2)
    doc.show(false)
    doc.show(true)
    vi.advanceTimersByTime(MS * 2)
    expect(fired).not.toHaveBeenCalled()
  })

  it('보였다 숨었다를 거듭해도 타이머는 하나다', () => {
    const doc = fakeDoc()
    const fired = vi.fn()
    armRecoveryTimeout(doc as unknown as Doc, MS, fired)
    for (let i = 0; i < 5; i++) { doc.show(false); doc.show(true) }
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(MS)
    expect(fired).toHaveBeenCalledOnce()
  })
})
