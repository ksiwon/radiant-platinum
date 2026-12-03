// 배틀팩토리 기록의 **모양**과 빈 것 하나 — 규칙은 `records.ts`에 있다.
//
// ⚠️ **이것만 따로 사는 이유는 첫 화면이다** (REPAIR §197 · DEPLOY.md §2 「첫 화면
// 예산」). 세이브 스토어가 새 게임의 빈 기록(`newFactoryRecords`)을 읽으려고
// `records.ts`를 정적으로 잡고 있었고, 그것이 `factory.ts` · `factoryTables.ts`
// (세트 뽑기 · 라운드 표 · 트레이너 표)를 통째로 타이틀 그래프에 끌어왔다 —
// 타이틀은 그중 한 줄도 안 부른다. `pokemon/daycareState.ts`와 같은 자리다.
//
// 여기서 `factory`는 **타입으로만** 잡는다(`import type`은 컴파일에서 지워진다).
// 값으로 잡는 순간 다시 딸려 온다 — `app/initialChunk.test.ts`가 잰다.
import type { PokemonInstance } from '../pokemon/instance'
import type { ChallengeType, DrawnSet } from './factory'

export interface FactoryRecord {
  /** 지금 이어 가는 연승 */
  readonly streak: number
  /** 그 연승 동안 바꾼 횟수 */
  readonly trades: number
  /** 여태 최고 연승 */
  readonly best: number
  /** 그 최고를 냈을 때의 교환 횟수 */
  readonly bestTrades: number
  /** 라운드를 마치고 나온 상태인가 */
  readonly active: boolean
}

/**
 * 「쉰다」로 끈 도전 (`BattleFactorySave` · `ov104_02234148(…, 2)`).
 *
 * 원작이 적는 것은 트레이너 열넷 · 판 번호 · 내 셋 · **방금 이긴** 셋이다 — 다음 상대는
 * 다시 켠 뒤 「계속한다」에서 뽑는다. 개체는 PID까지 통째로 둔다(원작도 PID와 개체값을 적는다).
 * 연승과 교환 수는 기록 줄(`streak` · `trades`)에 같이 적힌다
 */
export interface FactorySuspended {
  readonly challenge: ChallengeType
  readonly openLevel: boolean
  /** 다음에 치를 판 번호 1~6 */
  readonly battle: number
  readonly trainers: readonly number[]
  readonly party: readonly PokemonInstance[]
  readonly partySets: readonly DrawnSet[]
  readonly defeated: readonly PokemonInstance[]
  readonly defeatedSets: readonly DrawnSet[]
}

export interface FactoryRecords {
  readonly records: readonly FactoryRecord[]
  /** 「쉰다」로 끈 도전. 없으면 null */
  readonly suspended: FactorySuspended | null
}

/** 넉 줄 — 레벨50·오픈레벨 × 싱글·더블. 멀티 넷은 §9라 안 둔다 */
export const FACTORY_SLOTS = 4

export const EMPTY_RECORD: FactoryRecord = { streak: 0, trades: 0, best: 0, bestTrades: 0, active: false }

export function newFactoryRecords(): FactoryRecords {
  return { records: Array.from({ length: FACTORY_SLOTS }, () => EMPTY_RECORD), suspended: null }
}
