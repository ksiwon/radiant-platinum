// 쓰는 탭 — 같은 브라우저 저장소를 탭 둘이 동시에 쓰지 않게 한 탭만 「쓰는 탭」으로 정한다.
//
// ⚠️ **왜 필요한가.** 탭마다 메모리 스토어가 따로라 서로의 쓰기를 모른다. 낡은 탭이 켜져 있으면 그 탭의 자동 저장이
// `report.auto`와 `*.meta`의 `savedAt`을 새로 써서 낡은 판이 「더 최근」이 되고, 이어하기가 다른 탭의 진행을 덮는다
// (`state/report.ts` `writeAutosaveVerified`). 임시 칸(`report.tmp`)도 둘이 같이 쓰면 서로의 되읽기를 깬다.
//
// **모양**: `navigator.locks`의 배타 락 하나(`LOCK_NAME`)를 탭이 뜰 때 한 번 잡고 탭이 살아 있는 동안 쥔다
// (콜백이 끝나지 않는 Promise를 돌려준다). 먼저 뜬 탭이 쓰는 탭이고, 못 잡은 탭은 **읽기 전용**이다 —
// 이어하기·불러오기·내보내기(읽기)는 되고 리포트·자동 저장·백업·지우기·가져오기 덮기(쓰기)는 거절된다.
// 못 잡은 탭은 락을 **대기로 걸어 둔다** — 쥔 탭이 닫히면 브라우저가 락을 풀고 대기 중이던 탭이 이어받는다.
//
// ⚠️ **이어받기 전에 「이 탭의 판이 옛것인가」를 묻는다** (`setStaleProbe` · REPAIR §185). 기다리는 동안 쥔 탭이 진행을
// 저장했으면 이 탭의 메모리 판은 그보다 옛것이다. 그대로 쓰는 탭이 되면 이 탭의 자동 저장이 옛 판을 `savedAt=지금`으로 써서
// 「더 최근」이 되고, 리포트를 쓰면 다른 탭의 리포트를 옛 진행으로 덮는다(`writerLock.test.ts`의 (d′)가 고치기 전 코드에서
// 그 쓰기가 통과하는 것을 쟀다). 그런 탭은 **옛 판(`stale`)** 으로 남아 쓰기를 계속 거절하고, 락은 **놓는다** — 새로
// 여는 탭(이 탭의 새로고침 포함)이 쓰는 탭이 될 수 있어야 한다.
//
// ⚠️ **정상 한 탭 사용이 막히면 안 된다.** 아래 어느 경우든 「쓴다」로 간주한다 (`canWrite`):
//   - `navigator.locks`가 없다(구형 · 시험 환경) — 기능 감지로 아무것도 안 건다
//   - 락 요청이 예외를 던지거나 거절된다 (보안 컨텍스트가 아님 · 샌드박스 iframe 등)
//   - 아직 `startWriterLock`을 안 불렀거나 락 판정이 나기 전이다 (`ifAvailable`은 곧바로 돌려주지만 비동기다)
//
// **HMR · 새로고침**: 브라우저는 문서가 사라지면(새로고침 · 탭 닫기 · 크래시) 그 문서가 쥔 락을 푼다. 새로고침한 새 문서가
// 옛 문서의 락 때문에 못 잡는 일은 없다 — 옛 문서가 사라지는 순간 풀리고, 새 문서의 `ifAvailable`이 그 뒤에 돈다. 혹시
// 풀리기 전에 닿아도 못 잡은 쪽이 대기로 걸려 풀리는 즉시 이어받는다. 문서를 새로 안 띄우는 모듈 단위 HMR은 이 모듈이 다시
// 평가돼도 락을 또 잡으려 하지 않게 상태를 `globalThis`에 둔다(안 그러면 같은 문서의 새 평가가 옛 평가의 락 앞에서 영영 대기).
//
// 이 모듈은 가볍게 둔다 — 타이틀 첫 청크에 얹힌다(`app/App`).

import { frontWords } from '../front/frontLocale'
import { saveKo } from '../front/words/save'

