// 맵 렌더 스트리머 + 워프 전이 (DATA.md §4.1)
//
// 충돌은 행렬 격자를 통째로 들고 있지만 렌더링은 그럴 수 없다 — 오버월드 92만 타일을
// 다 세우면 인스턴스 버퍼만 수백 MB다. 플레이어 주변 청크만 세우고 청크를 넘을 때
// 다시 채운다.
//
// setState는 청크를 넘거나 맵이 바뀌는 순간에만 부른다. 프레임마다 부르면 R3F
// 프로젝트가 죽는다(PLAN §3.2). 인스턴스 개수는 최대치로 한 번 잡고 mesh.count만
// 바꾼다 — args를 바꾸면 InstancedMesh가 통째로 다시 만들어진다.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, Color, DirectionalLight, Fog, Mesh, PointLight, Vector3 } from 'three'
import { activeZone } from '../engine/map/zone'
import { MapGrid } from '../engine/map/grid'
import {
  disarmWarp, isOutdoors, mapById, scriptBridge, standableSpot, walkOutOfDoor, warpsOf, world,
} from '../engine/map/world'
import { coverScreen, fadeDone, resetFade, startFade } from '../engine/script/fade'
import { restoreRetry, useRestoreStore } from '../state/restoreStore'
import { legacyGymSpot, restoreGroundY, startRestore } from './restoreWorld'
import { beginAsyncPipelines } from './asyncPipelines'
import { coverHoldsTerrain, dropResumeCover, holdResumeCover, settleWarpCover, subscribeCover } from './resumeCover'
import { bdspDegraded, bdspShowing, bdspWanted, landingProgress, terrainLanded } from './terrainMark'
import { bdspAwaited, bdspVersion, expectBdsp, subscribeBdsp } from './bdspReady'
import { arriveAt } from './pokecenter'
import { music } from '../engine/audio/music'
import { SFX } from '../engine/audio/sfx'
import { doorOpenSe } from '../engine/audio/doorSound'
import { doorKindAt } from './doorKindAt'
import {
  enterMap,
  fieldScripts,
  initFieldScripts,
  initNewGame,
  loadVars,
  scriptBusy,
  start,
} from '../engine/script/field'
import {
  FLAG_DISTORTION_WORLD_GIRATINA_SHADOW_1,
  FLAG_DISTORTION_WORLD_PUZZLE_FINISHED,
  FLAG_DISTORTION_WORLD_STEPPING_STONES,
  VAR_DISTORTION_CYRUS,
  VAR_DISTORTION_WORLD_PROGRESS,
} from '../engine/script/vars'
import { installFieldServices, rememberPreviousMap } from './fieldServices'
import { loadGenericNames, pickName, type NameKind } from '../data/genericNames'
import { loadDialogueBank, loadLocationNames } from '../data/gameData'

/** `TEXT_BANK_COUNTERPART_NAMES` (`generated/text_banks.txt`) */
const COUNTERPART_NAMES_BANK = 553
import { useSaveStore } from '../state/saveStore'
import { useGameLocale, useOptionsStore } from '../state/optionsStore'
import { worldState } from '../state/worldState'
import { useSessionStore } from '../state/sessionStore'
import { fieldHiddenForBattle, useBattleStore } from '../state/battleStore'
import { setGameActive } from '../engine/input/keyboard'
import { exitLook, setMouseActive } from '../engine/input/mouse'
import { encounters, resetEncounterTile } from '../engine/battle/encounterSystem'
import { installRoamers, roamersWalked, roamersWarped } from './roamers'
import { installDeepMudRecord } from './deepMudRecord'
import { installSafari, safariActive } from './safari'
import { settleAvatarForWarp } from './warpArrival'
import { journalArrived, journalChangedMap, journalEnterMap, journalResetWildWins } from './journal'
import { resetStepTile } from './stepSystem'
import { resetWalkSound } from './walkSound'
import { cutInThenBattle, resetCutIn } from './encounterCutIn'
import { resetHmCutIn } from './hmCutInScene'
import { frameStats, SPAN } from '../engine/loop/frameStats'
import { facingOfDir, resetStepFeatureTile } from '../engine/script/field'
import { fieldMoveTaskBusy, fieldWarpArrived, resetFieldMoveTask } from './fieldMoveTask'
import { resetBridge } from '../engine/actor/bridge'
import { cameraSystem } from '../engine/actor/camera'
import { snapPlayerPose } from '../engine/actor/bodyTurn'
import {
  distortionAddObject,
  distortionBoulderTick,
  distortionBusy,
  distortionEnter,
  distortionPropTick,
  groundYAt,
  distortionGhostTick,
  distortionShadowTick,
  distortionCameraTick,
  distortionCascadeTick,
  distortionEventTick,
  distortionJumpTick,
  distortionHooks,
  distortionLeave,
  distortionLoaded,
  distortionPreload,
  distortionUnavailable,
  distortionRideTick,
  isDistortionFloor,
  romTileToLocal,
} from './distortion'
import { closeRoomCells, gridFor } from './worldData'
import { useDevWarp } from './useDevWarp'
import { ChunkModels } from './ChunkModels'
import { BdspRoom, useBdspRoom } from './BdspRoom'
import { BdspField, useBdspFields } from './BdspField'
import { WorldFx } from './WorldFx'
import { BdspDungeon, openAir, useBdspDungeon, useDungeonSky } from './BdspDungeon'
import { OuterFloor } from './OuterFloor'
import { NpcMonModels } from './NpcMonModels'
import { NpcSprites } from './NpcSprites'
import { ItemBalls } from './ItemBalls'
import { DisguisePlates } from './DisguisePlates'
import { EmoteMarks } from './EmoteMarks'
import { FeatureProps } from './FeatureProps'
import { HealingBalls } from './HealingBalls'
import { VillaFurniture } from './VillaFurniture'
import { SpearPillarChain } from './SpearPillarChain'
import { spearPillarFxTick } from './spearPillarFx'
import { spearPillarMovieFrameTick } from './spearPillarMovie'
import { boatFrameTick } from './boatCutscene'
import { DistortionSky } from './DistortionSky'
import { platformLiftBusy, platformLiftTick, resetPlatformLift } from './platformLift'
import { clearMapFeature } from '../engine/world/mapFeatures'
import { pastoriaTick, resetPastoriaGym } from './pastoriaGym'
import { applyMatrixSwaps } from '../engine/map/matrixSwaps'
import { resetSunyshoreGym, sunyshoreTick } from './sunyshoreGym'
import { eternaTick, resetEternaGym } from './eternaGym'
import { canalaveBusy, canalaveTick, resetCanalaveGym } from './canalaveGym'
import { resetVeilstoneGym, veilstoneBusy, veilstoneTick } from './veilstoneGym'
import { resetHearthomeGym } from './hearthomeGym'
import { resetHoneyShake } from './honeyTree'
import { resetLakeGuardianUnits } from './lakeGuardianUnits'
import { clearRadar, installRadar } from './pokeRadar'
import { resetVsSeeker } from './vsSeeker'
import { RadarPatches } from './RadarPatches'
import { BerryPatchProps } from './BerryPatchProps'
import './mapFeatureCollision'
import { DistortionProps } from './DistortionProps'
import { bakedVentActors, ObjectProps } from './ObjectProps'
import { NpcModels } from './NpcModels'
import { FieldWeather } from './FieldWeather'
import { Ledges } from './Ledges'
import { fieldWeatherKind, weatherFogProfile, type FieldWeatherKind } from './weatherVisual'
import { enterMapWeather, overworldWeather } from '../engine/world/overworldWeather'
import { SYSTEM_FLAG } from '../engine/script/commands'
import { DoorAnimations } from './DoorAnimations'
import { useDoorVisualStore } from './doorVisualStore'
import { useSlopeAnimStore } from './slopeAnimStore'
import { InteractionPrompt } from './InteractionPrompt'
import { npcActors, type NpcActor } from '../engine/actor/npcs'
import {
  BACK_DIR,
  CHAR_KEY_COLOR,
  CHAR_KEY_OFFSET,
  CHAR_KEY_RANGE,
  DOWN_DIR,
  FILL_DIR,
  SUN_DIR,
  TIME_LOOKS,
  backFill,
  blendLooks,
  characterKey,
  downFill,
  makeSkyTexture,
  paintSky,
  type TimeLook,
} from './fx/sky'
import { assets, readJson } from '../data/providers/assetProvider'
import { steppedBlend } from '../engine/map/timeOfDay'
import { retireTexture } from './retireTexture'

/** 렌더 창 반경(청크). 2면 5×5청크 = 160×160타일 — far 200 안에 들어온다 */
const VIEW_RADIUS = 2

/**
 * 실내·동굴 맵 바깥의 색.
 *
 * ⚠️ **이 색은 우리가 골랐다.** 원작 DS는 고정 부감이라 맵 바깥이 화면에 든
 * 적이 없어서 베낄 값이 없다. 검정을 쓰는 이유는 "저 너머에 아무것도 없다"를
 * 가장 조용히 말하기 때문이다 — 회색이면 안개 낀 야외로 읽히고, 하늘색은
 * 지금까지 그랬듯 동굴을 공중에 띄운다
 */
const INDOOR_VOID = '#05070a'

/** 깨어진 세계 진행도 — 하늘 갈래가 이것으로 갈린다 (`DistortionSky`) */
const distortionProgress = (): number => fieldScripts.vars.get(VAR_DISTORTION_WORLD_PROGRESS)
/**
 * 실내 안개 거리(타일).
 *
 * 야외(45~115)보다 훨씬 가깝다. 맵 가장자리가 검정으로 **녹아야** 하는데,
 * 실내 행렬은 한 변이 32~96타일이라 야외 값으로는 끝까지 또렷하게 남는다.
 * 24~64면 제일 큰 실내 맵(96타일)의 반대편이 완전히 묻히고, 3인칭 카메라가
 * 보는 8.9타일 앞의 것은 손대지 않는다
 */
const INDOOR_FOG_NEAR = 24
const INDOOR_FOG_FAR = 64

/**
 * 깨어진 세계의 안개 거리(타일).
 *
 * ⚠️ **원작은 이 맵에 안개가 없다.** 필드 안개는 날씨가 거는 것인데
 * (`ov5_021D5EB8`의 `FogManager_ApplyParameters`) 이 세계는 헤더가
 * `weather: 0` = `OVERWORLD_WEATHER_CLEAR`이고, 맑음 경로는 fog를 끈 채 둔다.
 *
 * 우리도 껐다. 실내 값(24~64)을 그대로 쓰면 **주인공이 안개 한가운데 선다** —
 * 이 세계의 카메라는 41.7칸 밖이라(`camera`의 `DISTORTION_THIRD`) 발밑이
 * 근·원 사이 46% 자리다. 실측으로 평균휘도가 0.131이던 것이 안개를 밀자
 * 0.195로 올랐다.
 *
 * 맵 끝이 검정으로 안 녹아도 되는 이유: **이 세계는 원래 허공이 배경이다.**
 * 동굴처럼 "벽 너머가 안 보여야" 하는 곳이 아니다
 */
const DISTORTION_FOG_NEAR = 400
const DISTORTION_FOG_FAR = 600

/**
 * 그림자 맵 한 변.
 *
 * 절두체가 ±30타일이라 2048이면 타일 하나에 34픽셀이다. 원작 타일 그림이
 * 16×16이므로 그림자가 텍스처보다 곱게 나온다 — 더 키워도 눈에 안 보인다
 */
const SHADOW_MAP = 2048
/**
 * 지금 시각의 섞기 자리. 시간대 경계에서 섞이되 `BLEND_STEPS` 칸으로 잘려 있다 —
 * 하늘·빛은 이 키가 바뀐 프레임에만 다시 정한다 (`map/timeOfDay`의 `steppedBlend`)
 */
type BlendKey = ReturnType<typeof steppedBlend>
function currentBlend(): BlendKey {
  return steppedBlend(worldState.time.gameHour)
}
/** 섞기 자리 하나의 하늘·빛 한 벌 */
function lookOf({ from, to, k }: BlendKey): TimeLook {
  return blendLooks(TIME_LOOKS[from]!, TIME_LOOKS[to]!, k)
}

/** 그림자 절두체 반경(타일). 렌더 창(±80)보다 좁다 — 가까운 것만 그림자를 진다 */
const SHADOW_SPAN = 30

/**
 * 그림자 맵 한 텍셀이 덮는 폭(타일) — ±30칸을 2048로 나눈 **0.0293칸**.
 *
 * ⚠️ **절두체를 주인공 실수 좌표로 옮기면 그림자 가장자리가 지글거린다.** 걷기
 * 4.5칸/s면 한 프레임이 0.075칸이라 매 프레임 래스터 격자가 텍셀 몇 분의 일씩
 * 어긋나고, 서 있는 나무와 집의 그림자 윤곽이 계단처럼 기어가며 반짝인다
 * (shadow swimming). PCF로도 다 안 가려진다. 그래서 절두체를 **빛 공간에서
 * 이 폭의 배수로만** 옮긴다
 */
