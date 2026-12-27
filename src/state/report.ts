// 리포트 — 세이브 파일 한 벌.
//
// **리포트는 자동 저장이 아니다.** 원작은 리포트를 쓴 그 순간의 상태만 남기고, 그래서
// 리포트를 안 쓰고 끄면 지난 진행이 사라진다. 그 규칙이 게임의 긴장 절반을
// 만들기 때문에 그대로 둔다 — 그리고 "리포트한 자리에서 다시 시작한다"가
// 성립하려면 저장 시점이 하나여야 한다.
//
// ⚠️ **자동 저장은 그 옆의 다른 칸이다** (`AUTO` · `scene/autosave`). 오래 하면 GPU 메모리가 쌓여(REPAIR §149)
// 탭이 죽을 수 있어서, 리포트를 안 쓴 진행을 잃지 않게 맵을 옮기거나 배틀이 끝날 때 따로 한 벌 남긴다.
// **리포트 칸은 절대 안 덮는다** — 「이어하기」는 여전히 리포트한 자리고, 자동 저장은 타이틀에서
// 사람이 골라야만 열린다(그 칸이 더 최근일 때만 단추가 선다). 시각은 칸 옆 `*.meta`에 따로 적는다 —
// 세이브 모양(`SAVE_VERSION`)을 안 바꾸려고다
//
// ⚠️ JSON으로 안 바꾼다. 도감·플래그가 `Uint8Array`고 JSON을 거치면 평범한
// 객체가 되어 비트 연산이 조용히 망가진다. IndexedDB의 structured clone은
// TypedArray를 원형 그대로 보존한다. **파일로 나갈 때만** 명시적 코덱을 쓴다
// (`save/codec.ts`).
//
// 쓰는 순서가 규칙이다 (IMPORT.md §10):
//
//   ① 임시 슬롯에 쓴다  ② 다시 읽어 스키마·체크섬을 본다  ③ 그때 현재 슬롯을 바꾼다
//
// ⚠️ **②가 없으면 반쯤 쓰인 리포트가 현재 슬롯이 된다.** 예전에는 `set` 한 번이
// 전부였다 — 그 쓰기가 중간에 죽으면 되돌릴 자리가 없었다.
import { get, set, del, createStore } from 'idb-keyval'
import type { SaveData } from './saveStore'
import { checksum, encodePayload } from './save/codec'
// ⚠️ **스키마와 이주기를 정적으로 안 잡는다.** 둘 다 zod를 끌고 오는데 타이틀이
// 이 파일을 정적으로 닿아서 그대로 첫 화면 예산에 얹힌다 (실측 gzip 19.4kB ·
// DEPLOY.md §2). 읽고 쓰는 자리가 전부 async라 그때 받으면 된다
import type { MigrateResult } from './save/migrate'
import { LEGACY_REPORT_DB, REPORT_DB } from './storageNames'
import { canWrite, refusalWhy } from './writerLock'
import { frontWords } from '../front/frontLocale'
import { saveKo } from '../front/words/save'

const dbStore = createStore(REPORT_DB, 'save')
/** 슬롯 하나. 원작도 세이브가 한 벌이다 */
const SLOT = 'report'
/** 검증을 통과하기 전까지 머무는 자리. 여기 남아 있으면 지난번 쓰기가 죽은 것이다 */
const TMP = 'report.tmp'
/** 지우기 직전에 한 벌 옮겨 두는 자리 (IMPORT.md §11-8) */
const BACKUP = 'report.bak'
/** 자동 저장 칸 — 리포트 칸과 따로다. 쓰는 순서는 리포트와 같다(임시 → 검증 → 교체) */
const AUTO = 'report.auto'
const AUTO_TMP = 'report.auto.tmp'
/** 두 칸을 쓴 시각 (`{ savedAt }`). 둘 중 무엇이 더 최근인지 가르는 데만 쓴다 */
const SLOT_META = 'report.meta'
const AUTO_META = 'report.auto.meta'

