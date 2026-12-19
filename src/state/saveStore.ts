// 세이브 상태 (PLAN §3.2 ①). React 리렌더는 저빈도라 zustand로 충분하다.
// 프레임 단위 값(좌표 등)은 절대 여기 넣지 않는다. worldState가 담당한다.
//
// ⚠️ **저절로 저장되지 않는다.** 예전에는 zustand persist가 값이 바뀔 때마다
// IndexedDB에 썼는데, 그러면 "리포트"라는 것이 의미가 없다 — 리포트를 안 쓰고
// 꺼도 다음에 켜면 걸어 둔 자리에 그대로 서 있다. 원작은 리포트를 쓴 그 순간만
// 남긴다. 디스크로 나가는 문은 `report()` 하나뿐이다 (`state/report.ts`).
import { addPlaytimeCapped } from '../engine/world/playTime'
import { create } from 'zustand'
import {
  backupAutosave, backupBeforeLosing, backupReport, backupReportUnlessKept, clearAutosave, clearReport, readAutosaveDetailed, readBackupDetailed, readReport,
  readReportDetailed, readSaveTimes, slotsHoldAnotherAdventure,
  writeAutosaveVerified, writeReportVerified,
} from './report'
import { canWrite, refusalWhy, setStaleProbe } from './writerLock'
import { downloadPortable, saveFileName, type DownloadOutcome } from './save/download'
import {
  buildPortable, buildPortableRaw, explainFailure, parsePortable, type PortableSave,
} from './save/portable'
import { compareContract, type Compatibility } from './save/contract'
// ⚠️ **이주기를 값으로 안 끌어온다** — zod를 데려온다 (`state/report.ts` 머리말).
// 갈래 이름만 빌리므로 `import type`이면 번들에 한 줄도 안 남는다
import type { MigrateResult } from './save/migrate'


// 도감 비트필드는 엔진이 갖는다 — 세이브 스키마가 그 크기를 알아야 하는데
// 여기서 가져가면 `saveStore → report → slots → schema → saveStore` 고리가
// 생기고 ESM이 상수를 TDZ로 만든다. 부르는 쪽이 안 바뀌게 그대로 다시 내보낸다
export { DEX_BYTES, dexHas, dexSet } from '../engine/pokemon/dex'
export type { DexField } from '../engine/pokemon/dex'
import { DEX_BYTES, dexSet, type DexField } from '../engine/pokemon/dex'
import { dayNumber, newDaily, type DailyState } from '../engine/world/daily'
// ⚠️ `breeding`이 아니라 `daycareState`다 — 빈 자리 하나 때문에 번식 규칙이 통째로
// 첫 화면에 실렸었다 (REPAIR §197 · `app/initialChunk.test.ts`)
import { newDaycare, type DaycareState } from '../engine/pokemon/daycareState'
import {
  newRecentRoutes, newRoamers, type RecentRoutes, type Roamer,
} from '../engine/world/roamer'
import { seeUnownForm } from '../engine/pokemon/dex'
import { newHoneyTrees, type HoneyTreesState } from '../engine/world/honeyTree'
import {
  newRadarRecords, RADAR_BATTERY_STEPS, type RadarState,
} from '../engine/world/pokeRadar'
import { newBerryPatches, type BerryPatch } from '../engine/world/berryPatches'
import { newSafari, TRAM_START, type SafariState } from '../engine/world/safari'
import { newFashionCase, type FashionCase } from '../engine/world/fashionCase'
import { newSealCase } from '../engine/world/sealCase'
import { newCapsules, type BallSeal } from '../engine/world/ballCapsule'
// ⚠️ `mail` · `easyChat`이 아니라 `mailState` · `easyChatState`다 — 같은 이유 (낱말 표 `easyChatTable`이 딸려 온다 · REPAIR §199)
import { newMailbox, type Mail } from '../engine/world/mailState'
import { newEasyChatUnlocks, type EasyChatUnlocks } from '../engine/world/easyChatState'
// ⚠️ `records`가 아니라 `recordsState`다 — 같은 이유 (`factory` · `factoryTables`가 딸려 온다)
import { newFactoryRecords, type FactoryRecords } from '../engine/frontier/recordsState'
import { newGameRecords } from '../engine/world/gameRecords'
import { newJournal, type JournalEntry } from '../engine/world/journal'
import { newPoketch, type PoketchState } from '../engine/world/poketch'
import { newDistortionState, type DistortionState } from '../engine/world/distortion'
import { newHallOfFame, type HallOfFameRecord } from '../engine/world/hallOfFame'

/** 스크립트 플래그 4106개를 담는 바이트 수 */
export const FLAG_BYTES = Math.ceil(FLAG_COUNT / 8)

interface TrainerInfo {
  name: string
  gender: 'boy' | 'girl'
  id: number
  secretId: number
  playtimeMs: number
  /**
   * 처음 명예의 전당에 든 때 (`GameTime.firstCompletionTimestamp`, epoch ms).
   *
   * ⚠️ **첫 번째만 적는다** — 원작이 `if (CheckGameCompleted() == FALSE)` 안에서만
   * 찍는다. 아직 안 이겼으면 null이고, 트레이너 카드 뒷면이 그 자리를 「--」로 채운다
   */
  firstClearedAt: number | null
  /**
   * 모험을 시작한 때 (`GameTime.startTimestamp`, epoch ms) — 새 게임을 열 때 한 번 찍는다 (`startNewGame`).
   *
   * 옛 리포트는 null이다. 그때를 아무 데도 안 적어 뒀으므로 지어내지 않고, 트레이너 카드가 그 줄을 안 그린다
   */
  adventureStartedAt: number | null
  /**
   * 224번도로 석판에 새긴 이름 (`MiscSaveBlock_TabletName`). 열 글자.
   *
   * 안 새겼으면 빈 글이다 — 그때는 석판이 "표면에 아무것도 적혀 있지 않다"다
   */
  tabletName: string
  /**
   * 통신에서 남에게 보이는 「모습」 (`TrainerInfo_Appearance`).
   *
   * 트레이너 카드의 **그림 번호**지 분류 번호가 아니다. 무쇠시티
   * 포켓몬센터에서 넷 중 하나를 고르고, 안 골랐으면 0이다
   */
  appearance: number
}

/**
 * 개체에 새길 원래 트레이너.
 *
 * ⚠️ 낱말이 다르다. 주인공은 `boy`/`girl`인데(주인공 모델을 가르는 값이다)
 * 개체에 들어가는 것은 `MON_DATA_OT_GENDER`, 즉 `GENDER_MALE`/`GENDER_FEMALE`다.
 * 요약 화면이 그 값으로 이름 색을 가른다 — 남자 파랑, 여자 빨강
 */
export function playerTrainer(info: TrainerInfo): { name: string; gender: 'male' | 'female' } {
  return { name: info.name, gender: info.gender === 'boy' ? 'male' : 'female' }
}

// 개체 모델은 엔진이 갖는다 — 능력치·경험치 계산이 붙어 있고 배틀에서도 같은 것을
// 쓴다. 여기서 다시 정의하면 두 벌이 어긋난다.
import { PARTY_MAX, type PokemonInstance, type Status } from '../engine/pokemon/instance'

import {
  clampFriendship, NO_EGG_LOCATION, withFriendshipBonus,
} from '../engine/pokemon/friendship'
import { FLAG_COUNT, SAVED_VAR_COUNT } from '../engine/script/vars'

/**
 * 친밀도가 오를 때 얹는 보정 중 **개체가 모르는 것**.
 *
 * 볼과 알 자리는 개체에 있지만 지금 어느 맵인지와 소지품의 홀드 효과는
 * 세이브 스토어가 알 수 없다 — 도구표도 월드도 여기서 안 본다
 */
interface FriendshipContext {
  /** 지금 맵 헤더 번호. 알을 받은 자리와 같으면 +1 */
  mapId?: number
  /** 평온의방울(`HOLD_EFFECT_FRIENDSHIP_UP`)을 들고 있는가 — 1.5배 */
  soothing?: boolean
}

export type { PokemonInstance }

// 가방은 사전이 아니라 **주머니 8개 × 칸**이다. 원작이 그렇고, 그 모양이
// 화면에도 그대로 드러난다 (칸 수 상한·번호순 정렬)
import { addItem, emptyBag, removeItem, type Pockets } from '../engine/bag/bag'

// 보관 시스템도 엔진이 갖는다 — 18 × 30이라는 모양과 "지금 박스에서 시작해
// 한 바퀴"라는 규칙이 원작 코드에서 나온 것이라, 스토어가 다시 적으면 두 벌이 된다
import {
  BOX_COUNT, defaultWallpaper, emptyBoxes, store as storeInBox, swapSlots, withSlot,
  type Boxes, type BoxSpot,
} from '../engine/pokemon/boxes'

/**
 * 스크립트 플래그·변수 (DATA.md §2.10).
 *
 * 이름표 붙은 불리언 묶음이 아니라 **원작과 같은 번호 공간**이다. 스크립트가
 * `SetFlag 342`처럼 번호로 쓰고, 그 번호가 NPC의 등장 조건이기도 하다 —
 * 우리가 이름을 새로 지으면 그 고리가 끊긴다.
 */
type SaveFlags = Uint8Array<ArrayBuffer>
type SaveVars = Uint16Array<ArrayBuffer>

/**
 * 한 맵의 장치 상태 (`PersistedMapFeatures`). `data`의 뜻은 장치마다 다르다 —
 * 들판(누른 단추) · 운하(판 비트) · 장막(샌드백 자리와 선 타이어) · 물가(회전)
 */