/** 락 이름. 같은 출처의 모든 탭이 같은 이름을 다툰다 */
const LOCK_NAME = 'rp-save-writer'

/**
 * 이어받기 전의 물음을 기다리는 상한. 넘으면 「옛 판이 아니다」로 친다 — 저장소가 대답을 안 한다고 이 탭이 락을 쥔 채
 * 영영 읽기 전용이면 어느 탭도 못 쓴다(정상 사용이 막힌다). 값은 정한 것이다(재지 않았다)
 */
const PROBE_TIMEOUT_MS = 4000

type Role =
  /** 락을 안 쓴다 · 아직 판정 전 · 락 요청이 실패했다 — 쓴다 */
  | 'free'
  /** 락을 쥐고 있다 — 쓴다 */
  | 'writer'
  /** 다른 탭이 쥐고 있다 — 읽기 전용 */
  | 'reader'
  /** 쥔 탭은 닫혔지만 이 탭의 판이 저장소보다 옛것이다 — 읽기 전용이고, 새로고침해야 풀린다 */
  | 'stale'

/** 이 탭이 든 판이 저장소보다 옛것인가. `readerSince`는 이 탭이 읽기 전용이 된 시각(epoch ms)이다 */
type StaleProbe = (readerSince: number) => Promise<boolean>

interface State {
  role: Role
  started: boolean
  listeners: Set<() => void>
  // ⚠️ **아래 둘은 없을 수 있다.** 이 상태는 `globalThis`에 남아 모듈 재평가(HMR)를 건너는데, 이 칸들이 생기기 전의
  // 평가가 만든 상태에는 없다 — 읽는 쪽이 `undefined`를 기본값으로 다룬다
  /** 읽기 전용이 된 시각 */
  readerSince?: number
  /** 저장소 쪽이 건 물음 (`setStaleProbe`) */
  staleProbe?: StaleProbe
}

const KEY = Symbol.for('rp.writerLock')
const g = globalThis as unknown as Record<symbol, State | undefined>
const state: State = g[KEY] ?? (g[KEY] = { role: 'free', started: false, listeners: new Set() })

function setRole(role: Role): void {
  if (state.role === role) return
  state.role = role
  for (const fn of [...state.listeners]) fn()
}

/** 이 탭이 지금 저장소에 써도 되는가. 락이 없거나 판정 전이면 true */
export function canWrite(): boolean {
  return state.role !== 'reader' && state.role !== 'stale'
}

/** 읽기 전용 탭인가 (`canWrite`의 반대 — 안내 띠가 본다). 옛 판 탭도 읽기 전용이다 */
export function isReadOnlyTab(): boolean {
  return !canWrite()
}

/** 옛 판 탭인가 — 쥔 탭이 닫혔는데도 못 쓰는 탭. 안내 띠가 할 일(새로고침)을 다르게 적는다 */
export function isStaleTab(): boolean {
  return state.role === 'stale'
}

/** 지금 쓰기를 거절하는 까닭 문장(저장 실패의 `why`, 앞 화면의 언어) — 역할에 맞는 쪽을 준다. 쓸 수 있는 탭에서 부르면 읽기 전용 문장이다 */
export function refusalWhy(): string {
  const t = frontWords('save', saveKo)
  return state.role === 'stale' ? t.staleTab : t.otherTab
}

/** 저장 실패의 원문이 위 거절 문장인가 — 문장은 앞 화면의 언어로 적히므로 견주는 쪽도 여기서 한다 */
export function isRefusal(why: string): boolean {
  const t = frontWords('save', saveKo)
  return why.includes(t.staleTab) || why.includes(t.otherTab)
}

/**
 * 「이 탭의 판이 옛것인가」를 묻는 자를 건다 — 저장소 쪽(`saveStore`)이 모듈 평가 때 한 번 건다.
 *
 * ⚠️ **이 모듈이 저장소를 직접 안 읽는다.** `state/report`가 이 모듈을 import하므로 거꾸로 import하면 고리가 된다.
 * 안 걸려 있으면(저장소 모듈을 안 받은 화면 · 시험) 묻지 않고 예전처럼 이어받는다
 */
