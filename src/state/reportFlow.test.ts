// 리포트 흐름 — 쓰기·백업·가져오기 (IMPORT.md §10~11 · PLAN §9.2)
//
// 재는 것 넷:
//
//   ① 임시 슬롯에 쓰고 **다시 읽어 검증한 뒤에야** 현재 슬롯을 바꾼다
//   ② 내부 저장 성공과 파일 백업 성공이 **따로**다
//   ③ 실패한 가져오기는 기존 리포트를 **한 바이트도** 안 바꾼다
//   ④ 지우기 전에 백업을 먼저 시도한다
//   ⑤ 그 백업을 **사람이 되찾는다** — 없음·정상·손상·예전 판·미래 판·취소·쓰기 실패
//   ⑥ 내부 저장이 **실패해도 지금 판을 파일로 낸다** — 그 파일이 못 쓴 판의 하나뿐인 한 벌이다 (REPAIR §183)
import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { get, set, del, createStore } from 'idb-keyval'
import { createNewSave, SAVE_VERSION, useSaveStore, type SaveData } from './saveStore'
import { readReportDetailed, writeAutosaveVerified } from './report'
import { buildPortable, buildPortableRaw, parsePortable, serializePortable } from './save/portable'
import { dexSet } from '../engine/pokemon/dex'

const DB = createStore('radiant-platinum', 'save')
const AT = new Date('2026-08-10T14:03:07')

const where = { map: 415, matrix: 129, x: 4.5, z: 6.5, facing: 0, y: null, avatar: 0 }

function saveWith(name: string, money = 3000): SaveData {
  const save = createNewSave()
  save.trainer.name = name
  save.money = money
  save.pokedex.seen = dexSet(save.pokedex.seen, 387)
  return save
}

/**
 * 브라우저 다운로드 흉내.
 *
 * ⚠️ vitest는 노드 환경이라 `document`가 없다 — 그대로 두면 `downloadPortable`이
 * 늘 `no-dom`으로 떨어져서 **파일 백업 경로를 한 번도 안 지난다.** 그 길이
 * 실제로 도는지 보려면 세워 줘야 한다
 */
interface Grab { name: string; blob: Blob }
let grabbed: Grab[] = []
let blocked = false

