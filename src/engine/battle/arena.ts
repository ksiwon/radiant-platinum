// 어느 무대에서 싸우는가 (DATA.md §7.4)
//
// 원작 DS는 맵 헤더의 `battleBG` 다섯 비트로 배틀 2D 배경을 고른다. 593개 맵이
// 열여덟 가지를 쓴다 (`generated/battle_backgrounds.txt`의 스물넷 중 앞 열여덟).
// 우리는 2D 배경이 아니라 3D 무대를 세우므로, 그 번호로 **BDSP 무대**를 고른다.
//
// ⚠️ **어느 무대인지는 BDSP 롬이 적어 둔 것을 읽었다.** 우리가 텍스처 이름을 보고
// 짐작한 것이 아니다 — `Dpr/scriptableobjects/gamesettings`의 `ArenaInfo`에 무대
// 104벌이 **일본어 이름과 함께** 들어 있고(`草むら`·`洞窟`·`雪原`…), 같은 파일의
// `MapInfo`에 신오 658개 존이 각각 어느 무대를 쓰는지가 들어 있다. 아래 표의
// 근거는 그 둘이다.
//
// 이어 붙이는 데 쓴 자물쇠 셋:
//
//   ① **사천왕 다섯이 이름으로 1:1이다.** DS의 `BACKGROUND_AARON`…`CYNTHIA`가
//      BDSP의 `ポケモンリーグ（VS四天王リョウ）`…`（VSシロナ）` 다섯 벌과 그대로
//      맞는다 (충호·들국화·대엽·오엽·난천).
//   ② **실내 둘이 건물로 갈린다.** BDSP는 민가·트레이너스쿨에 `室内_木目`를,
//      포켓몬센터·프렌들리샵·포켓치사·TV국·도서관에 `室内_タイル`를 쓴다. 우리
//      `INDOORS_2`(73맵)의 첫 항목들이 바로 포켓치사(C01R0101~)와 TV국(C01R0201~)
//      이고, `INDOORS_1`(232맵)은 민가·체육관·게이트다.
//   ③ **같은 자리를 BDSP도 같은 무대로 부른다.** 하쿠타이의 숲 → `森`,
//      키사키시티 → `雪原`, 대습원 → `沼地`, 무쇠탄갱·천관산 → `洞窟`.
//
// 무대마다 `SizennotikaraWazaNo`(자연의 힘이 바뀌는 기술)와 `MinomuttiFormNo`
// (도롱마담의 겉모습)가 붙어 있는데, 이 둘은 원작 DS에도 **지형별로** 있다
// (`data/terrain/to_move.h`, `battle_system.c` 938줄). 세대가 달라 기술 번호까지
// 같지는 않지만 — DS는 씨폭탄·바위사태, BDSP는 에너지볼·파워젬 — 갈라지는 자리는
// 같다. 표를 고르고 나서 이 둘로 되짚어 봤고 어긋나는 데가 없었다.
import type { MapHeader } from '../map/world'
import { isSurfable } from '../map/zone'
import { BATTLE_FOV, SHOT_REACH } from './shots'
import { Terrain, terrainOf, type TerrainId } from './terrain'