/**
 * ⚠️ **이름만 바꾸면 이미 저장된 리포트를 못 찾는다.** IndexedDB는 데이터베이스
 * 이름이 곧 주소라, 새 이름으로 열면 빈 창고가 하나 더 생길 뿐이고 옛 리포트는
 * 그대로 남아 영영 안 읽힌다. 그래서 처음 읽을 때 한 번 옮긴다
 */
const OLD_DB = LEGACY_REPORT_DB
let migrated = false

async function migrate(): Promise<void> {
  if (migrated) return
  // 읽기 전용 탭은 옛 창고를 옮기지 않는다(쓰기다). 쓰는 탭이 옮긴다
  if (!canWrite()) return
  migrated = true
  try {
    // 새 자리에 이미 있으면 옮길 것이 없다. 덮어쓰면 최신 리포트를 잃는다
    if (await get<SaveData>(SLOT, dbStore) !== undefined) return
    const old = createStore(OLD_DB, 'save')
    const data = await get<SaveData>(SLOT, old)
    if (data === undefined) return
    await set(SLOT, data, dbStore)
    await del(SLOT, old)
  } catch { /* 옛 창고가 없거나 못 열면 옮길 것도 없다 */ }
}

/**
 * 저장된 리포트를 **판정까지 붙여서** 읽는다.
 *
 * ⚠️ 예전에는 판이 안 맞으면 그냥 `null`이었다. 화면에는 "리포트가 없다"로만
 * 보이니, 앱을 한 번 올린 것뿐인데 진행이 사라진 것처럼 느껴진다. 못 읽는 것과
 * 없는 것은 다른 일이고, 못 읽을 때 해야 할 일도 다르다 — **원본을 파일로
 * 돌려주는 것**이다 (IMPORT.md §11 끝)
 */
type ReportRead =
  | { kind: 'none' }
  | { kind: 'ok'; save: SaveData; migrated: boolean }
  | {
      kind: 'unreadable'
      reason: Exclude<MigrateResult, { kind: 'ok' }>
      /** 손대지 않은 원본. 이대로 파일로 내보낸다 */
      raw: unknown
    }

/**
 * 슬롯 하나를 판정까지 붙여 읽는다.
 *
 * ⚠️ **현재 슬롯과 백업 슬롯이 같은 자를 써야 한다.** 백업은 「지우기 직전의
 * 현재 슬롯」을 그대로 옮겨 둔 것이라 **같은 스키마·같은 이주기**를 탄다 —
 * 되찾는 쪽에만 느슨한 길을 따로 내면, 지금 슬롯이었으면 거절됐을 것이
 * 백업이라는 이유로 들어온다
 */
async function readSlotDetailed(slot: string, expectVersion: number): Promise<ReportRead> {
  await migrate()
  const data: unknown = await get(slot, dbStore)
  if (data === undefined || data === null) return { kind: 'none' }

  const { migrateSave } = await import('./save/migrate')
  const got = migrateSave(data, expectVersion)
  if (got.kind === 'ok') return { kind: 'ok', save: got.save, migrated: got.migrated }
  return { kind: 'unreadable', reason: got, raw: data }
}

export function readReportDetailed(expectVersion: number): Promise<ReportRead> {
  return readSlotDetailed(SLOT, expectVersion)
}

/** 리포트를 읽는다. 없거나 못 읽으면 null — 옛 부르는 쪽을 위해 남긴다 */
export async function readReport(expectVersion: number): Promise<SaveData | null> {
  const got = await readReportDetailed(expectVersion)
  return got.kind === 'ok' ? got.save : null
}

type WriteResult =
  | { ok: true }
  | { ok: false; why: string }

/**
 * 임시 슬롯 → 다시 읽어 검증 → 현재 슬롯 교체.
 *
 * ⚠️ **읽어서 검증하는 것이 핵심이다.** structured clone이 무엇을 잃는지는
 * 써 보기 전에는 모른다 — 프록시가 섞인 객체, 함수가 붙은 값, 다른 realm의
 * TypedArray가 그 자리다. 쓴 것을 도로 읽어 체크섬까지 맞춰 봐야 "썼다"고
 * 말할 수 있다
 */
