// 무결성 결과를 한 자리에 싣는가 (`integrityFinding`)
//
// 재는 것 넷:
//
//   ① 아직 안 쟀으면 `null`이다 — 「깨끗하다」와 다르다
//   ② 설정의 「에셋 확인」(`verifyEverything`)이 찾은 손상도 타이틀이 보는 자리에 선다
//   ③ 다시 재서 깨끗하면 그 자리가 비고, 듣는 쪽이 그 소식을 받는다
//   ④ 먼저 시작한 검사가 늦게 끝나도 **나중에 시작한 결과를 안 덮는다**
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { Broken } from '../import/install/integrity'

interface Result { ok: number, broken: Broken[] }

/** 한 번 부를 때마다 손으로 끝내는 가짜 검사 저장소 */
const fake = {
  /** 설치본 도장 (`VerifiedStore.stamp`) */
  stamp: 'install-1',
  calls: [] as ((got: Result) => void)[],
  fails: [] as ((why: Error) => void)[],
  groups: [] as string[],
  verifyAll(): Promise<Result> {
    return new Promise((resolve, reject) => { fake.calls.push(resolve); fake.fails.push(reject) })
  },
  corruptGroups(): string[] { return [...fake.groups] },
}

let live: typeof fake | null = fake
vi.mock('./boot', () => ({ installedStore: () => live }))

const broken = (path: string): Broken => ({ path, why: 'hash', detail: '해시가 다르다' })

/** 매번 새 모듈 — 결과 자리가 모듈 안에 산다 */
async function fresh() {
  vi.resetModules()
  return import('./integrityWatch')
}

beforeEach(() => {
  fake.calls = []
  fake.fails = []
  fake.groups = []
  fake.stamp = 'install-1'
  live = fake
})

