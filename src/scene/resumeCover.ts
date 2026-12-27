// 이어하기의 검은 덮개 — 맵이 다 선 뒤 한 번만 밝힌다.
//
// 원작의 이어하기는 필드 태스크 하나다(`FieldTask_LoadSavedGameMap` · `field_map_change.c`). 검은 화면 밑에서 맵을 다 세우고
// 밝히며, 그동안 필드 입력을 안 받는다. 우리는 격자 · 스크립트 자료 · BDSP 지형이 따로 와서 그 사이가 몇 초로 벌어진다.
//
// ⚠️ **덮개를 거는 것만으로는 못 지킨다.** 스크립트 자료가 격자보다 늦게 오면 `MapStreamer`가 `enterMap`을 한 번 더 부르는데, 그 끝의
// `resetFade`가 덮개를 걷었다. 실측: 2.57초에 덮고 2.87초에 걷혀, 도트 인물 → 원작 지형 → BDSP 지형이 차례로 서는 것이 다 보였고,
// 다 선 10.67초의 밝아지기는 0에서 0으로 갔다. 지금은 그 부름이 덮개를 안 건드리고(`enterMap`의 `resumed`), 여기가 끝까지 쥔다
import { fieldScripts } from '../engine/script/field'
import { coverScreen, startFade } from '../engine/script/fade'
import { setCoverProgress } from './coverProgress'
import { beginAsyncPipelines, LAND_CAP_MS, settleAsyncPipelines } from './asyncPipelines'

let generation = 0
let up = false
const upListeners = new Set<() => void>()
function setUp(on: boolean): void {
  if (up === on) return
  up = on
  for (const l of upListeners) l()
}

/** 덮개가 쥐고 있는가. 그동안은 발도 메뉴도 스크립트도 묶인다 (`fieldTaskRunning` · `FieldServices.taskUp`) */
export const resumeCoverUp = (): boolean => up

/** 덮개가 서고 걷힐 때 불린다 (`ui/screens/RestoreScreen`의 `useSyncExternalStore`) */
export function subscribeCoverUp(listener: () => void): () => void {
  upListeners.add(listener)
  return () => { upListeners.delete(listener) }
}

/**
 * 덮개 밑에서 **BDSP 층이 설 때까지** 원작 지형을 접고 그리기도 멈추는 상한(ms).
 *
 * BDSP가 서는 맵의 원작 지형은 곧 숨을 것인데, 까만 화면 밑에서 그것부터 다 구웠다 — 꽃향기마을 이어하기에서 그 몫이 주 스레드 2.5초였고
 * 그동안 BDSP 지역 파일은 풀리지 못하고 기다렸다. 이 시간이 지나도록 하나도 안 붙으면 예전처럼 원작 지형을 세우기 시작한다.
 * 그 뒤에도 덮개는 BDSP가 설 때까지 쥔다(`LAND_CAP_MS`) — 원작 지형은 끝내 안 올 때를 대비한 것이다
 */
const HOLD_MS = 30_000
let holding = false
/** BDSP 층을 기다리는데 아직 하나도 안 붙었는가 (`bdspAwaited`) */
let awaiting: () => boolean = () => false
let holdTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function setHolding(on: boolean): void {
  clearTimeout(holdTimer)
  if (on) holdTimer = setTimeout(() => { if (awaiting()) setHolding(false) }, HOLD_MS)
  if (holding === on) return
  holding = on
  for (const l of listeners) l()
}

/** BDSP가 설 자리면 원작 지형을 접어 두는가 — `useSyncExternalStore`의 스냅숏 자리 */
export const coverHoldsTerrain = (): boolean => holding