function installFakeDom(): void {
  grabbed = []
  const anchors: { href: string; download: string }[] = []
  const doc = {
    createElement: () => {
      const a = {
        href: '', download: '', rel: '', style: { display: '' },
        click: () => {
          if (blocked) throw new Error('다운로드가 막혔다')
          anchors.push({ href: a.href, download: a.download })
          const blob = blobs.get(a.href)
          if (blob) grabbed.push({ name: a.download, blob })
        },
        remove: () => undefined,
      }
      return a
    },
    body: { appendChild: () => undefined },
  }
  const blobs = new Map<string, Blob>()
  let n = 0
  ;(globalThis as { document?: unknown }).document = doc
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:fake/${String(n++)}`
    blobs.set(url, blob)
    return url
  }
  URL.revokeObjectURL = () => undefined
}

beforeEach(async () => {
  blocked = false
  installFakeDom()
  await del('report', DB)
  await del('report.tmp', DB)
  await del('report.bak', DB)
  for (const k of ['report.meta', 'report.auto', 'report.auto.tmp', 'report.auto.meta']) await del(k, DB)
  useSaveStore.setState({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })
})

afterEach(() => {
  delete (globalThis as { document?: unknown }).document
})

describe('리포트를 쓴다', () => {
  it('내부 저장과 파일 백업을 함께 한다', async () => {
    useSaveStore.setState({ ...saveWith('나빛', 4200) })
    const got = await useSaveStore.getState().report(where)

    expect(got.saved).toBe(true)
    expect(got.backup.started).toBe(true)
    expect(got.fileName).toMatch(/^radiant-platinum_나빛_.*\.rpsave$/)

    const stored = await readReportDetailed(SAVE_VERSION)
    expect(stored.kind).toBe('ok')
    if (stored.kind === 'ok') expect(stored.save.money).toBe(4200)

    expect(grabbed).toHaveLength(1)
    expect(grabbed[0]!.name).toBe(got.fileName)
    const text = await grabbed[0]!.blob.text()
    expect(JSON.parse(text)).toMatchObject({ magic: 'RADIANT_PLATINUM_SAVE' })
  })

  it('⚠️ 다운로드가 막혀도 내부 리포트는 성공이다', async () => {
    // 브라우저가 반복 다운로드를 차단하는 자리다. 둘을 묶어 두면 여기서
    // "리포트를 쓰지 못했다"가 뜨는데, 사실은 써졌다
    blocked = true
    useSaveStore.setState({ ...saveWith('한새') })
    const got = await useSaveStore.getState().report(where)

    expect(got.saved).toBe(true)
    expect(got.backup.started).toBe(false)
    expect((await readReportDetailed(SAVE_VERSION)).kind).toBe('ok')
  })

  it('⚠️ 스키마를 어기는 상태는 디스크에 안 닿는다', async () => {
    await useSaveStore.getState().report(where) // 멀쩡한 것을 먼저 하나 둔다
    const before = await get<SaveData>('report', DB)

    useSaveStore.setState({ money: -1 })
    const got = await useSaveStore.getState().report(where)

    expect(got.saved).toBe(false)
    expect(got.why).toContain('money')
    // 임시 슬롯에도 안 남고, 현재 슬롯도 그대로다
    expect(await get('report.tmp', DB)).toBeUndefined()
    expect((await get<SaveData>('report', DB))?.money).toBe(before?.money)
  })

  it('쓰고 나면 임시 슬롯이 비어 있다', async () => {
    await useSaveStore.getState().report(where)
    expect(await get('report.tmp', DB)).toBeUndefined()
  })
})

describe('리포트를 못 썼을 때', () => {
  /** 받은 파일에 든 판 */
  async function gameIn(file: Grab): Promise<SaveData> {
    const parsed = parsePortable(await file.blob.text())
    if (!parsed.ok) throw new Error(`봉투를 못 열었다 — ${parsed.fail.kind}`)
    return parsed.data as SaveData
  }

  it('⚠️ 지금 판을 파일로 낸다 — 저장소에는 옛 리포트뿐이고 지금 판은 이 탭의 메모리에만 있다', async () => {
    useSaveStore.setState({ ...saveWith('옛리포트', 1111) })
    await useSaveStore.getState().report(where)
    const before = await get<SaveData>('report', DB)
    grabbed = []

    // 몇 시간 더 한 판 — 그런데 스키마를 어겨 내부 저장이 거절된다 (REPAIR §154류)
    useSaveStore.setState({ trainer: { ...useSaveStore.getState().trainer, name: '지금판' }, money: -1 })
    const here = { ...where, x: 9.5 }
    const got = await useSaveStore.getState().report(here)

    expect(got.saved).toBe(false)
    expect(got.why).toContain('money')
    // 파일은 나갔다 — 그리고 그것은 저장소의 옛 리포트가 아니라 지금 판이다
    expect(got.backup.started).toBe(true)
    expect(grabbed).toHaveLength(1)
    expect(grabbed[0]!.name).toBe(got.fileName)
    const out = await gameIn(grabbed[0]!)
    expect(out.trainer.name).toBe('지금판')
    expect(out.money).toBe(-1)
    expect(out.position).toEqual(here)
    // 저장소는 한 바이트도 안 바뀌었고, 스토어는 「리포트를 쓴 판」이 되지 않았다
    expect(await get<SaveData>('report', DB)).toEqual(before)
    expect(await get('report.tmp', DB)).toBeUndefined()
    expect(useSaveStore.getState().position).not.toEqual(here)
  })

  it('브라우저가 그 파일마저 막으면 막혔다고 돌려준다 — 화면이 「백업 파일 받기」를 남긴다', async () => {
    useSaveStore.setState({ ...saveWith('지금판'), money: -1 })
    blocked = true
    const got = await useSaveStore.getState().report(where)
    expect(got.saved).toBe(false)
    expect(got.backup).toMatchObject({ started: false, why: 'blocked' })
    expect(grabbed).toHaveLength(0)
  })

  it('성공한 리포트의 차례는 그대로다 — 내부 저장이 끝난 뒤 파일 하나', async () => {
    useSaveStore.setState({ ...saveWith('나빛', 4200) })
    const got = await useSaveStore.getState().report(where)
    expect(got.saved).toBe(true)
    expect(grabbed).toHaveLength(1)
    expect((await gameIn(grabbed[0]!)).money).toBe(4200)
  })

  it('⚠️ `exportCurrent`는 저장소를 안 읽고 안 쓴다 — 메모리의 판과 지금 선 자리를 그대로 낸다', async () => {
    useSaveStore.setState({ ...saveWith('옛리포트', 1111) })
    await useSaveStore.getState().report(where)
    await writeAutosaveVerified(saveWith('옛자동', 2222))
    const snap = async () => Object.fromEntries(await Promise.all(
      ['report', 'report.meta', 'report.auto', 'report.auto.meta', 'report.bak', 'report.tmp'].map(async (k) => [k, await get(k, DB)]),
    )) as Record<string, unknown>
    const before = await snap()
    grabbed = []

    useSaveStore.setState({ trainer: { ...useSaveStore.getState().trainer, name: '지금판' }, money: 7777 })
    const here = { ...where, z: 12.5 }
    const got = useSaveStore.getState().exportCurrent(here)

    expect(got.kind).toBe('done')
    if (got.kind !== 'done') return
    expect(got.raw).toBe(false)
    expect(got.outcome.started).toBe(true)
    expect(grabbed).toHaveLength(1)
    expect(grabbed[0]!.name).toBe(got.fileName)
    const out = await gameIn(grabbed[0]!)
    // 저장소의 리포트(1111) · 자동 저장(2222)이 아니다
    expect(out.trainer.name).toBe('지금판')
    expect(out.money).toBe(7777)
    expect(out.position).toEqual(here)
    expect(await snap()).toEqual(before)
    // 스토어도 안 바뀐다 — 자리를 적지 않는다(리포트를 쓴 것이 아니다)
    expect(useSaveStore.getState().position).not.toEqual(here)
  })

  it('`exportCurrent`도 막히면 막혔다고 돌려준다 — 다시 누를 수 있다', () => {
    useSaveStore.setState({ ...saveWith('지금판') })
    blocked = true
    const got = useSaveStore.getState().exportCurrent(where)
    expect(got.kind === 'done' && got.outcome.started).toBe(false)
    blocked = false
    const again = useSaveStore.getState().exportCurrent(where)
    expect(again.kind === 'done' && again.outcome.started).toBe(true)
  })
})

describe('백업 받기', () => {
  it('⚠️ 더 최근인 자동 저장도 지우기 전에 백업 슬롯과 파일로 남는다', async () => {
    useSaveStore.setState({ ...saveWith('옛리포트', 1111) })
    await useSaveStore.getState().report(where)
    await writeAutosaveVerified(saveWith('최근자동', 9999))
    // 시각을 못 박는다 — 리포트가 먼저, 자동 저장이 나중
    await set('report.meta', { savedAt: 1000 }, DB)
    await set('report.auto.meta', { savedAt: 2000 }, DB)
    grabbed = []

    await useSaveStore.getState().resetSave()

    expect((await get<SaveData>('report.bak', DB))?.money).toBe(9999)
    const names = await Promise.all(grabbed.map(async (g) => (
      (JSON.parse(await g.blob.text()) as { summary: { trainer: string } }).summary.trainer
    )))
    expect(names.sort()).toEqual(['옛리포트', '최근자동'])
    // 자동 저장 칸은 새 모험 때문에 지워진다 — 되찾을 길은 백업이다
    expect(await get('report.auto', DB)).toBeUndefined()
    const kept = await useSaveStore.getState().previewBackup()
    expect(kept.kind === 'ok' && kept.save.money).toBe(9999)
  })

  it('자동 저장이 더 오래됐으면 백업 슬롯은 리포트 그대로다', async () => {
    useSaveStore.setState({ ...saveWith('리포트', 1111) })
    await useSaveStore.getState().report(where)
    await writeAutosaveVerified(saveWith('옛자동', 9999))
    await set('report.meta', { savedAt: 2000 }, DB)
    await set('report.auto.meta', { savedAt: 1000 }, DB)
    grabbed = []

    await useSaveStore.getState().resetSave()

    expect((await get<SaveData>('report.bak', DB))?.money).toBe(1111)
    expect(grabbed).toHaveLength(1)
  })

  it('내보내기는 더 최근인 자동 저장을 담는다', async () => {
    useSaveStore.setState({ ...saveWith('옛리포트', 1111) })
    await useSaveStore.getState().report(where)
    await writeAutosaveVerified(saveWith('최근자동', 9999))
    await set('report.meta', { savedAt: 1000 }, DB)
    await set('report.auto.meta', { savedAt: 2000 }, DB)
    grabbed = []

    const got = await useSaveStore.getState().exportReport()
    expect(got.kind).toBe('done')
    expect(grabbed).toHaveLength(1)
    const env = JSON.parse(await grabbed[0]!.blob.text()) as { summary: { trainer: string } }
    expect(env.summary.trainer).toBe('최근자동')
  })

  it('못 읽는 리포트가 있어도 리포트 슬롯은 백업으로 남는다', async () => {
    await set('report', { version: 99, junk: true }, DB)
    await useSaveStore.getState().resetSave()
    expect(await get('report.bak', DB)).toEqual({ version: 99, junk: true })
  })

  it('⚠️ 이 버전이 못 읽는 자동 저장도 지우기 전에 원본으로 남는다 — 리포트가 없으면 백업 슬롯에도', async () => {
    const stuck = { ...saveWith('미래자동', 9999), version: SAVE_VERSION + 5 }
    await set('report.auto', stuck, DB)
    await set('report.auto.meta', { savedAt: 2000 }, DB)
    grabbed = []

    await useSaveStore.getState().resetSave()

    expect(await get('report.auto', DB)).toBeUndefined()
    expect(await get('report.bak', DB)).toEqual(stuck)
    expect(grabbed).toHaveLength(1)
    expect(grabbed[0]!.name).toMatch(/^radiant-platinum_복구-자동_/)
    expect((JSON.parse(await grabbed[0]!.blob.text()) as { saveVersion: number }).saveVersion).toBe(SAVE_VERSION + 5)
  })

  it('못 읽는 자동 저장과 읽히는 리포트가 같이 있으면 슬롯에는 리포트가, 파일로는 둘 다 남는다', async () => {
    useSaveStore.setState({ ...saveWith('리포트', 1111) })
    await useSaveStore.getState().report(where)
    await set('report.auto', { ...saveWith('미래자동', 9999), version: SAVE_VERSION + 5 }, DB)
    await set('report.meta', { savedAt: 1000 }, DB)
    await set('report.auto.meta', { savedAt: 2000 }, DB)
    grabbed = []

    await useSaveStore.getState().resetSave()

    // 「백업에서 되찾기」가 열 수 있는 한 벌이 슬롯에 남는다
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(1111)
    expect(grabbed.map((g) => g.name.replace(/_\d{4}-.*$/, '')).sort())
      .toEqual(['radiant-platinum_리포트', 'radiant-platinum_복구-자동'])
  })

  it('리포트가 없으면 받을 것도 없다', async () => {
    expect(await useSaveStore.getState().exportReport()).toEqual({ kind: 'none' })
  })

  it('있으면 파일이 나온다', async () => {
    useSaveStore.setState({ ...saveWith('나빛') })
    await useSaveStore.getState().report(where)
    grabbed = []

    const got = await useSaveStore.getState().exportReport()
    expect(got.kind).toBe('done')
    if (got.kind !== 'done') return
    expect(got.raw).toBe(false)
    expect(grabbed).toHaveLength(1)
  })

  it('⚠️ 못 읽는 리포트도 원본 그대로 돌려준다', async () => {
    // 더 새 판이 쓴 리포트. 우리는 못 읽지만 **버리면 안 된다**
    await set('report', { ...saveWith('미래'), version: SAVE_VERSION + 5 }, DB)
    grabbed = []

    const got = await useSaveStore.getState().exportReport()
    expect(got.kind).toBe('done')
    if (got.kind !== 'done') return
    expect(got.raw).toBe(true)

    const text = await grabbed[0]!.blob.text()
    expect((JSON.parse(text) as { saveVersion: number }).saveVersion).toBe(SAVE_VERSION + 5)
  })
})

describe('파일에서 불러오기', () => {
  const fileOf = (save: SaveData) => serializePortable(buildPortable(save, AT))

  it('미리 보고 나서 들인다', async () => {
    const incoming = saveWith('바깥에서온', 7777)
    const preview = await useSaveStore.getState().previewImport(fileOf(incoming))

    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    expect(preview.envelope.summary.trainer).toBe('바깥에서온')
    expect(preview.migrated).toBe(false)
    expect(preview.contract).toBe('same')

    const done = await useSaveStore.getState().commitImport(preview)
    expect(done.ok).toBe(true)
    expect(useSaveStore.getState().money).toBe(7777)
    expect((await readReportDetailed(SAVE_VERSION)).kind).toBe('ok')
  })

  it('⚠️ 덮기 전에 지금 리포트를 먼저 받는다', async () => {
    useSaveStore.setState({ ...saveWith('원래것', 1111) })
    await useSaveStore.getState().report(where)
    grabbed = []

    const preview = await useSaveStore.getState().previewImport(fileOf(saveWith('새것', 2222)))
    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    await useSaveStore.getState().commitImport(preview)

    // 받아 둔 파일은 **덮이기 전의 것**이다
    expect(grabbed).toHaveLength(1)
    const backup = JSON.parse(await grabbed[0]!.blob.text()) as { summary: { trainer: string } }
    expect(backup.summary.trainer).toBe('원래것')
    // IndexedDB 백업 슬롯에도 한 벌 남는다
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(1111)
  })

  it('가져오기는 백업에 든 같은 모험의 더 긴 한 벌을 낡은 리포트로 밀어내지 않는다 (REPAIR §199 ②)', async () => {
    const mine = saveWith('원래것', 1111)
    mine.trainer.playtimeMs = 1_000
    useSaveStore.setState({ ...mine })
    await useSaveStore.getState().report(where)
    const reported = (await get<SaveData>('report', DB))!
    const longer = saveWith('원래것', 9999)
    longer.trainer = { ...reported.trainer, playtimeMs: reported.trainer.playtimeMs + 3_600_000 }
    await set('report.bak', longer, DB)
    grabbed = []

    const incoming = saveWith('새것', 2222)
    incoming.trainer.playtimeMs = 5_000
    const preview = await useSaveStore.getState().previewImport(fileOf(incoming))
    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    expect((await useSaveStore.getState().commitImport(preview)).ok).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(9999)
    // 리포트는 파일로 나갔다
    expect(grabbed).toHaveLength(1)

    // 백업이 같은 모험의 더 짧은 판이면 지금처럼 리포트로 바뀐다
    const now = (await get<SaveData>('report', DB))!
    const shorter = saveWith('새것', 3333)
    shorter.trainer = { ...now.trainer, playtimeMs: 0 }
    await set('report.bak', shorter, DB)
    const again = await useSaveStore.getState().previewImport(fileOf(saveWith('또새것', 4444)))
    if (!again.ok) throw new Error('preview')
    expect((await useSaveStore.getState().commitImport(again)).ok).toBe(true)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(2222)
  })

  it('받기가 막혀도 덮기 전 리포트를 백업에 옮겼는지 알려 준다 — 더 긴 같은 모험을 지킨 때는 안 옮겼다고 한다 (REPAIR §199 ②)', async () => {
    const mine = saveWith('원래것', 1111)
    mine.trainer.playtimeMs = 1_000
    useSaveStore.setState({ ...mine })
    await useSaveStore.getState().report(where)
    blocked = true

    // 백업이 비었다 — 리포트가 백업에 옮겨진다
    const first = await useSaveStore.getState().previewImport(fileOf(saveWith('새것', 2222)))
    if (!first.ok) throw new Error('preview')
    const moved = await useSaveStore.getState().commitImport(first)
    expect(moved).toMatchObject({ ok: true, backedUp: { started: false, why: 'blocked' }, slotted: true })
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(1111)

    // 백업에 지금 리포트와 같은 모험의 더 긴 판이 있다 — 리포트는 안 옮겨진다
    const now = (await get<SaveData>('report', DB))!
    const longer = saveWith('새것', 9999)
    longer.trainer = { ...now.trainer, playtimeMs: now.trainer.playtimeMs + 3_600_000 }
    await set('report.bak', longer, DB)
    const second = await useSaveStore.getState().previewImport(fileOf(saveWith('또새것', 4444)))
    if (!second.ok) throw new Error('preview')
    const kept = await useSaveStore.getState().commitImport(second)
    expect(kept).toMatchObject({ ok: true, backedUp: { started: false, why: 'blocked' }, slotted: false })
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(9999)
  })

  it('⚠️ 실패한 가져오기는 기존 리포트를 안 건드린다', async () => {
    useSaveStore.setState({ ...saveWith('원래것', 1111) })
    await useSaveStore.getState().report(where)

    // ⚠️ 봉투 글자를 `.replace`로 손대면 안 된다 — payload는 봉투 안에서 **문자열로
    // 한 번 더 인코딩**돼 있어서 `"money":3000`이 `\"money\":3000`으로 들어간다.
    // 못 찾고 그냥 지나가면 멀쩡한 파일을 "망가진 것"이라며 시험하게 된다.
    // 체크섬까지 맞는 **진짜 어긋난 세이브**를 만들어서 스키마가 잡는지 본다
    const schemaBreaker = serializePortable(
      buildPortableRaw({ ...saveWith('x'), money: -9 }, SAVE_VERSION, AT))

    for (const bad of ['그냥 글', '{}', schemaBreaker]) {
      const preview = await useSaveStore.getState().previewImport(bad)
      expect(preview.ok, bad.slice(0, 20)).toBe(false)
      if (!preview.ok && bad === schemaBreaker) expect(preview.why).toContain('money')
    }

    const stored = await readReportDetailed(SAVE_VERSION)
    expect(stored.kind).toBe('ok')
    if (stored.kind === 'ok') expect(stored.save.money).toBe(1111)
  })

  it('더 새 버전이 만든 파일은 이유를 말하고 물러선다', async () => {
    const next = SAVE_VERSION + 1
    const text = serializePortable(
      buildPortableRaw({ ...saveWith('미래'), version: next }, next, AT))
    const preview = await useSaveStore.getState().previewImport(text)
    expect(preview.ok).toBe(false)
    // 손상이 아니라 **판**이 문제라는 것을 말해야 한다 — "이 파일이 이상하다"와
    // "이 앱이 아직 못 읽는다"는 사용자가 할 일이 다르다
    if (!preview.ok) expect(preview.why).toContain('더 새로운 버전')
  })

  it('너무 옛 버전은 버리지 말라고 말한다', async () => {
    const text = serializePortable(buildPortableRaw({ ...saveWith('옛것'), version: 2 }, 2, AT))
    const preview = await useSaveStore.getState().previewImport(text)
    expect(preview.ok).toBe(false)
    if (!preview.ok) expect(preview.why).toContain('보관')
    // 「판」은 플레이 회차로도 읽힌다 — 저장 형식의 판은 「버전」이라 부른다
    if (!preview.ok) expect(preview.why).toContain('(버전 2)')
  })
})