/** 무대 한 벌 */
export interface Arena {
  /** `public/models/arena/<file>` */
  file: string
  /** BDSP가 이 무대에 붙여 둔 이름 (`ArenaInfo.Caption`) */
  caption: string
  /**
   * BDSP가 이 무대에 얹는 하늘 번들 (`ArenaInfo.SkyAssetBundleName`).
   *
   * ⚠️ **`s006`이 "하늘 없음"이다.** 우리가 정한 규칙이 아니라 롬에서 읽히는
   * 사실이다 — 무대 104벌 중 굴과 실내는 하나도 빠짐없이 `s006`을 쓰고
   * (`洞窟`·`室内_木目`·`室内_タイル`·`森の洋館`·사천왕 방 다섯), 야외는 저마다
   * 다른 하늘을 갖는다 (`草むら`→`s001`, `山岳`→`s008`, `雪原`→`s017`).
   * 그래서 이 한 값으로 하늘을 세울지 말지가 갈린다
   */
  sky: string
  /**
   * 발밑에서 여기까지는 **여덟 방향 어디로 가도 땅이 있다** (m, 실측).
   *
   * ⚠️ **무대가 다 넓지는 않다.** 실내는 12×18m짜리 방이라 반지름 6m가 끝이고
   * 굴은 10m, 들판·바다는 12~24m다 (`arena.test`가 glb를 열어 잰다). 카메라를
   * 이 밖으로 보내면 방에서는 벽을 뚫고 나가 천장 위에서 내려다보게 된다 —
   * 실제로 기본 샷이 9.95m라 방 세 곳에서 밖으로 나갔다
   */
  radius: number
  /**
   * **카메라가 선 쪽으로** 벽까지 몇 m인가 — 기본 샷 방향(`CAMERA` 보는 곳 → 자리, 수평)으로 높이 1.5~3.5m에서 쏜 광선이 처음 맞는
   * 무대 면까지(실측 · `arena.test`가 다시 잰다). 반지름보다 길 때만 적는다.
   *
   * ⚠️ **반지름은 사방에서 가장 짧은 쪽이다.** 방은 12.4×17.4m 상자라 반지름이 6이지만 카메라는 긴 축을 따라 보므로 그쪽으로는
   * 9.1m까지 물러날 데가 있다. 반지름으로만 당겼을 때 포켓몬센터에서 카메라가 5.16m에 서서 내 토대부기(2.2m)가 화면을 다 덮고
   * 상대 갸라도스는 지느러미만 보였다(2026-10-15 3D 측정 H). 옆으로 벗어나는 샷은 무대 충돌(`arenaCollider`)이 벽 앞으로 당긴다
   */
  reach?: number
  /**
   * glb 대신 깨어진 세계의 조각으로 세우는 무대 (`scene/battle/DistortionArena`).
   * `file`은 그 조각이 없는 옛 설치본에서만 선다
   */
  distortion?: true
}

/** "하늘 없음"을 뜻하는 BDSP 하늘 번들 */
const NO_SKY = 's006'

/** 이 무대에 하늘을 세우는가 */
export function hasSky(arena: Arena): boolean {
  return arena.sky !== NO_SKY
}

/**
 * 이 무대가 실내인가 — BDSP 기술 시퀀스의 무대 갈래(`GroupOption 28` · 실내 221)를 고른다. 하늘이 없는 무대(방 · 굴 · 리그)가 실내다.
 * 깨어진 세계는 하늘 대신 소용돌이를 세운 넓은 무대라 야외로 둔다(BDSP엔 없는 자리)
 */
export function isIndoor(arena: Arena): boolean {
  return !hasSky(arena) && !arena.distortion
}


/** 카메라가 벽에서 떨어져 있을 여유 (m) */
const CLEARANCE = 1

/**
 * 이 키까지는 기본 샷이 담는다 (m, 화면에 서는 키).
 *
 * 493종의 **중앙값이 1.17**이고 상위 10%가 1.86이다 (`models/pokemon/index.json`).
 * 1.2를 넘으면 그만큼 물러난다
 */
const FRAMED_TALL = 1.2

/**
 * BDSP가 큰 포켓몬 앞에서 옮기는 두 번째 리그.
 *
 * `DefaultCameraPlacementData`가 카메라를 (−4.6, 0.8, 7.3)으로 옮기는데, 무대
 * 한가운데에서 8.63m라 기본 리그(5.68m)의 **1.52배**다. 우리 셈으로는 키
 * 1.82m짜리가 그 자리에 온다 — 값을 정하는 데 쓰지는 않고, 우리 규칙이 원작과
 * 어긋나지 않았는지 견주는 자리다 (`arena.test`)
 */
export const FAR_RIG = 8.63 / SHOT_REACH

/**
 * 카메라를 무대와 몸집에 맞춰 옮기는 비율.
 *
 * 두 가지가 당기고 민다:
 *
 * - **무대가 좁으면 당긴다.** 카메라 쪽 벽(`reach` · 없으면 반지름)에서 `CLEARANCE`
 *   앞까지다. 바라보는 자리는 그대로 두고 거리만 줄인다
 * - **몸이 크면 물러난다.** 실측 크기로 서기 때문에 토대부기(화면 키 1.89m)가
 *   기본 샷에서 화면을 넘긴다. BDSP도 큰 종 앞에서는 리그를 바꾼다
 *
 * 좁은 방에서 큰 종을 만나면 **벽이 이긴다** — 벽을 뚫지 않는다. 못 물러난 몫은
 * 화각이 메운다(`cameraFov`). 더블은 짝을 벌린 만큼(`spread`) 더 물러난다.
 *
 * ⚠️ **물러나기에 따로 상한을 두면 안 된다.** 한동안 BDSP의 두 번째 리그
 * (`FAR_RIG`, 1.52배)에서 끊었는데, 갸라도스가 대기 동작으로 3.54m까지 서는
 * 바람에 그 자리에서 머리가 화면 위로 잘렸다. 한계는 무대 벽이지 리그가 아니다 —
 * 노모세 체육관은 반지름 20m라 3.35배까지 물러날 데가 있었다
 */
