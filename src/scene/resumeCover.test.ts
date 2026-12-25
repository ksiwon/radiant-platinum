// 이어하기의 검은 덮개 — 맵이 다 설 때까지 안 걷히고, 다 서면 한 번 밝아진다 (`resumeCover` 머리말)
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fadeAlpha, resetFade, screenFade, tickFade } from '../engine/script/fade'
import { fieldScripts } from '../engine/script/field'
import { fieldTaskRunning } from './fieldTask'
import { dropResumeCover, holdResumeCover } from './resumeCover'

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

  it('지형만 서고 스크립트 값이 안 왔으면 아직 다 선 것이 아니다 — 사람이 덜 서 있다', () => {
    holdResumeCover(() => true)
    fieldScripts.varsReady = false
    expect(bake.landed?.()).toBe(false)
    fieldScripts.varsReady = true
    expect(bake.landed?.()).toBe(true)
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
