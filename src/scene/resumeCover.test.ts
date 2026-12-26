// 이어하기의 검은 덮개 — 맵이 다 설 때까지 안 걷히고, 다 서면 한 번 밝아진다 (`resumeCover` 머리말)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fadeAlpha, resetFade, screenFade, tickFade } from '../engine/script/fade'
import { fieldScripts } from '../engine/script/field'
import { fieldTaskRunning } from './fieldTask'
import { coverHoldsTerrain, dropResumeCover, holdResumeCover, resumeCoverUp, skipCoveredDraw, subscribeCover, subscribeCoverUp } from './resumeCover'

/** 굽기가 끝나는 순간을 시험이 정한다 */
const bake = vi.hoisted(() => ({ done: [] as (() => void)[], landed: null as (() => boolean) | null }))
vi.mock('./asyncPipelines', () => ({
  beginAsyncPipelines: () => undefined,
  settleAsyncPipelines: (landed: () => boolean) => {
    bake.landed = landed
    return new Promise<void>((ok) => { bake.done.push(ok) })
  },
}))
const settle = async (): Promise<void> => { bake.done.shift()?.(); await Promise.resolve(); await Promise.resolve() }

describe('이어하기의 검은 덮개', () => {
  afterEach(() => {
    dropResumeCover(); resetFade(); bake.done.length = 0
    fieldScripts.varsReady = false
  })

  it('다 설 때까지 까맣고 발이 묶여 있다가, 서면 밝아진다', async () => {
    holdResumeCover(() => true)
    for (let i = 0; i < 300; i++) tickFade()
    expect(fadeAlpha()).toBe(1)
    expect(fieldTaskRunning()).toBe(true)
    await settle()
    expect(fieldTaskRunning()).toBe(false)
    expect(fadeAlpha()).toBe(1)
    for (let i = 0; i < 18; i++) tickFade()
    expect(fadeAlpha()).toBe(0)
  })

  it('글이 있는 덮개는 땅이 서서 밝아지기 시작할 때 걷힌다 — 서고 걷힌 것을 한 번씩 알린다', async () => {
    const seen: boolean[] = []
    const stop = subscribeCoverUp(() => { seen.push(resumeCoverUp()) })
    holdResumeCover(() => true)
    holdResumeCover(() => true)
    expect(seen).toEqual([true])
    bake.done.shift()
    await settle()
    expect(seen).toEqual([true, false])
    expect(fadeAlpha(), '걷힌 그 순간 검은 막은 아직 다 덮고 있다').toBe(1)
    stop()
  })

  it('지형만 서고 스크립트 값이 안 왔으면 아직 다 선 것이 아니다 — 사람이 덜 서 있다', () => {
    holdResumeCover(() => true)
    fieldScripts.varsReady = false
    expect(bake.landed?.()).toBe(false)
    fieldScripts.varsReady = true
    expect(bake.landed?.()).toBe(true)
  })

  it('덮은 동안은 드문드문 그리고, 걷히면 프레임마다 그린다', async () => {
    expect(skipCoveredDraw(0)).toBe(false)
    holdResumeCover(() => true)
    const drew = Array.from({ length: 60 }, (_, i) => skipCoveredDraw(i * 16.7)).filter((s) => !s).length
    expect(drew).toBeGreaterThanOrEqual(8)
    expect(drew).toBeLessThanOrEqual(11)
    await settle()
    expect([1010, 1012, 1014].map(skipCoveredDraw)).toEqual([false, false, false])
  })

  it('BDSP 층을 기다리는 동안은 첫 장 뒤로 안 그리고 원작 지형을 접는다 — 너무 늦으면 푼다', () => {
    vi.useFakeTimers()
    try {
      const seen: boolean[] = []
      const stop = subscribeCover(() => { seen.push(coverHoldsTerrain()) })
      let waiting = true
      holdResumeCover(() => true, () => waiting)
      expect(coverHoldsTerrain()).toBe(true)
      expect([0, 200, 400, 6000].map(skipCoveredDraw)).toEqual([false, true, true, true])
      waiting = false
      expect(skipCoveredDraw(6100), '붙었으면 그린다').toBe(false)
      waiting = true
      vi.advanceTimersByTime(7_100)
      expect(coverHoldsTerrain()).toBe(false)
      expect(skipCoveredDraw(7_200), '더 못 기다린다').toBe(false)
      dropResumeCover()
      expect(seen).toEqual([true, false])
      stop()
    } finally {
      vi.useRealTimers()
    }
  })

  it('붙은 뒤에는 늦어도 덮개가 걷힐 때까지 원작 지형을 접어 둔다', () => {
    vi.useFakeTimers()
    try {
      holdResumeCover(() => true, () => false)
      vi.advanceTimersByTime(9_000)
      expect(coverHoldsTerrain()).toBe(true)
      dropResumeCover()
      expect(coverHoldsTerrain()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('그 사이 맵을 떠났으면 늦은 밝아지기가 다음 화면을 안 건드린다', async () => {
    holdResumeCover(() => true)
    dropResumeCover()
    resetFade()
    await settle()
    expect(screenFade.now).toBe(null)
    expect(fieldTaskRunning()).toBe(false)
  })
})