const SHADOW_TEXEL = (2 * SHADOW_SPAN) / SHADOW_MAP

/** 그림자 카메라의 앞뒤(타일). 정사영이라 깊이가 이 사이에 고르게 0~1로 펴진다 — `shadow-bias` 1이 139칸이다 */
const SHADOW_NEAR = 1
const SHADOW_FAR = 140

/**
 * 받는 면을 제 법선으로 미는 거리(타일) — **그림자 텍셀 2.5칸**(0.0732칸).
 *
 * ⚠️ **한 텍셀(0.03)로는 비스듬한 면이 제 그림자를 받는다.** 해와 거의 나란한 면은 텍셀 하나 안에서 깊이가 `텍셀 × tanα`만큼
 * 벌어지는데, `PCFSoftShadowMap`이 둘레 ±1텍셀을 더 읽으므로 법선으로 **1.5텍셀 넘게** 밀어야 한다. 0.03은 그보다 모자라
 * BDSP 바위 · 연석 · 절벽 · 동굴 비탈에 가는 줄무늬(그림자 여드름)가 촘촘히 꼈다(`wayward_cave` · `eterna_city` ·
 * `oreburgh_gate` · `mt_coronet` · `victory_road` · `iron_island` · `route_227`). 2.5텍셀이면 PCF가 읽는 둘레를 덮고 한 텍셀이 남는다.
 *
 * 서 있는 것의 발치가 뜨는지(peter-panning)는 셈으로 잰다 — 해 고도 θ = asin(42/51.6) = 54.5°(`SUN_DIR`). 평평한 땅에 선
 * 나무 · 집 벽의 그림자가 밑동에서 떨어지는 폭은 `깊이 바이어스 × cosθ`뿐이다: 땅을 위로 민 점에서 해 쪽으로 쏜 선도 같은
 * 줄기 · 벽에 맞으므로 **법선 바이어스는 이 폭에 안 든다.** 0.03일 때나 이 값일 때나 0.167 × 0.581 = **0.097칸**(텍셀 3.3개)이다.
 * 법선으로 미는 폭보다 얇은 가림(0.073칸 미만)만 그림자가 빠진다
 */
const SHADOW_NORMAL_BIAS = SHADOW_TEXEL * 2.5

/**
 * 깊이 바이어스 — 그림자 카메라 깊이(0~1) 단위. −0.0012 × 139칸 = **빛 쪽으로 0.167칸**.
 *
 * 나뭇잎은 알파로 오려 낸 판이라 자기 그림자가 얼룩진다 — 살짝 밀어 둔다. ⚠️ **여드름은 이것을 키워 고치지 않는다.** 깊이로
 * 미는 것은 해를 마주한 면에서만 듣고(비스듬한 면은 `cosα`만큼만 먹는다) 발치는 그대로 더 뜬다 — −0.002(0.278칸)로 키우면
 * 위 폭이 0.162칸으로 1.7배가 된다. 비스듬한 면은 법선 쪽(`SHADOW_NORMAL_BIAS`)이 맡는다
 */
const SHADOW_BIAS = -0.0012

/**
 * 해 쪽 정규 기저. **그림자 카메라가 `lookAt`으로 세우는 축과 같다** — 앞이
 * `position − target`(= `SUN_DIR`), 오른쪽이 `up × 앞`, 위가 `앞 × 오른쪽`이다
 * (three `Matrix4.lookAt`, 카메라 `up`은 기본값 +Y). 축이 어긋나면 배수로 옮겨도
 * 텍셀 격자에 안 맞는다
 */
const SUN_AXIS = new Vector3(...SUN_DIR).normalize()
const SUN_RIGHT = new Vector3(0, 1, 0).cross(SUN_AXIS).normalize()
const SUN_UP = new Vector3().crossVectors(SUN_AXIS, SUN_RIGHT)
const shadowAt = new Vector3()

/**
 * 주인공 자리를 **그림자 텍셀 격자에 맞춘** 절두체 한가운데.
 *
 * 빛 공간의 좌우·위아래만 내림하고 깊이 축은 그대로 둔다 — 깊이는 래스터 격자와
 * 상관이 없다. 절두체는 여전히 주인공에게서 한 텍셀 안이다
 */
function shadowCenter(x: number, y: number, z: number, out: Vector3): Vector3 {
  const a = Math.floor((x * SUN_RIGHT.x + y * SUN_RIGHT.y + z * SUN_RIGHT.z) / SHADOW_TEXEL) * SHADOW_TEXEL
  const b = Math.floor((x * SUN_UP.x + y * SUN_UP.y + z * SUN_UP.z) / SHADOW_TEXEL) * SHADOW_TEXEL
  const c = x * SUN_AXIS.x + y * SUN_AXIS.y + z * SUN_AXIS.z
  return out.copy(SUN_RIGHT).multiplyScalar(a).addScaledVector(SUN_UP, b).addScaledVector(SUN_AXIS, c)
}

/** 굴·실내에서 화면에 걸리는 날씨 — 이 셋만 실내 안개를 바꾼다 (`caveFog`) */
const CAVE_WEATHER: ReadonlySet<FieldWeatherKind> = new Set<FieldWeatherKind>(['fog', 'deepFog', 'dark'])

/**
 * **어둠 날씨의 시야 원**(타일) — 주인공 너머로 잰 안개 거리.
 *
 * 원작은 안개가 아니라 **원형 창**이다 (`ov5_021DB04C`): 화면 (128, 84)를 가운데로
 * 반지름 256px에서 **32px**로 30프레임에 걸쳐 조이고(`ov5_021DB6E0`), 그 밖을 BG2의
 * 어둠이 덮는다. 필드 한 칸이 16px이라 **두 칸**이다 — 그 안은 또렷하므로 `near`가 2다.
 *
 * ⚠️ **`far` 4는 우리 값이다.** 원작 창은 칼같이 끊기는데, 안개는 시선 깊이로
 * 걸리는 띠라 2에서 끊으면 비스듬히 보는 3인칭에서 발치 반쪽이 잘린다. 두 칸에
 * 걸쳐 녹인다
 */
const DARK_NEAR = 2
const DARK_FAR = 4

/** 날씨가 걷힐 때 원작 창이 다시 벌어지는 시간(초) — 30프레임 (`ov5_021DB6E0`의 마지막 인자) */
const CAVE_WEATHER_FADE = 30 / 60

interface Props {
  initial: MapGrid
  spawn: { x: number; z: number; map: number }
  /** 지역명. 맵 헤더의 label로 색인한다 */
  locationNames: string[]
}

/**
 * 맵을 갈아 끼울 때 화면을 덮는 페이드.
 *
 * ⚠️ **원작 값이다.** `FieldTransition_FadeOut`·`FadeIn`이 둘 다
 * `StartScreenFade(…, COLOR_BLACK, 6, 1, …)`이라 **검정 6프레임**이다
 * (`field_transition.c` 121·133줄) — 스크립트가 쓰는 `ScrCmd_FadeScreen`의
 * FAST와 같은 모양이라 우리 `startFade`에 그대로 들어간다.
 *
 * 이게 없으면 격자를 갈아 끼우는 것과 청크가 4~10초에 걸쳐 붙는 것이 **그대로
 * 보인다** — 원작에서 한 번도 보이지 않는 그림이다
 */
const WARP_FADE_STEPS = 6
const WARP_FADE_FRAMES = 1
/** `script/fade` — 짝수가 아웃, 홀수가 인이다 */
const FADE_OUT = 0
const FADE_IN = 1
/** `COLOR_BLACK`. RGB555라 0이 검정이다 */
const COLOR_BLACK = 0
/**
 * 덮개를 기다리는 예산.
 *
 * ⚠️ **게임 시계가 멈추면 페이드도 멈춘다** — 진하기를 굴리는 것이
 * `FieldWorld.tick`이라(`script/fade`) 루프가 서면 영영 안 끝난다. 6프레임짜리를
 * 기다리는 자리라 넉넉히 잡아도 눈에 안 띄고, 갇히는 것만 막는다
 */
const FADE_WAIT_MS = 2000

/** 덮개가 다 덮이기를 기다린다 */
function untilFaded(): Promise<void> {
  return new Promise((ok) => {
    const until = performance.now() + FADE_WAIT_MS
    const poll = (): void => {
      if (fadeDone() || performance.now() > until) { ok(); return }
      requestAnimationFrame(poll)
    }
    requestAnimationFrame(poll)
  })
}

