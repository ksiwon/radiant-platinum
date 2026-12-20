// 자동 저장 칸 (`state/report`의 `AUTO` · `scene/autosave` · REPAIR §153)
//
// 재는 것: 리포트 칸을 안 덮는다 · 같은 검증을 거친다 · 어느 쪽이 더 최근인지 · 새 모험이 지운다 · 자동 저장에서 붓는다 ·
// **쓸 만한 판만 칸에 닿는다** (REPAIR §180 — 저장에서 부었거나 새 게임 초기화가 끝난 판. 그 밖의 것은 한 바이트도 못 쓴다) ·
// 새 모험이 지울 때 못 읽는 자동 저장도 원본으로 남긴다 (REPAIR §181)
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { clear, createStore, del, get, keys, set } from 'idb-keyval'
import { createNewSave, SAVE_VERSION, startNewGame, useSaveStore, type SaveData } from './saveStore'
import {
  backupReport, readSaveTimes, slotsHoldAnotherAdventure, writeAutosaveVerified, backupKeepsSameLonger, backupOutranks, writeLosesProgress,
  writeReportVerified,
} from './report'

const DB = createStore('radiant-platinum', 'save')
const where = { map: 415, matrix: 129, x: 4.5, z: 6.5, facing: 0, y: null, avatar: 0 as const }

function saveWith(name: string, money: number): SaveData {
  const save = createNewSave()
  save.trainer.name = name
  save.money = money
  return save
}

/** 저장소 전체를 한 벌로 — 「한 바이트도 안 바뀌었다」를 맞대 본다 */
async function disk(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {}
  for (const key of await keys(DB)) out[String(key)] = await get(key, DB)
  return out
}

/** 오프닝을 마치고 필드에서 새 게임 초기화까지 끝난 판 (`scene/MapStreamer`가 `pendingInit`을 내린 뒤) */
function newAdventure(name: string): void {
  startNewGame({ name, gender: 'girl', rivalName: '용식' })
  useSaveStore.setState({ pendingInit: false })
}

beforeEach(async () => {
  await clear(DB)
  useSaveStore.setState({ ...createNewSave(), hydrated: true, loaded: false, pendingInit: false })
})

describe('자동 저장 칸', () => {
  it('리포트 칸을 안 덮는다', async () => {
    expect((await writeReportVerified(saveWith('리포트', 100))).ok).toBe(true)
    expect((await writeAutosaveVerified(saveWith('자동', 999))).ok).toBe(true)
    expect((await get<SaveData>('report', DB))?.money).toBe(100)
    expect((await get<SaveData>('report.auto', DB))?.money).toBe(999)
    // 검증이 끝나면 임시 칸은 남지 않는다
    expect(await get('report.auto.tmp', DB)).toBeUndefined()
  })

  it('나중에 쓴 쪽이 더 최근이다', async () => {
    expect(await readSaveTimes()).toEqual({ report: null, auto: null })
    await writeReportVerified(saveWith('리포트', 100))
    await new Promise((r) => setTimeout(r, 5))
    await writeAutosaveVerified(saveWith('자동', 999))
    const t = await readSaveTimes()
    expect(t.report).not.toBeNull()
    expect(t.auto).toBeGreaterThan(t.report ?? Infinity)
  })

  it('스토어의 `autosave`는 지금 판을 자동 저장 칸에만 쓰고, `loadReport(auto)`가 그것을 붓는다', async () => {
    await writeReportVerified(saveWith('리포트', 100))
    // 리포트에서 이어 간 판이다 — 부은 적 없는 스토어는 칸에 못 쓴다(아래 「쓸 만한 판만」)
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    useSaveStore.setState({ money: 4321 })
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report', DB))?.money).toBe(100)

    useSaveStore.setState({ money: 0 })
    expect(await useSaveStore.getState().loadReport('auto')).toBe(true)
    expect(useSaveStore.getState().money).toBe(4321)
    expect(useSaveStore.getState().position).toEqual(where)

    expect(await useSaveStore.getState().loadReport()).toBe(true)
    expect(useSaveStore.getState().money).toBe(100)
  })

  it('새 모험을 열면 옛 자동 저장도 지운다', async () => {
    await writeAutosaveVerified(saveWith('자동', 999))
    await useSaveStore.getState().resetSave({ backup: false })
    expect(await get('report.auto', DB)).toBeUndefined()
    expect((await readSaveTimes()).auto).toBeNull()
  })
})

