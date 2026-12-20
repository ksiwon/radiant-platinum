// 자동 저장의 문 — 순간이 됐어도 **쓸 만한 판이 아니면** 칸에 안 닿는다 (`scene/autosave` · REPAIR §180)
//
// 한때 리포트 없이 `/play`를 새로 연 문서는 빈 판으로 필드에 섰고, 탭을 한 번 숨기는 것만으로 그 빈 판이 하던 모험의
// 자동 저장을 덮었다(첫 저장에는 간격 제한이 없다). 들머리(`app/PlayRoute`)가 그 길을 막지만 여기서는 그 문이 없다고 치고
// 잰다 — 필드가 선 채(단계 `overworld` · 3D `live`)로 탭이 숨는 계기를 실제로 쏜다.
//
// 재는 것: ① 순간은 됐는데 판이 안 된 때의 까닭 ② 탭이 숨어도 저장소가 한 바이트도 안 바뀐다 ③ 판을 부은 뒤에는 같은 계기가 쓴다
// ④ 쓰기가 던져도 잡히지 않은 거절이 안 되고 「써 보다 실패했다」로 세어 알린다
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clear, createStore, get, keys } from 'idb-keyval'
import { world } from '../engine/map/world'
import { writeAutosaveVerified, writeReportVerified } from '../state/report'
import { useRendererStore } from '../state/rendererStore'
import { createNewSave, startNewGame, useSaveStore, type SaveData } from '../state/saveStore'
import { useSessionStore } from '../state/sessionStore'
import { countAutosaveFailure, installAutosave, usePlayNotice, whyNotSaveNow } from './autosave'

const DB = createStore('radiant-platinum', 'save')

function saveWith(name: string, money: number): SaveData {
  const save = createNewSave()
  save.trainer.name = name
  save.money = money
  return save
}

async function disk(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const key of await keys(DB)) out[String(key)] = await get(key, DB)
  return out
}

/** `hidden`과 `visibilitychange`만 있는 문서 — 자동 저장이 거는 계기가 이것 하나다 */
function fakeDocument() {
  const listeners = new Set<() => void>()
  return {
    hidden: false,
    addEventListener(type: string, fn: () => void) { if (type === 'visibilitychange') listeners.add(fn) },
    removeEventListener(_type: string, fn: () => void) { listeners.delete(fn) },
    /** 탭을 숨긴다 */
    hide() { this.hidden = true; for (const fn of [...listeners]) fn() },
    show() { this.hidden = false; for (const fn of [...listeners]) fn() },
  }
}

/** 쓰기는 비동기다 — 시작됐다면 끝날 만큼 기다린다 */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 60))

let doc: ReturnType<typeof fakeDocument>
let off: (() => void) | null = null
const g = globalThis as { document?: unknown }

beforeEach(async () => {
  await clear(DB)
  // 문서가 새로 뜬 스토어 — 아무것도 안 찾아봤고 빈 판이다
  useSaveStore.setState({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })
  // 필드가 서 있다: 저장할 수 있는 「순간」의 조건은 전부 찼다
  useSessionStore.getState().setPhase('overworld')
  useRendererStore.setState({ phase: 'live' })
  world.mapId = 415
  world.matrix = 129
  doc = fakeDocument()
  g.document = doc
  off = installAutosave()
})

afterEach(() => {
  off?.()
  off = null
  delete g.document
  useSessionStore.getState().setPhase('title')
})

describe('순간은 됐는데 판이 안 됐다', () => {
  it('저장소를 찾아보기 전 · 빈 판 · 새 게임 초기화 전은 까닭을 낸다 — 순간의 조건은 다 찼다', async () => {
    expect(whyNotSaveNow()).toBe('판을 아직 안 읽었다')
    expect(await useSaveStore.getState().loadReport()).toBe(false)
    expect(whyNotSaveNow()).toBe('빈 판이다')
    startNewGame({ name: '새모험', gender: 'girl', rivalName: '용식' })
    expect(whyNotSaveNow()).toBe('새 게임 초기화가 아직 안 끝났다')
    useSaveStore.setState({ pendingInit: false })
    expect(whyNotSaveNow()).toBeNull()
  })

  it('순간의 까닭이 먼저다 — 필드가 아니면 판을 묻지도 않는다', () => {
    useSessionStore.getState().setPhase('title')
    expect(whyNotSaveNow()).toBe('필드가 아니다')
  })
})