export function cameraFit(arena: Arena, tall = 0, spread = 1): number {
  return Math.min(Math.max(1, tall / FRAMED_TALL) * spread, roomFit(arena))
}

/** 무대 벽이 허락하는 거리 배율 — 카메라 쪽 벽(`reach`)까지, 없으면 반지름까지 */
function roomFit(arena: Arena): number {
  return ((arena.reach ?? arena.radius) - CLEARANCE) / SHOT_REACH
}

/**
 * 화각을 이보다 넓히지 않는다 (도) — 필드 화각과 같다(`cameraSystem`). 더 넓히면 코앞의 내 몸이 늘어나 보인다. 우리 값이다
 */
export const WIDEST_BATTLE_FOV = 55

/**
 * 기본 샷의 화각 (도). **벽 때문에 더 못 물러날 때만** 넓힌다 — 못 물러난 몫만큼.
 *
 * 거리를 배율 `want`만큼 늘리는 대신 화각의 탄젠트를 그만큼 늘리면 보는 곳 둘레에서 같은 넓이가 담긴다. 방(8.7~9.1m)에서 갸라도스
 * (대기 동작 3.54m)를 만나면 거리 배율이 1.36~1.43에서 막히고, 화각이 30°에서 55°까지 넓어져 키 3.2~3.3m까지 담는다
 */
export function cameraFov(arena: Arena, tall = 0, spread = 1): number {
  const want = Math.max(1, tall / FRAMED_TALL) * spread
  const room = roomFit(arena)
  if (want <= room) return BATTLE_FOV
  const half = Math.atan(Math.tan((BATTLE_FOV * Math.PI) / 360) * (want / room))
  return Math.min(WIDEST_BATTLE_FOV, (half * 360) / Math.PI)
}

/** 천장에 맞춰도 이보다 작게는 안 줄인다 — 고래왕(키 14.5m 종)도 방에서 형체는 읽혀야 한다. 우리 값이다 */
const SMALLEST_FIT = 0.3

/**
 * 지붕 있는 무대에서 몸을 줄이는 배율 — 천장 아래(`ArenaCollider.ceilingAt`, 아랫면 − 0.5m)에 들게.
 *
 * ⚠️ **원작 크기를 깨는 유일한 자리다.** 몸은 BDSP가 종마다 적어 둔 배율 그대로 서는데(`monModel`), 방 무대는 천장이 4.2m라
 * 강철톤 · 고래왕이 천장을 뚫고 머리가 화면 위로 나갔다 — 화각을 필드만큼(55°) 넓혀도 강철톤 머리끝이 화면 위 204px 밖이었다
 * (2026-10-16 포켓몬센터 · `.audit/battlecam-20261016`). 천장보다 큰 몸만 줄이고 나머지는 그대로다. 읽히는 쪽이 이긴다
 *
 * @param tall 몸의 키 (m, 대기 동작에서 잰 것)
 * @param ceiling 그 자리에서 선 수 있는 높이 (m). 지붕이 없으면 `Infinity`
 */
export function ceilingFit(tall: number, ceiling: number): number {
  if (!Number.isFinite(ceiling) || tall <= ceiling || tall <= 0) return 1
  return Math.max(SMALLEST_FIT, ceiling / tall)
}

/**
 * 배경 번호 → 무대.
 *
 * ⚠️ **번호는 원작 것이다.** `battle_backgrounds.txt`의 차례 그대로라, 여기서
 * 임의로 매기면 롬에서 읽은 `battleBg`와 어긋난다.
 */
