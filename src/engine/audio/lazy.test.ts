// 음량을 거는 길이 소리 뭉치를 열지 않는다 (`lazy.ts`의 `setMasterVolume`)
//
// 설정 스토어는 타이틀이 정적으로 닿고, 켤 때 음량을 민다. 그 순간 `music`을 읽으면
// sseq · swar · 렌더 워커가 첫 화면으로 끌려 들어온다(첫 화면 예산 — `app/initialChunk.test.ts`).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const loaded = vi.hoisted(() => vi.fn())
const play = vi.hoisted(() => vi.fn(() => Promise.resolve(true)))

// `music`이 **읽혔는가**를 센다 — 대역 공장은 모듈을 처음 읽을 때만 돈다
vi.mock('./music', () => {
  loaded()
  return { music: { play, setVolume: vi.fn() } }
})
vi.mock('./sfx', () => ({ SFX: {} }))

beforeEach(() => {
  vi.resetModules()
  loaded.mockClear()
})

describe('마스터 음량', () => {
  it('뭉치가 안 열렸으면 music을 읽지 않는다 — 적어만 둔다', async () => {
    const { setMasterVolume } = await import('./lazy')
    setMasterVolume(0.3)
    setMasterVolume(0)
    // 약속 몇 바퀴를 돌려도 안 읽는다
    await new Promise((r) => setTimeout(r, 0))
    expect(loaded).not.toHaveBeenCalled()
  })

  it('music이 나중에 자리를 걸면 마지막 값을 곧바로 받고, 그 뒤 바뀐 것도 받는다', async () => {
    const { onMasterVolume, setMasterVolume } = await import('./lazy')
    setMasterVolume(0.3)
    setMasterVolume(0.5)
    const sink = vi.fn()
    onMasterVolume(sink)
    expect(sink).toHaveBeenCalledTimes(1)
    expect(sink).toHaveBeenLastCalledWith(0.5)
    setMasterVolume(0)
    expect(sink).toHaveBeenLastCalledWith(0)
  })

  it('아무도 음량을 안 걸었으면 자리를 걸어도 부르지 않는다 — music의 기본값이 선다', async () => {
    const { onMasterVolume } = await import('./lazy')
    const sink = vi.fn()
    onMasterVolume(sink)
    expect(sink).not.toHaveBeenCalled()
  })

  it('곡을 틀 때에야 뭉치를 연다', async () => {
    const { playSong, setMasterVolume } = await import('./lazy')
    setMasterVolume(0.7)
    expect(loaded).not.toHaveBeenCalled()
    playSong(1)
    await vi.waitFor(() => { expect(play).toHaveBeenCalledWith(1) })
    expect(loaded).toHaveBeenCalledTimes(1)
  })
})