describe('integrityFinding', () => {
  it('① 아직 안 쟀으면 null이다', async () => {
    const m = await fresh()
    expect(m.integrityFinding()).toBeNull()
  })

  it('② 설정에서 찾은 손상이 같은 자리에 선다', async () => {
    const m = await fresh()
    const heard = vi.fn()
    m.subscribeIntegrity(heard)

    fake.groups = ['rooms']
    const got = m.verifyEverything()
    fake.calls[0]!({ ok: 9, broken: [broken('a.bin')] })
    await got

    expect(heard).toHaveBeenCalledTimes(1)
    expect(m.integrityFinding()?.broken).toHaveLength(1)
    expect(m.integrityFinding()?.groups).toEqual(['rooms'])
  })

  it('③ 다시 재서 깨끗하면 비고, 끊은 뒤에는 소식이 안 온다', async () => {
    const m = await fresh()
    const heard = vi.fn()
    const stop = m.subscribeIntegrity(heard)

    fake.groups = ['rooms']
    const first = m.verifyEverything()
    fake.calls[0]!({ ok: 9, broken: [broken('a.bin')] })
    await first
    const before = m.integrityFinding()

    fake.groups = []
    const second = m.verifyEverything()
    fake.calls[1]!({ ok: 10, broken: [] })
    await second

    expect(heard).toHaveBeenCalledTimes(2)
    expect(m.integrityFinding()).not.toBe(before)
    expect(m.integrityFinding()?.broken).toEqual([])

    stop()
    const third = m.verifyEverything()
    fake.calls[2]!({ ok: 10, broken: [] })
    await third
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('④ 먼저 시작한 검사가 늦게 끝나도 나중 결과를 안 덮는다', async () => {
    const m = await fresh()
    fake.groups = ['rooms']
    const older = m.verifyEverything()
    const newer = m.verifyEverything()

    // 고친 뒤에 시작한 쪽이 먼저 끝난다 — 깨끗하다
    fake.calls[1]!({ ok: 10, broken: [] })
    await newer
    // 고치기 전에 시작한 쪽이 늦게 끝난다 — 깨진 것을 들고 온다
    fake.calls[0]!({ ok: 9, broken: [broken('a.bin')] })
    await older

    expect(m.integrityFinding()?.broken).toEqual([])
  })

  it('개발판(설치 기록 없음)은 아무것도 안 싣는다', async () => {
    live = null
    const m = await fresh()
    expect(await m.verifyEverything()).toBeNull()
    expect(m.integrityFinding()).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────
// 지난 결과를 기억한다 — 타이틀이 뜰 때마다 1.7GB를 다시 훑지 않는다
// ─────────────────────────────────────────────────────────────────
describe('뒤에서 훑기 — 지난 기록', () => {
  const KEY = 'radiant-platinum.integrity'
  const DAY = 24 * 60 * 60 * 1000
  let saved: Map<string, string>

  /** 노드에는 `localStorage`도 `requestIdleCallback`도 없다. 한가할 때는 곧바로다 */
  beforeEach(() => {
    saved = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => saved.get(k) ?? null,
      setItem: (k: string, v: string) => { saved.set(k, v) },
      removeItem: (k: string) => { saved.delete(k) },
    })
    vi.stubGlobal('requestIdleCallback', (run: () => void) => { run(); return 0 })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  const remember = (rec: { stamp: string, at: number, ok: boolean }) => {
    saved.set(KEY, JSON.stringify(rec))
  }
  const record = () => {
    const raw = saved.get(KEY)
    return raw === undefined ? null : JSON.parse(raw) as { stamp: string, at: number, ok: boolean }
  }
  /** 약속 몇 바퀴 — `.then` · `.finally`가 돌 만큼 */
  const settle = () => new Promise((r) => setTimeout(r, 0))

  it('같은 설치본이 이레 안에 온전했으면 훑지 않는다', async () => {
    remember({ stamp: 'install-1', at: Date.now() - DAY, ok: true })
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(0)
  })

  it('설치본이 바뀌었으면(stamp) 훑는다', async () => {
    remember({ stamp: 'install-0', at: Date.now() - DAY, ok: true })
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
  })

  it('지난번이 깨졌으면 훑는다 — 「어긋난 에셋 다시 만들기」가 새로고침 뒤에도 서야 한다', async () => {
    remember({ stamp: 'install-1', at: Date.now() - DAY, ok: false })
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
    fake.groups = ['rooms']
    fake.calls[0]!({ ok: 9, broken: [broken('a.bin')] })
    await settle()
    expect(m.integrityFinding()?.groups).toEqual(['rooms'])
    expect(record()?.ok).toBe(false)
  })

  it('이레가 지났으면 훑는다', async () => {
    remember({ stamp: 'install-1', at: Date.now() - 8 * DAY, ok: true })
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
  })

  it('stamp가 없는 설치본(끝난 기록 없음)은 늘 훑고 기록도 안 남긴다', async () => {
    fake.stamp = ''
    remember({ stamp: '', at: Date.now(), ok: true })
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
    saved.clear()
    fake.calls[0]!({ ok: 10, broken: [] })
    await settle()
    expect(record()).toBeNull()
  })

  it('끝까지 돈 검사는 기록을 남기고, 다음 판은 훑지 않는다', async () => {
    const m = await fresh()
    m.watchIntegrity()
    fake.calls[0]!({ ok: 10, broken: [] })
    await settle()
    expect(record()).toMatchObject({ stamp: 'install-1', ok: true })

    const next = await fresh()
    next.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
  })

  it('끊긴 검사는 기록을 안 남긴다', async () => {
    const m = await fresh()
    const stop = m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
    stop()
    fake.calls[0]!({ ok: 3, broken: [] })
    await settle()
    expect(record()).toBeNull()
    expect(m.integrityFinding()).toBeNull()
  })

  it('verifyEverything은 기록이 새것이어도 늘 돌고, 기록을 새로 쓴다', async () => {
    remember({ stamp: 'install-1', at: Date.now() - DAY, ok: true })
    const m = await fresh()
    const got = m.verifyEverything()
    expect(fake.calls).toHaveLength(1)
    fake.calls[0]!({ ok: 9, broken: [broken('a.bin')] })
    await got
    expect(record()).toMatchObject({ stamp: 'install-1', ok: false })
    expect(record()!.at).toBeGreaterThan(Date.now() - 1000)
  })

  it('검사가 거절돼도 떠돌지 않고, 지난 결과가 그대로 서며, 다음 판에 다시 훑는다', async () => {
    const m = await fresh()
    m.watchIntegrity()
    fake.fails[0]!(new Error('읽기 실패'))
    await settle()
    expect(m.integrityFinding()).toBeNull()
    expect(record()).toBeNull()
    // 돌던 표시가 풀려 다시 부를 수 있다
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(2)
  })

  it('localStorage가 던져도 안 죽는다 — 그냥 훑는다', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('SecurityError') },
      setItem: () => { throw new Error('QuotaExceeded') },
      removeItem: () => { throw new Error('SecurityError') },
    })
    const m = await fresh()
    expect(() => m.watchIntegrity()).not.toThrow()
    expect(fake.calls).toHaveLength(1)
    fake.calls[0]!({ ok: 10, broken: [] })
    await settle()
    expect(m.integrityFinding()?.broken).toEqual([])

    const got = m.verifyEverything()
    fake.calls[1]!({ ok: 10, broken: [] })
    await expect(got).resolves.toMatchObject({ ok: 10 })
  })

  it('모양이 틀린 기록은 없는 것으로 본다', async () => {
    saved.set(KEY, '{"stamp":"install-1","ok":"yes"}')
    const m = await fresh()
    m.watchIntegrity()
    expect(fake.calls).toHaveLength(1)
  })
})