export const ARENA: readonly Arena[] = [
  // 0 PLAIN — 도로 26곳 + 발전소·팔파크. BDSP도 201~224번도로에 이 무대를 쓴다
  { file: 'g001.glb', caption: '草むら', sky: 's001', radius: 12 },
  // 1 WATER — 213번도로·220·223·230번수로·갈라진 바닷길. 전부 바다다. **물 위에서만** 선다 — 뭍은 `landBySea`가 고른다.
  // BDSP는 물 위 배틀을 淡水(458존)와 海水(16존)로 가르는데, 이 다섯은 그 海水 쪽이다
  { file: 'g010.glb', caption: '海水', sky: 's010', radius: 24 },
  // 2 CITY — 도시 열여덟. ⚠️ BDSP의 `汎用背景1~3`이 도시용이지만 **열어 보니
  // 메시가 하나(삼각형 590개)뿐인 빈 판이다** — 도시 지오메트리는 배경에 안 굽는다.
  // 그래서 BDSP가 코토부키·크로가네·하쿠타이 같은 나머지 도시에 실제로 쓰는 것을
  // 따라간다: 草むら
  { file: 'g001.glb', caption: '草むら', sky: 's001', radius: 12 },
  // 3 FOREST — 영원의 숲·대습초원·호수. BDSP 하쿠타이의 숲이 이 무대다
  { file: 'g005.glb', caption: '森', sky: 's001', radius: 12 },
  // 4 MOUNTAIN — 창기둥·하드마운틴·산길. BDSP는 어느 존에도 안 쓰지만 이름이 이것뿐이다
  { file: 'g008.glb', caption: '山岳', sky: 's008', radius: 12 },
  // 5 SNOW — 선단시티·216·217번도로. BDSP 키사키시티가 이 무대다
  { file: 'g017.glb', caption: '雪原', sky: 's017', radius: 20 },
  // 6 INDOORS_1 — 232맵. 민가·체육관·게이트
  { file: 'g015.glb', caption: '室内_木目', sky: 's006', radius: 6, reach: 8.7 },
  // 7 INDOORS_2 — 73맵. 포켓몬센터·프렌들리샵·포켓치사·TV국
  { file: 'g016.glb', caption: '室内_タイル', sky: 's006', radius: 6, reach: 9.1 },
  // 8 INDOORS_3 — 35맵. 숲의 양옥집 9개 · 그랜드레이크 6 · 로스트타워 5 · 운하도서관 3…
  // BDSP는 이걸 森の洋館(9존)·ロストタワー(5존)·汎用背景5~6으로 쪼개 놓았다.
  // 우리는 한 벌만 고를 수 있고, **양옥집 아홉이 BDSP 森の洋館 아홉과 수까지 같다**
  { file: 'g021.glb', caption: '森の洋館', sky: 's006', radius: 6, reach: 9.1 },
  // 9 CAVE_1 — 무쇠탄갱·무쇠게이트. 사람이 손댄 굴이라 BDSP `洞窟`(갱목·철제 틀이 있다)
  { file: 'g006.glb', caption: '洞窟', sky: 's006', radius: 10, reach: 17.6 },
  // 10 CAVE_2 — 신수유적·천관산·챔피언로드. 손 안 댄 굴
  { file: 'g070.glb', caption: '洞窟_人工物なし', sky: 's006', radius: 10, reach: 17.6 },
  // 11 CAVE_3 — 귀혼동굴 46맵. 제일 깊은 굴
  { file: 'g056.glb', caption: '洞窟_深部', sky: 's006', radius: 10, reach: 17.6 },
  // 12~16 사천왕과 챔피언. 이름으로 1:1이다
  { file: 'g038.glb', caption: 'ポケモンリーグ（VS四天王リョウ）', sky: 's006', radius: 12, reach: 14.4 },
  { file: 'g039.glb', caption: 'ポケモンリーグ（VS四天王キクノ）', sky: 's006', radius: 12, reach: 14.4 },
  { file: 'g040.glb', caption: 'ポケモンリーグ（VS四天王オーバ）', sky: 's006', radius: 12, reach: 14.4 },
  { file: 'g041.glb', caption: 'ポケモンリーグ（VS四天王ゴヨウ）', sky: 's006', radius: 12, reach: 14.4 },
  { file: 'g042.glb', caption: 'ポケモンリーグ（VSシロナ）', sky: 's006', radius: 16, reach: 20.3 },
  // 17 DISTORTION_WORLD — 깨어진 세계 12맵.
  // ⚠️ **BDSP엔 이게 없다.** 깨어진 세계는 플래티넘에만 있는 곳이라 리메이크가
  // 만들지 않았다. 그 세계의 바닥 · 떠 있는 발판 · 소용돌이 하늘로 무대를 세운다
  // (`DistortionArena`). 창기둥(`槍の柱2`)은 그 조각이 없는 옛 설치본에서만 선다 —
  // 기라티나와 싸우는 자리가 돌기둥 신전이면 안 된다 (사용자 2026-10-04)
  { file: 'g069.glb', caption: '破れた世界', sky: 's006', radius: 20, distortion: true },
]