export function MapStreamer({ initial, spawn, locationNames }: Props) {
  const setZone = useSessionStore((s) => s.setZoneName)
  // 세션에도 남긴다 — 배틀 스토어처럼 `world`를 못 보는 쪽이 읽는다
  const publishMap = useSessionStore((s) => s.setMapId)
  const startWild = useBattleStore((s) => s.startWild)
  const startSafari = useBattleStore((s) => s.startSafari)
  const fieldHidden = useBattleStore(fieldHiddenForBattle)
  const [grid, setGrid] = useState(initial)
  /** 숨은 자리로 청크를 갈아 끼운 횟수 — 격자는 같은 객체라 이것으로 다시 그리게 한다 (`applyMatrixSwaps`) */
  const [gridRevision, setGridRevision] = useState(0)
  const [chunkIndex, setChunkIndex] = useState(() =>
    initial.chunkIndexAt(Math.floor(spawn.x), Math.floor(spawn.z)),
  )

  const skyRef = useRef<Mesh>(null)
  const sunRef = useRef<DirectionalLight>(null)
  const charKeyRef = useRef<PointLight>(null)
  const [mapId, setMapId] = useState(spawn.map)
  const room = useBdspRoom(mapId)
  // BDSP 방이 벽으로 지은 홈은 그 방이 서는 맵에서만 막는다 (`closeRoomCells`)
  const roomMatrix = mapById(mapId)?.matrix ?? 0
  useEffect(() => {
    closeRoomCells(roomMatrix, room !== null)
    return () => { closeRoomCells(roomMatrix, false) }
  }, [roomMatrix, room])
  const dungeon = useBdspDungeon(mapId)
  const outdoor = mapById(mapId)?.matrix === 0
  const { near: fieldsNear, close: fieldsClose } = useBdspFields(outdoor)
  /** 지금 그려야 할 BDSP 층의 열쇠 — 방 · 던전 · 둘레 지역. 워프 덮개가 이것들이 서기를 기다린다 (`terrainLanded`) */
  const bdspKeys = useMemo(
    () => bdspWanted(room, dungeon, outdoor ? fieldsNear : []), [room, dungeon, outdoor, fieldsNear])
  /** 그중 덮개가 기다리는 것 — 안개 속 먼 지역은 덮개가 걷힌 뒤에 선다 (`CLOSE_REACH`) */
  const coverKeys = useMemo(
    () => bdspWanted(room, dungeon, outdoor ? fieldsClose : []), [room, dungeon, outdoor, fieldsClose])
  useEffect(() => { expectBdsp(bdspKeys, coverKeys) }, [bdspKeys, coverKeys])
  // 비우는 것은 떠날 때 한 번이다 — 남겨 두면 다음 마운트 전까지 덮개가 이 맵의 열쇠를 기다린다
  useEffect(() => () => { expectBdsp([]) }, [])
  // 서기 표(`bdspReady`)가 바뀔 때마다 다시 그린다 — 아래가 그 표를 읽는다
  useSyncExternalStore(subscribeBdsp, bdspVersion)
  /**
   * BDSP가 그림을 쥐는가 — **맨 앞 열쇠**(방 · 던전, 야외면 가장 가까운 지역)가 **실제로 서서 그려졌을 때만** 참이다
   * (`bdspShowing`). 받는 동안은 원작 그림이 그대로 선다 — 이름만 정해졌을 때 숨기면 205번도로가 하늘과 사람만 남았다.
   * 열쇠 하나라도 실패했으면 거짓이고 BDSP 지역은 접힌다(`bdspDegraded`) — 원작 땅과 이웃 BDSP가 겹쳐 그려지지 않는다
   *
   * 이어하기 덮개 밑에서는 서기 전부터 숨긴다 (`coverHoldsTerrain`) — 안 보일 원작 지형을 굽느라 덮개가 길어졌다
   */
  const holding = useSyncExternalStore(subscribeCover, coverHoldsTerrain)
  const bdspDown = bdspDegraded(bdspKeys)
  const bdspDraws = bdspShowing(bdspKeys) || (holding && bdspKeys.length > 0 && !bdspDown)

  /** 맵 헤더 id → 표시용 지역명. 집 내부는 그 마을 이름을 그대로 쓴다 */
  /** 이 맵의 텍스처 묶음. 영역 표가 아직 없으면 0번으로 뜬다 */
  const texSet = useMemo(() => {
    const area = mapById(mapId)?.area ?? 0
    return world.areas?.[area]?.tex ?? 0
  }, [mapId])

  // ⚠️ ref다 — 상태로 들면 언어를 바꿀 때 `enter`가 새로 만들어져 도착 처리가 다시 돈다
  const placeNames = useRef<readonly string[]>(locationNames)
  const displayName = useCallback(
    (mapId: number) => {
      const m = mapById(mapId)
      return m ? (placeNames.current[m.label] ?? m.name) : null
    },
    [],
  )

  /**
   * `enter`가 방금 `enterMap`을 부른 맵. 아래 「존만 바뀌는 경우」 효과가 그 맵에 또 부르지 않게 한다 (REPAIR §118)
   */
  const enteredByEnter = useRef<number | null>(null)

  /** 맵을 갈아 끼운다. 격자·플레이어 위치·존 이름을 한 번에 맞춘다 */
  const enter = useCallback(
    (
      next: MapGrid,
      mapId: number,
      x: number,
      z: number,
      matrix: number,
      /** 도착 높이를 부르는 쪽이 정할 때. 승강 발판만 쓴다 (PARITY §6.10) */
      atY?: number,
      /**
       * 워프 표가 적어 둔 **날것의** 도착 칸 (`fieldSystem->location`).
       *
       * 문 타일은 통행 불가라 씬이 한 칸 내려 세우는데(`walkOutOfDoor`) 원작의
       * `location`은 안 내려간 값이다. 승강판이 이 z로 층을 가르므로 한 칸이
       * 어긋나면 아래층으로 들어와도 위층으로 읽힌다
       */
      entered?: { x: number; z: number },
    ) => {
      // ⚠️ **갈아 끼우기 전에** 어디서 떠나는지를 적는다 (`Field_TrySetMapConnection`).
      // 신오 본판(행렬 0)에 있다가 아닌 맵으로 넘어가는 그 한 번만이고, 그 자리가
      // 동굴탈출로프의 목적지다 (PARITY §4.1)
      const from = mapById(world.mapId)
      useDoorVisualStore.getState().clear()
      // 비탈 재생도 맵마다 비운다 — 칸 번호가 맵 밖에서는 딴 자리를 가리킨다
      useSlopeAnimStore.getState().clear()
      if (from && from.matrix === 0 && mapById(mapId)?.matrix !== 0) {
        const p = worldState.player.position
        useSaveStore.setState({
          exit: {
            map: from.id,
            matrix: 0,
            x: Math.floor(p.x) + 0.5,
            z: Math.floor(p.z) + 0.5,
            facing: worldState.player.facing,
          },
        })
      }
      // 숨은 자리가 바꾸는 청크 — 원작은 맵을 옮길 때마다 행렬을 다시 읽으며 맞춘다(`field_map_change.c:382-388`).
      // 224번도로에서 석판을 새긴 스크립트가 같은 맵으로 `Warp`하는 것이 그래서 파도의길을 연다
      if (applyMatrixSwaps(next, (id) => fieldScripts.vars.get(id))) setGridRevision(next.revision)
      setGrid(next)
      activeZone.grid = next
      world.grid = next
      // 갈아 끼우기 **직전에** 적는다 (`FieldOverworldState_GetPrevLocation`) —
      // 뒤에 적으면 「방금 있던 맵」이 늘 지금 맵이 된다
      if (world.mapId !== mapId) rememberPreviousMap(world.mapId)
      world.mapId = mapId
      world.matrix = matrix
      // 들어선 칸을 적어 둔다 (`fieldSystem->location`)
      world.enteredX = Math.floor(entered?.x ?? x)
      world.enteredZ = Math.floor(entered?.z ?? z)
      // 도착 높이를 여기서 맞춘다. 0으로 두면 실내 2층에 y=0으로 떨어졌다가
      // 플레이어 시스템이 따라 올라가는 게 한 프레임 보인다
      // ⚠️ 깨어진 세계는 걷는 면이 맵 격자가 아니라 떠 있는 판이다. 보통 맵처럼
      // 물으면 0이 와서 주인공이 판에 파묻힌 채로 선다 (`distortionGroundY`)
      worldState.player.position.set(x, atY ?? groundYAt(next, mapId, x, z, 0), z)
      worldState.player.prevPosition.copy(worldState.player.position)
      worldState.player.velocity.set(0, 0, 0)
      // 맵을 세우면 주인공 물체를 새로 만든다 — 숨긴 것이 풀린다
      worldState.player.hidden = false
      setChunkIndex(next.chunkIndexAt(Math.floor(x), Math.floor(z)))
      setZone(displayName(mapId))
      setMapId(mapId)
      publishMap(mapId)
      // 여기서부터 새 맵이 다 붙을 때까지가 사용자가 **멎었다고 느끼는 구간**이다
      // (REPAIR §8). 최장 프레임을 남긴다 — 닫는 것은 다음 구간이 열릴 때다
      frameStats.openSpan(SPAN.warp)
      // 도착한 칸을 "방금 밟았다"로 치게 초기화한다
      resetEncounterTile()
      resetStepTile()
      resetWalkSound()
      // 맵을 옮기는 중에 컷인이 남아 있으면 새 맵이 그 검정 밑에서 열린다
      resetCutIn()
      // 비전기술 컷인도 같이 걷는다 — 남겨 두면 새 맵이 띠에 가린 채로 열리고,
      // 스크립트는 끝나기를 기다리다 그대로 선다 (`hmCutInScene`)
      resetHmCutIn()
      resetStepFeatureTile()
      // 다리 위에 선 채로 맵을 옮길 수는 없다 — 새 맵의 어귀를 다시 밟아야 한다
      resetBridge()
      // 그 맵에만 있는 장치도 맵과 함께 없어진다 (`DynamicMapFeatures_Free`).
      // ⚠️ **`enterMap`보다 먼저다** — 새 맵의 초기화 스크립트가 그 안에서 돌면서
      // 다시 세우는데, 뒤에서 지우면 방금 세운 것을 지운다
      // ⚠️ **갈래 번호도 같이 지운다** (`PersistedMapFeatures_Free`). 지금은
      // 갈래마다 제 상태(`active`)를 따로 지우고 통행 판정이 그것을 먼저 보므로
      // 번호만 남아도 판정은 안 샌다 — 실측(영원 체육관 67 → 집 414): 번호는
      // 8로 남았는데 32×32칸에서 장치가 답한 칸이 0이다. 그래도 지운다:
      // 「지금 어느 장치인가」를 묻는 자리가 하나라도 생기면 그때는 샌다
      clearMapFeature()
      // ⚠️ **세이브의 장치 버퍼도 워프할 때 지운다** (`PersistedMapFeatures_Init` · REPAIR §78).
      // 이어하기 중에는 안 지운다 — 새 맵의 초기화가 그 값으로 다시 세운다
      if (!worldState.restoring) {
        useSaveStore.getState().setMapFeatures(null)
        worldState.featuresFromSave = false
      }
      resetPlatformLift()
      resetPastoriaGym()
      resetSunyshoreGym()
      resetEternaGym()
      resetCanalaveGym()
      resetVeilstoneGym()
      resetHearthomeGym()
      // 배틀이 끝나 멈춰 둔 꿀 나무 표시도 맵과 함께 풀린다 — 다음 나무는
      // 자기 상태대로 다시 흔들려야 한다 (PARITY §6.6)
      resetHoneyShake()
      // 감금장치는 맵에 들어설 때 스크립트가 다시 세운다 — 여기서 지워 두지
      // 않으면 열어 놓고 나갔다 온 통이 옛 상태로 한 프레임 그려진다
      resetLakeGuardianUnits()
      // 맵을 옮기면 사슬이 끊긴다 (`FieldMapChange`의 `RadarChain_Clear`)
      clearRadar()
      // VS시커의 느낌표도 맵과 함께 사라진다 (`SystemVars_ResetVsSeeker`, §7.9).
      // ⚠️ **배터리는 안 지운다** — 걸어 채운 것이 맵 하나로 날아가면 안 된다
      resetVsSeeker()
      // 기울기는 굴리지 않고 그대로 잡는다 — 깨어진 세계의 벽에서 밖으로 나갈 때
      // 새 맵 첫 화면이 90도를 굴러 들어오면 안 된다
      cameraSystem.snap()
      // 몸도 카메라처럼 앉힌다 — 안 그러면 벽 · 천장에서 이어하거나 벽에서 나설 때 몸이 0.15초 돌아 앉는다
      snapPlayerPose()
      // 피리는 맵을 벗어나면 끝이다 (`FieldSystem_InitFlagsWarp`). 걸음을 안 세는
      // 대신 이 한 줄이 유일한 만료 조건이라, 빠지면 한 번 불고 영영 도는 값이 된다
      if (useSaveStore.getState().flute !== 0) useSaveStore.setState({ flute: 0 })
      // 워프는 "방금 어디에서 왔는가"만 적는다. 배회는 안 움직인다
      // (`FieldSystem_InitFlagsWarp`, PARITY §6.3)
      roamersWarped(mapId)
      // 노트도 여기서 한 줄 적는다 — 굴/건물에서 나왔거나, 아직 못 이긴
      // 체육관에 들어섰거나, 처음 온 마을이거나 (PARITY §7.4)
      journalChangedMap(from?.id ?? mapId, mapId)
      // 야생을 몇 마리 이겼는지는 맵마다 다시 센다 (`FieldMapChange_UpdateGameData`)
      journalResetWildWins()
      // 도착한 자리가 워프판이어도 발을 떼기 전에는 안 걸린다 (`disarmWarp` 머리말)
      disarmWarp()
      // NPC를 세우고 대사 뱅크를 받는다. 세우기는 이 자리에서 바로 끝나야
      // 같은 프레임에 그릴 수 있다
      // 원작 도착 칸을 넘긴다 — 진입 스크립트가 문 칸을 본다. 깨어진 세계는 층 칸을 세계 칸으로 따로 옮기므로 안 넘긴다
      enterMap(mapId, isDistortionFloor(mapId) ? undefined : { x: world.enteredX, z: world.enteredZ })
      enteredByEnter.current = mapId
      // 포켓몬센터에 들어섰으면 부활 지점이 여기로 옮겨진다. 마을 바깥이면
      // 공중날기 자리가 열린다 — 원작도 맵 전환마다 이걸 본다 (`scene/pokecenter`)
      arriveAt(mapId)
      // 깨어진 세계는 맵 격자가 아니라 「떠 있는 판」이 통행을 정한다 (PARITY §6.10).
      // 자료가 따로라 처음 들어설 때 한 번 받는다 — 받는 동안은 판이 없어서
      // 평범한 격자로 걷는다
      if (isDistortionFloor(mapId)) {
        // ⚠️ **위에서 세운 높이를 그대로 쓴다.** 여기서 격자에 다시 물으면 0이
        // 오는데(그 세계는 격자에 높이가 없다) 판을 고르는 `findPlatform`이
        // (x, y, z) 셋을 다 봐서 **엉뚱한 판이 걸린다** — 사람은 판 위에 서고
        // 통행 판정만 딴 판을 보는 상태가 된다
        const y = worldState.player.position.y
        if (distortionLoaded()) distortionEnter(mapId, x, y, z)
        else
          void distortionPreload()
            .then(() => {
              distortionEnter(mapId, x, y, z)
            })
            // ⚠️ **실패를 삼키지 않는다.** `.catch`가 없던 동안은 거부된 약속이
            // 캐시에 남고 화면은 판 하나 없는 세계를 평범한 격자로 걷게 뒀다.
            // 지금은 걸음을 막는다 (`distortionUnavailable`) — 설치본은 여기까지
            // 안 온다(필수 그룹이라 설치 화면이 이름을 적어 준다)
            .catch((e: unknown) => {
              console.error('깨어진 세계 자료를 못 받았다 — 그 세계를 지날 수 없다', e)
            })
      } else {
        distortionLeave()
      }
    },
    [setZone, publishMap, displayName],
  )

  // 배틀 중에는 오버월드가 멈춘다. 조우 판정도 키보드도 다 꺼야 한다 —
  // 안 그러면 배틀 화면 뒤에서 계속 걸어다니고 두 번째 조우가 겹쳐 들어온다.
  // 돌아올 때 `lastTile`은 일부러 초기화하지 않는다: 서 있던 풀숲 칸에서 곧바로
  // 또 튀어나오면 안 되고, 원작도 한 칸 움직여야 다시 굴린다
  const battlePhase = useBattleStore((s) => s.phase)
  useEffect(() => {
    const inBattle = battlePhase !== 'off'
    encounters.suspended = inBattle
    setGameActive(!inBattle)
    // 배틀 중에는 포인터를 놓아준다. 가둔 채로 두면 배틀 화면에서 마우스가 없다
    setMouseActive(!inBattle)
  }, [battlePhase])

  const devWarp = useDevWarp(enter)

  /**
   * 이 effect가 **다시 돌 때** 돌아갈 자리.
   *
   * ⚠️ **다시 도는 일이 있다.** 뒤에서 무엇이 Suspense로 멈췄다 풀리면 React가
   * 이 경계의 effect를 정리했다가 다시 부른다. 그때 아래가 무조건 「세이브가
   * 적어 둔 자리」로 가면 **걷던 사람이 리포트 자리로 끌려간다** — 확인 지점으로
   * 뛰어든 판에서 실측으로 잡았다: 체육관에 섰다가 주인공 방으로 되돌아가
   * 있었고, 배틀 화면만 체육관 것이었다. 처음 도는 것과 다시 도는 것은 다른
   * 일이라 여기 적어 두고 가른다
   */
  const resume = useRef<
    { map: number; matrix: number; x: number; z: number; y: number | null } | null>(null)

  /** 이 effect를 정리한다. 어디까지 왔는지를 `resume`에 남기고 세계를 비운다 */
  const forget = useCallback(() => {
    // 실제로 떠나는 것이면 다음 마운트에서 새 `MapStreamer`가 서므로 이 ref는
    // 함께 사라진다
    resume.current = world.mapId < 0 ? null : {
      map: world.mapId,
      matrix: world.matrix,
      x: worldState.player.position.x,
      z: worldState.player.position.z,
      // 깨어진 세계는 격자에 높이가 없다 — 안 들고 나가면 다시 설 때 판을
      // 못 고른다 (`state/save/schema`의 `position.y`)
      y: worldState.player.position.y,
    }
    activeZone.grid = null
    world.grid = null
    world.mapId = -1
    world.pending = null
    encounters.pending = null
    setZone(null)
    publishMap(-1)
  }, [setZone, publishMap])

  /**
   * 실패 화면의 「다시 해 보기」가 이것을 올린다 — 아래 effect가 다시 돈다.
   *
   * ⚠️ **다시 마운트하지 않는다.** Canvas를 다시 세우는 것은 장치를 잃었을
   * 때의 일이고(`rendererStore`), 여기서 못 받은 것은 격자 하나다. 씬을 통째로
   * 흔들면 잃을 것만 늘어난다
   */
  const [restoreTry, setRestoreTry] = useState(0)

  // 세이브가 적어 둔 자리에서 시작한다. 새 판이면 그것이 주인공 방이고
  // (`START_LOCATION`) 이어하기면 리포트를 쓴 자리다.
  //
  // ⚠️ **한 번만 들어선다.** 전에는 오버월드 기본 스폰으로 먼저 `enter`하고
  // 격자가 오면 저장 자리로 갈아 끼웠는데, `enter`는 렌더만 하는 함수가 아니다 —
  // `enterMap`·`arriveAt`·`journalChangedMap`·`roamersWarped`·`disarmWarp`와
  // 세이브의 `exit`·`flute`까지 건드린다. 저장이 실내를 가리키면 **가 본 적도
  // 없는 기본 스폰의 도착 처리가 매번 한 번씩 돌았다.**
  //
  // ⚠️ **덮개도 그 `enter`가 걷고 있었다.** `coverScreen()` 바로 다음 줄의
  // `enter`가 `enterMap` → `resetFade`로 덮개를 지운다(`script/fade`의
  // `resetFade` 머리말이 같은 것을 적는다) — 즉 격자를 받는 내내 화면은 안
  // 덮여 있었고 사람은 기본 스폰을 보고 있었다. 로딩 화면의 책임은 스크립트
  // 페이드가 아니라 `state/restoreStore`와 그 DOM 화면이 진다
  useEffect(() => {
    // 노트의 쪽을 넘기고 오늘 머리글을 적는다 (`FieldTask_LoadSavedGameMap`).
    // ⚠️ **맵을 세우기 전이다** — 머리글의 자리는 리포트에 적힌 그 자리고,
    // 확인 지점으로 뛰어든 판에서도 세이브가 가리키는 곳이어야 한다
    journalEnterMap(useSaveStore.getState().position.map)
    // 두 번째부터는 **서 있던 자리**로 돌아간다. 세이브 자리가 아니다
    const back = resume.current
    // ⚠️ **확인 지점이 이미 옮겨 놨으면 여기서 아무 데도 안 들른다.** 이 effect가
    // 첫 프레임보다 늦게 도는 실행이 있다 — 그때 아래를 그대로 돌면 방금 뛰어든
    // 자리를 기본 스폰과 세이브 자리로 **두 번 덮는다** (`useDevWarp.moved`의
    // 실측). 다시 도는 것(`back !== null`)은 다르다: 정리에서 격자를 비웠으므로
    // 반드시 다시 세워야 한다
    if (back === null && devWarp.moved()) {
      useRestoreStore.getState().openAsIs()
      return () => { forget() }
    }
    // 시험용 확인 지점으로 들어온 판이면 세이브 자리를 안 들른다 — 곧
    // `devWarp.tick`이 목적지로 옮긴다. 그때까지 설 자리는 있어야 한다
    if (back === null && devWarp.claimed()) {
      enter(initial, spawn.map, spawn.x, spawn.z, 0)
      useRestoreStore.getState().openAsIs()
      return () => { forget() }
    }

    const at = back ?? useSaveStore.getState().position
    /** 다시 도는 것이면 얼굴은 이미 맞다 — 세이브 값으로 되돌리면 안 된다 */
    const facing = back === null ? useSaveStore.getState().position.facing : null
    /**
     * 무엇으로 다니고 있었나 (REPAIR §87) — 원작은 이어하기에서 세이브의 `playerState`로 주인공을 세운다
     * (`PlayerAvatar_NewLoad`). 다시 도는 것이면 지금 상태가 맞으므로 안 건드린다
     */
    const avatar = back === null ? useSaveStore.getState().position.avatar : null
    /** 서는 높이 — 깨어진 세계는 적힌 값, 보통 맵은 그 값에 가장 가까운 격자 층 (`restoreGroundY`) */
    const distortion = isDistortionFloor(at.map)

    // 순서(늦은 응답·정리·재시도)는 `scene/restoreWorld`가 쥔다 — 여기서는
    // **들어서는 일**만 넘겨준다
    // 장치는 **진짜 이어하기에서만** 세이브 값으로 선다 (REPAIR §148). 다시 도는 것(Suspense)은 예전처럼 입장 규칙으로 선다 —
    // 세이브 값으로 세우자 장막 체육관에서 다시 돈 뒤 하네스가 샌드백 사이에 갇혔다(2026-10-14 최종 연쇄 칸 4). 끄는 것은 다음 진짜 워프다
    worldState.featuresFromSave = back === null
    const cancel = startRestore(at, {
      overworld: initial,
      load: gridFor,
      settle: (next) => {
        if (facing !== null) worldState.player.facing = facing
        // 장치 값 없이 체육관 안에서 쓴 옛 리포트(판 35 이하)는 갇힐 수 있다 — 진짜 이어하기일 때만 입구로 세운다 (`legacyGymSpot` · REPAIR §78)
        const rescue = back === null ? legacyGymSpot(next, at.map, useSaveStore.getState().mapFeatures, warpsOf(at.map)) : null
        if (rescue !== null) enter(next, at.map, rescue.x, rescue.z, at.matrix)
        else enter(next, at.map, at.x, at.z, at.matrix, restoreGroundY(next, at, distortion))
        // 물 위에서 쓴 리포트는 물 위에서 · 자전거면 자전거 곡까지 (`bike.ride`가 곡을 갈아 끼운다)
        if (avatar === 2) worldState.player.surfing = true
        else if (avatar === 1) fieldScripts.services.bike?.ride(true, true)
        // ⚠️ **`enter` 뒤다.** 그 안의 `enterMap`이 `resetFade`로 덮개를 걷으므로
        // 먼저 덮으면 지워진다. 로딩 화면이 걷히는 그 순간을 이 덮개가 이어받는다 (`scene/resumeCover`)
        // ⚠️ **워프와 같이 덮개 밑에서 굽고 밝힌다** (REPAIR §8 · 위 워프 갈래). 이어하기는 이 길을 안 타서 파이프라인이
        // 첫 프레임에 동기로 섰다 — 지역을 안개 끝(`reachFor`)까지 세우게 된 뒤 213번도로 리포트를 열면 GPU 프로세스가
        // 20초 넘게 멎었다(자바스크립트는 그동안 idle · `.audit/probe/saveFreeze.mjs` · 파이프라인 367)
        holdResumeCover(terrainLanded, bdspAwaited, landingProgress)
      },
    })
    return () => {
      cancel()
      dropResumeCover()
      forget()
    }
  }, [initial, spawn, enter, setZone, publishMap, devWarp, forget, restoreTry])

  // 실패 화면이 부를 손잡이를 걸어 둔다. 마운트 밖에서는 눌릴 일이 없다
  useEffect(() => {
    restoreRetry.run = () => { setRestoreTry((n) => n + 1) }
    return () => { restoreRetry.run = null }
  }, [])

  // 스크립트 바이트코드는 한 벌뿐이라 한 번만 받는다. 대사는 맵마다 다르므로
  // 존이 바뀔 때마다 그 맵의 뱅크를 받는다 — 한 맵이 쓰는 것은 몇 KB다
  const [generic, setGeneric] = useState<string[]>([])
  /** 반대 성별 주인공의 이름 (`TEXT_BANK_COUNTERPART_NAMES` — 0 남 · 1 여) */
  const [counterpartNames, setCounterpartNames] = useState<string[]>([])
  // 설정의 언어. 바뀌면 이름표도 스크립트 글도 여기서 다시 받는다
  const locale = useGameLocale()
  useEffect(() => {
    // 이름 짓기 화면이 아직 없다. 그동안은 원작이 제안하는 표의 첫 이름을
    // 쓴다 — 우리가 지어낸 이름을 화면에 내보내지 않기 위해서다
    const fallback = (kind: NameKind): string =>
      generic.length === 0 ? '' : pickName(generic, kind, 0)
    fieldScripts.names = {
      player: () => {
        const save = useSaveStore.getState()
        return (
          save.trainer.name ||
          fallback(save.trainer.gender === 'girl' ? 'playerFemale' : 'playerMale')
        )
      },
      rival: () => useSaveStore.getState().rivalName || fallback('rival'),
      // 주인공의 반대 성별 주인공 — 롬의 두 이름 중 `TrainerInfo_Gender ^ 1`번 (`StringTemplate_SetCounterpartName`)
      counterpart: () => counterpartNames[useSaveStore.getState().trainer.gender === 'girl' ? 0 : 1] ?? '',
    }
    // 플래그 하나가 NPC의 등장 조건이라, 저장이 안 되면 다음에 켤 때
    // 이야기가 통째로 되감긴다
    fieldScripts.onScriptEnd = (vars) => {
      useSaveStore.getState().commitScriptState(vars.saved, vars.flags)
    }
    // 깨어진 세계의 사건이 스크립트를 부르고 진행도를 세운다 (PARITY §6.10).
    // 그쪽은 세이브도 스크립트 VM도 못 보므로 여기서 꽂는다
    // 스크립트를 걸었는지 알려 준다 — 사건은 그 스크립트가 **끝나야** 다음 명령으로 간다
    // (`ScriptManager_Start(task, …)`가 사건 태스크의 하위로 건다)
    distortionHooks.runScript = (scriptID) => {
      const scripts = mapById(world.mapId)?.scripts
      return scripts !== undefined && start(scriptID, scripts)
    }
    distortionHooks.scriptRunning = () => scriptBusy()
    distortionHooks.progress = () => fieldScripts.vars.get(VAR_DISTORTION_WORLD_PROGRESS)
    distortionHooks.setProgress = (value) => {
      fieldScripts.vars.set(VAR_DISTORTION_WORLD_PROGRESS, value)
    }
    distortionHooks.cyrusAppearance = () => fieldScripts.vars.get(VAR_DISTORTION_CYRUS)
    distortionHooks.setCyrusAppearance = (value) => {
      fieldScripts.vars.set(VAR_DISTORTION_CYRUS, value)
    }
    // B4F 그림자 둘의 표식 (`SystemFlag_HandleGiratinaAnimation`) — 사건 조건이 읽고 명령 8이 세운다
    distortionHooks.giratinaAnim = (n) =>
      fieldScripts.vars.checkFlag(FLAG_DISTORTION_WORLD_GIRATINA_SHADOW_1 + n)
    distortionHooks.setGiratinaAnim = (n) => {
      fieldScripts.vars.setFlag(FLAG_DISTORTION_WORLD_GIRATINA_SHADOW_1 + n)
    }
    distortionHooks.steppingStones = () =>
      fieldScripts.vars.checkFlag(FLAG_DISTORTION_WORLD_STEPPING_STONES)
    distortionHooks.puzzleFinished = () =>
      fieldScripts.vars.checkFlag(FLAG_DISTORTION_WORLD_PUZZLE_FINISHED)
    distortionHooks.setPuzzleFinished = () => {
      fieldScripts.vars.setFlag(FLAG_DISTORTION_WORLD_PUZZLE_FINISHED)
    }
    distortionHooks.addObject = (localID) => {
      distortionAddObject(localID, fieldScripts.vars)
    }
    // 층에 들어설 때 그 층 사람들을 세우려면 숨김 플래그를 봐야 한다
    // (`AddMapObjectsForMap`). 스크립트 변수는 여기 있다
    distortionHooks.vars = () => fieldScripts.vars
    // 사건이 거는 이동 목록(`MapObject_StartAnimation`)도 `ApplyMovement`와
    // 같은 표·같은 대상 찾기로 돈다 — B5F에서 엠라이트가 주인공을 돌려세운다
    distortionHooks.movements = () => fieldScripts.data?.meta.movements ?? null
    distortionHooks.mapObject = (localID) => fieldScripts.world?.objects(localID) ?? null
    void initFieldScripts(locale).then(() => {
      setScriptsReady(true)
    })
    const uninstall = installFieldServices(locale)
    return () => {
      uninstall()
      fieldScripts.onScriptEnd = null
    }
  }, [generic, counterpartNames, locale])

  // 배회 포켓몬을 조우 시스템에 꽂는다 (PARITY §6.3)
  useEffect(() => installRoamers(), [])
  // 깊은 진흙에 붙들린 횟수를 기록에 쌓는다 (`RECORD_TIMES_STUCK_IN_DEEP_MUD`)
  useEffect(() => installDeepMudRecord(), [])
  useEffect(() => installRadar(), [])
  // 마지막 볼을 헛던졌을 때 안내원 스크립트를 돌린다 (PARITY §2.19)
  useEffect(() => installSafari(), [])

  useEffect(() => {
    // ⚠️ 말을 바꾼 직후 옛 말의 답이 늦게 오면 새 말의 이름을 덮는다 — 이 effect가 물러난 뒤의 답은 버린다
    let alive = true
    loadGenericNames(locale)
      .then((got) => { if (alive) setGeneric(got) })
      .catch(() => {
        /* 이름이 비면 대사에 빈칸이 난다 */
      })
    loadDialogueBank(locale, COUNTERPART_NAMES_BANK)
      .then((got) => { if (alive) setCounterpartNames(got) })
      .catch(() => { /* 이름이 비면 대사에 빈칸이 난다 */ })
    // 지금 선 곳의 이름도 새 말로 — 맵을 옮길 때까지 옛 말로 남았다
    loadLocationNames(locale)
      .then((got) => {
        if (!alive) return
        placeNames.current = got
        if (world.mapId >= 0) setZone(displayName(world.mapId))
      })
      .catch(() => { /* 지역명만 옛 말로 남는다 */ })
    return () => { alive = false }
  }, [locale, setZone, displayName])

  // 플래그·변수를 붓는다. 새 판이면 원작의 초기화 스크립트를 **돌려서** 세운다 —
  // 그 표는 NPC 130여 명을 숨기는 플래그고, 손으로 옮기면 베끼는 것이 된다.
  //
  // 스크립트 자료가 온 뒤여야 한다(`scriptsReady`). 그리고 세우고 나면 **NPC를
  // 다시 세운다** — 숨김 플래그가 등장 조건이라, 먼저 세워 두면 아직 안 나올
  // 사람이 방 안에 서 있다
  const hydrated = useSaveStore((s) => s.hydrated)
  // ⚠️ **`pendingInit`을 구독해야 한다.** `startNewGame`은 이것과 `hydrated`를
  // 같이 세우는데, 타이틀을 띄우면서 `hydrated`는 **이미 true**다 — 의존 목록에
  // 이것이 없으면 바뀐 값이 하나도 없어서 효과가 다시 안 돌고, 그러면 초기화
  // 스크립트가 영영 안 돈다. 실측으로 오프닝을 지나온 뒤에도 `pendingInit`이
  // true고 켜진 플래그가 **0개**였다(110여 개여야 한다) — 그래서 나중에 나올
  // 사람들이 처음부터 다 서 있었다. 용식이 침실·마을·제 방에 동시에 섰다
  const pendingInit = useSaveStore((s) => s.pendingInit)
  const [scriptsReady, setScriptsReady] = useState(false)
  useEffect(() => {
    if (!hydrated || !scriptsReady) return
    const save = useSaveStore.getState()
    if (save.pendingInit) {
      // ⚠️ 새 판이면 값이 아직 하나도 안 섰다. 앞 판에서 켜 둔 `varsReady`가
      // 남아 있으면 초기화 전에 표가 한 번 돈다
      fieldScripts.varsReady = false
      if (!initNewGame()) return
      useSaveStore.setState({ pendingInit: false })
      save.commitScriptState(fieldScripts.vars.saved, fieldScripts.vars.flags)
    } else if (save.loaded) {
      loadVars(save.vars, save.flags)
    } else {
      // ⚠️ **아직 이 판의 값이 없다.** `hydrated`는 「리포트를 찾아봤다」는
      // 뜻이라 세이브가 없어도 참이 되고, `pendingInit`은 오프닝이 이름을 받은
      // **뒤에야** 선다. 그 사이에 0으로 가득 찬 값을 부으면 `varsReady`가
      // 열려서 매 프레임 표가 「아직 안 본 컷신」을 오프닝 화면 뒤에서 돌린다 —
      // 실측으로 주인공 방 TV 방송이 +7.9초에 한 번 돌고, +17.7초의
      // `vars.reset()`이 그것을 지운 뒤 방에서 또 돌았다
      return
    }
    // 격자가 먼저 와서 이미 선 맵이면 값을 부은 뒤 다시 세운다. 워프가 아니므로 덮개와 리포트의 맵 지역 값은 그대로 둔다
    if (world.mapId >= 0) enterMap(world.mapId, undefined, { resumed: true })
  }, [hydrated, scriptsReady, pendingInit])

  /**
   * 시각을 못 박은 리포트면 그 값으로 (`state/save/schema`의 `hourPin`).
   *
   * ⚠️ **파일이 시각을 들고 다녀야 밤을 다시 열 수 있다.** 게임 시각은 기계
   * 시계를 따라 흐르므로(`worldState`의 `clock`), 안 들고 다니면 밤 자리를 담은
   * 세이브가 낮에 열린다. 이 값은 시계를 그 시각으로 맞출 뿐이고 그 뒤로는 흐른다.
   * 사람이 실제로 논 리포트는 이 값이 null이라 여기서 아무 일도 안 한다
   */
  const hourPin = useSaveStore((s) => s.hourPin)
  useEffect(() => {
    if (hourPin !== null) worldState.time.gameHour = ((hourPin % 24) + 24) % 24
  }, [hourPin])

  // 러닝슈즈는 세이브에 있고 이동 시스템은 프레임 상태만 본다. 그 사이를
  // 여기서 잇는다 — 엄마가 주는 순간 다음 프레임부터 뛸 수 있어야 한다
  const runningShoes = useSaveStore((s) => s.runningShoes)
  useEffect(() => {
    worldState.player.runningShoes = runningShoes
  }, [runningShoes])

  // 존만 바뀌는 경우(마을 → 도로)도 맵이 바뀐 것이다
  // ⚠️ **아직 안 들어선 맵에는 안 부른다.** 이 상태는 첫 렌더에서 기본
  // 스폰이고, 복원이 목적지로 `enter`한 **같은 커밋**의 이 효과는 아직 옛
  // 값을 들고 돈다 — 그대로 부르면 방금 세운 목적지 위에 기본 스폰의 사람들이
  // 선다. `enter`가 `world.mapId`를 같은 자리에서 맞추므로 그것과 대조한다
  //
  // ⚠️ **`enter`가 이미 부른 맵이면 또 안 부른다** (REPAIR §118). `enter`가 `publishMap`으로 이 상태를 바꾸므로
  // 워프·층 갈이마다 이 효과가 한 번 더 돌았다 — `OnTransition`이 두 번 돌고 배우를 두 번 세웠다. 깨어진 세계에서는
  // 그 사이에 `distortionEnter`가 층 갈이 표식을 먹어 버려서, 두 번째 `OnTransition`이 세이브 자리를 비우고
  // (`InitPersistedMapFeaturesForDistortionWorld`) `spawnNpcs`가 층의 사람을 지웠다 — B2F 벽의 난천이 없어서
  // 말을 걸 수도, 진행도 5로 넘어갈 수도 없었다(탐침 p16·p18)
  useEffect(() => {
    if (world.mapId !== mapId) return
    if (enteredByEnter.current === mapId) { enteredByEnter.current = null; return }
    enteredByEnter.current = null
    enterMap(mapId)
  }, [mapId])

  // 시점은 설정에 있고 카메라는 프레임 상태를 본다. 그 사이를 여기서 잇는다 —
  // 카메라 시스템이 zustand를 구독하면 프레임마다 스토어를 읽게 된다.
  // 자리는 여기서 앉히지 않는다 — 렌즈가 갈리는 프레임에 카메라가 스스로 앉는다
  // (`actor/camera`의 `lastLensFirst`). 컷신이 렌즈를 잠시 돌렸다 놓을 때도 같은 길이다
  const viewMode = useOptionsStore((s) => s.view)
  useEffect(() => {
    const first = viewMode === 1
    worldState.camera.mode = first ? 'first' : 'third'
    // 3인칭으로 돌아가면 포인터를 놓는다. 반대 방향(잡기)은 여기서 못 한다 —
    // 브라우저가 사용자 동작 안에서만 허락해서 V·휠·클릭이 직접 부른다
    if (!first) exitLook()
  }, [viewMode])

  /**
   * 지금 시간대의 하늘과 빛.
   *
   * 경계는 원작 `rtc.c`가 정한다(`map/timeOfDay`) — 0~3시 심야 · 4~9시 아침 ·
   * 10~16시 낮 · 17~19시 해질녘 · 20~23시 밤. 경계 앞 30분에 걸쳐 섞으므로
   * 걸어 다니는 중에 하늘이 툭 바뀌지 않는다.
   *
   * ⚠️ **섞는 값을 그대로 쓰면 30분 내내 매 프레임 바뀐다.** 게임 시각이 벽시계를
   * 따라 ms로 흐르므로 `timeBlend`의 `k`가 프레임마다 다르다 — 그때마다 `setLook`이
   * 이 컴포넌트 전체를 다시 그리고 하늘을 다시 칠했다. 그래서 `k`를 `BLEND_STEPS`
   * 칸으로 자르고(`steppedBlend`) 그 키가 바뀐 프레임에만 `look`을 바꾼다 — 창
   * 하나(30분)에 서른두 번쯤이다. 하늘 텍스처는 한 장을 들고 다시 칠한다
   */
  /**
   * 하늘이 보이는 맵인가. 원작이 `map_header.c`에 적어 둔 잣대 그대로다.
   *
   * ⚠️ **동굴에 하늘을 세우면 맵이 공중에 뜬 널판이 된다.** 원작 카메라는 고정
   * 부감이라 맵 바깥을 볼 일이 없었지만 우리 3인칭은 가장자리 너머를 본다 —
   * 챔피언로드가 파란 하늘 위의 판때기로 찍혔고 천관산 위에도 하늘이 걸렸다
   */
  // ⚠️ **BDSP로 선 던전은 제 바깥 배경을 따른다** — 호숫가 · 숲 위가 검게 비지 않게 (`openAir`).
  // **신수 행렬(0) 위의 던전형 맵도 같다** — 신월섬(D30 · 맵 320)은 원작이 동굴형(`mapType` 3)으로 적었지만 바깥 바다 한가운데의
  // 섬이고(배틀 배경 0 풀밭), BDSP 지역이 땅을 그린다. 행렬 0이면 방 · 던전을 안 고르므로(`roomFor`) 위 조건에 안 걸려 섬 위가 검었다
  const header = mapById(mapId)
  const outdoors = isOutdoors(header) || ((dungeon !== null || header?.matrix === 0) && openAir(header))
  /** 던전이 제 하늘을 그린다 (`BdspDungeon`의 `liftOwnSky` — 시원의 공간) — 하늘 돔을 안 세운다 */
  const ownSky = useDungeonSky((s) => s.own)
  /** 깨어진 세계인가 — 여기만 아래를 보는 면을 걸어 다닌다 (`DOWN_DIR`) */
  const distortion = isDistortionFloor(mapId)
  /**
   * ⚠️ **헤더 값이 아니라 지금 걸린 값이다** (PARITY §8.3).
   *
   * 맵에 들어설 때 헤더 값으로 덮되, **안개 + 안개제거**와 **어둠 + 플래시**만
   * 맑음이 된다 (`field_map_change.c`). 이게 없으면 안개제거를 써도 화면이
   * 그대로라 그 비전기술이 아무 일도 안 하는 기술이 된다
   */
  const entered = useMemo(() => {
    const flags = fieldScripts.vars
    return enterMapWeather(mapById(mapId)?.weather ?? 0, {
      flash: flags.checkFlag(SYSTEM_FLAG.flashActive),
      defog: flags.checkFlag(SYSTEM_FLAG.defogActive),
    })
  }, [mapId])
  /**
   * 맵 **안에서** 바뀐 날씨. 다른 맵에서 적힌 것이면 안 쓰고 들어설 때 값(`entered`)을 쓴다.
   *
   * ⚠️ **들어설 때만 읽으면 플래시를 써도 굴이 그대로 어둡다.** 원작 기술 스크립트가
   * 그 자리에서 날씨를 맑게 되돌리는데(`FieldMoves_UseFlashFromMenu`의 `ScrCmd_0C3` ·
   * 안개제거의 `ScrCmd_0C4`), 화면은 다음 맵에 들어설 때까지 몰랐다. 날씨 값은
   * `overworldWeather`에 있으므로 프레임마다 견준다
   */
  const [liveWeather, setLiveWeather] = useState<{ map: number, code: number } | null>(null)
  const weatherCode = liveWeather !== null && liveWeather.map === mapId ? liveWeather.code : entered
  const weather = fieldWeatherKind(weatherCode)

  const blendRef = useRef<BlendKey | null>(null)
  const [look, setLook] = useState<TimeLook>(() => {
    const b = currentBlend()
    blendRef.current = b
    return lookOf(b)
  })
  /**
   * **빛**을 정하는 시간대. 안개·하늘색을 정하는 `look`과 다르다.
   *
   * ⚠️ **실내는 시간대를 안 탄다.** 안개 쪽에는 그 규칙이 이미 걸려 있었는데
   * 정작 조명이 `look`을 그대로 써서, 밤에 들어간 방이 바깥 밤값(태양 0.45에
   * 밤하늘색까지 곱해져)으로 캄캄했다 — 화면에서 벽이 통째로 검게 나왔다.
   * 창문 하나 없는 방이 밖을 따라 어두워질 이유가 없다.
   *
   * 빛을 내는 것은 **전부** 이걸 봐야 한다 — 반구광·태양·필·되비침, 그리고
   * 인물 키 라이트까지. 하나라도 `look`으로 남으면 실내에서 밤이 새어 든다
   */
  const lit = outdoors ? look : TIME_LOOKS[1]!
  useFrame(() => {
    // 색이 아니라 섞기 자리(시간대 둘 + 자른 `k`)로 견준다. 같은 칸 안에서는 그대로다
    const next = currentBlend()
    const prev = blendRef.current
    if (prev === null || next.from !== prev.from || next.to !== prev.to || next.k !== prev.k) {
      blendRef.current = next
      setLook(lookOf(next))
    }
    // 값 하나 견주기라 싸다. 바뀐 프레임에만 부른다
    if (overworldWeather.value !== weatherCode) setLiveWeather({ map: mapId, code: overworldWeather.value })
  })
  /** 날씨가 안개·하늘을 물들이는 몫. 안개(아래 effect)와 하늘 돔이 **같은 값**을 쓴다 */
  const atmosphere = useMemo(() => weatherFogProfile(weather), [weather])
  /**
   * ⚠️ **하늘도 날씨를 탄다.** 안개만 물들이면 회청색 빗안개에 묻힌 땅 위로 맑은
   * 파랑 그라디언트가 떠서 먼 지형과 하늘 사이에 밝은 금이 선다 — 1인칭은 하늘이
   * 화면 절반이라 더 눈에 띈다 (`fx/sky`의 `skyStops`)
   */
  // 텍스처는 마운트 때 **한 장만** 만든다. 시간대·날씨가 바뀌면 같은 캔버스를 다시
  // 칠하고 올려 보낸다 — 바뀔 때마다 새로 만들면 GPU 텍스처가 서고 버려진다
  const [sky] = useState(() => makeSkyTexture(look, atmosphere))
  const skyPainted = useRef<{ look: TimeLook, atmosphere: typeof atmosphere } | null>(
    sky ? { look, atmosphere } : null,
  )
  useEffect(() => {
    if (!sky) return
    const was = skyPainted.current
    if (was !== null && was.look === look && was.atmosphere === atmosphere) return
    const ctx = (sky.image as HTMLCanvasElement).getContext('2d')
    if (!ctx) return
    paintSky(ctx, look, atmosphere)
    sky.needsUpdate = true
    skyPainted.current = { look, atmosphere }
  }, [sky, look, atmosphere])
  // 놓을 때는 씬이 손을 뗀 뒤에 버린다 (`retireTexture` — REPAIR §48)
  useEffect(() => () => { if (sky) retireTexture(sky) }, [sky])

  // 안개와 배경색도 시간대를 탄다. `Stage`가 만들어 둔 것을 여기서 밀어 준다 —
  // 밤에 낮 안개가 남으면 먼 지형만 훤하다
  const scene = useThree((s) => s.scene)
  const eyeCamera = useThree((s) => s.camera)
  /**
   * **굴·실내에 걸린 날씨 안개** — 동굴과 탑의 안개 · 깊은 안개 · 어둠 (PARITY §8.3).
   *
   * ⚠️ **그전에는 야외에서만 날씨를 썼다.** 실내는 늘 24~64였고, 그래서 어둠 날씨인
   * 미혹의 동굴(맵 284 — 어둠 맵은 이 하나다)이 플래시 없이도 보통 굴과 같았고 안개
   * 낀 굴에서 안개제거를 써도 달라지는 것이 없었다. 비전기술 둘이 아무 일도 안 했다.
   *
   * ⚠️ **거리는 카메라가 아니라 주인공 너머로 잰다.** 실내 3인칭 눈은 주인공에서
   * 6.4~8.9칸이라, 실내 값(24)에 날씨 배율(깊은 안개 0.15)을 그냥 곱하면 3.6칸에서
   * 안개가 시작돼 **주인공부터 묻힌다.** 그래서 「눈에서 주인공까지」에 날씨 거리를
   * 얹는다 — 1인칭이면 그 몫이 0이라 눈에서 바로 잰다. 눈 자리가 프레임마다
   * 움직이므로 `useFrame`이 쓴다.
   *
   * `mix`는 0~1이다 — 맵 안에서 걷히면(플래시 · 안개제거) 원작 창처럼 30프레임에
   * 걸쳐 풀린다. 맵에 들어설 때는 덮개 밑이라 바로 건다
   */
  const caveFog = useRef<{
    near: number, far: number, color: Color, background: Color, want: number, mix: number, map: number,
  } | null>(null)
  useEffect(() => {
    const fog = scene.fog
    const fogColor = new Color(outdoors ? look.fog : INDOOR_VOID)
    const background = new Color(outdoors ? look.stops[0]![1] : INDOOR_VOID)
    if (outdoors) {
      fogColor.lerp(new Color(atmosphere.tint), atmosphere.mix)
      background.lerp(fogColor, atmosphere.mix * 0.42)
    }
    // 굴·실내의 날씨 안개는 셋만 건다 — 실내에 걸린 비 같은 것은 안 그린다.
    // 깨어진 세계는 제 안개가 따로다
    const indoorWeather = !outdoors && !distortion
    const prev = caveFog.current
    if (indoorWeather && CAVE_WEATHER.has(weather)) {
      const color = new Color(INDOOR_VOID).lerp(new Color(atmosphere.tint), atmosphere.mix)
      const dark = weather === 'dark'
      caveFog.current = {
        near: dark ? DARK_NEAR : INDOOR_FOG_NEAR * atmosphere.nearScale,
        far: dark ? DARK_FAR : INDOOR_FOG_FAR * atmosphere.farScale,
        color,
        background: new Color(INDOOR_VOID).lerp(color, atmosphere.mix * 0.42),
        want: 1,
        mix: prev !== null && prev.map === mapId ? prev.mix : 1,
        map: mapId,
      }
    } else if (prev !== null) {
      // 같은 맵에서 걷힌 것이면 풀리는 동안 남겨 둔다. 맵이 바뀌었으면 버린다
      if (indoorWeather && prev.map === mapId) prev.want = 0
      else caveFog.current = null
    }
    // 실내·동굴은 시간대를 안 탄다. 창문 하나 없는 방이 밖에 따라 어두워지면
    // 그게 더 이상하고, 무엇보다 **맵 밖이 안 보여야 한다**
    if (fog instanceof Fog) {
      fog.color.copy(fogColor)
      if (outdoors) {
        fog.near = look.fogNear * atmosphere.nearScale
        fog.far = look.fogFar * atmosphere.farScale
      } else if (distortion) {
        fog.near = DISTORTION_FOG_NEAR
        fog.far = DISTORTION_FOG_FAR
      } else {
        fog.near = INDOOR_FOG_NEAR
        fog.far = INDOOR_FOG_FAR
      }
    }
    if (scene.background instanceof Color) {
      scene.background.copy(background)
    }
  }, [scene, look, outdoors, distortion, weather, atmosphere, mapId])

  // 굴·실내 날씨 안개를 눈 자리에 맞춰 민다 (`caveFog`). 위 effect가 둔 실내 값 위에 덮는다 —
  // effect는 프레임 사이에 돌고 이것은 그리기 직전에 돌므로 실내 값이 화면에 한 장도 안 나간다
  useFrame((_, dt) => {
    const cave = caveFog.current
    const fog = scene.fog
    if (cave === null || !(fog instanceof Fog)) return
    const step = dt / CAVE_WEATHER_FADE
    cave.mix = cave.want > cave.mix ? Math.min(cave.want, cave.mix + step) : Math.max(cave.want, cave.mix - step)
    const eye = worldState.camera.position.distanceTo(worldState.player.position)
    const k = cave.mix
    fog.near = INDOOR_FOG_NEAR + (eye + cave.near - INDOOR_FOG_NEAR) * k
    fog.far = INDOOR_FOG_FAR + (eye + cave.far - INDOOR_FOG_FAR) * k
    fog.color.set(INDOOR_VOID).lerp(cave.color, k)
    if (scene.background instanceof Color) scene.background.set(INDOOR_VOID).lerp(cave.background, k)
    // 다 풀렸으면 놓는다 — 그 뒤는 위 effect가 둔 실내 값 그대로다
    if (cave.want === 0 && k === 0) caveFog.current = null
  })

  /**
   * 그림 번호 → BDSP 갈래. 추출기가 **구워 낸 것만** 담아 준다
   * (`tools/extract/npcModels.mjs`). 없으면 전부 판때기로 선다
   */
  const [npcModels, setNpcModels] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    let alive = true
    void (readJson(assets(), 'data/npcModels.json') as Promise<Record<string, string>>)
      .then((t) => {
        if (alive) setNpcModels(t)
      })
      .catch(() => {
        /* 표가 없으면 판때기로 선다 */
      })
    return () => {
      alive = false
    }
  }, [])

  /** 등신 모델로 선 사람들. 판때기와 포켓몬 층이 이 사람들을 건너뛴다 */
  const [standingPeople, setStandingPeople] = useState<ReadonlySet<NpcActor>>(() => new Set())
  /** 실제 모델로 선 오버월드 포켓몬 */
  const [standingMons, setStandingMons] = useState<ReadonlySet<NpcActor>>(() => new Set())
  /** 입체가 이미 맡은 배치 전부. 판때기는 여기 든 사람을 안 세운다 */
  const [standingBalls, setStandingBalls] = useState<ReadonlySet<NpcActor>>(() => new Set())
  /**
   * BDSP 지역이 모델로 이미 세운 환풍구 · 말뚝 (`ObjectProps`의 `bakedVentActors`). 붙은 층의 자리는 층이 붙고 뗄 때
   * 바뀌고 사람 목록은 맵을 옮길 때 바뀐다 — 둘 다 React 바깥이라 프레임마다 견주고 바뀐 때만 갈아 끼운다
   */
  const [standingVents, setStandingVents] = useState<ReadonlySet<NpcActor>>(() => new Set())
  useFrame(() => {
    const next = bakedVentActors(npcActors.list, standingVents)
    if (next !== standingVents) setStandingVents(next)
  })
  const standing = useMemo(
    () => new Set([...standingPeople, ...standingMons, ...standingBalls, ...standingVents]),
    [standingPeople, standingMons, standingBalls, standingVents],
  )

  // 지금 서 있는 층. 다리처럼 판이 겹치는 자리에서 어느 쪽을 그릴지 고른다.
  // 정수로 반올림해 두는 이유는 계단을 오르는 동안 매 프레임 창을 다시 세우지
  // 않기 위해서다 — 한 번 다시 세우는 데 5×5청크 × 1024타일을 훑는다
  const [layer, setLayer] = useState(0)

  // 프레임마다 도는 일은 정수 비교 셋뿐이다
  const warping = useRef(false)
  useFrame((_, dt) => {
    // ⚠️ **저장한 자리가 아직 안 섰으면 여기도 안 돈다** (`state/restoreStore`).
    // 키를 막는 것만으로는 모자란다 — 아래 존 갱신은 **입력 없이** 도는데,
    // 아직 안 들어선 세계에서는 `world.mapId`가 -1이라 첫 프레임의 좌표가
    // 어느 존이든 「맵이 바뀌었다」로 읽힌다. 그러면 `arriveAt`이 가 본 적도
    // 없는 마을의 공중날기 자리를 열고 `journalArrived`가 노트에 적는다
    if (worldState.restoring) return
    // 깨어진 세계의 승강 발판. 층이 바뀌는 것도 여기서 나므로 워프보다 먼저
    // 돈다 (PARITY §6.10)
    distortionRideTick(dt)
    // 폭포 — B4F와 B5F를 잇는다. 이쪽도 도중에 층이 바뀐다 (PARITY §6.10)
    distortionCascadeTick(dt)
    // 카메라가 홱 도는 자리 스물여섯 곳 (`DistWorldCameraTransition`)
    distortionCameraTick(dt)
    distortionJumpTick(dt)
    distortionBoulderTick(dt)
    distortionGhostTick(dt)
    // B6F의 B7F행 발판이 깃발을 보고 나타난다
    distortionPropTick(dt)
    // 지나가는 기라티나 그림자 넷 (`DistWorldGiratinaShadowProp`)
    distortionShadowTick(dt)
    // 창기둥의 붉은 맥동 — 스크립트와 따로 돈다 (`ScrCmd_20D`)
    spearPillarFxTick(dt)
    // 창기둥 영상 (`ScrCmd_2FB`) — 스크립트는 서 있고 필드 틱이 민다
    spearPillarMovieFrameTick(dt)
    // 배로 건너가기 (`ScrCmd_PlayBoatCutscene`) — 배를 밀고 배 앱을 돌리고 워프한다
    boatFrameTick(dt)
    // 밟으면 통째로 미끄러지는 발판 (`EVENT_CMD_MOVE_PLATFORM`) — B2F의 길이다
    distortionEventTick(dt)
    // 리그·강철섬의 승강판 (PARITY §7.12). 타는 동안은 판이 자리를 정한다
    platformLiftTick(dt)
    pastoriaTick(dt)
    sunyshoreTick(dt)
    eternaTick(dt)
    canalaveTick(dt)
    veilstoneTick(dt)
    // ⚠️ `distortionUnavailable`이 여기 있는 이유는 연출이 아니다 — 판이 없는
    // 세계에서 격자로 걷게 두지 않으려는 것이다 (REPAIR §1.3)
    worldState.player.riding = distortionUnavailable()
      || distortionBusy()
      || platformLiftBusy()
      || canalaveBusy() || veilstoneBusy()
      || fieldMoveTaskBusy()

    const p = worldState.player.position
    const tx = Math.floor(p.x),
      tz = Math.floor(p.z)
    const l = Math.round(p.y)
    if (l !== layer) setLayer(l)

    // 그림자 절두체를 플레이어 위로 옮긴다. 원점에 고정해 두면 마을을 벗어나는
    // 순간 그림자가 통째로 사라진다 — 신오가 960타일이라 한 판에 안 들어온다.
    // 옮기는 폭은 그림자 텍셀의 배수다 (`shadowCenter`)
    const sun = sunRef.current
    if (sun) {
      const c = shadowCenter(p.x, p.y, p.z, shadowAt)
      sun.position.set(c.x + SUN_DIR[0], c.y + SUN_DIR[1], c.z + SUN_DIR[2])
      sun.target.position.copy(c)
      sun.target.updateMatrixWorld()
    }

    // 인물 키 라이트는 사람을 따라다닌다. 세기는 시간대가 정한다 (`fx/sky`)
    const key = charKeyRef.current
    if (key) {
      key.position.set(p.x + CHAR_KEY_OFFSET[0], p.y + CHAR_KEY_OFFSET[1], p.z + CHAR_KEY_OFFSET[2])
    }

    if (world.pending && !warping.current) {
      const target = world.pending
      warping.current = true
      // 문이냐 계단이냐는 워프를 잡을 때 이미 갈렸다 (`warpSystem`). 문은
      // **앞 칸**이라 발밑을 봐서는 못 가린다 — 원작도 소리가 갈린다:
      // 계단은 `SEQ_SE_DP_KAIDAN2`, 문은 종류별이다 — 미닫이 `DOOR10` · 상점 문 `PL_DOOR_OPEN5` ·
      // 나머지 `DOOR_OPEN` (`ov5_021D431C.c:141-146`)
      // 승강 발판은 제 소리가 따로 있어서 문·계단 소리를 안 낸다
      if (target.silent !== true) {
        const doorKind = target.doorTile ? doorKindAt(world.grid, target.doorTile.x, target.doorTile.z) : undefined
        void music.playEffect(target.viaDoor ? doorOpenSe(doorKind) : SFX.STAIRS)
      }
      /**
       * ⚠️ **덮개는 스크립트가 이미 들고 있을 수 있다.**
       *
       * `ScrCmd_Warp`는 「`FadeScreen` 아웃 → `Warp` → `FadeScreen` 인」 한복판에서
       * 걸린다 — 그 자리에 우리 인을 얹으면 스크립트가 밝히기도 전에 우리가
       * 밝혀 버려서 장면이 두 번 번쩍인다. 스크립트가 도는 동안은 그쪽에 맡긴다
       */
      // 빙글 워프(로프 · 구멍파기 · 순간이동)는 제 덮개를 이미 걸었고 들어오는 연출도 제가 한다
      const mine = scriptBridge.running?.() !== true && target.fieldWarp === undefined
      // 격자를 **먼저** 걸어 둔다. 덮는 6프레임과 겹쳐 받으므로 페이드가
      // 기다림을 늘리지 않는다
      const loading = gridFor(target.matrix)
      /**
       * ⚠️ **롬 칸으로 깨어진 세계에 들면 층 오프셋을 뺀다** (REPAIR §83). 안 빼면 1F 도착 (55,40)이
       * 우리 격자의 벽 속이라 사람이 판 밖 허공에 선다. 오프셋은 층 자료에 있으므로 먼저 받는다
       */
      const romDistortion = target.romWorld === true && isDistortionFloor(target.to)
      const floorData = romDistortion ? distortionPreload() : Promise.resolve()
      if (mine) startFade(WARP_FADE_STEPS, WARP_FADE_FRAMES, FADE_OUT, COLOR_BLACK)
      Promise.all([loading, mine ? untilFaded() : Promise.resolve(), floorData])
        .then(([next]) => {
          // 문 타일은 통행 불가라 그 위에 세우면 갇힌다. 원작은 걸어 나오는
          // 연출로 벗어나는데 우리는 그 자리를 한 칸 내려 준다 (world.ts)
          // 문이 아닌데 막힌 칸에 앉은 워프도 열넷 있다 — 거기 세우면 갇힌다
          let at = { x: target.x, z: target.z }
          const local = romDistortion ? romTileToLocal(target.to, target.x, target.z) : null
          if (local !== null) {
            // 깨어진 세계는 판이 길이다 — 맵 격자의 문·막힌 칸 보정을 태우지 않는다
            at = local
          } else if (target.y === undefined) {
            const door = walkOutOfDoor(next, target.x, target.z)
            at = standableSpot(next, door.x, door.z)
          }
          // 워프면 자전거·파도타기를 내린다 (`FieldSystem_InitFlagsWarp`, REPAIR §92).
          // ⚠️ **`enter` 앞이다** — 떠나는 맵 번호가 아직 `world.mapId`에 있어야 층 가기를 가린다
          settleAvatarForWarp(world.mapId, target)
          enter(next, target.to, at.x, at.z, target.matrix, target.y,
            { x: target.x, z: target.z })
          // 스크립트 워프만 방향을 함께 준다 (`ScrCmd_Warp`). 문·계단은 들어간
          // 방향 그대로 나오는 것이 맞아서 안 건드린다
          if (target.facing !== undefined) worldState.player.facing = facingOfDir(target.facing)
          // ⚠️ **`enter` 뒤다.** 그 안의 `enterMap`이 `resetFade`로 덮개를 걷으므로
          // (아웃만 걸고 워프하는 스크립트 때문에 걷어야 한다) 먼저 덮으면
          // 그대로 지워진다. 덮고 나서 밝힌다 — 원작도 갈아 끼운 뒤에 인이다
          // (`FieldTransition_StartMapAndFadeIn`: 맵을 세우고 → 지명을 띄우고 → 인)
          if (target.fieldWarp !== undefined) fieldWarpArrived()
          if (mine || target.fadeIn === true) {
            coverScreen(COLOR_BLACK)
            /**
             * ⚠️ **새 맵의 파이프라인을 덮개 밑에서 굽고 나서 밝힌다** (REPAIR §8). 곧바로 밝히면 지형이 서는 첫 프레임에 재질
             * 서른 몇의 파이프라인이 동기로 서면서 GPU 프로세스가 수 초를 멎는다. 그동안은 전이(`world.pending`)를 쥐고 있고,
             * 쥔 동안 발을 묶는 것은 `script/field`의 `scriptSystem`이다 — 원작의 검은 6프레임이 굽는 동안만큼 길어진다
             */
            beginAsyncPipelines()
            return settleWarpCover(terrainLanded, landingProgress).then(() => {
              startFade(WARP_FADE_STEPS, WARP_FADE_FRAMES, FADE_IN, COLOR_BLACK)
            })
          }
          return undefined
        })
        .catch((e) => {
          console.error('워프 실패', e)
          // 못 갈아 끼웠는데 덮개를 그대로 두면 검은 화면에 갇힌다
          if (mine) resetFade()
          // 빙글 워프는 하얀(순간이동은 검은) 덮개와 묶인 발을 제가 들고 있다 — 같이 푼다
          if (target.fieldWarp !== undefined) { resetFade(); resetFieldMoveTask() }
        })
        .finally(() => {
          world.pending = null
          warping.current = false
        })
      return
    }

    // 시험용 확인 지점. 워프와 같은 길로 옮기고, 프로덕션에서는 이 함수가 비어 있다
    devWarp.tick()

    // 오버월드는 한 행렬 안에 존이 여럿이다 — 마을에서 도로로 걸어 나가는 것은
    // 워프가 아니라 좌표 연속이므로 여기서 존만 갱신한다
    const zone = grid.zoneAt(tx, tz)
    if (zone >= 0 && zone !== world.mapId) {
      world.mapId = zone
      setZone(displayName(zone))
      setMapId(zone)
      publishMap(zone)
      // ⚠️ **배회가 움직이는 것은 여기뿐이다** (`FieldSystem_InitFlagsOnMapChange`,
      // PARITY §6.3). 워프로는 안 움직인다 — 움직이면 문을 들락거리는 것만으로
      // 배회를 흔들 수 있게 되어 도로를 걸어 찾는 놀이가 사라진다
      roamersWalked(zone)
      // ⚠️ **`arriveAt`보다 먼저다.** 노트의 「도착!」은 그 자리가 아직 안 열려
      // 있을 때만 적히는데, `arriveAt`이 먼저 돌면 방금 연 자리라 안 적힌다
      journalArrived(zone)
      // 마을은 워프가 아니라 **걸어서** 들어간다. 공중날기 자리가 열리는 것은
      // 대개 이쪽이다 — 워프만 보면 마을 열일곱 곳이 영영 안 열린다
      arriveAt(zone)
    }
    const i = grid.chunkIndexAt(tx, tz)
    if (i >= 0) setChunkIndex((prev) => (prev === i ? prev : i))

    // 하늘 돔을 **카메라** 자리로 옮긴다. 안 옮기면 오버월드 끝(960타일)에서 돔 밖으로 걸어 나가 하늘이 사라진다.
    // ⚠️ 주인공 발밑(y 0)에 두면 높은 카메라에서 돔 아래쪽이 먼 평면(200칸)을 넘어 잘리고, 잘린 자리가 배경색(짙은 하늘색)으로
    // 뚫린다 — 창기둥 · 진실호수 부감에서 파란 원판이 떴다. 카메라가 중심이면 어디를 봐도 돔까지 반지름(190)이다
    if (skyRef.current) skyRef.current.position.copy(eyeCamera.position)

    // 야생이 나왔다. 배틀 청크는 이때 처음 받는다 — 그동안 판정을 멈춰 둔다
    if (encounters.pending) {
      const e = encounters.pending
      encounters.pending = null
      encounters.suspended = true
      // ⚠️ **사파리 깃발이 서 있으면 딴 판이 열린다** (PARITY §2.19).
      // 원작도 조우 자리에서 `BATTLE_TYPE_SAFARI`로 갈라 놓는다
      // (`wild_encounters.c` — 볼 수를 그 자리에서 읽는다)
      // 조우 컷인이 먼저다 — 화면이 두 번 번쩍이고 지형대로 찢어지거나
      // 물결치거나 조여든 **뒤에** 배틀이 열린다.
      //
      // ⚠️ **사파리도 건다.** `FieldTask_SafariEncounter`(`encounter.c` 458줄)도
      // 같은 첫 걸음에서 `FieldTransition_StartEncounterEffect`를 부른다 —
      // 여섯 갈래가 다 그렇다
      void cutInThenBattle({
        trainer: false, foeLevel: e.level, foeSpecies: e.species, doubles: Boolean(e.second && e.partner),
      }, () => {
        if (safariActive()) void startSafari({ species: e.species, level: e.level, form: e.form })
        else {
          void startWild({
            species: e.species,
            level: e.level,
            form: e.form,
            roamer: e.roamer,
            shiny: e.shiny,
            // 동행과 함께면 야생 둘과 편이 선다 (PARITY §2.2b · `BATTLE_TYPE_AI_PARTNER`)
            ...(e.second && e.partner
              ? { second: { species: e.second.species, level: e.second.level, form: e.second.form },
                  partner: e.partner }
              : {}),
          })
        }
      })
    }
  })

  return (
    <group>
      {/*
        하늘 돔. 카메라를 따라다니게 두지 않고 플레이어 위에 세운다 — 반지름
        400이면 far(200) 밖으로 나가지 않는 한 어디서 봐도 지평선이 보인다.
        안개는 끈다: 안 그러면 하늘 자체가 안개색으로 뭉개진다
      */}
      {/*
        깨어진 세계는 하늘 돔 대신 원작 하늘이 화면에 붙는다 — 배경 한 장과 도는 구름 아홉 (§8.6b)
      */}
      <group visible={!fieldHidden}>
        {distortion && (
          <DistortionSky mapId={mapId} progress={distortionProgress} />
        )}
      {sky && outdoors && !ownSky && (
        <mesh ref={skyRef} renderOrder={-1}>
          <sphereGeometry args={[190, 32, 20]} />
          <meshBasicMaterial map={sky} side={BackSide} fog={false} depthWrite={false} />
        </mesh>
      )}
      </group>
      {/*
        조명 셋. 앰비언트 하나로 평평하게 채우면 절벽의 단차가 안 보인다 —
        하늘/지면 두 색을 섞는 반구광이 야외에서는 훨씬 낫다
      */}
      {/*
        반구광의 **아래쪽 색**이 그늘진 면을 정한다. 어둡게 두면 절벽 옆면이
        rgb(34,30,21)까지 죽어서 단차가 검은 덩어리로 뭉친다(실측). 지면에서
        튀는 빛이라 생각하고 흙 계열로 밝게 잡는다
      */}
      {/*
        ⚠️ `args`로 넘기면 안 된다 — R3F는 `args`가 바뀌면 광원을 **새로 만들고**, 광원이
        바뀌면 모든 재질이 노드 키를 다시 딴다(`LightsNode`가 `light.id`를 키에 넣는다).
        prop으로 넘기면 같은 객체에 값만 쓴다. 다른 광원은 처음부터 이 꼴이다
      */}
      <hemisphereLight color={lit.skyColor} groundColor={lit.groundColor} intensity={lit.ambient} />
      {/*
        태양. 그림자를 던지는 것은 이 하나뿐이다 — 나무가 땅에 그림자를 안
        떨어뜨리면 아무리 면을 나눠 칠해도 서 있는 것으로 안 보인다.
        절두체는 플레이어를 따라다닌다 (`useFrame` 안 `sun.current`)
      */}
      <directionalLight
        ref={sunRef}
        position={[...SUN_DIR]}
        intensity={lit.sun}
        color={lit.sunColor}
        castShadow
        shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
        shadow-camera-left={-SHADOW_SPAN}
        shadow-camera-right={SHADOW_SPAN}
        shadow-camera-top={SHADOW_SPAN}
        shadow-camera-bottom={-SHADOW_SPAN}
        shadow-camera-near={SHADOW_NEAR}
        shadow-camera-far={SHADOW_FAR}
        shadow-bias={SHADOW_BIAS}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
      />
      {/* 카메라 쪽에서 넣는 필. 우리를 향한 절벽면이 정면광을 못 받는다 */}
      <directionalLight position={[...FILL_DIR]} intensity={lit.fill} color={lit.skyColor} />
      {/*
        해 반대편에서 넣는 되비침. **태양도 필도 남쪽에서 와서** 북쪽을 보는
        면에는 방향광이 하나도 안 닿는다 — 반구광만 받아 남쪽 벽의 42.8%다.
        마을에서 내 남쪽에 선 집은 늘 그 면을 보이므로 벽이 늘 검게 뭉쳤다.
        세기는 상수가 아니라 **모자란 만큼**이다 (`fx/sky`의 `backFill`)
      */}
      <directionalLight position={[...BACK_DIR]} intensity={backFill(lit)} color={lit.skyColor} />

      {/*
        밑에서 올려 쏘는 빛. **깨어진 세계에서만** 켠다 (PARITY §6.10).

        위 광원 넷이 전부 위에서 온다. 보통 맵은 아래를 보는 면을 볼 일이 없으니
        그래도 됐는데, 이 세계는 **천장 판 밑면을 걸어 다닌다** — 그 면은 넷 중
        하나도 못 받아 윗면의 11.8%다(`faceLight`). 밑빛을 붙이면 60.9%가 된다. 화면으로 B4F 천장이 평균휘도
        0.023, 같은 잣대로 연고시티가 0.198이었다.

        ⚠️ **빛 하나가 늘면 씬의 모든 재질이 다시 키를 딴다**(DEPLOY §5.1 ③).
        맵이 갈릴 때 한 번이라 받아들일 값이다 — 대신 세계 밖에서는 아예 안 단다
      */}
      {distortion && (
        <directionalLight position={[...DOWN_DIR]} intensity={downFill(lit)} color={lit.skyColor} />
      )}

      {/*
        인물 키 라이트. **밤에 사람이 배경에 묻히는 것**을 막는다 — 심야의 몸빛은
        낮의 25.6%까지 내려간다(`fx/sky`의 `bodyLight`로 잰 값이다).

        세기는 고정 상수가 아니라 **모자란 만큼**이라 낮에는 0이 되어 꺼진다.
        색을 푸른 밤하늘색으로 두면 색이 세기를 다시 깎으므로 차가운 흰색을 쓴다 —
        밝기는 `characterKey`가 이미 정했다.
        그림자는 안 던진다: 그림자 맵을 하나 더 굽는 값에 비해 얻는 것이 없다.

        ⚠️ `look`이 아니라 `lit`이다 — 실내는 낮값으로 켜지므로 여기서도 0이
        되어야 한다. 안 그러면 밤에 들어간 방에서 **낮처럼 밝은 방 안에 키
        라이트까지** 얹혀 주인공만 허옇게 뜬다
      */}
      <pointLight
        ref={charKeyRef}
        intensity={characterKey(lit)}
        distance={CHAR_KEY_RANGE}
        decay={2}
        color={CHAR_KEY_COLOR}
      />

      {/*
        땅. 색칠한 상자가 아니라 **원작 모델**이다 — 길·계단·물가·나무·건물 윤곽이
        전부 여기서 나온다 (DATA.md §2.2). 청크 하나가 파일 하나고 창 안의 것만
        받는다. 충돌·높이는 여전히 perm/BDHC가 잡으므로 이 층은 그림만 담당한다
      */}
      {/* 배틀이 무대를 세우는 동안은 안 그린다 — 위의 빛은 남긴다 (`battleStore`의 `fieldHiddenForBattle`) */}
      <group visible={!fieldHidden}>
      <ChunkModels
        grid={grid} revision={gridRevision} chunkIndex={chunkIndex} radius={VIEW_RADIUS} texSet={texSet}
        dsHidden={bdspDraws}
      />
      {/* 바깥은 BDSP 지역이 선다 — 원작 좌표 그대로다 (`BdspField`) */}
      <WorldFx />
      {outdoor && <BdspField near={fieldsNear} close={fieldsClose} hidden={bdspDown} />}
      {/* 실내는 BDSP 방이 있으면 그것이 선다 — 원작 칸 좌표 그대로다 (`BdspRoom`) */}
      {room !== null && <BdspRoom key={`${room}@${String(mapId)}`} name={room} mapId={mapId} />}
      {/* 던전(호수 · 숲 · 동굴 · 탑)도 BDSP가 있으면 그것이 선다 — 방과 같은 자리다 (`BdspDungeon`) */}
      {dungeon !== null && <BdspDungeon key={dungeon} name={dungeon} />}
      {/* 하늘이 트인 던전은 판 가장자리 너머를 안개색 원판이 받친다 (`OuterFloor`) */}
      {dungeon !== null && outdoors && <OuterFloor />}
      {/* 턱 — BDSP가 그리는 동안은 BDSP가 턱을 안 그린 칸만 세운다 (`Ledges` 머리말) */}
      <Ledges grid={grid} chunkIndex={chunkIndex} radius={VIEW_RADIUS} texSet={texSet} bdsp={bdspDraws} />
      {/* 흔들리는 풀 무더기 (PARITY §6.5). 레이더를 켠 동안만 선다 */}
      <RadarPatches grid={grid} />
      {/* 나무열매 밭 — 흙 위에 자란 것이 선다 (PARITY §4.6) */}
      <BerryPatchProps grid={grid} layer={layer} bdspSoil={bdspDraws} />
      <DoorAnimations grid={grid} bdsp={bdspDraws} />
      <DistortionProps mapId={mapId} />
      {/*
        간판·눈덩이·책·방문 (PARITY §1.27). 배치표에 있는데 원작에 판때기가
        없어서 **아무것도 안 서던** 열 종이다 — 원작에서 3D 오브젝트라 같은
        아카이브(`fldeff.narc`)에서 온다.

        BDSP가 그리는 맵에서는 BDSP가 그 자리에 구운 것만 거른다 — 간판은 자리마다, 책 · 사천왕 방문은 종류째 (`propShown`)
      */}
      <ObjectProps grid={grid} layer={layer} mapId={mapId} bdsp={bdspDraws} />
      <FieldWeather kind={weather} code={weatherCode} />

      {/*
        NPC는 세 층이다. 짝이 확인된 사람은 BDSP 등신 모델(`NpcModels`), 오버월드
        포켓몬은 배틀에 쓰는 그 모델(`NpcMonModels`), **그 밖의 전부는 원작 그림
        그대로 판때기**(`NpcSprites`)다.

        ⚠️ 없는 모델을 도형으로 대신 세우지 않는다. 그렇게 했더니 배치의 대부분이
        얼굴 없는 마네킹이 됐다 — 원작 그림을 쓰는 판때기보다 못하다.

        `standing`은 **실제로 선** 배치만 담는다. 모델을 받는 동안 미리 담으면
        판때기도 안 서고 모델도 아직 없어서 그 자리가 빈다.
      */}
      <NpcModels grid={grid} layer={layer} table={npcModels} onStanding={setStandingPeople} />
      <NpcMonModels grid={grid} layer={layer} taken={standingPeople} onStanding={setStandingMons} />
      {/* 길에 떨어진 도구는 판때기가 아니라 진짜 몬스터볼이다 (`ItemBalls`) */}
      <ItemBalls grid={grid} layer={layer} onStanding={setStandingBalls} />
      <NpcSprites grid={grid} layer={layer} standing={standing} />
      {/* 변장한 트레이너는 사람 대신 더미가 선다 (PARITY §1.15) */}
      <DisguisePlates grid={grid} layer={layer} />
      {/* 머리 위 느낌표. VS시커가 세운다 (§7.9) */}
      <EmoteMarks grid={grid} layer={layer} />
      {/* 장치가 움직이는 소품. 청크가 그리는 목록에서 빼고 여기서 세운다 (§7.12) */}
      <FeatureProps />
      {/* 회복기 위의 볼. 간호순이 회복할 때만 선다 (§8.11) */}
      <HealingBalls />
      {/* 별장의 산 가구 (§7.17) */}
      <VillaFurniture />
      {/* 창기둥의 붉은 사슬 (§8.15) */}
      <SpearPillarChain />
      <InteractionPrompt grid={grid} layer={layer} />
      </group>
    </group>
  )
}