interface MapFeatureSave {
  map: number
  data: number[]
}

export interface SaveData {
  version: number
  trainer: TrainerInfo
  /** 라이벌 이름. 대사에 끼워 넣는다 (`BufferRivalName`) */
  rivalName: string
  party: PokemonInstance[]
  /** 보관 시스템 18박스 × 30칸. 빈 자리는 null이다 (`engine/pokemon/boxes`) */
  boxes: Boxes
  /**
   * 지금 열려 있는 박스 (`PCBoxes.currentBoxID`).
   *
   * 장식이 아니다 — 잡은 포켓몬이 **여기부터** 자리를 찾는다. 박스를 옮겨 두면
   * 잡히는 자리도 따라 옮겨진다
   */
  currentBox: number
  /** 박스마다의 벽지 번호 (`PCBoxes.wallpapers`) */
  wallpapers: number[]
  /** 암호로 푼 벽지 (`PCBoxes_UnlockWallpaper`) — 비트 0~7이 벽지 16~23이다 */
  unlockedWallpapers: number
  /** 박스 이름. null이면 기본 이름이다 */
  boxNames: (string | null)[]
  bag: Pockets
  badges: number // 비트마스크
  /**
   * 도감 비트필드.
   *
   * `battled`는 원작에 없는 칸이다 — **BDSP의 상성 표시**가 그걸 본다
   * (PARITY §2.22). 「효과가 굉장함」은 아무 때나 뜨지 않고, 잡았거나 쓰러뜨려
   * 본 종에게만 뜬다. `seen`으로는 못 가른다 — 지금 눈앞의 상대는 이미
   * 본 것이다
   */
  pokedex: { seen: DexField; caught: DexField; battled: DexField; unownForms: number[] }
  /**
   * 전국도감을 켰는가 (`Pokedex_IsNationalDexObtained`).
   *
   * 스크립트가 `GetSetNationalDexEnabled`로 켜고 묻는다 — 마박사의 PC가 뭘로
   * 뜨는지, 파크에 들어갈 수 있는지가 이 값으로 갈린다
   */
  nationalDex: boolean
  /** 스크립트 플래그 4106개 */
  flags: SaveFlags
  /** 스크립트 변수 288칸 */
  vars: SaveVars
  /**
   * 지금 서 있는 자리. 리포트를 쓸 때 여기 값이 남는다.
   *
   * 엔진과 **같은 번호 체계**다 — `map`은 맵 헤더 번호, `matrix`는 그 맵이 선
   * 격자 번호다. 워프가 쓰는 것과 같은 짝이라 되돌아갈 때 그대로 넘겨주면 된다
   */
  position: {
    map: number; matrix: number; x: number; z: number; facing: number
    /** 선 높이. 깨어진 세계에서만 쓴다 — 그 세계는 격자에 높이가 없다 */
    y: number | null
    /**
     * 무엇으로 다니고 있었나 — 걷기 0 · 자전거 1 · 파도타기 2 (`PlayerData.playerState`).
     * 원작은 이것을 세이브에 담아 이어하기에서 그대로 세운다(`PlayerAvatar_NewLoad`) — 물 위에서 쓴
     * 리포트가 물 위에서 열린다. 안 담으면 파도타기가 풀린 채 물 칸에 서서 한 걸음도 못 뗐다(REPAIR §87)
     */
    avatar: number
  }
  money: number
  /**
   * 전멸했을 때 깨어날 자리 (`FieldOverworldState_SetBlackOutWarpId`).
   *
   * `spawns.json`의 번호다. 포켓몬센터에 **들어서면** 여기가 갈린다 —
   * 간호사에게 말을 걸 필요가 없다(`FieldMapChange_UpdateGameData`)
   */
  healSpot: number
  /** 열린 공중날기 자리들. `spawns.json`의 번호를 비트로 든다 */
  flySpots: number
  /**
   * 러닝슈즈를 받았는가 (`PlayerData_HasRunningShoes`).
   *
   * ⚠️ **플래그가 아니다.** 이것만 `PlayerData`의 칸이라 스크립트 플래그 배열에
   * 없다. 엄마가 201번도로에서 돌아온 뒤에 준다 — 그전에는 못 뛴다
   */
  runningShoes: boolean
  /**
   * 걸음이 쌓이는 자리 (PARITY §1.1) — `Field_ProcessStep`.
   *
   * 친밀도 걸음은 여기 없다. 원작이 그것만 스크립트 변수로 두었고
   * (`VAR_FRIENDSHIP_INCREMENT_STEP_COUNTER`) 우리도 같은 칸을 쓴다 —
   * 새 칸을 만들면 같은 값이 두 군데 생긴다
   */
  steps: {
    /** 0~3. 0으로 돌아오는 걸음마다 독이 1씩 깎는다 */
    poison: number
    /** 남은 리펠 걸음 */
    repel: number
  }
  /**
   * 동굴탈출로프가 데려다 놓을 자리 (`FieldOverworldState_GetExitLocation`).
   *
   * **오버월드에서 굴로 들어선 그 칸**이다. 원작은 행렬 0(신오 본판)에 있다가
   * 아닌 맵으로 넘어갈 때 그 자리를 적어 둔다 (`Field_TrySetMapConnection`).
   * 아직 한 번도 안 들어갔으면 null이고, 그때는 로프를 못 쓴다
   */
  exit: { map: number; matrix: number; x: number; z: number; facing: number } | null
  /**
   * 불어 둔 피리 (PARITY §1.22) — 0 없음 · 1 검은(÷2) · 2 하얀(×1.5).
   *
   * ⚠️ **걸음이 아니라 맵으로 끝난다.** 워프 한 번이면 풀린다
   */
  flute: number
  /**
   * 날마다 바뀌는 것 (PARITY §6.11) — 빈티나 칸·무리·대습초원·트로피가든.
   *
   * 씨앗 하나가 넷을 다 정한다. 새 게임에서 뽑고, 날이 넘어갈 때만 굴린다
   */
  daily: DailyState
  /**
   * 육성가 (PARITY §3.3). 두 자리와 알 하나.
   *
   * 맡긴 마리는 파티에서 **빠진다** — 원작도 그렇고, 그래서 한 마리만 남기고
   * 맡기려 하면 막힌다
   */
  daycare: DaycareState
  /**
   * 배회 포켓몬 여섯 자리 (PARITY §6.3). 신오에서 실제로 도는 것은 둘이다.
   *
   * 자리마다 개체가 통째로 들어 있다 — 도망친 배회는 **맞은 만큼을 들고**
   * 다른 도로에서 다시 나온다
   */
  roamers: Roamer[]
  /** 방금 떠나온 맵. 배회가 그리로는 안 간다 (`PlayerRecentRoutes`) */
  recentRoutes: RecentRoutes
  /**
   * 꿀 나무 21그루 (PARITY §6.6).
   *
   * 무엇이 붙을지는 **바르는 순간** 정해지고 여섯 시간 뒤에 드러난다 —
   * 그래서 남은 분만이 아니라 무리·자리·표·흔들림을 다 들고 있어야 한다
   */
  honeyTrees: HoneyTreesState
  radar: RadarState
  /**
   * 나무열매 밭 128칸 (PARITY §4.6).
   *
   * ⚠️ **새 리포트에 이미 118곳이 심겨 있다.** 원작도 게임을 시작할 때 표를
   * 부어 둔다 (`game_start.c`의 `BerryPatches_Init`)
   */
  berryPatches: BerryPatch[]
  /**
   * 대습초원 사파리 (PARITY §7.7).
   *
   * ⚠️ **볼과 걸음이 깃발과 따로 논다** — 밖으로 나가면 깃발만 내려간다
   */
  safari: SafariState & { caught: number; tram: number }
  /**
   * 장식 케이스 (PARITY §7.16).
   *
   * ⚠️ **콘테스트에서 떼어 낸 조각이다.** 대회는 범위 밖이지만(§9) 이것이 없으면
   * 상호교류광장이 주워 온 장식을 넣을 곳이 없다
   */
  fashionCase: FashionCase
  /** 씰케이스 — 종류마다 장수 (PARITY §4.11 · `engine/world/sealCase`) */
  sealCase: number[]
  /** 볼캡슐 열둘 (PARITY §4.11 · `engine/world/ballCapsule`) */
  capsules: BallSeal[][]
  /**
   * 시원이 여태 몇 개까지 줬는가 (SIWON.md §5).
   *
   * ⚠️ **원작에 없는 칸이다.** 이 저장소가 덧붙인 사람 하나가 쓰는 두 칸이고,
   * 그 밖의 판정은 전부 원작 플래그와 변수를 읽는다
   */
  siwonGiven: number
  /** 리그 복도에서 시원을 만났는가. 그 연출은 한 번만 돈다 */
  siwonMet: boolean
  /**
   * 우편함 스무 칸 (PARITY §4.8).
   *
   * ⚠️ **포켓몬이 지닌 편지는 여기 없다** — 그건 개체의 `mail` 칸이다.
   * 여기는 **떼어 놓은** 편지만이고, 꽉 차면 더 못 뗀다
   */
  mailbox: Mail[]
  /** 낱말 고르기에서 풀어 둔 것 (`UnlockedEasyChatWords`) */
  easyChatUnlocks: EasyChatUnlocks
  /**
   * 시각을 못 박은 리포트인가 (0~24). null이면 실제 시계를 본다.
   *
   * 확인용 세이브만 채운다 (`saves/`) — 사람이 실제로 논 리포트는 늘 null이다
   */
  hourPin: number | null
  /**
   * 맵 장치의 지금 상태 (`PersistedMapFeatures`) — 체육관 퍼즐이 풀린 만큼.
   *
   * ⚠️ **이어하기에서만 읽는다.** 원작은 워프할 때마다 이 버퍼를 지우고 그 맵의
   * `OnTransition`이 처음 값을 쓰지만, 이어하기(`FieldTask_LoadSavedGameMap`)는 둘 다
   * 안 한다 — 세이브 값이 그대로 산다. 없으면 들판 체육관 맥실러 옆에서 리포트를
   * 쓰고 이어할 때 물이 처음 높이로 돌아가 **나갈 길이 없었다**(REPAIR §78)
   */
  mapFeatures: MapFeatureSave | null
  /**
   * 페라페가 배운 말 (`SAVE_TABLE_ENTRY_CHATOT` · `engine/pokemon/chatotCry`) — 1000바이트를 base64로.
   * null이면 배운 말이 없다(`ChatotCry.valid == FALSE`) — 페라페가 제 울음소리로 운다.
   *
   * ⚠️ **파티에 페라페가 없으면 잊는다.** 원작이 박스를 닫을 때 파티에 페라페가 없으면 지운다
   * (`BoxAppMan_Exit`의 `ChatotCry_ResetStatus`)
   */
  chatotCry: string | null
  /**
   * 모험노트 열 쪽 (PARITY §7.4). 0번이 오늘이고 뒤로 갈수록 옛날이다.
   *
   * ⚠️ **노트를 받기 전에는 아무것도 안 적힌다.** 자리는 새 게임부터 있지만
   * 축복시티에서 받기 전까지 `journalAcquired` 플래그가 안 서 있어서 비어 있다
   */
  journal: JournalEntry[]
  /**
   * 포켓치 (PARITY §7.3). 등록된 앱·화면 색·만보기·캘린더·도트아트가 여기 남는다.
   *
   * ⚠️ **앱이 쓰던 값은 안 남는다** — 계산기의 숫자도 메모용지의 그림도
   * 원작이 휘발 버퍼 하나에 두고, 앱을 넘기는 순간 지워진다
   */
  poketch: PoketchState
  /**
   * 깨어진 세계에 남는 것 (PARITY §6.10) — `DistWorldPersistedData`.
   *
   * 원작은 이걸 「맵마다 바뀌는 것」 칸 하나에 얹어 두고, 다른 맵으로 나가면
   * 그 칸을 체육관 장치 같은 것이 덮어쓴다. 우리는 칸을 따로 둔다 — 덮어쓰기를
   * 흉내 낼 이유가 없고, 원작에서 지워지는 값들도 귀혼동굴로 다시 들어가면
   * 어차피 처음부터 잡힌다
   */
  distortion: DistortionState
  /**
   * 명예의 전당 (PARITY §7.11) — `HallOfFame`.
   *
   * 리그를 이길 때마다 그때의 파티가 한 줄씩 남고, 서른 줄이 차면 제일 오래된
   * 것을 덮어쓴다. PC의 「명예의 전당」이 이걸 읽는다
   */
  hallOfFame: HallOfFameRecord
  /**
   * 게임코너의 코인 (`SaveData_GetCoins`).
   *
   * 돈과 따로 센다. 상한이 50,000이고 그 위로는 안 늘어난다 (`MAX_COINS`)
   */
  coins: number
  /**
   * 게임 기록 148칸 (PARITY §7.5).
   *
   * ⚠️ **트레이너 카드의 점수가 이 안에 있다**(1번 칸) — 따로 안 둔다
   */
  records: number[]
  /**
   * Y로 바로 쓰는 도구 하나 (PARITY §4.4).
   *
   * ⚠️ **한 칸뿐이다** — 원작도 가방에 u16 하나다. 0이면 없다
   */
  registeredItem: number
  /**
   * 배틀포인트 (PARITY §12.3).
   *
   * **배틀팩토리가 준다** (§9.3). 나머지 시설 넷은 §9라 아직 안 준다
   */
  battlePoints: number
  /**
   * 배틀팩토리 기록 (PARITY §9.3).
   *
   * ⚠️ **`active`가 연승을 잇는 고리다** — 라운드를 마치면 서고 지면 꺼진다
   */
  factory: FactoryRecords
}

