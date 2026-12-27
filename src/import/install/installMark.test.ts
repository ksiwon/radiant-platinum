// 「설치한 적이 있다」는 표시와 저장 보호 (`installMark.ts`)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { INSTALL_MARK_KEY, REPORT_DB } from '../../state/storageNames'
import { installMark, markInstalled, protectInstall } from './installMark'
import { wipeSiteData } from './wipe'

let kept: Map<string, string>
const storage = () => ({
  getItem: (k: string) => kept.get(k) ?? null,
  setItem: (k: string, v: string) => { kept.set(k, v) },
  removeItem: (k: string) => { kept.delete(k) },
})

beforeEach(() => {
  kept = new Map()
  vi.stubGlobal('localStorage', storage())
})
afterEach(() => { vi.unstubAllGlobals() })

describe('설치한 표시', () => {
  it('날짜만 적고, 처음 적은 날을 지킨다', () => {
    expect(installMark()).toBeNull()
    markInstalled(new Date(2026, 11, 7))
    markInstalled(new Date(2027, 0, 1))
    expect(installMark()).toBe('2026-12-07')
    expect([...kept]).toEqual([[INSTALL_MARK_KEY, '2026-12-07']])
  })

  it('⚠️ 저장소가 막힌 창에서도 던지지 않는다 — 표시가 없는 것으로 친다', () => {
    const blocked = () => { throw new DOMException('denied', 'SecurityError') }
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })
    expect(installMark()).toBeNull()
    expect(() => { markInstalled() }).not.toThrow()
  })

  it('날짜 꼴이 아닌 값은 표시로 안 친다', () => {
    kept.set(INSTALL_MARK_KEY, '<b>어제</b>')
    expect(installMark()).toBeNull()
  })

  it('「전부 지우기」는 이 표시도 지운다', async () => {
    markInstalled()
    vi.stubGlobal('indexedDB', {
      deleteDatabase: () => {
        const req: { onsuccess?: () => void } = {}
        queueMicrotask(() => { req.onsuccess?.() })
        return req
      },
    })
    const got = await wipeSiteData()
    expect(got.databases).toContain(REPORT_DB)
    expect(got.keys).toContain(INSTALL_MARK_KEY)
    expect(installMark()).toBeNull()
  })
})

describe('저장 보호를 청한다', () => {
  const browser = (userAgent: string, persisted: boolean) => {
    const persist = vi.fn(() => Promise.resolve(true))
    vi.stubGlobal('navigator', { userAgent, storage: { persisted: () => Promise.resolve(persisted), persist } })
    return persist
  }
  const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
  const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; rv:140.0) Gecko/20100101 Firefox/140.0'

  it('크로미움은 게임을 열 때 조용히 청한다. 이미 보호됐으면 안 청한다', async () => {
    markInstalled()
    const persist = browser(CHROME, false)
    await protectInstall(true)
    expect(persist).not.toHaveBeenCalled()
    await protectInstall(false)
    expect(persist).toHaveBeenCalledTimes(1)
    const again = browser(CHROME, true)
    await protectInstall(false)
    expect(again).not.toHaveBeenCalled()
  })

  it('⚠️ 허락 창을 띄우는 파이어폭스에서는 단추를 누른 때에만, 한 번만 청한다', async () => {
    markInstalled()
    const persist = browser(FIREFOX, false)
    await protectInstall(false)
    expect(persist).not.toHaveBeenCalled()
    await protectInstall(true)
    await protectInstall(true)
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('설치한 적이 없으면(개발판) 청하지 않는다', async () => {
    const persist = browser(CHROME, false)
    await protectInstall(false)
    expect(persist).not.toHaveBeenCalled()
  })
})
