// 세이브 버전 이전 (PLAN §9.3 · IMPORT.md §11-5)
//
// 지금까지는 `data.version !== SAVE_VERSION`이면 **없는 리포트로 쳤다.** 화면에는
// "리포트가 없다"로만 보이므로, 앱을 한 번 올린 것뿐인데 진행이 사라진 것처럼
// 느껴진다. 그 조용한 실패를 셋으로 가른다:
//
//   · 옮길 수 있다      → 한 단계씩 올린다
//   · 이 판보다 최신이다 → 손대지 않고 "더 새 판에서 쓰라"고 말한다
//   · 못 옮긴다         → 손대지 않고 **원본 파일을 돌려준다**
//
// ⚠️ **없는 과거를 지어내지 않는다.** 1~6으로 저장된 리포트는 세상에 없다 —
// 판이 7에서 처음 올랐고, 그래서 표가 7에서 시작한다.
import { newDaycare } from '../../engine/pokemon/daycareState'
import { dayNumber, minuteNumber, newDaily } from '../../engine/world/daily'
import { newRecentRoutes, newRoamers } from '../../engine/world/roamer'
import { newJournal } from '../../engine/world/journal'
import { newPoketch } from '../../engine/world/poketch'
import { newDistortionState } from '../../engine/world/distortion'
import { newHallOfFame } from '../../engine/world/hallOfFame'
import { newHoneyTrees } from '../../engine/world/honeyTree'
import { newRadarRecords, RADAR_BATTERY_STEPS } from '../../engine/world/pokeRadar'
import { newBerryPatches } from '../../engine/world/berryPatches'
import { newSafari, TRAM_START } from '../../engine/world/safari'
import { newFashionCase } from '../../engine/world/fashionCase'
import { newFactoryRecords } from '../../engine/frontier/recordsState'
import { newGameRecords } from '../../engine/world/gameRecords'
import { newMailbox } from '../../engine/world/mail'
import { newEasyChatUnlocks } from '../../engine/world/easyChat'
import { VAR_BATTLE_FACTORY_PRINT_STATE, VARS_START } from '../../engine/script/vars'
import { safeParseSave } from './schema'
import type { SaveData } from '../saveStore'

/** n에서 n+1로만 옮긴다. 두 칸을 한 번에 건너뛰는 함수는 두지 않는다 */
export type Migration = (data: Record<string, unknown>) => Record<string, unknown>

/**
 * 개체마다 새 칸을 박는다.
 *
 * ⚠️ **개체가 사는 곳이 셋이다** — 파티 6, 박스 540, 육성가 2. 한 군데를
 * 빠뜨리면 그 자리에서 꺼낼 때 스키마가 걸리는데, 그때는 이유가 안 보인다
 */
function stampMons(
  data: Record<string, unknown>, add: Record<string, unknown>,
): Record<string, unknown> {
  const stamp = (mon: unknown): unknown =>
    mon === null || typeof mon !== 'object' ? mon : { ...mon, ...add }
  const daycare = data.daycare as { slots?: unknown } | undefined
  return {
    party: Array.isArray(data.party) ? data.party.map(stamp) : data.party,
    boxes: Array.isArray(data.boxes)
      ? data.boxes.map((box) => (Array.isArray(box) ? box.map(stamp) : box))
      : data.boxes,
    daycare: Array.isArray(daycare?.slots)
      ? {
        ...daycare,
        slots: daycare.slots.map((slot) => (
          slot === null || typeof slot !== 'object' ? slot
            : { ...slot, mon: stamp((slot as { mon?: unknown }).mon) }
        )),
      }
      : data.daycare,
  }
}