describe('지우기 전 백업', () => {
  it('처음부터를 눌러도 지금 리포트가 파일로 남는다', async () => {
    useSaveStore.setState({ ...saveWith('지워질것', 5555) })
    await useSaveStore.getState().report(where)
    grabbed = []

    await useSaveStore.getState().resetSave()

    expect(grabbed).toHaveLength(1)
    const backup = JSON.parse(await grabbed[0]!.blob.text()) as { summary: { trainer: string } }
    expect(backup.summary.trainer).toBe('지워질것')
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(5555)
    // 그리고 실제로 지워졌다
    expect(await get('report', DB)).toBeUndefined()
    expect(useSaveStore.getState().loaded).toBe(false)
  })

  it('개발용 reset은 백업을 건너뛴다 — 명시해야만', async () => {
    useSaveStore.setState({ ...saveWith('개발') })
    await useSaveStore.getState().report(where)
    grabbed = []

    await useSaveStore.getState().resetSave({ backup: false })
    expect(grabbed).toEqual([])
    expect(await get('report', DB)).toBeUndefined()
  })

  it('리포트가 없으면 받을 것도 없다', async () => {
    await useSaveStore.getState().resetSave()
    expect(grabbed).toEqual([])
  })
})

/**
 * 남겨 둔 한 벌을 되찾는다 (REPAIR.md §10 · IMPORT.md §11-8).
 *
 * ⚠️ **이 갈래의 유일한 실패 방식은 「되찾다가 잃는 것」이다.** 되찾기는 지금
 * 리포트를 덮는 일이고, 평소의 「덮기 전 백업」은 지금 리포트를 **백업 슬롯에
 * 복사한다** — 그 길로 오면 되찾으려던 바로 그 한 벌이 사라진다. 아래 ⑤가
 * 그 자리를 못 박는다.
 */
