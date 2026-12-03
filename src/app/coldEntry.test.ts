// `/play`의 문지기 (`coldEntry.ts` · REPAIR §180)
//
// 재는 것:
//   ① 두 칸의 시각만으로 갈 곳이 정해진다 — 리포트가 없거나 자동 저장이 더 최근이면 타이틀
//   ② 「판을 들었다」는 `hydrated`가 아니라 빈 판이 아닌 것이다
//   ③ 찬 진입 네 갈래(자동 저장만 · 자동 저장이 더 최근 · 리포트가 더 최근 · 아무것도 없음)를 진짜 스토어와 저장소로 돌려,
//      **타이틀로 보낸 갈래에서는 스토어에 아무것도 안 부어지고 저장소가 한 바이트도 안 바뀌는가**
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { clear, createStore, get, keys, set } from 'idb-keyval'
import { readSaveTimes, writeAutosaveVerified, writeReportVerified } from '../state/report'
import { createNewSave, startNewGame, useSaveStore, type SaveData } from '../state/saveStore'
import { decideColdEntry, holdsGame, resolveColdEntry } from './coldEntry'

const DB = createStore('radiant-platinum', 'save')
const HERE = { map: 415, matrix: 129, x: 4.5, z: 6.5, facing: 0, y: null, avatar: 0 }

function saveWith(name: string, money: number): SaveData {
  const save = createNewSave()
  save.trainer.name = name
  save.money = money
  return save
}

/** 문서가 새로 뜬 스토어 — 아무것도 안 찾아봤고 빈 판이다 */
function coldStore(): void {
  useSaveStore.setState({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })
}

/** 문지기가 실제로 쓰는 손(`PlayRoute`와 같다) */
const io = {
  readTimes: readSaveTimes,
  loadReport: () => useSaveStore.getState().loadReport(),
}

/** 저장소 전체를 한 벌로 — 「한 바이트도 안 바뀌었다」를 맞대 본다 */
async function disk(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const key of await keys(DB)) out[String(key)] = await get(key, DB)
  return out
}

beforeEach(async () => {
  await clear(DB)
  coldStore()
})

describe('시각만으로 정한다', () => {
  it('리포트가 없으면 타이틀이다 — 자동 저장만 있어도, 아무것도 없어도', () => {
    expect(decideColdEntry({ report: null, auto: null })).toBe('title')
    expect(decideColdEntry({ report: null, auto: 5000 })).toBe('title')
  })

  it('리포트만 있으면 리포트다', () => {
    expect(decideColdEntry({ report: 5000, auto: null })).toBe('report')
  })

  it('같거나 리포트가 더 최근이면 리포트다 — 타이틀과 같은 부등호', () => {
    expect(decideColdEntry({ report: 5000, auto: 5000 })).toBe('report')
    expect(decideColdEntry({ report: 5001, auto: 5000 })).toBe('report')
  })

  it('자동 저장이 더 최근이면 타이틀이다', () => {
    expect(decideColdEntry({ report: 5000, auto: 5001 })).toBe('title')
  })

  it('시각 기록 전의 옛 리포트(0)는 자동 저장이 있으면 진다', () => {
    expect(decideColdEntry({ report: 0, auto: 1 })).toBe('title')
    expect(decideColdEntry({ report: 0, auto: 0 })).toBe('report')
    expect(decideColdEntry({ report: 0, auto: null })).toBe('report')
  })
})

describe('판을 들었는가', () => {
  it('찾아보지도 않은 스토어는 아니다', () => {
    expect(holdsGame(useSaveStore.getState())).toBe(false)
  })

  it('⚠️ 찾아봤지만 없었던 스토어도 아니다 — `hydrated`는 참인데 빈 판이다', async () => {
    expect(await useSaveStore.getState().loadReport()).toBe(false)
    expect(useSaveStore.getState().hydrated).toBe(true)
    expect(holdsGame(useSaveStore.getState())).toBe(false)
  })

  it('지운 직후(처음부터)의 스토어도 아니다 — 오프닝이 판을 열기 전이다', async () => {
    await useSaveStore.getState().resetSave({ backup: false })
    expect(holdsGame(useSaveStore.getState())).toBe(false)
  })

  it('저장에서 부은 판과 오프닝이 연 판은 든 것이다', async () => {
    await writeReportVerified(saveWith('리포트', 100))
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    expect(holdsGame(useSaveStore.getState())).toBe(true)

    coldStore()
    startNewGame({ name: '새모험', gender: 'girl', rivalName: '용식' })
    expect(holdsGame(useSaveStore.getState())).toBe(true)
  })
})

