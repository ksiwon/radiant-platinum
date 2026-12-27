// 장치 소품(샌드백 · 승강판 · 톱니 · 꿀나무)이 다 섰는가 — 덮개가 걷히기 전에 묻는다 (`terrainMark`의 `terrainLanded`)
//
// 이 소품들은 청크와 따로 받아서 땅이 선 뒤에 왔다. 장막 체육관에서 이어하면 화면이 밝아지고 0.35초 뒤에 샌드백과 타이어가 튀어나왔다.
// 못 받은 것은 「섰다」로 센다 — 끝내 안 오는 것 때문에 덮개가 시한까지 남지 않게.
//
// ⚠️ **한없이 기다리지 않는다.** 바쁜 컴퓨터에서 샌드백 하나를 7.7초 기다렸다(땅은 다 섰는데 화면만 까맸다). `PROPS_WAIT_MS`가 지나면
// 덮개를 놓아 주고, 그 뒤에 오는 소품은 튀어나오지 않게 옅게 나타난다 (`propsAreLate` → `FeatureProps`)

/** 소품을 받기 시작하고 덮개가 이만큼만 기다린다(ms). 우리 값이다 */
export const PROPS_WAIT_MS = 3_000

let missing = 0
let total = 0
/** 못 세운 소품이 생긴 때 */
let since = 0
let late = false

/** `FeatureProps`가 프레임마다 적는다. `n`은 아직 못 세운 소품 수, `of`는 세울 소품 수다 */
export function markFeatureProps(n: number, of: number, now = performance.now()): void {
  if (n === 0) late = false
  else if (missing === 0) since = now
  missing = n
  total = of
}

export function featurePropsLanded(now = performance.now()): boolean {
  if (missing === 0) return true
  if (now - since < PROPS_WAIT_MS) return false
  late = true
  return true
}

/** 덮개가 기다리다 놓아 주었는가 — 그 뒤에 온 소품은 옅게 나타난다 */
export const propsAreLate = (): boolean => late

/** 덮개의 진행 막대가 읽는다 (`terrainMark`의 `landingProgress`) */
export const featurePropsCount = (): { done: number, total: number } => ({ done: total - missing, total })
