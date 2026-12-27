// 이어하기 덮개의 진행 — 쓰는 쪽은 `scene/resumeCover`, 읽는 쪽은 `WorldCover`다
//
// ⚠️ **아무것도 안 부른다.** `WorldCover`가 타이틀의 첫 묶음에 들어서, 여기가 스토어나 three를 부르면 그것이 딸려 온다 (`app/initialChunk.test`)
interface CoverProgress { done: number, total: number }

let now: CoverProgress | null = null
const listeners = new Set<() => void>()

/** `null`이면 아직 셀 것이 없다. 전부의 수가 늘 수는 있어도 찬 몫이 뒤로 가지는 않는다 (`share`) */
export function setCoverProgress(next: CoverProgress | null): void {
  if (now?.done === next?.done && now?.total === next?.total) return
  now = next
  for (const l of listeners) l()
}

export const coverProgress = (): CoverProgress | null => now

export function subscribeCoverProgress(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 이만큼 넘게 덮고 있으면 진행을 보인다(ms) */
export const SLOW_MS = 4_000
/** 덮개가 갈아 끼워지는 틈. 이보다 짧게 비었으면 같은 덮개로 본다 */
const SWAP_MS = 500

let since = 0
let leftAt = -Infinity

/** 덮개가 붙었다. 덮은 지 얼마나 됐는지 돌려준다 — 타이틀 · 조각 받기 · 복원이 갈아 끼우며 이어 그려도 처음부터 잰다 */
export function coverEntered(at: number): number {
  if (at - leftAt > SWAP_MS) since = at
  return at - since
}

export function coverLeft(at: number): void { leftAt = at }
