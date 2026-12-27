// 쓰는 탭 (`state/writerLock` · 같은 저장소를 탭 둘이 동시에 쓰는 일)
//
// 재는 것: (a) 락을 못 잡은 탭은 쓰기를 거절하고 이유를 낸다 · (b) 잡은 탭은 평소처럼 쓴다 · (c) 락이 없는 환경은 평소처럼 쓴다 ·
// (d) 쥔 탭이 닫히면 기다리던 탭이 이어받는다 · 락 요청이 실패해도 막히지 않는다 · 읽기는 안 막는다 ·
// (d′) 기다리는 동안 쥔 탭이 진행을 저장했으면 이어받지 않고 「옛 판」으로 남아 락을 놓는다 (REPAIR §185).
// 탭은 「모듈을 새로 평가하고 `navigator.locks`를 같은 락 표의 창구로 바꾼 것」으로 흉낸다.
import 'fake-indexeddb/auto'
import { saveKo } from '../front/words/save'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { clear, createStore, get } from 'idb-keyval'

const DB = createStore('radiant-platinum', 'save')
const STATE_KEY = Symbol.for('rp.writerLock')

/** 브라우저 한 곳의 락 표 — 탭마다 창구(`manager`)를 따로 받지만 같은 표를 다툰다 */
class LockTable {
  private held = false
  private waiters: Array<() => void> = []
  /** 쥔 탭이 닫혔다 — 브라우저가 락을 푼다 */
  release(): void {
    this.held = false
    this.waiters.shift()?.()
  }
  manager(): { request: (name: string, a: unknown, b?: unknown) => Promise<unknown> } {
    return {
      request: (_name, a, b) => {
        const opts = (typeof a === 'function' ? {} : a) as { ifAvailable?: boolean }
        const cb = (typeof a === 'function' ? a : b) as (lock: object | null) => unknown
        // 콜백이 돌려준 약속이 끝나면 브라우저가 락을 푼다 — 끝나지 않는 약속(`holdForever`)이면 탭이 닫힐 때까지 쥔다
        const run = (): Promise<unknown> => {
          this.held = true
          const done = Promise.resolve(cb({}))
          void done.then(() => { this.release() }, () => { this.release() })
          return done
        }
        if (!this.held) return run()
        if (opts.ifAvailable === true) return Promise.resolve(cb(null))
        return new Promise((resolve) => { this.waiters.push(() => { resolve(run()) }) })
      },
    }
  }
}

async function openTab(locks: unknown) {
  // 탭 하나 = 새 문서. 새 문서에는 이전 문서의 모듈 상태가 없다
  delete (globalThis as Record<symbol, unknown>)[STATE_KEY]
  vi.stubGlobal('navigator', locks === undefined ? {} : { locks })
  vi.resetModules()
  const lock = await import('./writerLock')
  const report = await import('./report')
  const store = await import('./saveStore')
  return { lock, report, store }
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0))
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** 조건이 설 때까지 기다린다 — 이어받기 전의 물음은 저장소를 읽으므로 한 박자로는 안 끝난다 */
async function until(cond: () => boolean): Promise<void> {
  for (let i = 0; i < 400 && !cond(); i++) await pause(5)
  if (!cond()) throw new Error('기다린 조건이 안 섰다')
}
const HERE = { map: 415, matrix: 129, x: 1, z: 1, facing: 0, y: null, avatar: 0 }

// 첫 탭이 모듈 그래프를 처음 변환하는 값을 시험 하나((c))가 떠안지 않게 미리 데운다 — 변환은 `resetModules` 뒤에도 남고 평가만 새로 한다.
// 기준선에서도 CPU 부하가 걸리면 (c)가 5초를 넘겼다. 데우기 자체는 넉넉한 시간을 따로 받는다
beforeAll(async () => {
  await Promise.all([import('./writerLock'), import('./report'), import('./saveStore')])
}, 60_000)
beforeEach(async () => { await clear(DB) })
afterEach(() => { vi.unstubAllGlobals() })

function saveOf(tab: Awaited<ReturnType<typeof openTab>>, name: string) {
  const save = tab.store.createNewSave()
  save.trainer.name = name
  return save
}