describe('백업에서 되찾기', () => {
  /** 「처음부터」를 눌러 백업 슬롯을 만든 상태 */
  const leaveBackup = async (name: string, money: number): Promise<void> => {
    useSaveStore.setState({ ...saveWith(name, money) })
    await useSaveStore.getState().report(where)
    await useSaveStore.getState().resetSave()
    grabbed = []
  }

  it('백업이 없으면 열어 볼 것도 없다', async () => {
    expect(await useSaveStore.getState().previewBackup()).toEqual({ kind: 'none' })
    expect(await useSaveStore.getState().exportBackup()).toEqual({ kind: 'none' })
  })

  it('지우고 나면 그 한 벌이 열린다', async () => {
    await leaveBackup('되찾을것', 4321)

    const got = await useSaveStore.getState().previewBackup()
    expect(got.kind).toBe('ok')
    if (got.kind !== 'ok') return
    expect(got.save.trainer.name).toBe('되찾을것')
    expect(got.save.money).toBe(4321)
    expect(got.migrated).toBe(false)
  })

  // ⚠️ **열어 보는 것만으로는 아무것도 안 바뀐다.** 화면의 「그만두기」가 성립하는
  // 근거가 이것이다 — 되찾기를 안 누르면 저장된 것도 백업도 그대로여야 한다
  it('⚠️ 열어 보기만 해서는 저장된 것이 안 바뀐다', async () => {
    await leaveBackup('되찾을것', 4321)
    useSaveStore.setState({ ...saveWith('지금것', 10) })
    await useSaveStore.getState().report(where)

    await useSaveStore.getState().previewBackup()

    expect((await get<SaveData>('report', DB))?.money).toBe(10)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4321)
    expect(useSaveStore.getState().money).toBe(10)
  })

  it('되찾으면 현재 슬롯과 스토어가 그것이 된다 — 그리고 이어할 수 있다', async () => {
    await leaveBackup('되찾을것', 4321)

    const got = await useSaveStore.getState().previewBackup()
    expect(got.kind).toBe('ok')
    if (got.kind !== 'ok') return
    const done = await useSaveStore.getState().restoreBackup(got.save)
    expect(done.ok).toBe(true)

    expect(useSaveStore.getState().trainer.name).toBe('되찾을것')
    expect(useSaveStore.getState().loaded).toBe(true)
    // 디스크에도 실제로 앉았다 — 다시 켠 것처럼 읽어 본다
    useSaveStore.setState({ ...createNewSave(), loaded: false })
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    expect(useSaveStore.getState().money).toBe(4321)
  })

  // ⑤ ⚠️ **되찾는 동안 복구 후보를 덮지 않는다.** `resetSave`·`commitImport`가
  // 쓰는 길은 현재 슬롯을 `report.bak`에 **복사한다** — 그것을 그대로 쓰면
  // 한 번 되찾은 뒤 백업 슬롯에는 방금 덮인 리포트가 들어앉는다
  it('⚠️ 되찾아도 백업 슬롯은 그 한 벌 그대로다', async () => {
    await leaveBackup('되찾을것', 4321)
    useSaveStore.setState({ ...saveWith('덮일것', 999) })
    await useSaveStore.getState().report(where)
    grabbed = []

    const got = await useSaveStore.getState().previewBackup()
    if (got.kind !== 'ok') throw new Error('백업을 못 읽었다')
    const done = await useSaveStore.getState().restoreBackup(got.save)
    expect(done.ok).toBe(true)

    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4321)
    // 덮이는 리포트는 **파일로** 지킨다 — 백업 슬롯이 아니다
    expect(grabbed).toHaveLength(1)
    const kept = JSON.parse(await grabbed[0]!.blob.text()) as { summary: { trainer: string } }
    expect(kept.summary.trainer).toBe('덮일것')
  })

  it('옛 판 백업은 옮겨서 읽는다', async () => {
    await set('report.bak', { ...saveWith('옛것', 77), version: SAVE_VERSION - 1 }, DB)
    const got = await useSaveStore.getState().previewBackup()
    expect(got.kind).toBe('ok')
    if (got.kind !== 'ok') return
    expect(got.migrated).toBe(true)
    expect(got.save.version).toBe(SAVE_VERSION)
    expect(got.save.trainer.name).toBe('옛것')
  })

  // ⚠️ **못 읽는 백업을 현재 슬롯에 밀어 넣지 않는다.** 밀어 넣으면 다음에 켤 때
  // 현재 슬롯까지 못 읽는 것이 되어, 잃은 것이 하나에서 둘이 된다
  it.each([
    ['미래 버전', { ...saveWith('미래'), version: SAVE_VERSION + 5 }, '더 새로운 버전'],
    ['너무 옛 버전', { ...saveWith('옛것'), version: 2 }, '(버전 2)'],
    ['어긋난 내용', { ...saveWith('깨진것'), money: -9 }, '어긋납니다'],
  ])('⚠️ %s 백업은 열리되 현재 슬롯에 안 쓴다', async (_what, bad, says) => {
    useSaveStore.setState({ ...saveWith('지금것', 1234) })
    await useSaveStore.getState().report(where)
    await set('report.bak', bad, DB)

    const got = await useSaveStore.getState().previewBackup()
    expect(got.kind).toBe('unreadable')
    if (got.kind !== 'unreadable') return
    expect(got.why).toContain(says)

    // 현재 슬롯은 한 바이트도 안 바뀐다
    expect((await get<SaveData>('report', DB))?.money).toBe(1234)
    // 그래도 원본은 파일로 돌려준다
    grabbed = []
    const out = await useSaveStore.getState().exportBackup()
    expect(out.kind).toBe('done')
    if (out.kind !== 'done') return
    expect(out.raw).toBe(true)
    expect(grabbed).toHaveLength(1)
  })

  // ⚠️ **쓰기가 실패해도 둘 다 남는다.** 되찾기는 검증하는 쓰기 하나만 쓰므로
  // (`writeReportVerified`) 스키마를 어기는 것은 임시 슬롯에도 안 닿는다
  it('⚠️ 쓰기가 실패하면 현재 슬롯도 백업도 안 잃는다', async () => {
    await leaveBackup('되찾을것', 4321)
    useSaveStore.setState({ ...saveWith('지금것', 1234) })
    await useSaveStore.getState().report(where)

    const done = await useSaveStore.getState().restoreBackup({ ...saveWith('깨진것'), money: -9 })
    expect(done.ok).toBe(false)
    if (done.ok) return
    expect(done.why).toContain('money')

    expect((await get<SaveData>('report', DB))?.money).toBe(1234)
    expect((await get<SaveData>('report.bak', DB))?.money).toBe(4321)
    expect(await get('report.tmp', DB)).toBeUndefined()
  })
})