export const SAVE_VERSION = 41

/** 원작 상한. 이걸 넘으면 돈이 안 늘어난다 */
export const MAX_MONEY = 999999

/**
 * 새 게임이 시작되는 자리 (`src/location.c`의 `sPlayerStartLocation`).
 *
 * 떡잎마을 주인공 집 2층. 맵 번호는 디컴프의 `map_headers.txt` 줄 순서와 우리
 * 표가 411~418에서 그대로 겹쳐서 확정된다 (411 T01 = TWINLEAF_TOWN,
 * 415 T01R0202 = TWINLEAF_TOWN_PLAYER_HOUSE_2F).
 *
 * ⚠️ 좌표와 방향은 **우리 단위로 옮긴 값이다.** 원작은 `x = 4, z = 6,
 * faceDirection = FACE_UP`인데,
 *
 *   · 우리 좌표는 칸의 **가운데**를 가리킨다 — 워프도 `x + 0.5`로 세운다
 *   · 우리 `facing`은 라디안이고 `atan2(vx, vz)`라 0이 남쪽이다. 북쪽이 π다
 *
 * 그대로 두면 주인공이 칸 모서리에 서서 **문 쪽(남쪽)을 보고** 시작한다
 */
export const START_LOCATION = {
  map: 415, matrix: 129, x: 4.5, z: 6.5, facing: Math.PI, y: null, avatar: 0,
} as const

export function createNewSave(): SaveData {
  return {
    version: SAVE_VERSION,
    // 이름은 비워 둔다. 원작은 인트로에서 짓게 하고, 그 화면이 붙기 전까지는
    // 씬이 롬의 제안 이름 첫 줄을 넣어 준다 (`MapStreamer`) — 우리가 이름을
    // 지어내지 않으려는 것이다.
    //
    // 트레이너 번호는 진짜 난수여야 한다. 0으로 두면 잡은 포켓몬이 전부 "다른
    // 사람이 잡은 것"이 아니라 같은 번호를 갖게 되고, 이로치 판정도 한쪽으로 쏠린다
    trainer: {
      name: '',
      gender: 'girl',
      id: Math.floor(Math.random() * 0x10000),
      secretId: Math.floor(Math.random() * 0x10000),
      playtimeMs: 0,
      firstClearedAt: null,
      adventureStartedAt: null,
      tabletName: '',
      appearance: 0,
    },
    rivalName: '',
    party: [],
    boxes: emptyBoxes(),
    currentBox: 0,
    wallpapers: Array.from({ length: BOX_COUNT }, (_, i) => defaultWallpaper(i)),
    unlockedWallpapers: 0,
    boxNames: Array.from({ length: BOX_COUNT }, () => null),
    // 원작도 빈 가방으로 시작한다. 몬스터볼은 예진호수에서 마박사가 준다
    bag: emptyBag(),
    badges: 0,
    pokedex: {
      seen: new Uint8Array(DEX_BYTES),
      caught: new Uint8Array(DEX_BYTES),
      battled: new Uint8Array(DEX_BYTES),
      unownForms: [],
    },
    nationalDex: false,
    flags: new Uint8Array(FLAG_BYTES),
    vars: new Uint16Array(SAVED_VAR_COUNT),
    position: { ...START_LOCATION },
    money: 3000,
    // 0번이 떡잎마을 주인공 집이다 — 원작도 센터에 가기 전엔 집에서 깨어난다
    healSpot: 0,
    flySpots: 0,
    // 러닝슈즈는 201번도로에서 돌아온 뒤 엄마가 준다 (`GiveRunningShoes`)
    runningShoes: false,
    steps: { poison: 0, repel: 0 },
    exit: null,
    flute: 0,
    // 씨앗은 새 게임에서 한 번만 뽑는다 (`game_start.c`의 `MTRNG_Next()`).
    // 그 뒤로는 날이 넘어갈 때만 굴러간다 (PARITY §6.11)
    daily: newDaily(Math.floor(Math.random() * 0x100000000), dayNumber(new Date())),
    daycare: newDaycare(),
    roamers: newRoamers(),
    recentRoutes: newRecentRoutes(),
    journal: newJournal(),
    poketch: newPoketch(),
    distortion: newDistortionState(),
    hallOfFame: newHallOfFame(),
    coins: 0,
    records: newGameRecords(),
    registeredItem: 0,
    battlePoints: 0,
    factory: newFactoryRecords(),
    honeyTrees: newHoneyTrees(),
    radar: { charge: RADAR_BATTERY_STEPS, records: newRadarRecords() },
    berryPatches: newBerryPatches(),
    safari: { ...newSafari(), caught: 0, tram: TRAM_START },
    fashionCase: newFashionCase(),
    sealCase: newSealCase(),
    capsules: newCapsules(),
    siwonGiven: 0,
    siwonMet: false,
    mailbox: newMailbox(),
    easyChatUnlocks: newEasyChatUnlocks(),
    hourPin: null,
    mapFeatures: null,
    chatotCry: null,
  }
}