describe('쓸 만한 판만 자동 저장 칸에 닿는다', () => {
  /** 거절되고, 저장소가 한 바이트도 안 바뀐다 */
  async function expectRefused(why: string): Promise<void> {
    const before = await disk()
    expect(await useSaveStore.getState().autosave(where)).toEqual({ saved: false, why })
    expect(await disk()).toEqual(before)
  }

  it('⚠️ 저장소를 찾아보기 전의 스토어는 못 쓴다 — 탭이 숨는 것이 리포트를 붓는 것보다 먼저일 수 있다', async () => {
    await writeAutosaveVerified(saveWith('40분', 4000))
    useSaveStore.setState({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })
    await expectRefused('판을 아직 안 읽었다')
    expect((await get<SaveData>('report.auto', DB))?.trainer.name).toBe('40분')
  })

  it('⚠️ 찾아봤지만 없었던 스토어(빈 판)는 못 쓴다 — 하던 모험의 자동 저장이 빈 판으로 덮였다', async () => {
    await writeAutosaveVerified(saveWith('40분', 4000))
    useSaveStore.setState({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })
    // 리포트 칸은 비었다 — `hydrated`만 참이 되고 스토어는 빈 판 그대로다
    expect(await useSaveStore.getState().loadReport()).toBe(false)
    expect(useSaveStore.getState().hydrated).toBe(true)
    await expectRefused('빈 판이다')
    expect((await get<SaveData>('report.auto', DB))?.trainer.name).toBe('40분')
  })

  it('새 게임 초기화가 끝나기 전에는 못 쓰고, 끝나면 쓴다', async () => {
    startNewGame({ name: '새모험', gender: 'girl', rivalName: '용식' })
    await expectRefused('새 게임 초기화가 아직 안 끝났다')
    useSaveStore.setState({ pendingInit: false })
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    // 제 자동 저장은 다음에도 덮는다
    useSaveStore.setState({ money: 77 })
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.auto', DB))?.money).toBe(77)
  })

  it('⚠️ 리포트를 안 쓴 새 모험은 남의 판이 든 칸을 안 덮는다 — 「시작」의 확인을 안 거치고 열린 판이다', async () => {
    await writeReportVerified(saveWith('하던모험', 100))
    await writeAutosaveVerified(saveWith('하던모험', 150))
    newAdventure('새모험')
    await expectRefused('지우지 않은 다른 모험의 저장이 칸에 남아 있다')

    // 자동 저장 칸만 남의 것이어도 같다
    await clear(DB)
    await writeAutosaveVerified(saveWith('하던모험', 150))
    await expectRefused('지우지 않은 다른 모험의 저장이 칸에 남아 있다')
  })

  it('「시작」이 두 칸을 지운 뒤에 연 새 모험은 평소처럼 쓴다', async () => {
    await writeReportVerified(saveWith('하던모험', 100))
    await writeAutosaveVerified(saveWith('하던모험', 150))
    expect(await useSaveStore.getState().resetSave({ backup: false })).toBe(true)
    // 지운 직후의 스토어는 빈 판이다 — 오프닝이 끝나기 전에 탭이 숨어도 칸에 안 닿는다
    await expectRefused('빈 판이다')
    newAdventure('새모험')
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.auto', DB))?.trainer.name).toBe('새모험')
  })

  it('저장에서 부은 판은 칸의 임자를 안 묻는다 — 사람이 고른 판이다', async () => {
    await writeReportVerified(saveWith('리포트', 100))
    await writeAutosaveVerified(saveWith('다른자동', 150))
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.auto', DB))?.trainer.name).toBe('리포트')
  })

  it('칸의 임자는 트레이너 번호 둘로 가른다 — 빈 칸은 남의 것이 아니고, 모양을 못 알아보면 남의 것이다', async () => {
    const mine = saveWith('나', 1)
    expect(await slotsHoldAnotherAdventure(mine.trainer)).toBe(false)
    await writeAutosaveVerified(mine)
    expect(await slotsHoldAnotherAdventure(mine.trainer)).toBe(false)
    expect(await slotsHoldAnotherAdventure({ id: mine.trainer.id, secretId: (mine.trainer.secretId + 1) & 0xffff })).toBe(true)
    // 이 버전이 못 읽는 판도 「있는 판」이다
    await set('report', { version: 9999, junk: true }, DB)
    expect(await slotsHoldAnotherAdventure(mine.trainer)).toBe(true)
  })
})

