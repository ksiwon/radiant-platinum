// 탭을 숨기면 소리가 선다 (`unlock.ts`)
//
// 게임 루프는 탭이 숨으면 멎는데 BGM은 계속 났다. 시험 환경(node)에는 `window` ·
// `document` · `AudioContext`가 없으므로 가짜를 세운다
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Listener = () => void

/** 문서 하나 — `hidden`을 바꾸고 `visibilitychange`를 쏜다 */
function fakeDocument() {
  const listeners: Listener[] = []
  return {
    hidden: false,
    addEventListener: (ev: string, fn: Listener) => { if (ev === 'visibilitychange') listeners.push(fn) },
    flip(hidden: boolean) {
      this.hidden = hidden
      for (const fn of listeners) fn()
    },
  }
}

/** 창 하나 — 첫 제스처를 흉내 낸다 */
function fakeWindow() {
  const listeners = new Map<string, Listener[]>()
  return {
    addEventListener: (ev: string, fn: Listener) => {
      listeners.set(ev, [...(listeners.get(ev) ?? []), fn])
    },
    gesture() {
      // `once`라 한 번만 — 첫 것만 쏜다
      const fn = listeners.get('pointerdown')?.[0]
      listeners.delete('pointerdown')
      fn?.()
    },
  }
}

/** 만들어진 문맥들. 상태는 `suspend` · `resume`이 바꾼다 */
let contexts: FakeContext[] = []
class FakeContext {
  state: 'suspended' | 'running' | 'interrupted' = 'suspended'
  suspend = vi.fn(() => { this.state = 'suspended'; return Promise.resolve() })
  resume = vi.fn(() => { this.state = 'running'; return Promise.resolve() })
  constructor() { contexts.push(this) }
}

let doc: ReturnType<typeof fakeDocument>
let win: ReturnType<typeof fakeWindow>

beforeEach(() => {
  // `unlock`은 문맥과 「이미 깨었나」를 모듈에 든다 — 시험마다 새로 읽는다
  vi.resetModules()
  contexts = []
  doc = fakeDocument()
  win = fakeWindow()
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  vi.stubGlobal('AudioContext', FakeContext)
})

afterEach(() => { vi.unstubAllGlobals() })

async function install() {
  const m = await import('./unlock')
  m.installAudioUnlock()
  return m
}

describe('탭을 숨기면', () => {
  it('제스처 뒤에는 숨으면 suspend 한 번, 보이면 resume', async () => {
    await install()
    win.gesture()
    const ctx = contexts[0]!
    expect(ctx.resume).toHaveBeenCalledTimes(1)
    expect(ctx.state).toBe('running')

    doc.flip(true)
    expect(ctx.suspend).toHaveBeenCalledTimes(1)
    // 숨은 채로 한 번 더 와도 이미 서 있으므로 또 부르지 않는다
    doc.flip(true)
    expect(ctx.suspend).toHaveBeenCalledTimes(1)

    doc.flip(false)
    expect(ctx.resume).toHaveBeenCalledTimes(2)
    expect(ctx.state).toBe('running')
  })

  it('제스처 전에는 둘 다 안 부른다', async () => {
    const m = await install()
    // 문맥이 먼저 만들어져 있어도(페라페 녹음 등) 제스처 전이면 건드리지 않는다
    const ctx = m.getAudioContext() as unknown as FakeContext
    ctx.state = 'running'
    doc.flip(true)
    doc.flip(false)
    expect(ctx.suspend).not.toHaveBeenCalled()
    expect(ctx.resume).not.toHaveBeenCalled()
  })

  it('문맥이 없으면 아무 일도 없다', async () => {
    await install()
    doc.flip(true)
    doc.flip(false)
    expect(contexts).toHaveLength(0)
  })

  it('iOS가 문맥을 뺏어 갔으면(interrupted) 돌아올 때 되살린다', async () => {
    await install()
    win.gesture()
    const ctx = contexts[0]!
    ctx.state = 'interrupted'
    // 숨을 때는 돌고 있지 않으니 suspend를 안 부른다
    doc.flip(true)
    expect(ctx.suspend).not.toHaveBeenCalled()
    doc.flip(false)
    expect(ctx.state).toBe('running')
  })
})