export async function writeReportVerified(data: SaveData): Promise<WriteResult> {
  if (!canWrite()) return { ok: false, why: refusalWhy() }
  const got = await writeSlotVerified(data, SLOT, TMP)
  if (got.ok) await set(SLOT_META, { savedAt: Date.now() }, dbStore).catch(() => undefined)
  return got
}

/** 자동 저장 칸에 쓴다 — 리포트와 같은 검증을 거치고, 리포트 칸은 안 건드린다 */
export async function writeAutosaveVerified(data: SaveData): Promise<WriteResult> {
  if (!canWrite()) return { ok: false, why: refusalWhy() }
  const got = await writeSlotVerified(data, AUTO, AUTO_TMP)
  if (got.ok) await set(AUTO_META, { savedAt: Date.now() }, dbStore).catch(() => undefined)
  return got
}

export function readAutosaveDetailed(expectVersion: number): Promise<ReportRead> {
  return readSlotDetailed(AUTO, expectVersion)
}

/**
 * 두 칸을 마지막으로 쓴 시각. 없으면 null.
 *
 * ⚠️ **시각 기록이 생기기 전에 쓴 리포트는 시각이 없다** — 그때는 0으로 쳐서, 자동 저장이 있으면 그쪽이 더 최근이다
 */
export async function readSaveTimes(): Promise<{ report: number | null, auto: number | null }> {
  await migrate()
  const at = async (slot: string, meta: string): Promise<number | null> => {
    if (await get(slot, dbStore) === undefined) return null
    const m = await get<{ savedAt?: unknown }>(meta, dbStore)
    return typeof m?.savedAt === 'number' ? m.savedAt : 0
  }
  return { report: await at(SLOT, SLOT_META), auto: await at(AUTO, AUTO_META) }
}

/**
 * 두 칸에 든 판이 **이 트레이너의 것이 아닌가** — 어느 칸이든 남의 판이 들어 있으면 true. 둘 다 비었으면 false.
 *
 * 판의 임자는 트레이너 번호 둘(`trainer.id` · `secretId`)로 가른다 — 새 게임마다 새로 뽑고 그 뒤로 안 바뀐다
 * (`saveStore`의 `createNewSave`). 스키마를 안 거치고 그 두 칸만 본다: 이 버전이 못 읽는 판도 「있는 판」이고,
 * 모양을 못 알아보면 남의 것으로 친다(덮지 않는 쪽).
 *
 * 리포트를 한 번도 안 쓴 새 모험이 자동 저장을 쓰기 전에 묻는다 (`saveStore`의 `autosave` · REPAIR §180)
 */
export async function slotsHoldAnotherAdventure(mine: { id: number, secretId: number }): Promise<boolean> {
  const foreign = async (slot: string): Promise<boolean> => {
    const data: unknown = await get(slot, dbStore)
    if (data === undefined || data === null) return false
    const t = (data as { trainer?: { id?: unknown, secretId?: unknown } }).trainer
    return t?.id !== mine.id || t.secretId !== mine.secretId
  }
  return await foreign(SLOT) || await foreign(AUTO)
}

/** 자동 저장을 지운다 — 새 모험을 열 때 옛 판의 자동 저장이 「더 최근」으로 남지 않게 */
export async function clearAutosave(): Promise<void> {
  assertWriter()
  await del(AUTO, dbStore)
  await del(AUTO_META, dbStore)
}