interface SaveStore extends SaveData {
  /** 리포트를 한 번 찾아봤는가. IndexedDB가 비동기라 첫 프레임에는 아직이다 */
  hydrated: boolean
  /** 이 판이 리포트에서 이어 온 것인가. 타이틀이 "이어하기"를 띄울지 정한다 */
  loaded: boolean
  /**
   * 필드가 뜨면 `scripts_init_new_game`을 돌려야 한다.
   *
   * 인트로가 세우고 `MapStreamer`가 내린다. 스크립트 자료는 필드가 뜰 때 오므로
   * 인트로 화면에서는 아직 못 돌린다
   */
  pendingInit: boolean
  markSeen: (dexNo: number) => void
  markCaught: (dexNo: number) => void
  /** 쓰러뜨려 봤다고 적는다. 상성 표시가 이걸 본다 */
  markBattled: (dexNo: number) => void
  /** 본 안농 글자를 적는다 (PARITY §6.8) */
  markUnownForm: (form: number) => void
  /** 전국도감을 켠다 (`Pokedex_ObtainNationalDex`) */
  obtainNationalDex: () => void
  /** 스크립트 한 판이 끝날 때 그 결과를 통째로 받는다 */
  commitScriptState: (vars: ArrayLike<number>, flags: ArrayLike<number>) => void
  addPlaytime: (ms: number) => void
  /** 넣는다. 자리가 없으면 false — 스크립트가 그 결과로 갈린다 */
  addItem: (pocket: number, item: number, count: number) => boolean
  removeItem: (pocket: number, item: number, count: number) => boolean
  addMoney: (amount: number) => void
  /** 낸다. 모자라면 false */
  spendMoney: (amount: number) => boolean
  /**
   * 파티 두 마리의 자리를 바꾼다.
   *
   * 맨 앞이 **선두**다 — 배틀에 먼저 나가고 야생 조우의 레벨 판정도 그 마리가
   * 기준이라, 순서는 화면 장식이 아니다
   */
  swapParty: (a: number, b: number) => void
  /**
   * 파티 뒤에 한 마리를 붙인다 (`Party_AddPokemon`).
   *
   * ⚠️ **가득 차 있으면 부르는 쪽이 먼저 막아야 한다.** 원작도 여기서 실패를
   * 돌려주고 스크립트가 그 값으로 갈라진다 — 박스로 넘기지 않는다
   */
  addToParty: (mon: PokemonInstance) => void
  /** 시원이 하나를 줬다 (SIWON.md §5). 세는 것은 「준 것」뿐이다 */
  giveSiwonGift: () => void
  /** 리그 복도에서 시원을 만났다. 그 연출은 한 번만 돈다 */
  meetSiwon: () => void
  /** 맵 장치의 지금 상태를 적는다 (`scene/fieldServices`가 바뀔 때마다 부른다) */
  setMapFeatures: (value: MapFeatureSave | null) => void
  /**
   * 친밀도를 올린다. 0~255에서 멈춘다 (`MAX_FRIENDSHIP_VALUE`).
   *
   * 올라갈 때는 보정 셋이 붙는다 — 럭셔리볼 · 알을 받은 자리 · 평온의방울
   * (`pokemon/friendship`). 볼과 알 자리는 여기 개체가 알고 있지만 **지금 맵과
   * 소지품의 홀드 효과는 모르므로** 부르는 쪽이 넘긴다 (`scene/fieldServices`)
   */
  addFriendship: (slot: number, amount: number, bonus?: FriendshipContext) => void
  /** 뱃지 하나 (`TrainerInfo_SetBadge`). 비전머신 자격이 여기 걸려 있다 */
  giveBadge: (badge: number) => void
  /** 박스를 넘긴다. 잡은 포켓몬이 이 박스부터 자리를 찾는다 */
  setCurrentBox: (box: number) => void
  /**
   * 파티 한 마리를 박스로 보낸다 (`CommonScript_DepositPokemon`).
   *
   * ⚠️ **마지막 한 마리는 못 맡긴다.** 파티가 비면 야생과 마주쳤을 때 내보낼
   * 것이 없다 — 원작이 "싸울 포켓몬이 없어집니다!"로 막는 자리다.
   * 자리가 없거나 그 한 마리면 null
   */
  depositMon: (index: number) => BoxSpot | null
  /** 박스 한 마리를 파티로 꺼낸다. 파티가 6마리면 false */
  withdrawMon: (at: BoxSpot) => boolean
  /** 박스 안에서, 또는 박스끼리 자리를 바꾼다 */
  swapBoxSlots: (a: BoxSpot, b: BoxSpot) => void
  /**
   * 박스 한 칸을 통째로 갈아 끼운다.
   *
   * 도구를 옮길 때 쓴다 (PARITY §5 `pc_boxes`) — 마리는 그대로고 지닌 물건만
   * 바뀌므로 자리바꿈이 아니라 덮어쓰기다
   */
  setBoxSlot: (at: BoxSpot, mon: PokemonInstance | null) => void
  /** 파티 한 자리를 통째로 갈아 끼운다 */
  setPartySlot: (slot: number, mon: PokemonInstance) => void
  /** 부활 지점을 옮긴다. 포켓몬센터에 들어서면 씬이 부른다 */
  setHealSpot: (index: number) => void
  /** 공중날기 자리를 연다 */
  unlockFly: (index: number) => void
  /**
   * 파티 전원을 회복한다 — 포켓몬센터가 하는 일이다.
   *
   * HP 최댓값은 종족값 표가 있어야 나오고 그 표는 비동기로 온다. 그래서
   * **계산은 바깥이 하고** 여기서는 받은 값을 넣기만 한다
   */
  healParty: (full: (mon: PokemonInstance) => { hp: number; pp: number[] }) => void
  /**
   * 그 자리의 상태이상만 바꾼다 (`Pokemon_SetValue(MON_DATA_STATUS)`).
   *
   * 필드에서 독이 풀리는 자리가 여기다 (`Pokemon_TrySurvivePoison`) —
   * 배틀은 제 상태를 따로 들고 끝날 때 여기로 되돌려 놓는다
   */
  setStatus: (slot: number, status: Status) => void
  /**
   * 별명을 바꾼다 (`OpenPokemonNamingScreen`).
   *
   * 빈 이름은 **안 지은 것**이다 — 원작도 이름을 비우면 종족 이름으로
   * 되돌리므로, 우리 개체의 `nickname`을 지워 두면 화면이 종족 이름을 쓴다
   */
  renameMon: (slot: number, nickname: string) => void
  /**
   * 리포트를 쓴다. **디스크로 나가는 유일한 문이다.**
   *
   * 자리는 인자로 받는다 — 좌표는 프레임 상태(`worldState`)에 있고 이 스토어가
   * 그것을 알면 저빈도/고빈도 경계가 무너진다
   */
  report: (position: SaveData['position']) => Promise<ReportOutcome>
  /** 리포트를 읽어 그 자리에서 이어한다. 없으면 false */
  /**
   * 자동 저장 칸에 한 벌 쓴다 (`state/report`의 `AUTO` · `scene/autosave`). 리포트 칸도 파일도 안 건드린다
   */
  autosave: (position: SaveData['position']) => Promise<{ saved: boolean, why?: string, failed?: true }>
  /** 리포트(기본)나 자동 저장을 스토어로 붓는다 */
  loadReport: (from?: 'report' | 'auto') => Promise<boolean>
  /**
   * **지금 메모리의 판**을 `.rpsave` 파일로 받는다 — 저장소를 안 읽고 안 쓴다.
   *
   * 리포트 쓰기가 실패한 뒤의 대피로다(`ui/menu/SaveScreen`의 `failed` 단계). `exportReport`는 저장소에 **있던** 리포트를
   * 주므로 못 쓴 판을 밖으로 꺼내지 못한다. 스크립트 플래그는 부르는 쪽이 먼저 끌어온다(`commitScriptState` — `report`와 같은 차례)
   */
  exportCurrent: (position: SaveData['position']) => ExportOutcome
  /**
   * 지금 리포트를 `.rpsave` 파일로 받는다.
   *
   * 못 읽는 리포트여도 **원본 그대로** 내보낸다 — 버리는 것보다 낫다
   */
  exportReport: () => Promise<ExportOutcome>
  /** 파일을 열어 보기만 한다. 아직 아무것도 안 바꾼다 */
  /**
   * ⚠️ **비동기다.** 이주기(`save/migrate`)가 zod를 끌고 오는데 타이틀이 이
   * 스토어를 정적으로 닿아서 그대로 첫 화면 예산에 얹힌다 (실측 gzip 19.4kB ·
   * DEPLOY.md §2). 파일을 고른 뒤에 도는 자리라 그때 받으면 된다
   */
  previewImport: (text: string) => Promise<ImportPreview>
  /** 미리 본 것을 실제로 들인다. 실패하면 기존 리포트는 그대로다 */
  commitImport: (preview: ImportPreview & { ok: true }) => Promise<ImportOutcome>
  /**
   * 지우기 직전에 남겨 둔 한 벌을 **열어 보기만** 한다 (REPAIR.md §10).
   *
   * ⚠️ **여기서는 아무것도 안 바꾼다.** 사람이 보고 정할 것을 돌려줄 뿐이고,
   * 덮는 것은 `restoreBackup`이다
   */
  previewBackup: () => Promise<BackupPreview>
  /**
   * 그 한 벌을 현재 슬롯으로 되돌린다.
   *
   * ⚠️ **되찾는 동안 백업 슬롯을 건드리지 않는다.** `resetSave`·`commitImport`가
   * 쓰는 `backupBeforeOverwrite`는 현재 슬롯을 백업 슬롯에 **복사한다** — 그
   * 길로 오면 지금 되찾으려는 그 한 벌이 덮인다. 여기서는 현재 슬롯을 **파일로만**
   * 지킨다 (`backupBeforeOverwrite(false)`)
   */
  restoreBackup: (save: SaveData) => Promise<RestoreOutcome>
  /** 그 한 벌을 `.rpsave` 파일로 받는다. 못 읽는 것도 원본 그대로 나간다 */
  exportBackup: () => Promise<ExportOutcome>
  /**
   * 처음부터. 리포트도 같이 지운다 — 안 지우면 다음에 켤 때 옛 판이 되살아난다.
   *
   * ⚠️ **지우기 전에 백업을 시도한다** (IMPORT.md §11 끝). 파일 다운로드와
   * IndexedDB 백업 슬롯 둘 다 — 둘 중 하나는 남을 확률을 올린다
   */
  /** 지웠으면 true. 읽기 전용 탭(다른 탭이 저장소를 쥠)이면 아무것도 안 지우고 false (`state/writerLock`) */
  resetSave: (options?: { backup?: boolean }) => Promise<boolean>
}

