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
import { beginAsyncPipelines, settleAsyncPipelines } from './asyncPipelines'

let generation = 0
let up = false

/** 덮개가 쥐고 있는가. 그동안은 발도 메뉴도 스크립트도 묶인다 (`fieldTaskRunning` · `FieldServices.taskUp`) */
export const resumeCoverUp = (): boolean => up

/** 덮고, 지형과 스크립트 값이 다 서면 밝힌다. 안 와도 `settleAsyncPipelines`의 시한에는 밝힌다 */
export function holdResumeCover(landed: () => boolean): void {
  const mine = ++generation
  up = true
  coverScreen()
  beginAsyncPipelines()
  void settleAsyncPipelines(() => fieldScripts.varsReady && landed()).then(() => {
    if (mine !== generation) return
    up = false
    startFade(6, 3, 1, 0)
  })
}

/** 맵을 떠난다 — 늦게 오는 밝아지기가 다음 화면을 건드리지 않게 한다 */
export function dropResumeCover(): void {
  generation++
  up = false
}
