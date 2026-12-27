// 롬 글 뱅크의 번호와 받는 길 (줄 번호 표는 `uiText`)
//
// 타이틀이 첫 화면에서 부른다. 화면마다의 줄 번호 표와 문장 채우기는 필요 없어서 나눠 둔다 (DEPLOY.md §2)
import { gameLocale } from '../state/optionsStore'
// ⚠️ **`gameData`를 정적으로 안 잡는다.** 그 모듈이 `data/schema`(zod)를 끌고
// 오는데, 타이틀이 이 파일을 정적으로 닿아서 그대로 첫 화면 예산에 얹힌다
// (실측 gzip 19.4kB · DEPLOY.md §2). 글은 어차피 비동기로 받는다
import type { DataLocale } from './gameData'

export const UI_BANK = {
  /** `TEXT_BANK_START_MENU` — 도감·포켓몬·가방·리포트·설정·닫는다 */
  startMenu: 367,
  /** `TEXT_BANK_BAG_POCKET_NAMES` — 주머니 8개 이름 */
  bagPockets: 395,
  /** `TEXT_BANK_BAG` — 쓴다·버린다·건네준다… */
  bag: 7,
  /** `TEXT_BANK_PARTY_MENU` */
  partyMenu: 453,
  /** `TEXT_BANK_POKEDEX` — 발견한 수·잡은 수·키·몸무게 */
  pokedex: 697,
  /** `TEXT_BANK_MENU_ENTRIES` — 전역 목록 메뉴의 항목 글 */
  menuEntries: 361,
  /** `TEXT_BANK_SPECIES_CATEGORY` — "씨앗포켓몬" */
  speciesCategory: 711,
  /** `TEXT_BANK_SPECIES_POKEDEX_ENTRY_DIAMOND` — 도감 설명문 */
  dexEntry: 698,
  /** `TEXT_BANK_SPECIES_HEIGHT` · `..._WEIGHT` — 이미 단위까지 붙은 글이다 */
  speciesHeight: 709,
  speciesWeight: 707,
  /** `TEXT_BANK_OPTIONS_MENU` — 설정 항목과 그 설명 */
  options: 220,
  /** `TEXT_BANK_SAVE_INFO_WINDOW` — 리포트 요약창의 이름표 */
  saveInfo: 534,
  /** `TEXT_BANK_MAIN_MENU_OPTIONS` — "모험을 계속한다"·"새로운 모험을 시작한다" */
  mainMenu: 550,
  /** `TEXT_BANK_COMMON_STRINGS` — 리포트 작성 흐름의 물음과 대답 */
  common: 213,
  /** `TEXT_BANK_ROWAN_INTRO` — 인트로 45줄. 마박사의 말부터 라이벌 이름 후보까지 */
  intro: 389,
  /** `TEXT_BANK_NAMING_SCREEN` — "당신의 이름은?" */
  naming: 422,
  /** `TEXT_BANK_MOVE_DESCRIPTIONS` — 기술 468개의 설명. 줄 바꿈까지 원작 것이다 */
  moveDescriptions: 646,
  /** `TEXT_BANK_POKEMON_STORAGE_SYSTEM` — 박스 이름 18개와 벽지 이름 32개 */
  storageSystem: 18,
  /**
   * `TEXT_BANK_BATTLE_PARTY` — 배틀 안 파티 화면 96줄. 메뉴 화면이 기술 정보의 이름표(위력 · 명중 · 분류 ·
   * 물리/변화/특수 · 「---」)를 여기서 읽는다. 줄 번호는 `battle/romText`의 `PARTY`가 쥔다
   */
  battleParty: 3,
  /**
   * `TEXT_BANK_MOVE_REMINDER` — 기술 되살리기의 물음 · 가르치는 사람의 물음 · 이름표 (34줄).
   *
   * ⚠️ **굽는 쪽 둘이 이 뱅크를 싣기 전에는 설치본에 없다** (P0b). 받는 쪽이 빈 배열을 견뎌야 한다
   */
  moveReminder: 645,
  /** `TEXT_BANK_BATTLE_FACTORY_APP` — 팩토리 화면의 물음과 단추 */
  factoryApp: 364,
  /** `TEXT_BANK_BATTLE_FRONTIER_RECORDS` — 프런티어 기록 이름표 (싱글 · 레벨 50 · 연승…) */
  frontierRecords: 16,
  /** `TEXT_BANK_BOX_MESSAGES` — 박스 화면이 띄우는 말과 능력 이름표 */
  boxMessages: 19,
  /** `TEXT_BANK_POKEMON_SUMMARY_SCREEN` — 쪽 이름표부터 트레이너 메모의 문장 틀까지 187줄 */
  summary: 455,
  /** `TEXT_BANK_SPECIAL_MET_LOCATION_NAMES` — 지도에 없는 만난 자리 열셋 */
  specialMetLocations: 435,
  /** ⚠️ `TEXT_BANK_MONTH_NAMES` — **일본 롬에는 없다.** 받는 쪽이 빈 배열을 견뎌야 한다 */
  monthNames: 414,
  /** `TEXT_BANK_TOWN_MAP` — 격자 칸마다의 이름 130줄 */
  townMap: 615,
  /** `TEXT_BANK_JOURNAL_ENTRIES` — 모험노트 103줄 */
  journal: 366,
  /** `TEXT_BANK_GYM_NAMES` — 체육관 여덟. 노트가 관장 줄에서 쓴다 */
  gymNames: 378,
  /** `TEXT_BANK_TIMES_OF_DAY` — 아침·낮·저녁·밤·심야 */
  timesOfDay: 608,
  /** `TEXT_BANK_POKETCH_APP_NAMES` — 앱 25개 이름 */
  poketchApps: 457,
  /** `TEXT_BANK_POKETCH_MOVE_TESTER` — 기술효과체커의 일곱 줄 */
  poketchMoveTester: 456,
  /** `TEXT_BANK_DIPLOMA` — 도감 완성 상장 네 줄 */
  diploma: 1,
  /** `TEXT_BANK_BERRY_TAGS` — 나무열매 태그의 이름표 열여섯 */
  berryTags: 398,
  /** `TEXT_BANK_BERRY_NAMES` · `..._DESCRIPTIONS` — 열매 64종 */
  berryNames: 424,
  berryText: 423,
  /** `TEXT_BANK_HALL_OF_FAME` — 전당 장면의 열네 줄 */
  hallOfFame: 351,
  /** `TEXT_BANK_PC_HALL_OF_FAME` — PC로 다시 보는 화면의 여섯 줄 */
  pcHallOfFame: 352,
  /** `TEXT_BANK_NATURE_NAMES` — 성격 25 (`StringTemplate_SetNatureName`) */
  natureNames: 202,
  /** `TEXT_BANK_RIBBON_NAMES` — 리본 80 (`StringTemplate_SetRibbonName`). 물가시티 북동 집 줄리아가 요일 리본 이름을 넣는다 */
  ribbonNames: 535,
  /**
   * `TEXT_BANK_CONTEST_ACCESSORY_NAMES` — 장식 100가지 (PARITY §7.16).
   *
   * 61번(컬러풀파라솔)부터가 하나뿐인 장식이다 — 디컴프의
   * `NON_UNIQUE_ACCESSORY_COUNT`와 이 뱅크의 차례가 맞는다
   */
  accessoryNames: 386,
  /**
   * 조사가 붙은 판과 복수형 (`StringTemplate_SetItemNameWithArticle` 등).
   *
   * ⚠️ **미국 롬에만 있다.** 한국·일본 롬의 뱅크 표에는 이 넷의 짝이 없어서
   * `public/data/dialogue/{ko,ja}`에 안 실린다 — 조사도 복수형도 없는 말이라
   * 롬 자체가 표를 안 들고 있는 것이다. 받는 쪽이 빈 배열을 견디고 맨 이름표로
   * 떨어져야 한다 (`fieldServices`의 `orPlain`)
   */
  itemNamesWithArticles: 393,
  accessoryNamesWithArticles: 387,
  /** `TEXT_BANK_BALL_SEAL_NAMES` · `_PLURAL` · `TEXT_BANK_CONTEST_BACKDROP_NAMES` — 씰 · 배경 이름 칸 */
  ballSealNames: 12,
  ballSealNamesPlural: 13,
  backdropNames: 388,
  itemNamesPlural: 394,
  speciesNamesWithArticles: 413,
  trainerClassNamesWithArticles: 620,
  /** `TEXT_BANK_UNK_0543` — 상점 말과 소지금 창. 18번이 이름표, 19번이 문장 틀 */
  shop: 543,
  /** `TEXT_BANK_TRADE` — 교환 장면의 여섯 줄. 넷은 NPC 교환, 둘은 GTS 것이다 */
  trade: 350,
  /**
   * `TEXT_BANK_NPC_TRADE_NAMES` — 여덟 줄이 **별명 넷 + 트레이너 이름 넷**이다.
   * 뒤쪽 넷은 `MAX_NPC_TRADES + id`로 집는다 (`engine/pokemon/npcTrade.ts`)
   */
  npcTradeNames: 370,
  /**
   * `TEXT_BANK_UNK_0548` — 크레딧 237줄 (PARITY §8.12).
   *
   * ⚠️ **어느 언어 롬에서도 스태프 이름은 영문 그대로다.** 색 부호(`{COLOR 1}`)와
   * 앞의 빈칸 넷까지 롬의 것이라 손대지 않는다
   */
  credits: 548,
  /** `TEXT_BANK_MAIL` — 편지 화면의 네 줄. 「결정」·「그만둔다」·「단어를 넣어 주십시오」 */
  mail: 409,
  /** `TEXT_BANK_MAILBOX` — 우편함의 열두 줄 */
  mailbox: 408,
  /** `TEXT_BANK_UNK_0008` — 볼캡슐 편집기의 글 열일곱 (`ov76_0223B870`) */
  capsuleEditor: 8,
  /** `TEXT_BANK_EASY_CHAT` — 낱말 고르기 화면의 열세 줄. 끝 둘이 모드 이름이다 */
  easyChat: 437,
  /** `TEXT_BANK_EASY_CHAT_GROUPS` — 무리 이름 열넷. 앞 열둘이 무리고 뒤 둘은 「???」·「되돌아간다」 */
  easyChatGroups: 436,
  /** 낱말이 든 뱅크 일곱. 종족·기술·타입·특성은 이름표에서 온다 */
  trainerWords: 439,
  peopleWords: 440,
  greetings: 441,
  lifestyleWords: 442,
  feelings: 443,
  toughWords: 444,
  unionWords: 445,
} as const

type UiBank = keyof typeof UI_BANK

/**
 * 뱅크 하나를 받는다. 이름으로 부르므로 번호를 틀릴 자리가 없다.
 *
 * 언어를 안 적으면 **설정에 있는 언어**다. 화면마다 손으로 적게 두면 한 곳만
 * 빠뜨려도 그 화면만 옛 언어로 남는다
 */
export async function loadUiText(
  bank: UiBank, locale: DataLocale = gameLocale(),
): Promise<string[]> {
  const { loadDialogueBank } = await import('./gameData')
  return loadDialogueBank(locale, UI_BANK[bank])
}

/** 타이틀 화면 (`main_menu_options`) */
export const MAIN_MENU = { continue_: 0, newGame: 1, player: 12, playtime: 13, dex: 14, badges: 15 } as const