describe('찬 진입 — 진짜 스토어와 저장소로', () => {
  /** 타이틀로 보낸 갈래가 지켜야 할 것: 아무것도 안 붓고, 그 스토어로는 자동 저장이 칸에 안 닿는다 */
  async function expectUntouched(before: Record<string, unknown>): Promise<void> {
    expect(holdsGame(useSaveStore.getState())).toBe(false)
    expect(useSaveStore.getState().trainer.name).toBe('')
    // 타이틀로 가는 사이 탭이 숨어도(자동 저장의 계기) 빈 판은 칸에 안 닿는다
    expect((await useSaveStore.getState().autosave(HERE)).saved).toBe(false)
    expect(await disk()).toEqual(before)
  }

  it('⚠️ 자동 저장만 있다 → 타이틀. 빈 판이 그 자동 저장을 못 덮는다', async () => {
    await writeAutosaveVerified(saveWith('40분', 4000))
    const before = await disk()
    expect(await resolveColdEntry(io)).toBe('title')
    // 리포트를 읽어 보지도 않았다 — 판정은 시각에서 끝났다
    expect(useSaveStore.getState().hydrated).toBe(false)
    await expectUntouched(before)
  })

  it('⚠️ 자동 저장이 리포트보다 최근이다 → 타이틀. 옛 리포트를 붓지 않는다', async () => {
    await writeReportVerified(saveWith('옛리포트', 100))
    await writeAutosaveVerified(saveWith('최근자동', 999))
    await set('report.meta', { savedAt: 1000 }, DB)
    await set('report.auto.meta', { savedAt: 2000 }, DB)
    const before = await disk()
    expect(await resolveColdEntry(io)).toBe('title')
    expect(useSaveStore.getState().money).not.toBe(100)
    await expectUntouched(before)
  })

  it('리포트가 더 최근이다 → 리포트를 부어 필드로 (「리포트 쓰고 새로고침」)', async () => {
    await writeAutosaveVerified(saveWith('옛자동', 999))
    await writeReportVerified(saveWith('최근리포트', 100))
    await set('report.auto.meta', { savedAt: 1000 }, DB)
    await set('report.meta', { savedAt: 2000 }, DB)
    expect(await resolveColdEntry(io)).toBe('play')
    const st = useSaveStore.getState()
    expect(holdsGame(st)).toBe(true)
    expect(st.loaded).toBe(true)
    expect(st.trainer.name).toBe('최근리포트')
    // 자동 저장을 스스로 붓지 않았다
    expect(st.money).toBe(100)
  })

  it('아무것도 없다 → 타이틀. 빈 판으로 필드를 안 세우고 칸도 안 생긴다', async () => {
    expect(await resolveColdEntry(io)).toBe('title')
    await expectUntouched({})
    expect(await readSaveTimes()).toEqual({ report: null, auto: null })
  })

  it('⚠️ 리포트가 있는데 이 버전이 못 읽는다 → 타이틀. 빈 판으로 안 들어간다', async () => {
    await set('report', { ...saveWith('미래', 1), version: 9999 }, DB)
    const before = await disk()
    expect(await resolveColdEntry(io)).toBe('title')
    await expectUntouched(before)
  })

  it('저장소가 거부해도 타이틀이다 — 모르면 필드를 안 세운다', async () => {
    expect(await resolveColdEntry({
      readTimes: () => Promise.reject(new Error('IDB가 죽었다')),
      loadReport: () => Promise.resolve(true),
    })).toBe('title')
    expect(await resolveColdEntry({
      readTimes: () => Promise.resolve({ report: 1, auto: null }),
      loadReport: () => Promise.reject(new Error('읽다가 죽었다')),
    })).toBe('title')
  })
})