/** 표에 없는 번호가 오면 서는 무대. 원작도 배경 번호가 넘치면 풀밭으로 떨어진다 */
const FALLBACK = ARENA[0]!

/** `BACKGROUND_WATER`. 파도타기 중이면 맵과 무관하게 이 배경이다 */
const WATER = 1

/**
 * **밟고 선 땅이 배경을 이기는 자리들** (`CalcTerrain`, `battle/terrain`).
 *
 * ⚠️ 원작은 배경(멀리 보이는 그림)과 땅(발밑 그림)을 따로 갖는다. 우리는 무대
 * 하나가 둘을 겸하므로, **원작의 땅 검사가 걸리고 BDSP에 그 땅의 무대가 있을
 * 때만** 배경보다 앞세운다. 지어낸 규칙이 아니라 BDSP 자신의 배정이다:
 *
 * - 진흙 → `沼地`. **대습원이 이것이다** — 원작 배경은 `FOREST`라 숲이 서는데
 *   BDSP는 だいしつげん 여섯 존에 전부 `沼地`를 쓴다
 * - 모래 → `砂浜`. BDSP가 219번도로·223번수로에 쓴다
 * - 얼음 → `キッサキしんでん`. BDSP가 선단신전 여섯 층에 쓴다
 * - 눈 → `雪原`. 배경이 `SNOW`인 맵은 어차피 같은 무대고, 눈 덮인 도로에서
 *   눈을 밟고 싸울 때 이쪽으로 온다
 *
 * 풀숲·굴은 안 넣는다 — 배경이 이미 숲이나 굴을 세우고 있어서 바꿀 것이 없다
 */
const ARENA_OF_TERRAIN: Partial<Record<TerrainId, Arena>> = {
  [Terrain.GREAT_MARSH]: { file: 'g020.glb', caption: '沼地', sky: 's020', radius: 24 },
  [Terrain.SAND]: { file: 'g011.glb', caption: '砂浜', sky: 's011', radius: 24 },
  [Terrain.ICE]: { file: 'g018.glb', caption: 'キッサキしんでん', sky: 's006', radius: 12 },
  [Terrain.SNOW]: { file: 'g017.glb', caption: '雪原', sky: 's017', radius: 20 },
  [Terrain.WATER]: { file: 'g010.glb', caption: '海水', sky: 's010', radius: 24 },
}

/**
 * **그 맵만의 무대** — 롬 맵 이름으로 찾는다.
 *
 * ⚠️ 배경 번호로는 여기까지 못 간다. 원작 DS는 체육관 여덟 곳을 전부
 * `INDOORS_1` 하나로 묶어 두었지만(2D 배경이라 그래도 됐다), **BDSP는 체육관마다
 * 무대를 따로 만들어 두었다.** 우리 맵 이름이 `C03GYM0101`처럼 도시 번호를
 * 담고 있어서 그대로 이어진다 — 롬이 붙인 지역명으로 확인했다.
 *
 * 로스트타워도 같다: 209번도로 안쪽 다섯 층이 `INDOORS_3`에 묶여 있는데
 * BDSP의 `ロストタワー`가 **정확히 다섯 존**이다
 */
