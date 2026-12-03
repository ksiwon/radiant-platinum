// 타이틀에 닿은 뒤, 한가할 때 조용히 훑는다 (IMPORT.md §15)
//
// ⚠️ **부팅에서 하지 않는다.** 설치본 전체를 다시 해싱하면 첫 화면이 몇 초씩
// 늦고, 그러면 "한 번만 고르면 된다"가 "켤 때마다 기다린다"가 된다. 부팅은
// 매니페스트 한 장만 읽는다 (`installReady`).
//
// 그렇다고 안 보면 브라우저가 말없이 되찾아 간 파일을 게임이 만나게 된다.
// 그래서 셋으로 나눈다:
//
//   읽을 때   그 파일만. 세션에 한 번 (`verifiedPackStore`)
//   한가할 때 여기. 타이틀에 닿은 뒤 뒤에서 전부
//   손으로    설정 화면 버튼. 사용자가 부를 때 (`verifyAll`)
//
// ⚠️ **Worker를 안 만든다.** `crypto.subtle.digest`는 이미 메인 스레드 밖에서
// 돌고, 여기서 새 Worker를 띄우면 "정상 설치에서는 변환기 Worker를 만들지
// 않는다"는 계약을 재는 E2E가 그 Worker를 보게 된다. 파일 사이에서 양보하는
// 것으로 충분하다 — 실측으로 프레임을 안 먹는다
//
// ⚠️ **잰 결과는 한 자리에 둔다** (`integrityFinding`). 타이틀의 뒷검사와 설정의
// 「에셋 확인」이 같은 것을 재는데, 결과를 각자 들고 있으면 설정에서 찾은 손상이
// 타이틀에 안 닿는다 — 고칠 단추(「어긋난 에셋 다시 만들기」)는 타이틀에만 있어서
// 그 사람은 깨진 것을 알고도 고칠 길을 못 만난다
import { installedStore } from './boot'
import type { Broken } from '../import/install/integrity'

interface WatchResult {
  ok: number
  broken: Broken[]
  groups: string[]
}

/** 마지막으로 잰 것. 깨진 것이 없으면 `broken`이 비어 있다 */
interface IntegrityFinding {
  broken: Broken[]
  groups: string[]
}

let running: { aborted: boolean } | null = null

/** `null`이면 아직 끝까지 잰 적이 없다 — 「깨끗하다」와 다른 상태다 */
let latest: IntegrityFinding | null = null
const listeners = new Set<() => void>()
/**
 * 잰 차례. **늦게 시작한 쪽이 이긴다.**
 *
 * ⚠️ 설치 화면을 닫고 다시 재는 동안 먼저 시작한 뒷검사가 늦게 끝날 수 있다 —
 * 그러면 고치기 **전**의 결과가 고친 뒤의 결과를 덮어 경고가 도로 선다
 */
let started = 0
let shown = 0

function publish(turn: number, got: WatchResult): void {
  if (turn < shown) return
  shown = turn
  latest = { broken: got.broken, groups: got.groups }
  for (const fn of listeners) fn()
}

/** 마지막으로 잰 결과 (`useSyncExternalStore`의 스냅숏). 바뀌기 전에는 같은 객체다 */
export function integrityFinding(): IntegrityFinding | null {
  return latest
}

