// 뇌우의 번개와 천둥 (`overlay005/ov5_021D5EB8.c`의 `ov5_021DA748` — 날씨 태스크 17번)
//
// 원작은 온 화면에 흰 판을 얹고 그 진하기(`v1[7] / 100`, 31이 가득)를 틱마다 옮긴다.
//
//   ① 두 틱에 걸쳐 밝아진다 — 틱마다 200~679를 더한다
//   ② 틱마다 36(셋 중 둘) 또는 200(셋 중 하나)씩 어두워진다
//   ③ 다음 번개까지 쉰다 — 천천히 꺼진 것은 (세기 ÷ 2) + 0~119틱, 빨리 꺼진 것은 0~14틱
//
// 천둥은 **밝아지기 시작하는 그 틱**에 난다. 빨리 꺼지는 쪽이 `T_KAMI`, 천천히 꺼지는 쪽이 `T_KAMI2`다. 빨리 꺼지는 번개 뒤에는 거의 곧바로
// 하나가 더 와서 번쩍번쩍 두 번 친다. 예전에는 사인 둘을 곱한 값으로 불빛만 흔들었고 소리가 없었다.

/** 필드는 1초에 30틱이다 */
export const THUNDER_TICK = 1 / 30
const FAST = 200
const SLOW = 36
/** 가장 셀 때의 진하기 — (200 + 479) × 2 */
export const THUNDER_PEAK = 1358

export interface Thunder {
  stage: 'wait' | 'rise' | 'fall'
  /** 남은 쉬는 틱 */
  wait: number
  /** 밝아진 틱 수 */
  rose: number
  step: number
  fade: number
  /** 지금 진하기 0~`THUNDER_PEAK` */
  level: number
}

export const newThunder = (): Thunder => ({ stage: 'wait', wait: 0, rose: 0, step: 0, fade: 0, level: 0 })

/**
 * 한 틱. 천둥이 나야 하는 틱이면 어느 소리인지 돌려준다.
 *
 * @param roll 0 이상 n 미만의 정수 (`MTRNG_Next() % n`)
 */
export function tickThunder(t: Thunder, roll: (n: number) => number): 'near' | 'far' | null {
  if (t.wait > 0) { t.wait--; return null }
  if (t.stage === 'wait') {
    t.stage = 'rise'
    t.rose = 0
    t.level = 0
    t.step = 200 + roll(480)
    t.fade = roll(3) !== 0 ? SLOW : FAST
    return t.fade === FAST ? 'near' : 'far'
  }
  if (t.stage === 'rise') {
    t.level += t.step
    if (++t.rose >= 2) t.stage = 'fall'
    return null
  }
  t.level -= t.fade
  if (t.level <= 0) {
    t.level = 0
    t.stage = 'wait'
    t.wait = t.fade === FAST ? roll(15) : Math.floor(t.step / 2) + roll(120)
  }
  return null
}