const ARENA_OF_MAP: Readonly<Record<string, Arena>> = {
  // 체육관 여덟. BDSP는 관장전과 트레이너전을 또 가르는데(`VSトレーナー`)
  // 우리는 아직 관장 쪽 한 벌만 쓴다
  C03GYM: { file: 'g024.glb', caption: 'クロガネジム（VSヒョウタ）', sky: 's006', radius: 10, reach: 14.0 },
  C04GYM: { file: 'g025.glb', caption: 'ハクタイジム（VSナタネ）', sky: 's006', radius: 24 },
  C07GYM: { file: 'g026.glb', caption: 'トバリジム（VSスモモ）', sky: 's006', radius: 8, reach: 13.1 },
  C06GYM: { file: 'g027.glb', caption: 'ノモセジム（VSマキシ）', sky: 's006', radius: 20 },
  C05GYM: { file: 'g028.glb', caption: 'ヨスガジム（VSメリッサ）', sky: 's006', radius: 24 },
  C02GYM: { file: 'g029.glb', caption: 'ミオジム（VSトウガン）', sky: 's006', radius: 24 },
  C09GYM: { file: 'g030.glb', caption: 'キッサキジム（VSスズナ）', sky: 's006', radius: 16 },
  C08GYM: { file: 'g031.glb', caption: 'ナギサジム（VSデンジ）', sky: 's006', radius: 24 },
  // ⚠️ 축복시티(C01)에는 체육관이 없다. 그 자리는 트레이너 스쿨이라 BDSP에도
  // 대응하는 무대가 없다 — 실내 기본값이 선다
  R209R: { file: 'g022.glb', caption: 'ロストタワー', sky: 's006', radius: 14, reach: 17.0 },
}

/** 파도타기: 뭍이 바다면 `海水`, 아니면 호수·강이라 `淡水` */
const FRESH_WATER: Arena = { file: 'g009.glb', caption: '淡水', sky: 's009', radius: 12 }

/**
 * 배경이 바다인 맵의 **뭍**에서 싸울 때의 무대.
 *
 * ⚠️ **`海水`는 물 위 무대다.** BDSP의 `MapInfo`는 존마다 [뭍, 물 위] 둘을 적는데 `海水`(8)는 뒤쪽에만 나온다 — 213번도로는
 * [草むら東側, 海水], 220·230번수로는 [草むら, 海水], 223번수로는 [砂浜, 海水]다. 원작 DS의 배경은 멀리 보이는 바다 그림이고 발밑은
 * 땅이라, 그 번호 하나로 무대를 고르면 뭍에서도 바다 한가운데에 섰다. `海水`의 바닥은 깊은 물색(밑색 0.03 안팎)이라 검은 덩어리로 보였다.
 * 풀숲이면 풀밭(`草むら東側` g067은 설치본에 없어 같은 이름의 g001), 나머지는 바다가 보이는 모래밭이다
 */
const landBySea = (terrain: TerrainId): Arena =>
  terrain === Terrain.GRASS ? ARENA[0]! : ARENA_OF_TERRAIN[terrain === Terrain.WATER ? Terrain.SAND : terrain] ?? ARENA[0]!

/** 표가 가리키는 무대 전부. 미리 굽고, 시험이 파일이 있는지 본다 */
export const EVERY_ARENA: readonly Arena[] = [
  ...ARENA, ...Object.values(ARENA_OF_TERRAIN), ...Object.values(ARENA_OF_MAP),
  FRESH_WATER,
]

/**
 * 이 배틀이 설 무대.
 *
 * ⚠️ **파도타기 중이면 맵을 안 본다.** 원작이 그렇게 한다 —
 * `SetBackgroundAndTerrain`이 `PLAYER_AVATAR_SURFING`일 때 배경을 통째로
 * `BACKGROUND_WATER`로 바꾼다. 물 위에서 싸우는데 뭍이 깔리면 안 되니까.
 *
 * `behavior`는 지금 밟고 선 칸이다. 없으면(격자를 아직 못 받았다) 배경만 본다
 */
export function arenaFor(
  header: MapHeader | null, surfing: boolean, behavior: number | null = null,
): Arena {
  const bg = header?.battleBg ?? -1
  // 물 위. **바다냐 민물이냐는 그 맵이 말해 준다** — 원작이 바다 수로 여섯 곳만
  // `BACKGROUND_WATER`로 찍어 두었고 나머지 물은 호수·강이다
  if (surfing) return bg === WATER ? ARENA[WATER]! : FRESH_WATER
  // 이름 앞머리로 찾는다. `C03GYM0101`·`R209R0103`처럼 뒤에 층 번호가 붙는다
  const name = header?.name ?? ''
  const named = Object.entries(ARENA_OF_MAP).find(([at]) => name.startsWith(at))
  if (named) return named[1]
  const terrain = terrainOf(behavior, bg)
  if (bg === WATER && !(behavior !== null && isSurfable(behavior))) return landBySea(terrain)
  const ground = ARENA_OF_TERRAIN[terrain]
  return ground ?? ARENA[bg] ?? FALLBACK
}
