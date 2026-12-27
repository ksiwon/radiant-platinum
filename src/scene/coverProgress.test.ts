// 이어하기 덮개의 진행 (`coverProgress`)
import { afterEach, describe, expect, it } from 'vitest'
import { coverEntered, coverLeft, coverProgress, setCoverProgress, subscribeCoverProgress } from './coverProgress'

describe('이어하기 덮개의 진행', () => {
  afterEach(() => { setCoverProgress(null) })

  it('덮개가 갈아 끼워져도 처음 덮은 때부터 잰다. 한참 비었다가 다시 덮으면 새로 잰다', () => {
    expect(coverEntered(10_000)).toBe(0)
    coverLeft(11_000)
    expect(coverEntered(11_020)).toBe(1_020)
    coverLeft(13_000)
    expect(coverEntered(20_000)).toBe(0)
    coverLeft(20_001)
  })

  it('값이 바뀔 때만 알린다', () => {
    let calls = 0
    const stop = subscribeCoverProgress(() => { calls++ })
    setCoverProgress({ done: 1, total: 5 })
    setCoverProgress({ done: 1, total: 5 })
    setCoverProgress({ done: 2, total: 5 })
    expect(calls).toBe(2)
    expect(coverProgress()).toEqual({ done: 2, total: 5 })
    stop()
  })
})