/** 리포트 한 번의 결과. **내부 저장과 파일 백업이 따로다** (IMPORT.md §10) */
interface ReportOutcome {
  saved: boolean
  /** 내부 저장이 실패한 이유. 성공이면 없다 */
  why?: string
  /**
   * 파일 다운로드를 시작했는가. 막혀도 위의 `saved`를 취소하지 않는다.
   *
   * ⚠️ **내부 저장이 실패해도 시도한다** — 그때는 이 파일이 지금 판의 유일한 한 벌이다 (REPAIR §183)
   */
  backup: DownloadOutcome
  fileName: string
}

type ExportOutcome =
  | { kind: 'none' }
  | { kind: 'done'; outcome: DownloadOutcome; fileName: string; raw: boolean }

export type ImportPreview =
  | { ok: false; why: string }
  | {
      ok: true
      envelope: PortableSave
      save: SaveData
      migrated: boolean
      contract: Compatibility
    }

type ImportOutcome =
  | {
      ok: true
      backedUp: DownloadOutcome
      /**
       * 덮기 전 리포트를 백업 슬롯에 옮겼는가 — 「백업에서 되찾기」에서 파일로 받을 수 있다.
       * 백업에 같은 모험의 같거나 더 긴 한 벌이 있으면 안 옮긴다(`backupReportUnlessKept`) — 그때 리포트는 파일로만 나간다
       */
      slotted: boolean
    }
  | { ok: false; why: string }

/**
 * 백업 슬롯을 열어 본 결과 (REPAIR.md §10).
 *
 * ⚠️ **「없다」와 「못 읽는다」를 안 뭉친다.** 없으면 되찾기 화면 자체를 안 열고,
 * 못 읽으면 **열되 현재 슬롯에는 안 쓴다** — 파일로 돌려주는 것만 한다.
 * 저장된 리포트를 읽을 때와 같은 갈래다 (`state/report.ts`의 `ReportRead`)
 */
export type BackupPreview =
  | { kind: 'none' }
  | {
      kind: 'ok'
      save: SaveData
      /** 옛 판이라 지금 판으로 옮겨서 읽었는가 */
      migrated: boolean
    }
  | {
      kind: 'unreadable'
      /** 사람에게 보일 한 줄. 왜 못 읽는지가 할 일을 가른다 */
      why: string
      /** 미래 판이면 그 번호. 「지금 판보다 새것」을 화면이 말할 수 있어야 한다 */
      found: number | null
    }

type RestoreOutcome =
  | {
      ok: true
      /** 덮이기 전의 현재 리포트를 파일로 받았는가. 막혀도 되찾기는 끝난 것이다 */
      backedUp: DownloadOutcome
    }
  | { ok: false; why: string }

/**
 * 이 메모리 판이 **아무 모험도 아닌 빈 판**인가 — 스토어가 처음 선 그대로(`createNewSave`)인 판이다.
 *
 * 리포트를 찾았는데 없었거나(`loadReport`가 false), 지운 직후(`resetSave`)의 스토어가 이 모양이다. 이것이 저장 칸에
 * 쓰이면 하던 모험이 빈 판으로 덮인다 (REPAIR §180).
 *
 * - 새 모험은 `startNewGame`이 이름과 시작 시각을 찍으므로 안 걸린다
 * - 옛 리포트(이주로 `adventureStartedAt: null`)는 `loaded`가 참이라 안 걸린다
 * - 개발 손잡이로 파티만 채운 판도 안 걸린다 — 넷 다 처음 그대로일 때만 빈 판이다
 */
export function isBlankGame(s: {
  loaded: boolean
  trainer: { name: string; adventureStartedAt: number | null }
  party: readonly unknown[]
}): boolean {
  return !s.loaded && s.trainer.adventureStartedAt === null && s.party.length === 0 && s.trainer.name === ''
}

/**
 * 이 메모리 판을 **자동 저장 칸에 쓰면 안 되는 까닭**. 써도 되면 null.
 *
 * 쓸 수 있는 판은 둘뿐이다 — 저장에서 부은 판(`loaded`), 그리고 새 게임 초기화가 **끝난** 판. 그 밖의 것이 칸에 닿으면
 * 타이틀에는 「더 최근 자동 저장」으로 보이고, 고르면 하던 모험 대신 그것이 열린다.
 *
 * - 아직 저장소를 안 찾아봤다(`hydrated` 전) — 스토어는 빈 판이거나 무엇이 부어질지 모른다
 * - 빈 판이다 (`isBlankGame`)
 * - 새 게임 초기화가 아직이다(`pendingInit`) — 플래그가 0인 채로 쓰이면, 이어할 때는 `loaded`라 초기화 스크립트가 다시
 *   안 돌아 숨어야 할 사람들이 다 서 있는 판이 된다 (`scene/MapStreamer`의 `initNewGame` 갈래)
 *
 * `scene/autosave`의 `whyNotSaveNow`와 아래 `autosave` 액션이 같이 본다 — 앞은 「지금 써도 되는 순간인가」고
 * 여기는 「쓸 만한 판인가」다. 까닭 문자열은 콘솔 · 진단용이다
 */
export function unsavableWhy(
  s: Parameters<typeof isBlankGame>[0] & { hydrated: boolean; pendingInit: boolean },
): string | null {
  if (!s.hydrated) return '판을 아직 안 읽었다'
  if (isBlankGame(s)) return '빈 판이다'
  if (s.pendingInit) return '새 게임 초기화가 아직 안 끝났다'
  return null
}

/**
 * 이 탭의 메모리 판을 **마지막으로 통째로 갈아 끼운 시각** (epoch ms). 한 번도 없으면 null.
 *
 * 저장에서 붓거나 · 파일을 들이거나 · 백업에서 되찾거나 · 새 판을 열 때 적는다. 읽기 전용이던 탭이 쓰는 탭을 이어받을
 * 때 「그 뒤로 다른 탭이 저장소에 썼는가」를 가르는 자다 (`state/writerLock`의 `setStaleProbe`)
 */
let pouredAt: number | null = null
function markPoured(): void { pouredAt = Date.now() }

// ⚠️ **읽기 전용이 된 시각이 아니라 판을 부은 시각과 견준다.** 탭을 새로 열면 먼저 있던 탭이 숨으면서 자동 저장을
// 쓰는데(`scene/autosave`의 `onHidden`), 그 쓰기는 새 탭이 읽기 전용이 된 뒤 · 새 탭이 판을 붓기 전에 떨어질 수 있다 —
// 읽기 전용 시각으로 재면 그 자동 저장까지 읽고 이어 간 멀쩡한 탭이 옛 판으로 몰린다(차례는 코드로 따진 것이고
// 브라우저에서 재지는 않았다). 부은 **뒤에** 저장소가 바뀌었을 때만 옛 판이다. 부은 판이 없으면(타이틀 — 누를 때마다
// 새로 읽는다) 지킬 것이 없다
setStaleProbe(async (readerSince) => {
  if (pouredAt === null || !useSaveStore.getState().hydrated) return false
  const t = await readSaveTimes()
  return Math.max(t.report ?? 0, t.auto ?? 0) > Math.max(readerSince, pouredAt)
})

/**
 * 인트로가 끝났다. 이름·성별·라이벌 이름을 적고 판을 연다.
 *
 * 플래그는 **여기서 안 세운다** — 필드가 뜰 때 `scripts_init_new_game`이 돈다
 * (`MapStreamer`). 그 표를 손으로 옮기면 130여 줄을 베끼는 것이고, 우리는 이미
 * 그 바이트코드를 싣고 있다
 *
 * 모험을 시작한 때도 여기서 찍는다 — 원작은 새 게임의 세이브를 비울 때 그 시각을 적는다(`GameTime_Clear`).
 * `createNewSave`는 찍지 않는다: 확인용 세이브를 구울 때마다 바이트가 바뀌면 안 된다
 */
export function startNewGame(
  who: { name: string; gender: TrainerInfo['gender']; rivalName: string },
): void {
  const fresh = createNewSave()
  useSaveStore.setState({
    ...fresh,
    trainer: {
      ...fresh.trainer, name: who.name, gender: who.gender,
      adventureStartedAt: fresh.trainer.adventureStartedAt ?? Date.now(),
    },
    rivalName: who.rivalName,
    hydrated: true,
    loaded: false,
    /** 필드가 뜨면 새 게임 초기화를 돌려야 한다 */
    pendingInit: true,
  })
  markPoured()
}