describe('탭이 숨는다', () => {
  it('⚠️ 리포트를 붓기 전에 숨어도 하던 모험의 자동 저장이 그대로다', async () => {
    await writeAutosaveVerified(saveWith('40분', 4000))
    const before = await disk()
    doc.hide()
    await settle()
    expect(await disk()).toEqual(before)
  })

  it('⚠️ 찾아봤는데 리포트가 없던 빈 판으로 숨어도 그대로다 — 이것이 진행을 지우던 길이다', async () => {
    await writeAutosaveVerified(saveWith('40분', 4000))
    expect(await useSaveStore.getState().loadReport()).toBe(false)
    const before = await disk()
    doc.hide()
    await settle()
    doc.show()
    doc.hide()
    await settle()
    expect(await disk()).toEqual(before)
    expect((await get<SaveData>('report.auto', DB))?.trainer.name).toBe('40분')
  })

  it('판을 부은 뒤에는 같은 계기가 자동 저장을 쓴다 — 막은 것은 판이지 계기가 아니다', async () => {
    await writeReportVerified(saveWith('리포트', 100))
    doc.hide()
    await settle()
    expect(await get('report.auto', DB)).toBeUndefined()

    doc.show()
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    useSaveStore.setState({ money: 4321 })
    doc.hide()
    await settle()
    const auto = await get<SaveData>('report.auto', DB)
    expect(auto?.trainer.name).toBe('리포트')
    expect(auto?.money).toBe(4321)
    // 리포트 칸은 안 건드린다
    expect((await get<SaveData>('report', DB))?.money).toBe(100)
  })
})

describe('자동 저장이 써 보다 실패하면 알린다 (카탈로그 A6)', () => {
  it('써 보다 실패한 것만 세고, 둘째에 한 번 알리고, 성공하면 0으로 돌아간다', () => {
    const failed = { saved: false, failed: true as const }
    let s = countAutosaveFailure(0, failed)
    expect(s).toEqual({ streak: 1, warn: false })
    s = countAutosaveFailure(s.streak, failed)
    expect(s).toEqual({ streak: 2, warn: true })
    // 셋째부터는 또 알리지 않는다 — 한 번이면 된다
    expect(countAutosaveFailure(s.streak, failed)).toEqual({ streak: 3, warn: false })
    expect(countAutosaveFailure(s.streak, { saved: true })).toEqual({ streak: 0, warn: false })
  })

  it('거절(읽기 전용 탭 · 빈 판 · 남의 모험)은 세지 않는다 — 막으려고 막은 것이다', () => {
    expect(countAutosaveFailure(1, { saved: false })).toEqual({ streak: 1, warn: false })
  })

  it('⚠️ 쓰기가 던져도(저장소 get · 동적 import) 잡히지 않은 거절이 안 되고, 실패로 세어 둘째에 알린다', async () => {
    await writeReportVerified(saveWith('리포트', 100))
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    const real = useSaveStore.getState().autosave
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const now = vi.spyOn(Date, 'now')
    try {
      useSaveStore.setState({ autosave: () => Promise.reject(new Error('저장소가 깨졌다')) })
      usePlayNotice.setState({ kind: null })
      const base = 1_000_000_000_000
      now.mockReturnValue(base)
      doc.hide()
      await settle()
      expect(usePlayNotice.getState().kind).toBeNull()
      expect(warn).toHaveBeenCalledWith('[autosave] 자동 저장을 못 썼다', '자동 저장이 던졌다 — 저장소가 깨졌다')
      // 탭을 떠나는 저장끼리의 간격(15초)을 넘겨 한 번 더 — 둘째 실패에 알린다
      doc.show()
      now.mockReturnValue(base + 20_000)
      doc.hide()
      await settle()
      expect(usePlayNotice.getState().kind).toBe('saveFailed')
    } finally {
      now.mockRestore()
      warn.mockRestore()
      useSaveStore.setState({ autosave: real })
      usePlayNotice.setState({ kind: null })
    }
  })
})