async function writeSlotVerified(data: SaveData, slot: string, tmp: string): Promise<WriteResult> {
  const t = frontWords('save', saveKo)
  // 디스크를 건드리기 전에 먼저 본다. 못 쓸 것을 임시 슬롯에라도 남길 이유가 없다
  const { safeParseSave } = await import('./save/schema')
  const before = safeParseSave(data)
  if (!before.ok) return { ok: false, why: t.badReport(before.why) }

  // ⚠️ **스키마를 지난 모양을 쓰고, 그것으로 잰다.** 검사합이 `JSON.stringify`라 칸
  // 차례까지 보는데, 되읽은 쪽은 늘 스키마 차례로 선다. 스토어의 값을 그대로 재면
  // 객체 하나의 칸 차례만 달라도 「다르다」로 떨어져 리포트를 영영 못 썼다 — 실제로
  // `trackRoute`가 `{ previous, current }`로 돌려주고 있어서 배회가 도는 판은 맵을
  // 한 번 넘은 뒤로 저장이 전부 실패했다 (`saveRoundTrip.test.ts`). 차례는 뜻이 없고,
  // 여기서 잡을 것은 structured clone이 잃는 것이다.
  //
  // 스키마에 없는 칸은 여기서 떨어진다 — 읽을 때도 어차피 떨어지는 칸이다. 스키마가
  // `SaveData`의 칸을 다 드는지는 `saveRoundTrip.test.ts`의 「꽉 찬 판」이 잰다
  const canonical = before.save
  const want = checksum(encodePayload(canonical))

  try {
    await set(tmp, canonical, dbStore)
  } catch (e) {
    return { ok: false, why: t.tempFailed(message(e)) }
  }

  const back: unknown = await get(tmp, dbStore)
  const after = safeParseSave(back)
  if (!after.ok) {
    return { ok: false, why: t.rereadBad(after.why) }
  }
  const found = checksum(encodePayload(after.save))
  if (found !== want) {
    return { ok: false, why: t.rereadDiffers(want, found) }
  }

  try {
    await set(slot, after.save, dbStore)
  } catch (e) {
    return { ok: false, why: t.slotFailed(message(e)) }
  }
  // 여기서 실패해도 리포트는 이미 제자리다. 다음 쓰기가 덮는다
  await del(tmp, dbStore).catch(() => undefined)
  return { ok: true }
}

/** 검증 없이 쓴다. 시험과 이사 경로에만 쓴다 */
export async function writeReport(data: SaveData): Promise<void> {
  assertWriter()
  return set(SLOT, data, dbStore)
}

/**
 * 지우기 전에 한 벌 옮겨 둔다 (IMPORT.md §11-8).
 *
 * 파일 다운로드가 최종 보험이지만 브라우저가 막을 수 있다. 그때를 위해 같은
 * 데이터베이스 안에도 한 벌 남긴다 — 사이트 데이터를 통째로 지우면 이것도
 * 같이 사라지므로 **대신**이 아니라 **덤**이다
 */
export function backupReport(expectVersion: number): Promise<boolean> {
  return copyToBackup(SLOT, expectVersion)
}

/**
 * 자동 저장 칸을 **백업 슬롯으로** 옮긴다 — `backupReport`와 같은 한 칸이다.
 *
 * ⚠️ 자동 저장이 리포트보다 더 최근일 때 새 모험이 둘 다 지운다. 사람이 잃는 것은 더 최근인
 * 쪽이라 슬롯에는 그쪽을 남긴다 (`saveStore`의 `backupBeforeOverwrite`). 같은 원자성 — 값
 * 그대로 한 번의 `set`이다
 */
export function backupAutosave(expectVersion: number): Promise<boolean> {
  return copyToBackup(AUTO, expectVersion)
}

/**
 * 칸 하나를 백업 슬롯으로 옮긴다 — 값 그대로 한 번의 `set`이다.
 *
 * ⚠️ **이 버전이 못 읽는 값으로 읽히는 백업을 덮지 않는다** (pangea P4와 같은 규칙). 백업 슬롯은 한 칸이라, 못 읽는 판
 * (미래 버전 · 깨진 판)이 들어가면 「백업에서 되찾기」가 열 수 있던 한 벌이 사라진다. 지우기 · 가져오기 길은 못 읽는 판을
 * 원본 그대로 파일로 따로 낸다(`saveStore`의 `backupBeforeOverwrite`). ⚠️ **리포트 · 자동 저장 길(`backupBeforeLosing`)은 파일을
 * 안 낸다** — 거기서 여기가 거절하면 그 못 읽는 판은 덮여 남지 않는다(REPAIR §199 ② 남는 것). 백업이 비었거나 그것도 못 읽는
 * 판이면 지금처럼 옮긴다
 */