export function subscribeCover(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** 덮개 밑에서 그리는 간격(ms) */
const COVER_DRAW_MS = 100
let drawnAt = -Infinity

/**
 * 이번 프레임을 안 그려도 되는가 — 덮개가 다 가린 동안은 `COVER_DRAW_MS`마다 한 장만 그리고, BDSP 층을 아직 하나도 못 붙였으면
 * (`awaiting`) 첫 장 뒤로는 안 그린다.
 *
 * 이어하기가 바쁜 까닭은 거의 다 주 스레드(지역 파일을 풀고 재질마다 셰이더 글을 만드는 일)인데, 안 보이는 그림이 그 시간을 나눠 갔다.
 * 붙은 뒤에는 그려야 한다 — 그려야 새 재질이 구워지기 시작한다
 */
export function skipCoveredDraw(now: number): boolean {
  if (!up) { drawnAt = -Infinity; return false }
  if (now - drawnAt < COVER_DRAW_MS) return true
  if (drawnAt !== -Infinity && holding && awaiting()) return true
  drawnAt = now
  return false
}

/** 진행 막대에 적는 간격(ms) */
const PROGRESS_MS = 200
let progressTimer: ReturnType<typeof setInterval> | undefined

/** 덮고, 지형과 스크립트 값이 다 서면 밝힌다. 안 와도 `settleAsyncPipelines`의 시한에는 밝힌다. `waiting`은 `bdspAwaited`,
 * `progress`는 `landingProgress`다 */
export function holdResumeCover(
  landed: () => boolean, waiting: () => boolean = () => false, progress: (() => { done: number, total: number }) | null = null,
): void {
  awaiting = waiting
  const mine = ++generation
  setUp(true)
  setHolding(true)
  coverScreen()
  clearInterval(progressTimer)
  if (progress !== null) {
    // 굽기 하나를 더 센다 — 다 받았어도 구워지기 전에는 끝까지 안 찬다
    const write = (): void => {
      const { done, total } = progress()
      setCoverProgress({ done: done + (fieldScripts.varsReady ? 1 : 0), total: total + 2 })
    }
    write()
    progressTimer = setInterval(write, PROGRESS_MS)
  }
  beginAsyncPipelines()
  void settleAsyncPipelines(() => fieldScripts.varsReady && landed(), undefined, LAND_CAP_MS).then(() => {
    if (mine !== generation) return
    stopProgress()
    setHolding(false)
    startFade(6, 3, 1, 0)
    setUp(false)
  })
}

/** 맵을 옮기는 검은 덮개가 이만큼 길어지면 이어하기와 같은 글과 막대를 보인다(ms) */
const WARP_SLOW_MS = 4_000
let warpSlow = false
function setWarpSlow(on: boolean): void {
  if (warpSlow === on) return
  warpSlow = on
  for (const l of upListeners) l()
}

/** 맵을 옮기는 덮개가 오래 걸려 글을 보일 때인가 */
export const warpCoverSlow = (): boolean => warpSlow

/**
 * 워프의 검은 덮개 밑에서 새 맵이 다 서기를 기다린다. 부르는 쪽이 덮고, 이것이 끝나면 밝힌다.
 * 짧게 끝나면 예전처럼 검은 화면뿐이고, 길어지면 멈춘 것처럼 보이지 않게 얼마나 섰는지를 보인다
 */
export async function settleWarpCover(landed: () => boolean, progress: () => { done: number, total: number }): Promise<void> {
  let bar: ReturnType<typeof setInterval> | undefined
  const slow = setTimeout(() => {
    const write = (): void => { const { done, total } = progress(); setCoverProgress({ done, total: total + 1 }) }
    write()
    bar = setInterval(write, PROGRESS_MS)
    setWarpSlow(true)
  }, WARP_SLOW_MS)
  try {
    await settleAsyncPipelines(landed, undefined, LAND_CAP_MS)
  } finally {
    clearTimeout(slow)
    if (bar !== undefined) { clearInterval(bar); setCoverProgress(null) }
    setWarpSlow(false)
  }
}

function stopProgress(): void {
  clearInterval(progressTimer)
  progressTimer = undefined
  setCoverProgress(null)
}

/** 맵을 떠난다 — 늦게 오는 밝아지기가 다음 화면을 건드리지 않게 한다 */
export function dropResumeCover(): void {
  generation++
  stopProgress()
  setUp(false)
  setHolding(false)
}
