// 육성가 자리의 **모양**과 빈 것 하나 — 규칙은 `breeding.ts`에 있다.
//
// ⚠️ **이 둘만 따로 사는 이유는 첫 화면이다** (REPAIR §197 · DEPLOY.md §2 「첫 화면
// 예산」). 세이브 스토어가 새 게임의 빈 자리 하나(`newDaycare`)를 읽으려고
// `breeding.ts`를 정적으로 잡고 있었고, 그러면 궁합표 · 유전 · 알 만들기 · 부화가
// 통째로 타이틀 그래프에 들어온다 — 타이틀은 그중 한 줄도 안 부른다.
// `CONTRACT_VERSION` · `POCKET_COUNT`를 zod 옆에서 떼어 낸 것과 같은 자리다.
//
// 여기에는 **값을 만드는 것만** 둔다. 규칙이 하나라도 들어오면 다시 딸려 온다 —
// `app/initialChunk.test.ts`가 `breeding.ts`가 첫 화면 그래프에 없는지 잰다.
import type { PokemonInstance } from './instance'

/** 육성가에 맡긴 한 마리. 개체 그대로에 맡긴 뒤의 걸음이 붙는다 */
interface DaycareMon {
  mon: PokemonInstance
  /** 맡긴 뒤 걸은 수. 경험치와 요금이 이걸 본다 */
  steps: number
  /** 맡길 때의 레벨. 몇 레벨 올랐는지를 이걸로 센다 */
  levelIn: number
}

export interface DaycareState {
  /** 두 자리. 앞에서부터 채운다 */
  slots: (DaycareMon | null)[]
  /** 알이 생겼으면 그 개체의 PID. 0이면 아직 없다 (`offspringPersonality`) */
  eggPid: number
  /** 알 주기 계수기 (`Daycare_GetStepCounter`). 255마다 부화 걸음이 깎인다 */
  cycle: number
}

export function newDaycare(): DaycareState {
  return { slots: [null, null], eggPid: 0, cycle: 0 }
}