describe('쓰는 탭', () => {
  it('(c) 락이 없는 환경은 막지 않고 평소처럼 쓴다', async () => {
    const tab = await openTab(undefined)
    tab.lock.startWriterLock()
    await settle()
    expect(tab.lock.canWrite()).toBe(true)
    expect((await tab.report.writeReportVerified(saveOf(tab, '혼자'))).ok).toBe(true)
  })

  it('시작 전·판정 전에는 쓴다 (기본값은 「락 없음」)', async () => {
    const tab = await openTab(new LockTable().manager())
    expect(tab.lock.canWrite()).toBe(true)
  })

  it('(b) 락을 잡은 탭은 평소처럼 쓴다', async () => {
    const tab = await openTab(new LockTable().manager())
    tab.lock.startWriterLock()
    await settle()
    expect(tab.lock.isReadOnlyTab()).toBe(false)
    expect((await tab.report.writeReportVerified(saveOf(tab, '먼저'))).ok).toBe(true)
    expect((await tab.report.writeAutosaveVerified(saveOf(tab, '먼저자동'))).ok).toBe(true)
    expect((await tab.store.useSaveStore.getState().resetSave({ backup: false }))).toBe(true)
  })

  it('(a) 락을 못 잡은 탭은 쓰기를 거절하고 이유를 낸다 — 저장소는 한 바이트도 안 바뀐다', async () => {
    const table = new LockTable()
    const first = await openTab(table.manager())
    first.lock.startWriterLock()
    await settle()
    await first.report.writeReportVerified(saveOf(first, '먼저'))

    const second = await openTab(table.manager())
    second.lock.startWriterLock()
    await settle()
    expect(second.lock.isReadOnlyTab()).toBe(true)

    const why = saveKo.otherTab
    expect(await second.report.writeReportVerified(saveOf(second, '나중'))).toEqual({ ok: false, why })
    expect(await second.report.writeAutosaveVerified(saveOf(second, '나중자동'))).toEqual({ ok: false, why })
    const st = second.store.useSaveStore.getState()
    expect(await st.report({ map: 415, matrix: 129, x: 1, z: 1, facing: 0, y: null, avatar: 0 }))
      .toMatchObject({ saved: false, why })
    expect(await st.autosave({ map: 415, matrix: 129, x: 1, z: 1, facing: 0, y: null, avatar: 0 }))
      .toEqual({ saved: false, why })
    // 쓰기 계열: 지우기·가져오기 덮기·되찾기도 막는다
    expect(await st.resetSave()).toBe(false)
    expect(await st.restoreBackup(saveOf(second, '되찾기'))).toEqual({ ok: false, why })
    await expect(second.report.clearReport()).rejects.toThrow(why)
    await expect(second.report.backupReport(second.store.SAVE_VERSION)).rejects.toThrow(why)

    const kept = await get<{ trainer: { name: string } }>('report', DB)
    expect(kept?.trainer.name).toBe('먼저')
    expect(await get('report.auto', DB)).toBeUndefined()
    expect(await get('report.tmp', DB)).toBeUndefined()
  })

  it('읽기는 막지 않는다 — 읽기 전용 탭도 이어하기·시각 읽기가 된다', async () => {
    const table = new LockTable()
    const first = await openTab(table.manager())
    first.lock.startWriterLock()
    await settle()
    await first.report.writeReportVerified(saveOf(first, '먼저'))

    const second = await openTab(table.manager())
    second.lock.startWriterLock()
    await settle()
    expect(second.lock.isReadOnlyTab()).toBe(true)
    expect(await second.store.useSaveStore.getState().loadReport()).toBe(true)
    expect(second.store.useSaveStore.getState().trainer.name).toBe('먼저')
    expect((await second.report.readSaveTimes()).report).not.toBeNull()
  })

  it('(d) 쥔 탭이 닫히면 기다리던 탭이 이어받아 쓴다', async () => {
    const table = new LockTable()
    const first = await openTab(table.manager())
    first.lock.startWriterLock()
    await settle()

    const second = await openTab(table.manager())
    second.lock.startWriterLock()
    await settle()
    const seen: boolean[] = []
    second.lock.subscribeWriter(() => { seen.push(second.lock.isReadOnlyTab()) })
    expect((await second.report.writeReportVerified(saveOf(second, '나중'))).ok).toBe(false)

    table.release() // 첫 탭이 닫혔다
    await settle()
    expect(second.lock.isReadOnlyTab()).toBe(false)
    expect(seen).toEqual([false])
    expect((await second.report.writeReportVerified(saveOf(second, '나중'))).ok).toBe(true)
    expect((await get<{ trainer: { name: string } }>('report', DB))?.trainer.name).toBe('나중')
  })

  describe('「시작」을 누른 뒤 잠깐 기다린다 (`whenWritable`)', () => {
    it('방금 닫은 탭이 락을 놓으면 그 자리에서 이어받는다 — 다시 누르게 하지 않는다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      const waited = second.lock.whenWritable(2000)
      await pause(20)
      // 기다리는 동안에도 쓰기는 막혀 있다
      expect(second.lock.canWrite()).toBe(false)
      expect(await second.store.useSaveStore.getState().resetSave()).toBe(false)
      table.release()
      expect(await waited).toBe(true)
      expect(await second.store.useSaveStore.getState().resetSave({ backup: false })).toBe(true)
    })

    it('⚠️ 다른 탭이 정말 열려 있으면 기다린 뒤에도 거절하고 안내가 그대로 나온다 — 쓰는 탭은 하나다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      await first.report.writeReportVerified(saveOf(first, '먼저'))
      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      expect(await second.lock.whenWritable(60)).toBe(false)
      expect(second.lock.refusalWhy()).toBe(saveKo.otherTab)
      expect(second.lock.isReadOnlyTab()).toBe(true)
      expect((await second.report.writeReportVerified(saveOf(second, '나중'))).ok).toBe(false)
      expect(await second.store.useSaveStore.getState().resetSave()).toBe(false)
      expect((await get<{ trainer: { name: string } }>('report', DB))?.trainer.name).toBe('먼저')
    })

    it('옛 판으로 남은 탭은 기다리지 않고 새로고침을 말한다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      const second = await openTab(table.manager())
      second.lock.setStaleProbe(() => Promise.resolve(true))
      second.lock.startWriterLock()
      await settle()
      const waited = second.lock.whenWritable(2000)
      table.release()
      expect(await waited).toBe(false)
      expect(await second.lock.whenWritable(2000)).toBe(false)
      expect(second.lock.refusalWhy()).toBe(saveKo.staleTab)
      void first
    })
  })

  it('락 요청이 예외를 던져도 막지 않는다 — 쓰는 탭으로 본다', async () => {
    const tab = await openTab({ request: () => { throw new Error('SecurityError') } })
    tab.lock.startWriterLock()
    await settle()
    expect(tab.lock.canWrite()).toBe(true)
    expect((await tab.report.writeReportVerified(saveOf(tab, '혼자'))).ok).toBe(true)
  })

  it('락 요청이 거절돼도 막지 않는다', async () => {
    const tab = await openTab({ request: () => Promise.reject(new Error('NotAllowed')) })
    tab.lock.startWriterLock()
    await settle()
    expect(tab.lock.canWrite()).toBe(true)
    expect((await tab.report.writeReportVerified(saveOf(tab, '혼자'))).ok).toBe(true)
  })

  it('같은 문서에서 모듈이 다시 평가돼도 락을 또 잡으려 하지 않는다 (HMR)', async () => {
    const table = new LockTable()
    const tab = await openTab(table.manager())
    tab.lock.startWriterLock()
    await settle()
    expect(tab.lock.canWrite()).toBe(true)
    // 문서는 그대로(전역 상태를 안 지운다) 모듈만 다시 평가
    vi.resetModules()
    const again = await import('./writerLock')
    again.startWriterLock()
    await settle()
    expect(again.isReadOnlyTab()).toBe(false)
  })

  describe('(d′) 이어받기 전에 이 탭의 판이 옛것인지 묻는다', () => {
    /** 첫 탭이 리포트 '옛판'을 쓰고, 둘째 탭이 읽기 전용으로 그것을 부어 둔 상태 */
    async function twoTabs() {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      await first.report.writeReportVerified(saveOf(first, '옛판'))

      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      expect(second.lock.isReadOnlyTab()).toBe(true)
      expect(await second.store.useSaveStore.getState().loadReport()).toBe(true)
      await pause(5)
      return { table, first, second }
    }

    it('⚠️ 기다리는 동안 다른 탭이 썼으면 이어받지 않는다 — 옛 판으로 남고 저장소는 한 바이트도 안 바뀐다', async () => {
      const { table, first, second } = await twoTabs()
      // 첫 탭이 더 나아가 리포트와 자동 저장을 쓰고 닫힌다
      await first.report.writeReportVerified(saveOf(first, '새판'))
      await first.report.writeAutosaveVerified(saveOf(first, '새자동'))
      const before = await second.report.readSaveTimes()
      const seen: string[] = []
      second.lock.subscribeWriter(() => { seen.push(second.lock.isStaleTab() ? 'stale' : second.lock.canWrite() ? 'writer' : 'reader') })
      table.release()
      await until(() => second.lock.isStaleTab())

      // 한 번도 쓰는 탭이 되지 않았다 — 묻는 사이에 자동 저장이 통과할 틈이 없다
      expect(seen).toEqual(['stale'])
      expect(second.lock.canWrite()).toBe(false)
      expect(second.lock.isReadOnlyTab()).toBe(true)
      const why = saveKo.staleTab
      expect(second.lock.refusalWhy()).toBe(why)

      const st = second.store.useSaveStore.getState()
      expect(await second.report.writeReportVerified(saveOf(second, '덮기'))).toEqual({ ok: false, why })
      expect(await second.report.writeAutosaveVerified(saveOf(second, '덮기자동'))).toEqual({ ok: false, why })
      expect(await st.report(HERE)).toMatchObject({ saved: false, why })
      expect(await st.autosave(HERE)).toEqual({ saved: false, why })
      expect(await st.resetSave()).toBe(false)
      expect(await st.restoreBackup(saveOf(second, '되찾기'))).toEqual({ ok: false, why })
      await expect(second.report.clearAutosave()).rejects.toThrow(why)

      expect((await get<{ trainer: { name: string } }>('report', DB))?.trainer.name).toBe('새판')
      expect((await get<{ trainer: { name: string } }>('report.auto', DB))?.trainer.name).toBe('새자동')
      expect(await second.report.readSaveTimes()).toEqual(before)
      expect(await get('report.tmp', DB)).toBeUndefined()
      expect(await get('report.auto.tmp', DB)).toBeUndefined()
    })

    it('옛 판 탭은 락을 놓는다 — 새로 여는 탭(이 탭의 새로고침)이 쓰는 탭이 된다', async () => {
      const { table, first, second } = await twoTabs()
      await first.report.writeAutosaveVerified(saveOf(first, '새자동'))
      table.release()
      await until(() => second.lock.isStaleTab())

      const third = await openTab(table.manager())
      third.lock.startWriterLock()
      await settle()
      expect(third.lock.isReadOnlyTab()).toBe(false)
      expect((await third.report.writeReportVerified(saveOf(third, '새탭'))).ok).toBe(true)
      // 옛 판 탭은 그 뒤에도 그대로다 — 저절로 쓰는 탭이 되지 않는다
      expect(second.lock.isStaleTab()).toBe(true)
    })

    it('기다리는 동안 아무도 안 썼으면 지금처럼 이어받는다 — 부어 둔 판이 저장소와 같은 갈래다', async () => {
      const { table, second } = await twoTabs()
      table.release()
      await until(() => !second.lock.isReadOnlyTab())
      expect(second.lock.isStaleTab()).toBe(false)
      expect((await second.store.useSaveStore.getState().autosave(HERE)).saved).toBe(true)
      expect((await get<{ trainer: { name: string } }>('report.auto', DB))?.trainer.name).toBe('옛판')
    })

    it('⚠️ 판을 붓기 **전에** 다른 탭이 쓴 것은 옛 판으로 안 친다 — 탭을 새로 열면 먼저 있던 탭이 숨으며 자동 저장한다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      await pause(5)
      // 둘째 탭이 읽기 전용이 된 **뒤**, 판을 붓기 **전**의 쓰기
      await first.report.writeAutosaveVerified(saveOf(first, '숨으며쓴것'))
      await pause(5)
      expect(await second.store.useSaveStore.getState().loadReport('auto')).toBe(true)

      table.release()
      await until(() => !second.lock.isReadOnlyTab())
      expect(second.lock.isStaleTab()).toBe(false)
    })

    it('부어 둔 판이 없으면(타이틀) 묻지 않고 이어받는다 — 누를 때마다 새로 읽는다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      await pause(5)
      await first.report.writeReportVerified(saveOf(first, '새판'))
      table.release()
      await until(() => !second.lock.isReadOnlyTab())
      expect(second.lock.isStaleTab()).toBe(false)
    })

    it('물음이 던지면 이어받는다 — 저장소를 못 읽는다고 정상 사용을 막지 않는다', async () => {
      const { table, first, second } = await twoTabs()
      await first.report.writeReportVerified(saveOf(first, '새판'))
      second.lock.setStaleProbe(() => Promise.reject(new Error('IDB가 죽었다')))
      table.release()
      await until(() => !second.lock.isReadOnlyTab())
      expect(second.lock.isStaleTab()).toBe(false)
      expect(second.lock.canWrite()).toBe(true)
    })

    it('물음은 읽기 전용이 된 시각을 받는다', async () => {
      const table = new LockTable()
      const first = await openTab(table.manager())
      first.lock.startWriterLock()
      await settle()
      const before = Date.now()
      const second = await openTab(table.manager())
      second.lock.startWriterLock()
      await settle()
      const got: number[] = []
      second.lock.setStaleProbe((since) => { got.push(since); return Promise.resolve(true) })
      table.release()
      await until(() => second.lock.isStaleTab())
      expect(got).toHaveLength(1)
      expect(got[0]).toBeGreaterThanOrEqual(before)
      expect(got[0]).toBeLessThanOrEqual(Date.now())
      void first
    })
  })
})