async function copyToBackup(slot: string, expectVersion: number): Promise<boolean> {
  assertWriter()
  const data: unknown = await get(slot, dbStore)
  if (data === undefined || data === null) return false
  const { migrateSave } = await import('./save/migrate')
  if (migrateSave(data, expectVersion).kind !== 'ok') {
    const kept: unknown = await get(BACKUP, dbStore)
    if (kept !== undefined && kept !== null && migrateSave(kept, expectVersion).kind === 'ok') return false
  }
  await set(BACKUP, data, dbStore)
  return true
}

/** 칸에 든 판 가운데 덮을지 가르는 데 쓰는 것 — 스키마를 안 거치고 읽는다 */
interface SlotOwner { id: number, secretId: number, playtimeMs: number }

/**
 * 이 판으로 칸을 덮으면 **진행을 잃는가** — 남의 모험이거나, 같은 모험인데 칸의 플레이 시간이 더 길다.
 *
 * 리포트한 자리에서 다시 이어 간 판이 더 최근인 자동 저장을 덮는 길(§181에서 사람이 고른 갈래), `/intro`를 주소로 열어 시작한
 * 새 판이 하던 모험의 리포트를 덮는 길(§180 남은 것)이 여기 걸린다. 모양을 못 알아보면 잃는 것으로 친다 — 백업 쪽이 안전하다.
 * 빈 칸은 잃을 것이 없다
 */
export function writeLosesProgress(held: unknown, mine: SlotOwner): boolean {
  if (held === undefined || held === null) return false
  const t = (held as { trainer?: { id?: unknown, secretId?: unknown, playtimeMs?: unknown } }).trainer
  if (t?.id !== mine.id || t.secretId !== mine.secretId) return true
  return typeof t.playtimeMs !== 'number' || t.playtimeMs > mine.playtimeMs
}

function ownerOf(save: unknown): SlotOwner | null {
  const t = (save as { trainer?: { id?: unknown, secretId?: unknown, playtimeMs?: unknown } } | null | undefined)?.trainer
  return typeof t?.id === 'number' && typeof t.secretId === 'number' && typeof t.playtimeMs === 'number'
    ? { id: t.id, secretId: t.secretId, playtimeMs: t.playtimeMs }
    : null
}

/**
 * 백업 슬롯에 이미 든 한 벌이 **덮으려는 칸보다 지킬 값이 큰가** — 크면 옮기지 않는다 (Fable 검토 · REPAIR §199 ②).
 *
 * - 같은 모험이면 플레이 시간이 같거나 긴 쪽이 이긴다 — `/intro` 새 판 리포트가 하던 모험의 리포트를 옮겨 둔 뒤, 자동 저장 칸의
 *   더 짧은 같은 모험이 그것을 후퇴시키지 않는다(가져오기 뒤 첫 자동 저장도 같은 꼴).
 * - 다른 모험이면, 덮으려는 칸이 **지금 하는 모험**일 때 백업(다른 모험 통째)을 지킨다 — 리포트에서 이어 간 판의 첫 자동 저장이
 *   새 모험을 시작할 때 남긴 지난 모험을 지우지 않는다. 그 덮기는 사람이 타이틀에서 「리포트에서 이어하기」를 골라 더 최근인 자동
 *   저장을 버리기로 한 것이라, 버려지는 몇 분보다 지난 모험 쪽을 지킨다.
 * - 어느 쪽이든 모양을 못 알아보면 지키지 않는다(옮긴다) — `copyToBackup`의 못 읽는 판 규칙이 따로 막는다
 */
export function backupOutranks(kept: unknown, held: unknown, mine: SlotOwner): boolean {
  const k = ownerOf(kept)
  const h = ownerOf(held)
  if (k === null || h === null) return false
  if (sameAdventure(k, h)) return k.playtimeMs >= h.playtimeMs
  return sameAdventure(h, mine)
}

function sameAdventure(a: SlotOwner, b: SlotOwner): boolean {
  return a.id === b.id && a.secretId === b.secretId
}