/**
 * 이 한 마리를 빼면 싸울 것이 없어지는가 (`BoxAppMan_OnLastAliveMon`).
 *
 * ⚠️ **마릿수가 아니라 살아 있는 수를 센다.** "여섯 마리 중 다섯이 기절"이면
 * 남은 하나를 못 맡긴다. 거꾸로 **기절한 마리는 하나뿐이어도 맡길 수 있다** —
 * 원작이 옮기려는 그 마리의 HP까지 함께 보기 때문이다
 */
function lastAliveMon(party: readonly PokemonInstance[], index: number): boolean {
  if ((party[index]?.hp ?? 0) <= 0) return false
  return party.filter((mon) => mon.hp > 0).length < 2
}

/** 상태 필드만. 액션은 저장하지 않는다 */
function snapshot(s: SaveStore, position: SaveData['position']): SaveData {
  return {
    version: SAVE_VERSION,
    trainer: s.trainer,
    rivalName: s.rivalName,
    party: s.party,
    boxes: s.boxes,
    currentBox: s.currentBox,
    wallpapers: s.wallpapers,
    unlockedWallpapers: s.unlockedWallpapers,
    boxNames: s.boxNames,
    // ⚠️ **빈 칸(도구 0 · 개수 0)은 적지 않는다.** 하나라도 섞이면 스키마가 리포트 전체를 거절해 그 뒤로 영영 못 쓴다
    // (REPAIR §154 — 숨은 도구가 값 없이 돌던 때). 넣는 쪽(`bag.addItem`)도 막지만, 이미 든 판을 구하는 자리다
    bag: s.bag.map((pocket) => pocket.filter((slot) => slot.item >= 1 && slot.count >= 1)),
    badges: s.badges,
    pokedex: s.pokedex,
    nationalDex: s.nationalDex,
    flags: s.flags,
    vars: s.vars,
    position,
    money: s.money,
    healSpot: s.healSpot,
    flySpots: s.flySpots,
    runningShoes: s.runningShoes,
    steps: s.steps,
    exit: s.exit,
    flute: s.flute,
    daily: s.daily,
    daycare: s.daycare,
    roamers: s.roamers,
    recentRoutes: s.recentRoutes,
    journal: s.journal,
    poketch: s.poketch,
    distortion: s.distortion,
    hallOfFame: s.hallOfFame,
    coins: s.coins,
    records: s.records,
    registeredItem: s.registeredItem,
    battlePoints: s.battlePoints,
    factory: s.factory,
    // 스키마와 같은 자리에 둔다. 차례가 달라도 저장은 된다 — 쓰기 전에 스키마
    // 모양으로 다시 세운다 (`state/report.ts`의 `writeReportVerified`)
    honeyTrees: s.honeyTrees,
    radar: s.radar,
    berryPatches: s.berryPatches,
    safari: s.safari,
    fashionCase: s.fashionCase,
    sealCase: s.sealCase,
    capsules: s.capsules,
    siwonGiven: s.siwonGiven,
    siwonMet: s.siwonMet,
    mailbox: s.mailbox,
    easyChatUnlocks: s.easyChatUnlocks,
    hourPin: s.hourPin,
    mapFeatures: s.mapFeatures,
    chatotCry: s.chatotCry,
  }
}