export const MIGRATIONS: Readonly<Record<number, Migration>> = {
  /**
   * 7 → 8. 걸음 계수기와 탈출 자리가 생겼다 (PARITY §1.1 · §4.1).
   *
   * 옛 리포트에는 그 칸이 없다. **0과 null로 시작하는 것이 맞다** — 원작도 새
   * 게임을 열 때 걸음이 둘 다 0이고, 굴에 한 번도 안 들어갔으면 탈출 자리가 없다
   */
  7: (data) => ({ ...data, version: 8, steps: { poison: 0, repel: 0 }, exit: null }),

  /**
   * 8 → 9. 날마다 바뀌는 것의 씨앗이 생겼다 (PARITY §6.11).
   *
   * ⚠️ **여기서 진짜 난수를 뽑는다.** 0으로 두면 `ARNG_Next(0) = 1`이라
   * 옛 리포트를 이어 온 사람이 전부 **같은 빈티나 칸·같은 무리**를 갖는다.
   * 원작도 새 게임에서 `MTRNG_Next()`로 뽑으므로, 처음 뽑는 그 자리가 여기다.
   *
   * 날짜는 오늘로 잡는다. 옛 리포트에는 "마지막으로 논 날"이 없어서
   * 며칠이 지났는지 알 방법이 없다 — 0으로 두면 에폭부터 오늘까지 이만 번을
   * 굴리게 된다
   */
  8: (data) => ({
    ...data,
    version: 9,
    daily: newDaily(Math.floor(Math.random() * 0x100000000), dayNumber(new Date())),
  }),

  /**
   * 9 → 10. 알과 육성가가 생겼다 (PARITY §3.2·§3.3).
   *
   * 개체마다 `isEgg` 칸이 늘었다 — 옛 리포트의 마리는 **전부 알이 아니다**.
   * 파티만이 아니라 **박스 540칸까지** 손봐야 한다. 파티만 고치면 박스에서
   * 꺼내는 순간 스키마가 걸리는데, 그때는 이유가 안 보인다
   */
  9: (data) => {
    const hatched = (mon: unknown): unknown =>
      mon === null || typeof mon !== 'object' ? mon : { ...mon, isEgg: false }
    const party = Array.isArray(data.party) ? data.party.map(hatched) : data.party
    const boxes = Array.isArray(data.boxes)
      ? data.boxes.map((box) => (Array.isArray(box) ? box.map(hatched) : box))
      : data.boxes
    return { ...data, version: 10, party, boxes, daycare: newDaycare() }
  },

  /**
   * 10 → 11. 검은·하얀 피리가 실제로 먹는다 (PARITY §1.22).
   *
   * 맵을 옮기면 어차피 풀리는 값이라 **안 분 것으로** 시작한다
   */
  10: (data) => ({ ...data, version: 11, flute: 0 }),

  /**
   * 11 → 12. 개체에 **어디서 왔는가**가 새겨진다 (PARITY §3.8 · §5 요약 화면).
   *
   * ⚠️ **없는 과거를 지어내지 않는다.** 옛 리포트의 마리가 어느 풀숲에서
   * 몇 레벨에 잡혔는지는 세상에 남아 있지 않다. 자리를 0으로 두면 원작이
   * 이름을 못 찾을 때 쓰는 "수수께끼의 장소"로 떨어지고
   * (`StringTemplate_SetMetLocationName`), 날짜는 null이라 그 줄을 안 찍는다 —
   * 오늘 날짜를 넣으면 전부 오늘 잡은 것으로 보인다.
   *
   * 원래 트레이너 이름만은 안다. 통신이 없어서 **모두 주인공의 것**이다
   */
  11: (data) => {
    const who = data.trainer as { name?: unknown; gender?: unknown } | undefined
    const name = typeof who?.name === 'string' ? who.name : ''
    const gender = who?.gender === 'boy' ? 'male' : 'female'
    const blank = { location: 0, date: null }
    const origin = { otName: name, otGender: gender, met: blank, metLevel: 0, egg: blank, fateful: false }
    // ⚠️ **육성가 마리까지 새긴다** (`stampMons`). 판 10에서 생긴 육성가에 맡겨 둔 마리를
    // 빠뜨리면 마지막 스키마가 `daycare.slots.0.mon.origin`에서 걸려 **리포트 전체**를 못 읽는다
    return { ...data, version: 12, ...stampMons(data, { origin }) }
  },

  /**
   * 12 → 13. 개체에 폼 칸이 생겼다 (PARITY §3.4).
   *
   * ⚠️ **전부 0으로 둔다.** 옛 리포트의 조개무지가 어느 바다에서 왔는지는 아무
   * 데도 안 적혀 있다 — 잡은 자리로 되짚으면 그럴듯하지만 그건 지어내는 것이고,
   * 서쪽 바다(0)가 원작에서 자료가 없을 때의 대답이다
   */
  12: (data) => ({ ...data, version: 13, ...stampMons(data, { form: 0 }) }),

  /**
   * 13 → 14. 도감에 「쓰러뜨려 봤다」 칸이 생겼다 (PARITY §2.22).
   *
   * ⚠️ **잡은 것을 베낀다.** 0으로 두면 예전 리포트를 이어 온 사람은 다 모은
   * 도감을 들고도 상성 표시가 하나도 안 뜬다. 잡은 종은 반드시 상대해 본 종이므로
   * 그만큼은 사실이고, 놓아준 종만 다시 만날 때까지 안 뜬다
   */
  13: (data) => {
    const dex = data.pokedex
    if (dex === null || typeof dex !== 'object') return { ...data, version: 14 }
    const caught = (dex as { caught?: unknown }).caught
    return {
      ...data,
      version: 14,
      pokedex: {
        ...dex,
        battled: caught instanceof Uint8Array ? caught.slice() : caught,
      },
    }
  },

  /**
   * 14 → 15. 배회 포켓몬 여섯 자리가 생겼다 (PARITY §6.3).
   *
   * 빈 자리로 시작한다. 여는 것은 이야기이고(`ActivateRoamingPokemon`), 옛
   * 리포트가 그 자리를 이미 지나왔다면 다시 안 열린다 — **없는 배회를 지어내
   * 풀어놓지 않는다.** 잃는 것은 이미 지나간 사람의 엠라이트 하나고, 지어내면
   * 잡은 적 없는 크레세리아가 도감에 뜨는 쪽이 된다
   */
  14: (data) => ({
    ...data,
    version: 15,
    roamers: newRoamers(),
    recentRoutes: newRecentRoutes(),
  }),

  /**
   * 모험노트 (PARITY §7.4).
   *
   * ⚠️ **지난 날을 지어내지 않는다.** 빈 노트 열 쪽으로 시작한다 — 이미
   * 신오를 한 바퀴 돈 리포트라도 노트에는 오늘부터 적힌다. 어제 무엇을 했는지는
   * 세이브 어디에도 안 남아 있어서, 채우려면 만들어내는 수밖에 없다
   */
  15: (data) => ({ ...data, version: 16, journal: newJournal() }),

  /**
   * 포켓치 (PARITY §7.3).
   *
   * ⚠️ **앱을 지어내지 않는다.** 디지털시계 하나만 든 새 포켓치로 시작한다 —
   * 옛 리포트가 축복시티를 지나왔더라도 받은 앱이 어디에도 안 적혀 있다.
   * 다시 받으러 갈 수 있는 것들이라 잃는 것은 걸음 하나다
   */
  16: (data) => ({ ...data, version: 17, poketch: newPoketch() }),

  /**
   * 깨어진 세계 (PARITY §6.10).
   *
   * ⚠️ **valid를 거짓으로 둔다.** 이 칸이 서 있으면 「이미 들어와 본 적이 있고
   * 서 있던 판·카메라 각이 이것」이라는 뜻인데, 옛 리포트에는 그 자리가 없다.
   * 거짓이면 들어서는 순간 발밑을 보고 다시 잡는다 — 원작이 처음 들어올 때
   * 하는 것과 같다
   */
  17: (data) => ({ ...data, version: 18, distortion: newDistortionState() }),

  /**
   * 명예의 전당 (PARITY §7.11).
   *
   * ⚠️ **한 줄도 지어내지 않는다.** 이미 챔피언을 이긴 리포트라도 그때의 파티가
   * 어땠는지는 아무 데도 안 남아 있다 — 빈 기록으로 시작하고, 다음에 다시
   * 이기면 그때부터 쌓인다. 원작도 기록이 깨지면 `HallOfFame_Init`으로 비운다
   */
  18: (data) => ({
    ...data,
    version: 19,
    hallOfFame: newHallOfFame(),
    // ⚠️ **전당에 든 날도 지어내지 않는다.** 언제 이겼는지가 아무 데도 안 남아
    // 있으므로 비워 두고, 트레이너 카드는 그 줄을 안 그린다
    trainer: { ...(data.trainer as object), firstClearedAt: null },
  }),

  /**
   * 코인·석판 이름·모습 (PARITY §5 · §6.9).
   *
   * 셋 다 빈 값으로 시작한다. 코인은 게임코너에서 벌던 것을 아무 데도 안 적어
   * 뒀으니 0이고, 석판은 안 새긴 것이며, 모습은 아직 안 고른 0번이다
   */
  19: (data) => ({
    ...data,
    version: 20,
    trainer: { ...(data.trainer as object), tabletName: '', appearance: 0 },
    coins: 0,
  }),

  /**
   * 20 → 21. 개체에 포켓루스 한 바이트가 생겼다 (PARITY §3.9).
   *
   * ⚠️ **전부 0이다 — 「걸린 적 없다」.** 0이 아닌 값을 넣으면 옛 리포트의
   * 마리가 전부 노력치를 두 배로 먹는다. 걸리는 자리는 배틀이 끝나는 순간뿐이고
   * (`Pokemon_ApplyPokerus`), 65536분의 3이라 그 희소함이 이 규칙의 전부다
   */
  20: (data) => ({ ...data, version: 21, ...stampMons(data, { pokerus: 0 }) }),

  /**
   * 21 → 22. 꿀 나무 21그루가 생겼다 (PARITY §6.6).
   *
   * ⚠️ **스물한 그루가 다 맨 나무다.** 예전 리포트가 어느 나무에 언제 꿀을
   * 발랐는지는 아무 데도 안 남아 있다 — 남은 분을 지어내면 여섯 시간 뒤에
   * 없던 포켓몬이 붙는다. 마지막으로 바른 그루도 −1(아직 없다)이다
   */
  21: (data) => ({
    ...data,
    version: 22,
    honeyTrees: newHoneyTrees(),
    // 꿀 나무 타이머의 기준이 되는 「마지막으로 본 분」. **지금으로 세운다** —
    // 0으로 두면 다음에 켤 때 수백만 분이 지난 것으로 읽힌다
    daily: { ...(data.daily as object), minute: minuteNumber(new Date()) },
  }),

  /**
   * 22 → 23. 포켓몬레이더가 생겼다 (PARITY §6.5).
   *
   * ⚠️ **배터리를 다 채워 준다.** 0으로 두면 예전 리포트가 오십 걸음을 다시
   * 걸어야 처음 켤 수 있다 — 그 걸음은 이미 걸은 것이다. 기록 셋은 빈 칸이다
   */
  22: (data) => ({
    ...data,
    version: 23,
    radar: { charge: RADAR_BATTERY_STEPS, records: newRadarRecords() },
  }),

  /**
   * 23 → 24. 본 안농 글자를 적기 시작했다 (PARITY §6.8).
   *
   * ⚠️ **빈 목록으로 시작한다.** 예전 리포트가 어느 글자를 봤는지는 아무 데도
   * 안 남아 있다 — 도감의 「본 수」로 짐작하면 스물여섯을 다 본 것으로 꾸며져
   * 비밀방이 공짜로 열린다
   */
  23: (data) => ({
    ...data,
    version: 24,
    pokedex: { ...(data.pokedex as object), unownForms: [] },
  }),

  /**
   * 나무열매 밭 128칸 (PARITY §4.6).
   *
   * ⚠️ **새 리포트와 똑같이 심어 준다.** 옛 리포트에는 밭이 없었으니 「이미 딴
   * 자리」와 구별할 길이 없고, 빈 밭으로 두면 심을 열매를 아직 못 구한 사람이
   * 밭 118곳을 영영 못 쓴다. 원작이 게임을 시작할 때 붓는 그 표를 그대로 붓는다.
   *
   * ⚠️ **`isGrowing`은 서지 않는다** — 눈으로 본 적이 있는지는 아무 데도 안
   * 남아 있다. 그 도로에 다시 가면 그때부터 자란다
   */
  24: (data) => ({ ...data, version: 25, berryPatches: newBerryPatches() }),

  /**
   * 대습초원 사파리 (PARITY §7.7).
   *
   * ⚠️ **놀이 밖에서 시작한다.** 옛 리포트가 사파리 안에 있었을 리가 없다 —
   * 그 놀이가 아예 없었으므로 깃발도 볼도 0이 맞는다. 열차는 원작이 처음
   * 세우는 자리(5·6구역)에 둔다
   */
  25: (data) => ({
    ...data,
    version: 26,
    safari: { ...newSafari(), caught: 0, tram: TRAM_START },
  }),

  // 장식 케이스 (PARITY §7.16). 빈 케이스로 시작한다 — 옛 리포트에는 주워 온
  // 장식이 애초에 없었으므로 되살릴 것이 없다
  26: (data) => ({
    ...data,
    version: 27,
    fashionCase: newFashionCase(),
  }),

  // 배틀포인트 (PARITY §12.3). 0으로 시작한다 — 벌 길이 아직 없으므로
  // 옛 리포트에도 있을 수가 없다
  27: (data) => ({
    ...data,
    version: 28,
    battlePoints: 0,
  }),

  // 배틀팩토리 기록 (PARITY §9.3). 넉 줄이 다 0이고 표식이 꺼져 있다 —
  // 옛 리포트에는 시설 자체가 없었으므로 이어 갈 연승도 없다
  28: (data) => ({
    ...data,
    version: 29,
    factory: newFactoryRecords(),
  }),

  // Y로 바로 쓰는 도구 (PARITY §4.4). 옛 리포트에는 등록할 길이 없었으므로 0이다
  29: (data) => ({
    ...data,
    version: 30,
    registeredItem: 0,
  }),

  // 게임 기록 148칸 (PARITY §7.5). 옛 리포트에는 센 적이 없으므로 전부 0이다 —
  // ⚠️ **지어내지 않는다.** 걸음 수도 잡은 수도 되짚을 근거가 리포트에 없다
  30: (data) => ({
    ...data,
    version: 31,
    records: newGameRecords(),
  }),

  // 시원의 배포 두 칸 (SIWON.md). 옛 리포트에는 시원이 없었으므로 0과 거짓이다 —
  // 이미 잡은 것이 있어도 시원이 준 것은 아니다
  31: (data) => ({
    ...data,
    version: 32,
    siwonGiven: 0,
    siwonMet: false,
  }),

  // 우편과 낱말 고르기 (PARITY §4.8). 옛 리포트에는 편지가 있을 수 없으므로
  // 우편함이 비고 개체의 `mail`도 전부 `null`이다 — 편지지를 지닌 마리가
  // 있었더라도 그건 도구일 뿐 글이 아니다
  32: (data) => ({
    ...data,
    ...stampMons(data, { mail: null }),
    version: 33,
    mailbox: newMailbox(),
    easyChatUnlocks: newEasyChatUnlocks(),
  }),

  // 시원의 차례 맨 앞에 화강돌이 들어갔다 (SIWON.md §5) — `siwonGiven`이
  // 세는 자리가 한 칸씩 밀린다. 0이면 아직 아무것도 안 받은 것이라 그대로 두고,
  // 1 이상이면 비밀의 열쇠부터 받았다는 뜻이라 한 칸 민다.
  //
  // ⚠️ **이미 하나라도 받은 옛 리포트는 화강돌을 못 받는다.** 아직 배포 전이라
  // 실제 리포트가 없어서 넘어가는 것이고, 만들 수 있는 다른 길이 없다 — 0으로
  // 되돌리면 이미 받은 것을 한 번 더 주게 된다
  33: (data) => ({
    ...data,
    version: 34,
    siwonGiven: typeof data.siwonGiven === 'number' && data.siwonGiven >= 1
      ? data.siwonGiven + 1
      : 0,
  }),

  /**
   * 34 → 35. 선 높이와 시각 못 박기가 생겼다.
   *
   * 둘 다 **null로 시작하는 것이 맞다**. 높이가 null이면 여태처럼 격자에
   * 묻고(깨어진 세계에서 저장한 옛 리포트는 그래서 그대로다 — 나아지지도
   * 나빠지지도 않는다), 시각이 null이면 실제 시계를 본다. 사람이 실제로 논
   * 리포트는 둘 다 null인 것이 정상이고, 채워지는 것은 확인용 세이브뿐이다
   */
  34: (data) => ({
    ...data,
    version: 35,
    position: { ...(data.position as Record<string, unknown>), y: null },
    hourPin: null,
  }),

  // 맵 장치 상태 (REPAIR §78). 옛 리포트에는 적은 적이 없으므로 null이다 — 체육관
  // 안에서 쓴 옛 리포트는 예전처럼 처음 자리로 선다
  35: (data) => ({
    ...data,
    version: 36,
    mapFeatures: null,
  }),

  // 무엇으로 다니고 있었나 (REPAIR §87). 옛 리포트는 적은 적이 없으므로 걷기다 — 물 위에서
  // 쓴 옛 리포트는 예전처럼 파도타기가 풀린 채 열린다
  36: (data) => ({
    ...data,
    version: 37,
    position: { ...(data.position as Record<string, unknown>), avatar: 0 },
  }),

  // 페라페가 배운 말 (PARITY §1.8 · 수다). 옛 리포트에는 녹음할 길이 없었으므로 null이다 —
  // 페라페는 제 울음소리로 운다
  37: (data) => ({
    ...data,
    version: 38,
    chatotCry: null,
  }),

  // 배틀팩토리 인쇄를 원작 자리로 (PARITY §9.3). 원작은 기록이 아니라 변수
  // `VAR_BATTLE_FACTORY_PRINT_STATE`(저장 칸 80)에 둔다 — 은 1 → 2 · 금 2 → 4.
  // 「쉰다」로 접은 도전은 옛 리포트에 있을 수 없다
  38: (data) => {
    const VAR_PRINT_STATE_SLOT = VAR_BATTLE_FACTORY_PRINT_STATE - VARS_START
    const factory = data.factory as { records: unknown, print?: number, suspended?: unknown }
    // 판 올리기는 이미 풀린 리포트 위에서 돈다 — `vars`는 `Uint16Array`다 (`schema.ts`의 `u16`)
    const vars = new Uint16Array(data.vars as Uint16Array)
    const print = factory.print ?? 0
    if (print > 0) vars[VAR_PRINT_STATE_SLOT] = print === 2 ? 4 : 2
    return {
      ...data,
      version: 39,
      vars,
      factory: { records: factory.records, suspended: factory.suspended ?? null },
    }
  },

  // 벽지 암호와 박스 이름 (PARITY §4.x). 옛 리포트는 둘 다 쓸 길이 없었다 — 푼 벽지 없음 · 이름은 기본(박스 열여덟)
  39: (data) => ({
    ...data,
    version: 40,
    unlockedWallpapers: 0,
    boxNames: Array.from({ length: 18 }, () => null),
  }),

  // 모험을 시작한 때 (`GameTime.startTimestamp`). ⚠️ **지어내지 않는다** — 옛 리포트는 언제 시작했는지를 아무 데도 안 적어
  // 뒀다. 플레이 시간을 지금에서 빼면 그럴듯한 날이 나오지만 꺼 둔 날들이 빠진 가짜다. null로 두고 카드가 그 줄을 안 그린다
  40: (data) => ({
    ...data,
    version: 41,
    trainer: { ...(data.trainer as object), adventureStartedAt: null },
  }),
}