/**
 * 백업에 든 한 벌이 덮으려는 칸과 **같은 모험이고 플레이 시간이 같거나 길면** true — `backupOutranks`의 같은 모험 갈래만이다.
 * 가져오기(`commitImport`)가 리포트를 백업 슬롯에 옮길 때 쓴다: 더 나은 기존 백업을 낡은 리포트가 밀어내지 않는다(리포트는 파일로 따로 나간다).
 * 다른 모험 갈래는 가져오기에 안 쓴다 — 가져오기는 사람이 고른 파일로 덮는 길이라 지금 리포트를 슬롯에 남기는 쪽이 지금까지의 약속이다
 */
export function backupKeepsSameLonger(kept: unknown, held: unknown): boolean {
  const k = ownerOf(kept)
  const h = ownerOf(held)
  return k !== null && h !== null && sameAdventure(k, h) && k.playtimeMs >= h.playtimeMs
}

/** `backupReport`와 같되, 백업에 같은 모험의 같거나 더 긴 한 벌이 있으면 옮기지 않는다 (`backupKeepsSameLonger`) */
export async function backupReportUnlessKept(expectVersion: number): Promise<boolean> {
  assertWriter()
  if (backupKeepsSameLonger(await get(BACKUP, dbStore), await get(SLOT, dbStore))) return false
  return copyToBackup(SLOT, expectVersion)
}

/**
 * 덮기 전에 진행을 잃는 쓰기면 그 칸을 백업 슬롯에 먼저 옮긴다 (REPAIR §180 권고 — 「플레이 시간이 줄어드는 쓰기는 백업 뒤에만」).
 * 평소 쓰기(같은 모험 · 플레이 시간이 늘었다)는 백업 슬롯을 안 건드린다 — 새 모험 · 가져오기 직전에 남긴 한 벌을 지킨다.
 * 옮겼으면 true
 */
export async function backupBeforeLosing(which: 'report' | 'auto', mine: SlotOwner, expectVersion: number): Promise<boolean> {
  const slot = which === 'report' ? SLOT : AUTO
  const held: unknown = await get(slot, dbStore)
  if (!writeLosesProgress(held, mine)) return false
  if (backupOutranks(await get(BACKUP, dbStore), held, mine)) return false
  return copyToBackup(slot, expectVersion)
}

/**
 * 지우기 직전에 옮겨 둔 것을 **판정까지 붙여서** 읽는다
 * (REPAIR.md §10 · IMPORT.md §11-8).
 *
 * ⚠️ **이것이 이 슬롯을 읽는 유일한 길이다.** 한동안 `backupReport`가 쓰기만
 * 하고 읽는 자리가 없어서, 지우기 전에 남겨 둔 한 벌을 사람이 되찾을 길이
 * 없었다. 그 옆에 판정 없이 값만 주는 `readBackup`이 같이 서 있었는데 그것도
 * 부르는 데가 없었다 — **둘을 하나로 합쳤다.** 날것을 돌려주는 문을 따로 두면
 * 되찾는 쪽이 스키마를 안 거치고 쓰는 길이 생긴다.
 *
 * ⚠️ **여기서 「없다」와 「못 읽는다」를 가른다.** 되찾기 화면이 할 일이 갈린다
 * — 없으면 보일 것이 없고, 못 읽으면 **현재 슬롯에 쓰지 않고 파일로** 돌려준다.
 * 미래 판(`too-new`)이 그 자리다: 그것을 지금 슬롯에 밀어 넣으면 다음에 켤 때
 * 현재 슬롯까지 못 읽는 것이 된다
 */
export function readBackupDetailed(expectVersion: number): Promise<ReportRead> {
  return readSlotDetailed(BACKUP, expectVersion)
}

export async function clearReport(): Promise<void> {
  assertWriter()
  return del(SLOT, dbStore)
}
/** 쓰기 계열의 마지막 방어선 — 읽기 전용 탭(옛 판 탭 포함)이면 던진다 (부르는 쪽이 앞에서 먼저 거절하지만, 빠진 길이 저장소를 덮지 않게) */
function assertWriter(): void {
  if (!canWrite()) throw new Error(refusalWhy())
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