export const useSaveStore = create<SaveStore>()(
    (set) => ({
      ...createNewSave(),
      hydrated: false,
      loaded: false,
      pendingInit: false,

      markSeen: (dexNo) =>
        set((s) => ({ pokedex: { ...s.pokedex, seen: dexSet(s.pokedex.seen, dexNo) } })),

      obtainNationalDex: () => { set({ nationalDex: true }) },

      markCaught: (dexNo) =>
        set((s) => ({
          pokedex: {
            ...s.pokedex,
            seen: dexSet(s.pokedex.seen, dexNo), // 잡았으면 본 것이기도 하다
            caught: dexSet(s.pokedex.caught, dexNo),
            // 잡은 것도 「상대해 봤다」다. BDSP의 상성 표시가 그 둘을 같이 본다
            battled: dexSet(s.pokedex.battled, dexNo),
          },
        })),

      markBattled: (dexNo) =>
        set((s) => ({
          pokedex: {
            ...s.pokedex,
            seen: dexSet(s.pokedex.seen, dexNo),
            battled: dexSet(s.pokedex.battled, dexNo),
          },
        })),

      /**
       * 안농 글자를 하나 봤다 (`SetUnownForm`).
       *
       * 야생으로 만난 순간에 적는다 — 잡을 필요가 없다. **본 차례가 남는다**
       */
      markUnownForm: (form) =>
        set((s) => ({
          pokedex: { ...s.pokedex, unownForms: [...seeUnownForm(s.pokedex.unownForms, form)] },
        })),

      // 복사해서 넣는다 — 엔진 쪽 배열은 프레임마다 제자리에서 바뀌므로
      // 그대로 두면 스토어가 변화를 못 보고 저장도 안 된다
      commitScriptState: (vars, flags) =>
        set({ vars: Uint16Array.from(vars), flags: Uint8Array.from(flags) }),

      addPlaytime: (ms) =>
        set((s) => ({ trainer: { ...s.trainer, playtimeMs: addPlaytimeCapped(s.trainer.playtimeMs, ms) } })),

      addItem: (pocket, item, count) => {
        const next = addItem(useSaveStore.getState().bag, pocket, item, count)
        if (next === null) return false
        set({ bag: next })
        return true
      },

      removeItem: (pocket, item, count) => {
        const next = removeItem(useSaveStore.getState().bag, pocket, item, count)
        if (next === null) return false
        set({ bag: next })
        return true
      },

      addMoney: (amount) =>
        set((s) => ({ money: Math.min(MAX_MONEY, s.money + amount) })),

      swapParty: (a, b) =>
        set((st) => {
          if (a === b || a < 0 || b < 0 || a >= st.party.length || b >= st.party.length) return st
          const party = [...st.party]
          const held = party[a]!
          party[a] = party[b]!
          party[b] = held
          return { party }
        }),

      setCurrentBox: (box) => {
        set({ currentBox: ((box % BOX_COUNT) + BOX_COUNT) % BOX_COUNT })
      },

      depositMon: (index) => {
        const st = useSaveStore.getState()
        const mon = st.party[index]
        if (!mon || lastAliveMon(st.party, index)) return null
        const put = storeInBox(st.boxes, st.currentBox, mon)
        if (put === null) return null
        set({ boxes: put.boxes, party: st.party.filter((_, i) => i !== index) })
        return put.at
      },

      withdrawMon: (at) => {
        const st = useSaveStore.getState()
        const mon = st.boxes[at.box]?.[at.slot]
        if (!mon || st.party.length >= PARTY_MAX) return false
        set({ boxes: withSlot(st.boxes, at, null), party: [...st.party, mon] })
        return true
      },

      swapBoxSlots: (a, b) => {
        set((st) => ({ boxes: swapSlots(st.boxes, a, b) }))
      },

      setBoxSlot: (at, mon) => {
        set((st) => ({ boxes: withSlot(st.boxes, at, mon) }))
      },

      setPartySlot: (slot, mon) => {
        set((st) => ({ party: st.party.map((m, i) => (i === slot ? mon : m)) }))
      },

      addToParty: (mon) => {
        set((st) => (st.party.length >= PARTY_MAX ? st : { party: [...st.party, mon] }))
      },

      giveSiwonGift: () => { set((st) => ({ siwonGiven: st.siwonGiven + 1 })) },
      meetSiwon: () => { set({ siwonMet: true }) },
      setMapFeatures: (value) => { set({ mapFeatures: value }) },

      renameMon: (slot, nickname) => {
        set((st) => ({
          party: st.party.map((mon, i) => (
            i === slot ? { ...mon, nickname: nickname || null } : mon)),
        }))
      },

      setStatus: (slot, status) => {
        set((st) => ({
          party: st.party.map((mon, i) => (i === slot ? { ...mon, status, statusTurns: 0 } : mon)),
        }))
      },

      addFriendship: (slot, amount, bonus) => {
        set((st) => ({
          party: st.party.map((mon, i) => {
            if (i !== slot) return mon
            // 보정은 `Pokemon_UpdateFriendship` 그대로다 — 올라갈 때만 붙는다
            const delta = withFriendshipBonus(amount, {
              ball: mon.ball,
              eggLocation: NO_EGG_LOCATION,
              mapId: bonus?.mapId ?? -1,
              soothing: bonus?.soothing ?? false,
            })
            return { ...mon, friendship: clampFriendship(mon.friendship + delta) }
          }),
        }))
      },

      giveBadge: (badge) => { set((st) => ({ badges: st.badges | (1 << badge) })) },

      setHealSpot: (index) => { set({ healSpot: index }) },

      unlockFly: (index) =>
        set((st) => ({ flySpots: st.flySpots | (1 << index) })),

      healParty: (full) =>
        set((st) => ({
          party: st.party.map((mon) => {
            const { hp, pp } = full(mon)
            return {
              ...mon,
              hp,
              status: 'ok' as const,
              moves: mon.moves.map((slot, i) => ({ ...slot, pp: pp[i] ?? slot.pp })),
            }
          }),
        })),

      spendMoney: (amount) => {
        const { money } = useSaveStore.getState()
        if (money < amount) return false
        set({ money: money - amount })
        return true
      },

      report: async (position) => {
        const data = snapshot(useSaveStore.getState(), position)
        const at = new Date()
        const fileName = saveFileName(data.trainer.name, at)

        // ⚠️ **진행을 잃는 덮기면 칸을 백업 슬롯에 먼저 옮긴다** (`state/report`의 `backupBeforeLosing`). `/intro`를 주소로 열어
        // 시작한 새 판이 하던 모험의 리포트를 덮는 길이다 — 리포트 화면이 「덮어써도 괜찮습니까」를 묻지만(`ui/menu/SaveScreen`),
        // 답한 뒤에도 「백업에서 되찾기」로 돌아갈 한 벌을 남긴다. 옮기다 실패해도 쓰기는 막지 않는다
        if (canWrite()) await backupBeforeLosing('report', data.trainer, SAVE_VERSION).catch(() => false)
        const written = await writeReportVerified(data)
        if (!written.ok) {
          // ⚠️ **못 썼어도 지금 판을 파일로 낸다** (REPAIR §183). 여기서 그냥 돌아가면 몇 시간 한 판을 밖으로 꺼낼 길이
          // 없다 — 저장소에 있는 것은 옛 리포트고(`exportReport`가 주는 것), 지금 판은 이 탭의 메모리에만 있다.
          // 성공 길의 차례(내부 저장 → 파일)는 그대로다: 이 파일은 실패가 정해진 **뒤**에 나간다
          return { saved: false, why: written.why, backup: downloadSnapshot(data, at, fileName), fileName }
        }
        set({ position, loaded: true })

        // ⚠️ **내부 저장이 끝난 뒤에 받는다.** 순서를 뒤집으면 다운로드가 막혔을 때
        // 리포트까지 실패한 것처럼 보인다 — 둘은 별개의 성공이다 (IMPORT.md §10)
        return { saved: true, backup: downloadPortable(buildPortable(data, at), fileName), fileName }
      },

      autosave: async (position) => {
        // ⚠️ **쓸 만한 판이 아니면 칸에 안 닿는다** (`unsavableWhy` · REPAIR §180). 자동 저장 칸으로 가는 문은 이 액션
        // 하나라(`writeAutosaveVerified`를 부르는 곳이 여기뿐이다) 부르는 쪽이 무엇을 빠뜨려도 여기서 멎는다
        //
        // 읽기 전용 탭은 그 까닭을 먼저 말한다 — 판이 어떻든 이 탭은 못 쓰고, 사람이 할 일도 그쪽에 있다
        if (!canWrite()) return { saved: false, why: refusalWhy() }
        const now = useSaveStore.getState()
        const unsavable = unsavableWhy(now)
        if (unsavable !== null) return { saved: false, why: unsavable }
        // ⚠️ **리포트를 한 번도 안 쓴 새 모험은 남의 판이 든 칸을 안 덮는다.** 새 모험은 「시작」이 확인을 받고 두 칸을
        // 지운 뒤에 열리므로(`resetSave`) 평소에는 칸이 비었거나 제 자동 저장뿐이다. 그 걸음 없이 열린 새 판 — `/intro`를
        // 주소로 새로 열었거나, 필드에서 브라우저 「뒤로」로 오프닝에 돌아가 다시 끝낸 판 — 이 숨는 순간 하던 모험의
        // 자동 저장을 물음 없이 덮게 된다(두 길 다 코드로 따진 것이고 브라우저에서 재지는 않았다). 리포트를 쓰면(`loaded`)
        // 그것이 사람이 고른 것이라 그 뒤로는 묻지 않는다.
        //
        // 스냅숏은 묻기 **전에** 뜬다 — 자리(`position`)를 받은 그 순간의 판이어야 한다
        const data = snapshot(now, position)
        if (!now.loaded && await slotsHoldAnotherAdventure(now.trainer)) {
          return { saved: false, why: '지우지 않은 다른 모험의 저장이 칸에 남아 있다' }
        }
        // ⚠️ **더 오래 한 자동 저장을 덮기 전에는 백업 슬롯에 먼저 옮긴다** — 타이틀에서 「리포트에서 이어하기」를 고른 판의 첫
        // 자동 저장이 더 최근인 자동 저장을 덮는 길이다(REPAIR §181). 평소 자동 저장은 플레이 시간이 늘기만 해서 안 걸린다
        await backupBeforeLosing('auto', data.trainer, SAVE_VERSION).catch(() => false)
        const written = await writeAutosaveVerified(data)
        // `failed` — 거절(읽기 전용 탭 · 쓸 수 없는 판 · 남의 모험)이 아니라 **써 보다 실패했다**. `scene/autosave`가 이것만 센다
        return written.ok ? { saved: true } : { saved: false, why: written.why, failed: true }
      },

      loadReport: async (from = 'report') => {
        const data = from === 'auto'
          ? await readAutosaveDetailed(SAVE_VERSION).then((got) => (got.kind === 'ok' ? got.save : null))
          : await readReport(SAVE_VERSION)
        set({ hydrated: true })
        if (!data) return false
        // ⚠️ **새 판 표식을 내린다** — 가져오기·되찾기와 같다. 남아 있으면 필드가 뜰 때
        // 불러온 판 위에서 `scripts_init_new_game`이 돌아 플래그를 새 게임 것으로 덮는다
        set({ ...data, loaded: true, pendingInit: false })
        markPoured()
        return true
      },

      exportCurrent: (position) => {
        const data = snapshot(useSaveStore.getState(), position)
        const at = new Date()
        const fileName = saveFileName(data.trainer.name, at)
        return { kind: 'done', fileName, raw: false, outcome: downloadSnapshot(data, at, fileName) }
      },

      exportReport: async () => {
        // ⚠️ **더 최근인 자동 저장이 있으면 그쪽을 내보낸다.** 타이틀의 「이어하기」는 리포트를 열지만 탭이
        // 죽은 사람이 잃은 것은 자동 저장 쪽의 진행이다 — 리포트만 받으면 그 진행은 어디에도 안 남는다
        const auto = await newerAutosave()
        const got: Awaited<ReturnType<typeof readReportDetailed>> = auto !== null
          ? { kind: 'ok', save: auto, migrated: false }
          : await readReportDetailed(SAVE_VERSION)
        if (got.kind === 'none') return { kind: 'none' }
        const at = new Date()
        if (got.kind === 'ok') {
          const name = saveFileName(got.save.trainer.name, at)
          return {
            kind: 'done', fileName: name, raw: false,
            outcome: downloadPortable(buildPortable(got.save, at), name),
          }
        }
        // 못 읽는 리포트도 **버리지 않는다.** 원본 그대로 파일로 돌려준다
        const found = got.reason.kind === 'invalid' ? (got.reason.found ?? 0) : got.reason.found
        const name = saveFileName('복구', at)
        return {
          kind: 'done', fileName: name, raw: true,
          outcome: downloadPortable(buildPortableRaw(got.raw, found, at), name),
        }
      },

      previewImport: async (text) => {
        const parsed = parsePortable(text)
        if (!parsed.ok) return { ok: false, why: explainFailure(parsed.fail) }

        const { migrateSave } = await import('./save/migrate')
        const moved = migrateSave(parsed.data, SAVE_VERSION)
        if (moved.kind === 'too-new') {
          return { ok: false, why: '더 새로운 버전에서 만든 리포트입니다. 그 버전에서 열어 주세요' }
        }
        if (moved.kind === 'unsupported-old') {
          return {
            ok: false,
            why: `너무 옛 리포트라 옮길 수 없습니다 (버전 ${String(moved.found)}). `
              + '원본 파일은 그대로 보관해 주세요',
          }
        }
        if (moved.kind === 'invalid') return { ok: false, why: `내용이 어긋납니다 — ${moved.why}` }

        return {
          ok: true,
          envelope: parsed.envelope,
          save: moved.save,
          migrated: moved.migrated,
          contract: compareContract(parsed.envelope.contentContract),
        }
      },

      commitImport: async (preview) => {
        if (!canWrite()) return { ok: false, why: refusalWhy() }
        // ⚠️ **덮기 전에 지금 것을 먼저 받는다** (IMPORT.md §11-8). 여기서
        // 실패해도 들이는 것을 막지는 않는다 — 막으면 다운로드가 차단된 브라우저에서
        // 영영 못 들인다
        // 백업에 같은 모험의 더 긴 한 벌이 있으면 그것을 지킨다 — 지금 리포트는 파일로 나간다 (REPAIR §199 ②)
        const { file: backedUp, slotted } = await backupBeforeOverwrite(true, false, true)

        const written = await writeReportVerified(preview.save)
        // 실패하면 기존 리포트는 **한 바이트도 안 바뀐 채로** 남는다
        if (!written.ok) return { ok: false, why: written.why }

        set({ ...preview.save, hydrated: true, loaded: true, pendingInit: false })
        markPoured()
        return { ok: true, backedUp, slotted }
      },

      previewBackup: async () => {
        const got = await readBackupDetailed(SAVE_VERSION)
        if (got.kind === 'none') return { kind: 'none' }
        if (got.kind === 'ok') return { kind: 'ok', save: got.save, migrated: got.migrated }
        // ⚠️ **못 읽는 백업도 버리지 않는다.** 파일로는 그대로 나갈 수 있다 —
        // 왜 못 읽는지가 사람이 할 일을 가르므로 갈래마다 다른 말을 한다
        return { kind: 'unreadable', why: explainBackup(got.reason), found: got.reason.found }
      },

      restoreBackup: async (save) => {
        if (!canWrite()) return { ok: false, why: refusalWhy() }
        // ⚠️ **파일로만 지킨다.** 백업 슬롯에도 한 벌 옮기는 평소 길로 가면
        // 지금 되찾으려는 그 한 벌이 **현재 리포트로 덮인다**
        const { file: backedUp } = await backupBeforeOverwrite(false)

        // 검증하는 쓰기 하나만 쓴다 — 임시 슬롯에 쓰고 되읽어 체크섬까지 맞춘
        // 뒤에야 현재 슬롯이 바뀐다. 여기서 실패하면 현재 슬롯도 백업 슬롯도
        // 한 바이트가 안 바뀐 채로 남는다
        const written = await writeReportVerified(save)
        if (!written.ok) return { ok: false, why: written.why }

        set({ ...save, hydrated: true, loaded: true, pendingInit: false })
        markPoured()
        return { ok: true, backedUp }
      },

      exportBackup: async () => {
        const got = await readBackupDetailed(SAVE_VERSION)
        if (got.kind === 'none') return { kind: 'none' }
        const at = new Date()
        if (got.kind === 'ok') {
          const name = saveFileName(got.save.trainer.name, at)
          return {
            kind: 'done', fileName: name, raw: false,
            outcome: downloadPortable(buildPortable(got.save, at), name),
          }
        }
        const found = got.reason.kind === 'invalid' ? (got.reason.found ?? 0) : got.reason.found
        const name = saveFileName('복구', at)
        return {
          kind: 'done', fileName: name, raw: true,
          outcome: downloadPortable(buildPortableRaw(got.raw, found, at), name),
        }
      },

      resetSave: async (options) => {
        // 다른 탭이 저장소를 쥐고 있으면 지우지 않는다 — 그 탭의 진행을 이 탭이 지우게 되므로
        if (!canWrite()) return false
        if (options?.backup !== false) await backupBeforeOverwrite(true, true)
        await clearReport()
        // 옛 판의 자동 저장이 새 모험보다 「더 최근」으로 타이틀에 남지 않게 같이 지운다
        await clearAutosave().catch(() => undefined)
        set({ ...createNewSave(), hydrated: true, loaded: false })
        markPoured()
        return true
      },
    }),
)