/** 이 표로 닿을 수 있는 가장 낮은 버전 */
export function oldestSupported(target: number, table = MIGRATIONS): number {
  let v = target
  while (table[v - 1]) v--
  return v
}

export type MigrateResult =
  | { kind: 'ok'; save: SaveData; from: number; migrated: boolean }
  | { kind: 'too-new'; found: number; expected: number }
  | { kind: 'unsupported-old'; found: number; oldest: number }
  | { kind: 'invalid'; why: string; found: number | null }

function versionOf(value: unknown): number | null {
  if (value === null || typeof value !== 'object') return null
  const v = (value as { version?: unknown }).version
  return typeof v === 'number' && Number.isInteger(v) ? v : null
}

/**
 * 어떤 버전의 세이브 모양이든 지금 판으로 올린다.
 *
 * 마지막에 **반드시 스키마를 다시 통과**해야 한다 — 이전 함수가 한 칸을
 * 빠뜨려도 여기서 걸린다. 이전 함수 자체를 믿고 넘기면 그 실수가 게임 한복판에서
 * 나온다
 */
export function migrateSave(
  value: unknown,
  target: number,
  table: Readonly<Record<number, Migration>> = MIGRATIONS,
): MigrateResult {
  const found = versionOf(value)
  if (found === null) return { kind: 'invalid', why: 'version 칸이 없다', found: null }
  if (found > target) return { kind: 'too-new', found, expected: target }

  let data = value as Record<string, unknown>
  let at = found
  while (at < target) {
    const step = table[at]
    if (!step) return { kind: 'unsupported-old', found, oldest: oldestSupported(target, table) }
    data = { ...step(data), version: at + 1 }
    at++
  }

  const parsed = safeParseSave(data)
  if (!parsed.ok) return { kind: 'invalid', why: parsed.why, found }
  return { kind: 'ok', save: parsed.save, from: found, migrated: found !== target }
}