/** 새 결과가 들어오면 부른다. 돌려준 함수로 끊는다 */
export function subscribeIntegrity(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/**
 * 지난번에 끝까지 잰 결과 — `localStorage`에 남긴다.
 *
 * ⚠️ **통과 기록이 메모리에만 있으면 페이지를 열 때마다 처음부터 다시 훑는다.**
 * 타이틀로 돌아올 때마다 문서를 새로 열므로, 설치본 1.7GB(파일 14,002개)를 그때마다
 * 다시 읽고 SHA-256했다. 그래서 「이 설치본은 언제 끝까지 쟀고 온전했나」를 남기고,
 * 같은 설치본이 온전하다고 잰 지 `FRESH_MS` 안이면 뒤에서 훑지 않는다.
 *
 * 읽을 때의 검사(`verifiedPackStore`의 `readChecked`)는 그대로다 — 그 사이 깨진
 * 파일은 실제로 읽는 자리에서 여전히 `AssetCorrupt`로 선다.
 *
 * 「전부 지우기」(`import/install/wipe`)는 이 키를 모른다. 남아도 해가 없다 — 다시
 * 설치하면 `stamp`가 달라 다시 훑는다
 */
const RECORD_KEY = 'radiant-platinum.integrity'
/** 온전하다고 잰 것을 믿는 기간. 이레가 지나면 다시 훑는다 */
const FRESH_MS = 7 * 24 * 60 * 60 * 1000

interface IntegrityRecord {
  /** 잰 설치본 — `VerifiedStore.stamp`(설치가 끝난 시각) */
  stamp: string
  /** 끝까지 잰 시각 (ms) */
  at: number
  /** 깨진 것이 하나도 없었나 */
  ok: boolean
}

/** 지난 기록. 없거나 못 읽거나 모양이 틀리면 null — 사생활 보호 모드에서 던져도 조용히 null */
function readRecord(): IntegrityRecord | null {
  try {
    const raw = localStorage.getItem(RECORD_KEY)
    if (raw === null) return null
    const got = JSON.parse(raw) as Partial<IntegrityRecord> | null
    if (typeof got?.stamp !== 'string' || typeof got.at !== 'number' || typeof got.ok !== 'boolean') return null
    return { stamp: got.stamp, at: got.at, ok: got.ok }
  } catch {
    return null
  }
}

/** 끝까지 잰 결과를 남긴다. 못 쓰면 다음에 다시 훑을 뿐이다 */
function writeRecord(stamp: string, broken: number): void {
  if (stamp === '') return
  try {
    localStorage.setItem(RECORD_KEY, JSON.stringify({ stamp, at: Date.now(), ok: broken === 0 }))
  } catch { /* 사생활 보호 모드 — 기록이 안 남으면 다음에 다시 훑는다 */ }
}

/**
 * 이번에는 뒤에서 안 훑어도 되는가.
 *
 * 지난번이 깨졌으면(ok: false) 다시 훑는다 — 타이틀의 「어긋난 에셋 다시 만들기」는
 * 이 결과(`integrityFinding`)를 보고 서므로, 새로고침 뒤에도 다시 서야 한다
 */
function recentlyClean(stamp: string): boolean {
  if (stamp === '') return false
  const last = readRecord()
  if (last === null || last.stamp !== stamp || !last.ok) return false
  const age = Date.now() - last.at
  return age >= 0 && age < FRESH_MS
}

/** 브라우저에 `requestIdleCallback`이 없으면(사파리) 타이머로 흉내 낸다 */
function whenIdle(run: () => void): void {
  const idle = (globalThis as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
  }).requestIdleCallback
  if (idle) idle(run, { timeout: 10_000 })
  else setTimeout(run, 2_000)
}

/**
 * 뒤에서 전부 확인한다. 이미 돌고 있으면 아무것도 안 한다.
 *
 * 깨진 것이 나와도 화면을 안 막는다 — `corruptGroups()`에 표시가 남고, 그
 * 그룹을 실제로 읽으려는 순간 `AssetCorrupt`가 난다. 그때 그 그룹만 다시 만든다
 */
export function watchIntegrity(onDone?: (got: WatchResult) => void): () => void {
  const store = installedStore()
  // 개발판은 설치 기록이 없다. 확인할 근거가 없으면 안 한다
  if (!store || running) return () => {}
  // 같은 설치본을 이레 안에 끝까지 재서 온전했다 — 다시 훑지 않는다 (`RECORD_KEY`)
  if (recentlyClean(store.stamp)) return () => {}

  const signal = { aborted: false }
  running = signal
  whenIdle(() => {
    if (signal.aborted) { running = null; return }
    const turn = ++started
    void store.verifyAll(undefined, signal)
      .then((got) => {
        // ⚠️ **끊긴 것은 안 싣는다.** 중간에 멈춘 결과는 「여기까지는 온전」일 뿐이다 —
        // 기록도 안 남긴다. 남기면 끝까지 안 잰 것을 「온전」으로 믿게 된다
        if (signal.aborted) return
        writeRecord(store.stamp, got.broken.length)
        const done = { ...got, groups: store.corruptGroups() }
        publish(turn, done)
        onDone?.(done)
      })
      // 못 쟀으면(읽기 오류) 지난 결과가 그대로 선다 — 잡지 않으면 잡히지 않은 거절로 떠돈다
      .catch(() => { /* 위와 같다 */ })
      .finally(() => { if (running === signal) running = null })
  })

  return () => { signal.aborted = true; if (running === signal) running = null }
}

/**
 * 설정 화면의 "전부 확인" 버튼, 그리고 타이틀이 설치 화면을 닫은 뒤의 재검사.
 * 진행률을 준다. 결과는 `integrityFinding`에도 싣는다.
 *
 * 이쪽은 지난 기록과 상관없이 **늘 훑는다** — 사람이 부른 것이고, 고친 뒤의 재검사다.
 * 끝까지 잰 결과로 기록도 새로 쓴다
 */
export async function verifyEverything(
  onProgress?: (done: number, total: number) => void,
): Promise<WatchResult | null> {
  const store = installedStore()
  if (!store) return null
  const turn = ++started
  const got = await store.verifyAll(onProgress)
  writeRecord(store.stamp, got.broken.length)
  const done = { ...got, groups: store.corruptGroups() }
  publish(turn, done)
  return done
}