describe('진행을 잃는 덮기는 백업 슬롯에 먼저 옮긴다 (REPAIR §180 권고 · pangea P4)', () => {
  const mine = { id: 7, secretId: 9, playtimeMs: 5_000 }

  it('`writeLosesProgress` — 빈 칸 · 같은 모험에서 늘어난 판은 잃지 않고, 남의 모험 · 더 오래 한 판 · 못 알아보는 모양은 잃는다', () => {
    expect(writeLosesProgress(undefined, mine)).toBe(false)
    expect(writeLosesProgress({ trainer: { id: 7, secretId: 9, playtimeMs: 4_000 } }, mine)).toBe(false)
    expect(writeLosesProgress({ trainer: { id: 7, secretId: 9, playtimeMs: 5_000 } }, mine)).toBe(false)
    expect(writeLosesProgress({ trainer: { id: 7, secretId: 9, playtimeMs: 6_000 } }, mine)).toBe(true)
    expect(writeLosesProgress({ trainer: { id: 8, secretId: 9, playtimeMs: 0 } }, mine)).toBe(true)
    expect(writeLosesProgress({ junk: true }, mine)).toBe(true)
  })

  it('`/intro`로 연 새 판이 하던 모험의 리포트를 덮으면 그 리포트가 백업 슬롯에 남는다', async () => {
    const old = saveWith('하던모험', 4242)
    old.trainer.playtimeMs = 3_600_000
    await writeReportVerified(old)
    newAdventure('새판')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    expect((await get<SaveData>('report', DB))?.trainer.name).toBe('새판')
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4242)
  })

  it('같은 모험의 평소 리포트는 백업 슬롯을 안 건드린다 — 새 모험 직전에 남긴 한 벌을 지킨다', async () => {
    await set('report.bak', saveWith('지난모험', 77), DB)
    newAdventure('지금')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    useSaveStore.setState((s) => ({ trainer: { ...s.trainer, playtimeMs: s.trainer.playtimeMs + 60_000 } }))
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(77)
  })

  it('리포트에서 이어 간 판의 첫 자동 저장이 더 오래 한 자동 저장을 덮으면 그것이 백업 슬롯에 남는다', async () => {
    newAdventure('나')
    const now = useSaveStore.getState()
    const longer = saveWith('나', 9999)
    longer.trainer = { ...now.trainer, playtimeMs: now.trainer.playtimeMs + 3_600_000 }
    await writeAutosaveVerified(longer)
    useSaveStore.setState({ loaded: true })
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(9999)
    // 그 뒤의 자동 저장은 플레이 시간이 늘기만 해서 백업 슬롯을 다시 안 덮는다
    await set('report.bak', saveWith('그대로', 1), DB)
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(1)
  })

  it('`backupOutranks` — 같은 모험은 긴 쪽, 다른 모험은 덮으려는 칸이 지금 모험이면 백업을 지킨다', () => {
    const a = (playtimeMs: number) => ({ trainer: { id: 1, secretId: 1, playtimeMs } })
    const me = (playtimeMs: number) => ({ trainer: { ...mine, playtimeMs } })
    expect(backupOutranks(a(10), a(5), mine)).toBe(true)
    expect(backupOutranks(a(5), a(5), mine)).toBe(true)
    expect(backupOutranks(a(5), a(10), mine)).toBe(false)
    expect(backupOutranks(a(10), me(9_000), mine)).toBe(true)
    expect(backupOutranks(me(9_000), a(10), mine)).toBe(false)
    expect(backupOutranks(undefined, a(10), mine)).toBe(false)
    expect(backupOutranks({ junk: true }, a(10), mine)).toBe(false)
  })

  it('`backupKeepsSameLonger` — 같은 모험의 같거나 긴 백업만 지킨다 (가져오기 길) · 다른 모험 · 못 알아보는 모양은 안 지킨다', () => {
    const a = (playtimeMs: number) => ({ trainer: { id: 1, secretId: 1, playtimeMs } })
    const b = (playtimeMs: number) => ({ trainer: { id: 2, secretId: 1, playtimeMs } })
    expect(backupKeepsSameLonger(a(10), a(5))).toBe(true)
    expect(backupKeepsSameLonger(a(5), a(5))).toBe(true)
    expect(backupKeepsSameLonger(a(5), a(10))).toBe(false)
    // `backupOutranks`와 달리 다른 모험 갈래가 없다 — 가져오기는 지금 리포트를 슬롯에 남기는 쪽이 약속이다
    expect(backupKeepsSameLonger(b(10), a(5))).toBe(false)
    expect(backupKeepsSameLonger(undefined, a(5))).toBe(false)
    expect(backupKeepsSameLonger(a(10), { junk: true })).toBe(false)
  })

  it('지난 모험이 든 백업을 리포트에서 이어 간 판의 첫 자동 저장이 지우지 않는다 (Fable 검토 A)', async () => {
    await set('report.bak', saveWith('지난모험', 77), DB)
    newAdventure('나')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    const now = useSaveStore.getState()
    const idle = saveWith('나', 9999)
    idle.trainer = { ...now.trainer, playtimeMs: now.trainer.playtimeMs + 30_000 }
    await writeAutosaveVerified(idle)
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(77)
  })

  it('`/intro` 새 판이 옮겨 둔 하던 모험의 리포트를 자동 저장 칸의 더 짧은 같은 모험이 후퇴시키지 않는다 (Fable 검토 B)', async () => {
    const oldReport = saveWith('하던모험', 4242)
    oldReport.trainer.playtimeMs = 3_600_000
    await writeReportVerified(oldReport)
    const oldAuto = saveWith('하던모험', 1111)
    oldAuto.trainer = { ...oldReport.trainer, playtimeMs: 3_000_000 }
    await writeAutosaveVerified(oldAuto)
    newAdventure('새판')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4242)
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4242)
  })

  it('B에서 자동 저장 칸이 리포트보다 더 오래 한 판이면 백업이 그쪽으로 바뀐다', async () => {
    const oldReport = saveWith('하던모험', 4242)
    oldReport.trainer.playtimeMs = 3_600_000
    await writeReportVerified(oldReport)
    const oldAuto = saveWith('하던모험', 5555)
    oldAuto.trainer = { ...oldReport.trainer, playtimeMs: 4_000_000 }
    await writeAutosaveVerified(oldAuto)
    newAdventure('새판')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4242)
    expect((await useSaveStore.getState().autosave(where)).saved).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(5555)
  })

  it('⚠️ 이 버전이 못 읽는 판으로 읽히는 백업을 덮지 않는다 — 못 읽는 판은 파일로만 나간다', async () => {
    await set('report.bak', saveWith('읽히는백업', 55), DB)
    await set('report', { version: 99_999, junk: true }, DB)
    expect(await backupReport(SAVE_VERSION)).toBe(false)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(55)
    // 백업이 비었으면 못 읽는 판이라도 지금처럼 옮긴다
    await del('report.bak', DB)
    expect(await backupReport(SAVE_VERSION)).toBe(true)
    expect(await get('report.bak', DB)).toEqual({ version: 99_999, junk: true })
  })

  it('⚠️ 리포트가 못 읽는 칸을 덮어도 읽히는 백업을 지킨다 — 그 못 읽는 판은 이 길에서 안 남는다 (REPAIR §199 ② 남는 것)', async () => {
    await set('report.bak', saveWith('읽히는백업', 55), DB)
    await set('report', { version: 99_999, junk: true }, DB)
    newAdventure('새판')
    expect((await useSaveStore.getState().report(where)).saved).toBe(true)
    expect((await get<SaveData>('report', DB))?.trainer.name).toBe('새판')
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(55)
  })
})