/**
 * 메모리 판 한 벌을 파일로 낸다 — 내부 저장이 실패했을 때의 대피로 (`report` · `exportCurrent`).
 *
 * ⚠️ **스키마를 어기는 판도 그대로 담는다.** 스키마 위반은 쓰기가 실패하는 까닭 가운데 하나고(REPAIR §154), 그 판을
 * 거르면 대피로가 바로 그 사람에게만 닫힌다. 봉투는 스키마를 안 본다(`buildPortable`) — 들일 때 이주기가 본다.
 * 봉투를 짓다 던지면(코덱이 못 옮기는 값) 막힌 것으로 돌려준다: 부르는 쪽은 「못 받았다」만 알면 된다
 */
function downloadSnapshot(data: SaveData, at: Date, fileName: string): DownloadOutcome {
  try {
    return downloadPortable(buildPortable(data, at), fileName)
  } catch (e) {
    return { started: false, why: 'blocked', detail: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * 지우거나 덮기 직전의 백업 (IMPORT.md §11-8).
 *
 * 두 벌을 남긴다 — 파일과 IndexedDB 백업 슬롯. 파일이 최종 보험이지만
 * 브라우저가 반복 다운로드를 막을 수 있고, 백업 슬롯은 사이트 데이터를 통째로
 * 지우면 같이 사라진다. 둘 다 완전하지 않아서 둘 다 한다.
 *
 * ⚠️ **백업 슬롯에 옮기는 것을 끌 수 있어야 한다** (`toSlot`). 백업에서
 * 되찾는 길에서는 그 복사가 **되찾으려는 바로 그 한 벌을 덮는다** — 현재
 * 리포트를 백업 슬롯에 쓰는 것이 이 함수가 하는 일이기 때문이다.
 * 그 길에서는 파일 한 벌만 남기고, 백업 슬롯은 손대지 않는다 (`restoreBackup`)
 *
 * 돌려주는 것 둘 — `file`은 파일 받기(하나라도 못 받았으면 못 받은 쪽), `slotted`는 이번에 백업 슬롯에 한 벌 옮겼는가.
 * 받기가 막혔을 때 덮기 전 판이 백업 슬롯에 남았는지를 화면이 말할 수 있게 한다 (`commitImport`)
 * ⚠️ `slotted`는 「슬롯에 무엇이든 옮겼다」이다 — `withAuto`(`resetSave`)에서는 리포트가 아니라 더 최근인 자동 저장이 옮겨졌을 수 있다(그 길은 지금 이 값을 안 읽는다)
 */
async function backupBeforeOverwrite(
  toSlot = true, withAuto = false, keepLongerBackup = false,
): Promise<{ file: DownloadOutcome; slotted: boolean }> {
  const got = await readReportDetailed(SAVE_VERSION)
  // ⚠️ **더 최근인 자동 저장도 같이 지킨다** (`withAuto` — 새 모험이 자동 저장을 지우는 길에서만 켠다).
  // 가져오기·되찾기는 자동 저장 칸을 안 건드리므로 거기서는 지킬 것이 없다
  //
  // ⚠️ **이 버전이 못 읽는 자동 저장도 지킨다** (REPAIR §181). 못 읽는 리포트는 원본 그대로 파일로 나가는데 자동 저장은
  // 읽힐 때만 지켜서, 못 읽는 자동 저장은 새 모험이 한 벌도 안 남기고 지웠다(코드로 따진 것이다). 같은 잣대로 맞춘다
  const auto: Awaited<ReturnType<typeof readAutosaveDetailed>> = withAuto ? await newerAutosaveDetailed() : { kind: 'none' }
  if (got.kind === 'none' && auto.kind === 'none') return { file: { started: false, why: 'no-dom' }, slotted: false }
  // 백업 슬롯은 한 칸이다 — 더 최근인 쪽이 들어가고, 덜 최근인 리포트는 파일로만 남는다.
  // 못 읽는 자동 저장은 리포트가 아예 없을 때만 슬롯에 든다: 「백업에서 되찾기」가 열 수 있는 것은 읽히는 한 벌이다
  const autoToSlot = auto.kind === 'ok' || (auto.kind === 'unreadable' && got.kind === 'none')
  const reportToSlot = keepLongerBackup ? backupReportUnlessKept : backupReport
  const slotted = toSlot
    && await (autoToSlot ? backupAutosave(SAVE_VERSION) : reportToSlot(SAVE_VERSION)).catch(() => false)
  const at = new Date()
  const outcomes: DownloadOutcome[] = []
  if (got.kind === 'ok') {
    outcomes.push(downloadPortable(buildPortable(got.save, at), saveFileName(got.save.trainer.name, at)))
  } else if (got.kind === 'unreadable') {
    const found = got.reason.kind === 'invalid' ? (got.reason.found ?? 0) : got.reason.found
    outcomes.push(downloadPortable(buildPortableRaw(got.raw, found, at), saveFileName('복구', at)))
  }
  if (auto.kind === 'ok') {
    outcomes.push(downloadPortable(buildPortable(auto.save, at), saveFileName(`${auto.save.trainer.name}-자동`, at)))
  } else if (auto.kind === 'unreadable') {
    const found = auto.reason.kind === 'invalid' ? (auto.reason.found ?? 0) : auto.reason.found
    outcomes.push(downloadPortable(buildPortableRaw(auto.raw, found, at), saveFileName('복구-자동', at)))
  }
  // 하나라도 못 받았으면 못 받은 쪽을 알린다
  return { file: outcomes.find((o) => !o.started) ?? { started: true }, slotted }
}

/**
 * 리포트보다 더 최근인 자동 저장을 **판정까지 붙여** 읽는다. 없거나 리포트가 같거나 더 최근이면 `none`.
 * 부등호는 타이틀 · 들머리와 같다 (`ui/screens/TitleScreen` · `app/coldEntry` — `report >= auto`면 리포트)
 */
async function newerAutosaveDetailed(): Promise<Awaited<ReturnType<typeof readAutosaveDetailed>>> {
  try {
    const t = await readSaveTimes()
    if (t.auto === null || (t.report !== null && t.report >= t.auto)) return { kind: 'none' }
    return await readAutosaveDetailed(SAVE_VERSION)
  } catch { return { kind: 'none' } }
}

/** 자동 저장이 리포트보다 더 최근이고 읽을 수 있으면 그 저장. 아니면 null (타이틀의 「자동 저장에서 이어하기」와 같은 판정) */
async function newerAutosave(): Promise<SaveData | null> {
  const got = await newerAutosaveDetailed()
  return got.kind === 'ok' ? got.save : null
}

/**
 * 백업을 왜 못 읽는가 — **사람이 할 일이 갈리므로 뭉치면 안 된다.**
 *
 * 미래 버전은 「더 새 버전에서 열어라」이고, 너무 옛 버전과 어긋난 내용은 「파일로
 * 받아 두고 보관해라」다. 셋 다 **현재 슬롯에는 안 쓴다**
 */
function explainBackup(reason: Exclude<MigrateResult, { kind: 'ok' }>): string {
  switch (reason.kind) {
    case 'too-new':
      return `더 새로운 버전(${String(reason.found)})에서 남긴 백업입니다. 그 버전에서 열어 주세요`
    case 'unsupported-old':
      return `너무 옛 백업이라 지금 버전으로 옮길 수 없습니다 (버전 ${String(reason.found)})`
    case 'invalid':
      return `백업의 내용이 어긋납니다 — ${reason.why}`
  }
}
