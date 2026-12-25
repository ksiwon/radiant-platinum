// 카트리지의 난수 (`src/math_util.c`의 `LCRNG_*`)
//
// ⚠️ **게임이 도는 난수가 아니다.** 우리 게임은 원작의 난수열을 맞추지 않는다. 여기는 **씨앗이 자료에서 나오는
// 자리**만 쓴다 — 씨앗이 정해져 있으면 원작에서도 늘 같은 값이 나오므로, 같은 식을 돌려야 같은 개체가 선다
// (트레이너의 포켓몬 · `battle/meta/trainerParty`).

/** `include/math_util.h`의 `LCRNG_MULTIPLIER` · `LCRNG_INCREMENT` */
const MULTIPLIER = 1103515245
const INCREMENT = 24691

interface Lcrng {
  /** `LCRNG_Next` — 상태를 한 번 굴리고 **위 16비트**를 준다 */
  next(): number
}

/** `LCRNG_SetSeed` */
export function lcrng(seed: number): Lcrng {
  let state = seed >>> 0
  return {
    next() {
      // 32비트 곱의 아래 절반이 필요하다. 그냥 곱하면 2⁵³을 넘어 끝자리가 뭉개진다
      state = (Math.imul(state, MULTIPLIER) + INCREMENT) >>> 0
      return state >>> 16
    },
  }
}