export function setStaleProbe(probe: StaleProbe): void {
  state.staleProbe = probe
}

/**
 * 이어받아도 되는가를 묻는다 — 옛 판이면 true.
 *
 * ⚠️ **모르면 「아니다」다.** 물음이 던지거나 `PROBE_TIMEOUT_MS` 안에 대답이 없으면 이어받는다 — 정상 한 탭 사용을
 * 막지 않는 것이 먼저다(머리말의 세 조건과 같은 쪽으로 기운다)
 */
async function wentStale(): Promise<boolean> {
  const probe = state.staleProbe
  if (probe === undefined) return false
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      probe(state.readerSince ?? 0),
      new Promise<boolean>((resolve) => { timer = setTimeout(() => { resolve(false) }, PROBE_TIMEOUT_MS) }),
    ])
  } catch {
    return false
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** 역할이 바뀔 때 부른다. 끄는 함수를 돌려준다 (`useSyncExternalStore` 모양) */
export function subscribeWriter(fn: () => void): () => void {
  state.listeners.add(fn)
  return () => { state.listeners.delete(fn) }
}

/**
 * 방금 닫은 탭이 락을 놓기를 기다리는 시간. 창을 닫자마자 새로 연 탭은 앞 문서가 사라지기 전에 뜰 수 있다 —
 * 여덟 번 가운데 세 번이 그랬고, 락은 늦어도 1초 안에 넘어왔다
 */
export const WRITER_SETTLE_MS = 2000

/**
 * 이 탭이 쓸 수 있게 되기를 기다린다. 쓸 수 있으면 true, 끝내 못 쓰면 false다.
 *
 * ⚠️ **락을 새로 청하지도 빼앗지도 않는다.** 못 잡은 탭은 이미 차례를 걸어 두었으므로(`startWriterLock`) 그 차례가
 * 오는지만 본다. 다른 탭이 정말로 열려 있으면 차례가 안 오고, 쓰는 탭은 그대로 하나다
 */
export function whenWritable(ms = WRITER_SETTLE_MS): Promise<boolean> {
  if (state.role !== 'reader') return Promise.resolve(canWrite())
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer)
      off()
      resolve(canWrite())
    }
    const timer = setTimeout(finish, ms)
    const off = subscribeWriter(finish)
  })
}

/** 락이 쥐어진 동안 끝나지 않는 Promise — 탭이 닫혀야 풀린다 */
function holdForever(): Promise<void> {
  return new Promise<void>(() => { /* 영영 끝나지 않는다 */ })
}

/**
 * 쓰는 탭 다툼에 든다. 앱이 뜰 때 한 번 부른다 (`main.tsx`) — 두 번째부터는 아무 일도 안 한다.
 * 락이 없는 환경에서는 아무것도 안 하고 계속 「쓴다」다.
 */
export function startWriterLock(): void {
  if (state.started) return
  const locks = typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManager }).locks
  if (locks === undefined || typeof locks.request !== 'function') return
  state.started = true
  try {
    locks
      .request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, (lock) => {
        if (lock !== null) {
          setRole('writer')
          return holdForever()
        }
        // 못 잡았다 — 읽기 전용으로 두고, 쥔 탭이 닫히면 이어받도록 대기로 건다
        state.readerSince = Date.now()
        setRole('reader')
        try {
          locks
            .request(LOCK_NAME, { mode: 'exclusive' }, async () => {
              // ⚠️ **묻는 동안은 아직 읽기 전용이다** — 역할을 먼저 바꾸면 대답이 오기 전의 자동 저장이 통과한다.
              // 옛 판이면 콜백을 **끝낸다**: 브라우저가 락을 풀어, 새로 여는 탭이 쓰는 탭이 된다
              if (await wentStale()) {
                setRole('stale')
                return
              }
              setRole('writer')
              await holdForever()
            })
            .catch(() => { setRole('free') })
        } catch { setRole('free') }
        return undefined
      })
      .catch(() => { setRole('free') })
  } catch {
    setRole('free')
  }
}
