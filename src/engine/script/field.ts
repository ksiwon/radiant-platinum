// 필드 스크립트 실행 (DATA.md §2.10) — 오버월드와 VM을 잇는 자리.
//
// 원작의 한 프레임이 그대로 여기 있다. 스크립트가 돌고 있으면 그것을 한 칸
// 굴리고(`ScriptContext_Run`), 아니면 말을 걸었는지 본다. 스크립트가 도는 동안
// **플레이어는 못 움직인다** — 원작도 `LockAll`로 세워 둔다.
//
// 이 모듈은 React를 모른다. 화면은 `world`를 들여다보기만 한다.
import { loadDialogueBank, loadScriptBytes, loadScriptMeta, type DataLocale } from '../../data/gameData'
import { markScript } from '../../app/sceneMark'
import { scriptSpy } from './spy'
import {
  BG_EVENT_DIR, BG_EVENT_TYPE, clearWarpOverrides, hideFlagOf, mapById, npcsOf, NO_SCRIPT,
  scriptBridge, sideTalkTile, signsOf, talkTile, TILE_BEHAVIOR_PC, triggersOf, warpGateBridge, world as mapWorld,
  type MapHeader, type Npc, type Sign,
} from '../map/world'
import { deferredFacilityNotice, deferredScriptNotice } from '../world/frontierGate'
import { worldState, type FieldActionFxKind } from '../../state/worldState'
import {
  buildCommands, SCRIPT_ID_OFFSET_SINGLE_BATTLES, SYSTEM_FLAG,
  TRAINER_DEFEATED_FLAGS_START, trainerIdOf, type CommandTable,
} from './commands'
import { ScriptContext, ScriptError, type CommonScripts } from './context'
import { StepTrace } from '../actor/stepTrace'
import { entryOffset, fileBytes, resolveScript, type ScriptData } from './data'
import { resetFade, tickFade } from './fade'
import {
  clearNpcPlacement, MOVEMENT_FOLLOW_PLAYER, npcActors, npcByMovementType, spawnNpcs, switchMovementType,
} from '../actor/npcs'
import { disguiseOf, setAmbientTables } from '../actor/ambient'
import { frameTableScript, INIT_SCRIPT, parseInitScripts, type InitScripts } from './initScripts'
import { fieldBgm } from '../audio/songs'
import { setOnCyclingRoad } from '../actor/bike'
import { isBridge, isBridgeStart, onElevatedBridge } from '../actor/bridge'
import { SFX } from '../audio/sfx'
import { distortionBridge } from '../world/distortion'
import { HONEY_TREE_MODEL } from '../world/honeyTree'
import { FLAG_VILLA_FURNITURE_START, villaTalkAt } from '../world/villa'
import { MAP_FEATURE, mapFeature } from '../world/mapFeatures'
import {
  COMMON_SCRIPT_GIVE_ITEM, EGG_GIVER_TRAVELING_MAN, planSiwonTalk, siwonCameoText,
  VAR_GIVE_COUNT, VAR_GIVE_ITEM,
} from './siwonScene'
import { SIWON_CAMEO_MAP, SIWON_SCRIPT } from '../world/siwonPlace'
import { obstacleAt, onOtherFloor } from '../actor/obstacles'
import { HIDDEN_ITEMS } from '../world/hiddenItemTable'
import { HOP_RISE, HOP_TIME } from '../actor/ledge'
import { OVERWORLD_WEATHER, overworldWeather } from '../world/overworldWeather'
// ⚠️ 오르는 길이는 **연출 쪽과 같은 자리**에서 온다. 갈리면 꼭대기에 선 채로
// 계속 기어오르는 그림이 된다 (`actor/heroClips`)
import { rockClimbSeconds, WATERFALL_SECONDS } from '../actor/heroClips'
import { clearPanelSlide } from '../actor/slidePanel'
import { clearIceSlide } from '../actor/ice'
import { deepMud } from '../actor/player'
import {
  FIELD_MOVES, autoDescendsWaterfall, fieldMoveBridge, menuFieldMoveDenial, tileMoveFor, flyDenial, menuMoveDenial, menuMoveOf, whyNot,
  type FieldMoveId, type FieldSpot, type FlyDenial, type MenuMoveId, type Trainer,
} from './fieldMoves'
import { TRAINER_TYPE, trainerInSight } from '../actor/sight'
import { APPROACH_TYPE, type ApproachingTrainer } from '../actor/approach'
import { DIR, type Movable, type MovementTable } from './movement'
import type { PrinterInput } from './printer'
import { VarStore, VAR_LAST_TALKED, SCRIPT_LOCAL_VARS_START } from './vars'
import { FieldWorld, MENU_CANCEL, MENU_NO, type FieldServices, type NameSource } from './world'

/**
 * 한 프레임에 이만큼 넘게 명령을 밟으면 스크립트가 되돌아 도는 것이다.
 *
 * 원작은 상한이 없다 — 그런 스크립트가 없으니까. 우리는 아직 안 만든 명령을
 * 건너뛰므로 조건이 영영 안 바뀌는 고리가 생길 수 있고, 그때 브라우저 탭이
 * 통째로 멎으면 안 된다
 */
const STEP_CAP = 200_000

/**
 * 스크립트가 터졌다. **삼키지 않고 세되, 배포판에 창을 띄우지는 않는다.**
 *
 * 명령 840종 중 만든 것이 530종이라 남은 자리에서 `ScriptError`가 난다.
 * 오버월드는 계속 돌지만 그 스크립트가 하려던 일은 전부 안 일어난다 —
 * 그래서 **어디서 터졌는지가 보여야** 한다. 갈래를 셋으로 나눈다:
 *
 *   개발 서버  `console.error` + 개발 HUD의 마지막 오류 한 줄
 *   배포판     화면에 아무것도 안 띄운다. **수만 센다**
 *   리포트     안 적는다 (`errors` 머리말)
 *
 * ⚠️ **원작에 없는 창을 만들지 않는다.** 「스크립트 오류」 같은 말은 원작
 * 어디에도 없다 (CODEMAP §2.6). 배포판에서 할 수 있는 것은 **막히지 않게
 * 하는 것**이지 사과문을 띄우는 것이 아니다
 */
function noteScriptError(e: unknown, where: string): void {
  const message = e instanceof ScriptError ? e.message : String(e)
  fieldScripts.lastError = message
  fieldScripts.errors += 1
  scriptSpy.error?.(message, where)
  // ⚠️ `DEV`가 아니라 `MODE`다 — `DEV`로 재면 시험 수천 벌이 이 줄을 찍는다
  // (`battle/sim/bridge.ts`가 같은 자리에서 같은 판단을 한다)
  if (import.meta.env.MODE === 'development') {
    console.error(`[script] ${where}: ${message}`, e)
  }
}

export const fieldScripts = {
  data: null as ScriptData | null,
  commands: null as CommandTable | null,
  world: null as FieldWorld | null,
  /** 세이브에 남을 변수·플래그. 지금은 이 자리에만 있다 */
  vars: new VarStore(),
  /**
   * 위의 변수에 **세이브 값이 들어왔는가.** 그전에는 전부 0이다.
   *
   * ⚠️ **0은 「아직 안 봤다」로 읽힌다.** 매 프레임 표도 좌표 트리거도 「이
   * 변수가 0이면 걸어라」 꼴이라, 값이 붓기 전 한 프레임이라도 표를 보면
   * **이미 지나간 컷신이 다시 돈다.**
   *
   * 실측(`.audit/probe/rivalScene.mjs`, 처음 화면부터 사람이 하는 그대로 밟아서):
   * 주인공 방의 TV 방송(`OnFrame` 표, `VAR_PLAYER_HOUSE_SPECIAL_PROGRAM_STATE`가
   * 0이면 3번)이 **오프닝 화면 뒤에서** +7.50초에 한 번 돌아 그 변수를 1로
   * 세웠고, +17.33초에 `initNewGame()`의 `vars.reset()`이 그것을 지웠고,
   * 방이 뜬 +20.04초에 표가 다시 0을 읽어 **두 번째로 돌았다.** 첫 실행은
   * 오프닝에 가려 안 보이지만 `PlayFanfare`가 그 위에서 울고, 순서가 조금만
   * 밀리면(초기화가 먼저 돌면) 방송이 통째로 안 나온다.
   *
   * 세우는 자리는 `initNewGame()`과 `loadVars()` — 값을 세우는 길이 둘뿐이다
   */
  varsReady: false,
  /** 지금 도는 스크립트. null이면 오버월드가 자유롭다 */
  ctx: null as ScriptContext | null,
  /**
   * 마지막 오류. 스크립트가 터져도 게임은 계속 돌아야 한다.
   *
   * ⚠️ **이 값을 읽는 자리가 하나뿐이었다** — `tools/e2e/story.mjs`. 게임 안에는
   * 없었고, 화면에는 대사창이 그냥 사라지는 것으로만 보였다. 그 스크립트가
   * 세우려던 플래그·워프·사람 움직임은 전부 안 일어나는데도 아무 흔적이 없다
   */
  lastError: null as string | null,
  /**
   * 이번 판에 터진 스크립트 수.
   *
   * ⚠️ **세이브에 안 적는다.** 리포트 스키마를 건드리면 `SAVE_VERSION`이 오르고
   * 그 값은 사용자의 리포트에 영영 남는다 — 이건 그럴 값이 아니다. 켠 뒤로 몇
   * 번인지만 세고, 다시 켜면 0이다
   */
  errors: 0,
  /** 지금 받아 둔 대사 뱅크 번호 (맵 헤더의 `msg`) */
  bank: -1,
  /**
   * 대사에 끼워 넣을 이름. 세이브가 로드되면 화면 쪽에서 갈아 끼운다.
   *
   * 함수로 두는 이유는 이름이 세계보다 늦게 정해지기 때문이다 — 세계는 맵이
   * 뜰 때 만들어지고 이름은 세이브가 복원된 뒤에야 나온다
   */
  names: {
    player: () => '',
    rival: () => '',
    counterpart: () => '',
  } as NameSource,
  /**
   * 스크립트 한 판이 끝날 때 불린다. 세이브에 밀어 넣는 자리다.
   *
   * 매 프레임이 아니라 **판이 끝날 때**만 부른다 — 플래그 하나 세울 때마다
   * IndexedDB에 쓰면 대사 한 번에 수십 번 저장이 나간다
   */
  onScriptEnd: null as ((vars: VarStore) => void) | null,
  /** 바깥 세계에 부탁하는 것들. 씬이 붙인다 (`scene/fieldServices.ts`) */
  services: {} as FieldServices,
  /**
   * 이미 받아 둔 **구역 뱅크**(간판·공용 스크립트가 읽는 글). 맵 뱅크와 다르다.
   *
   * 받아 두면 두 번째부터는 프레임을 안 세운다 — 안 그러면 간판을 읽을 때마다
   * 한 프레임씩 멎는다. 언어가 바뀌면 비운다
   */
  banks: new Map<number, readonly string[]>(),
}

/**
 * 공용 스크립트 (`CallCommonScript` · `ReturnCommonScript`).
 *
 * ⚠️ **이 둘을 안 만들어 두고 건너뛰고 있었다.** 안 만든 명령은 길이만큼
 * 건너뛰는데, 이 명령은 건너뛰면 **하는 일이 통째로 사라진다** — 포켓몬센터
 * 간호사가 그렇다. 그쪽 스크립트는 `SetVar` 하나에 `CallCommonScript 2002`가
 * 전부라, 건너뛰면 말을 걸어도 아무 일이 안 일어난다. 실측으로 NPC 스크립트
 * 3306개 중 **770개(23.3%)**가 이 명령을 거친다.
 *
 * 원작은 스크립트 문맥을 **하나 더 만들어** 돌리고, 부모는 그것이 끝날 때까지
 * 선다(`ScriptContext_WaitSubContext`). 관리자가 매 프레임 문맥 전부를 돌리지만
 * 부모는 서 있으므로 실제로 나아가는 것은 자식 하나다 — 그래서 우리도 자식
 * 하나만 밟는다.
 *
 * ⚠️ **글 뱅크도 같이 갈린다** (`ScriptContext_Load`가 파일과 뱅크를 함께 받는다).
 * 공용 스크립트 안의 `Message 3`은 맵의 3번이 아니라 그 구역 뱅크의 3번이다.
 */
const common = {
  ctx: null as ScriptContext | null,
  /**
   * 부르는 중인가. 뱅크를 **받는 동안에도** 참이다 — 안 그러면 부모가 먼저
   * 깨어나서 자식이 한 마디도 못 하고 끝난 것처럼 보인다
   */
  busy: false,
  /** 부모가 읽던 뱅크. 돌아올 때 이리로 되돌린다 */
  parentBank: null as number | null,
}

/**
 * 글 뱅크를 기다리는 중.
 *
 * 뱅크는 fetch로 온다. 오기 전에 `Message`를 밟으면 **빈 글이 뜨고 그대로
 * 지나가 버리므로**, 올 때까지 스크립트를 한 프레임씩 세워 둔다. 한 번 받은
 * 뱅크는 `gameData`가 들고 있어서 두 번째부터는 안 선다
 */
let bankPending = false

/**
 * 지금 창에 걸린 구역 뱅크. null이면 맵 뱅크 그대로다.
 *
 * **이 값이 없으면 맵 스크립트를 걸 때마다 글을 덮어쓴다** — 맵 뱅크를 아직
 * 안 받은 자리(시험·첫 프레임)에서 멀쩡한 글이 빈 배열로 갈린다
 */
let activeBank: number | null = null

/**
 * 그 구역이 읽는 글로 갈아 끼운다.
 *
 * `msg`가 null이면 맵 뱅크다 — 맵 스크립트가 그 경우다
 */
function switchBank(msg: number | null): void {
  if (msg === activeBank) return
  activeBank = msg
  if (msg === null) { fieldScripts.world?.useBank(null); return }
  const hit = fieldScripts.banks.get(msg)
  if (hit) { fieldScripts.world?.useBank(hit); return }
  bankPending = true
  loadDialogueBank(locale, msg)
    .then((bank) => {
      fieldScripts.banks.set(msg, bank)
      if (activeBank === msg) fieldScripts.world?.useBank(bank)
    })
    .catch(() => { /* 글이 비는 것으로 끝난다 */ })
    .finally(() => { bankPending = false })
}

/**
 * 세이브에서 복원한 변수·플래그를 붓는다.
 *
 * 새 `VarStore`로 갈아 끼우지 않고 **내용만 덮어쓴다** — 이미 만들어진 세계와
 * 실행 문맥이 같은 객체를 들고 있기 때문이다
 */
/**
 * 새 게임의 플래그·변수를 세운다 (`FieldSystem_InitNewGameState`).
 *
 * 원작은 `SCRIPT_ID(INIT_NEW_GAME, 0)`을 **끝까지 한 번에** 돌린다
 * (`ScriptContext_Run`을 while로 감는다). 그 스크립트가 하는 일은 아직 안 나온
 * NPC 130여 명을 숨기는 플래그를 세우는 것이다 — 안 돌리면 마박사도 라이벌도
 * 처음부터 길에 서 있다.
 *
 * **표를 손으로 옮기지 않는다.** 우리가 이미 그 바이트코드를 싣고 있다.
 *
 * @returns 돌렸으면 true. 스크립트를 아직 못 받았으면 false
 */
/**
 * 새 판을 열 때도 살아남아야 하는 플래그 (시험용).
 *
 * 확인 지점이 「전당등록 뒤」처럼 **이야기 단계**를 세워 두는데, 새 판의
 * 초기화가 `vars.reset()`으로 그것을 지운다. 지우면 안 되는 것만 여기 담는다
 */
const forcedFlags = new Set<number>()

/** 플래그와 같은 이유로 살아남아야 하는 변수 (시험용). VS시커 배터리가 그렇다 */
const forcedVars = new Map<number, number>()

/** 확인 지점이 세운 플래그를 새 판 초기화 뒤에도 남긴다 */
export function forceFlag(flag: number): void {
  forcedFlags.add(flag)
  fieldScripts.vars.setFlag(flag)
}

/** 확인 지점이 세운 변수도 같이 남긴다 */
export function forceVar(id: number, value: number): void {
  forcedVars.set(id, value)
  fieldScripts.vars.set(id, value)
}

export function initNewGame(): boolean {
  const { data, commands, vars } = fieldScripts
  if (data === null || commands === null) return false
  const file = data.meta.files.findIndex((f) => f.name === 'scripts_init_new_game')
  if (file < 0) return false

  vars.reset()
  const world = makeWorld(vars)
  const ctx = new ScriptContext(
    { vars, world, commands: commands.map }, fileBytes(data, file), file,
  )
  ctx.start(entryOffset(data, file, 0))
  // 대사도 이동도 없는 스크립트라 한 번에 끝난다. 상한은 되돌아 도는 것을 막는 자리다
  ctx.step(STEP_CAP)
  // ⚠️ **확인 지점이 미리 세워 둔 플래그를 여기서 되살린다.** 위의
  // `vars.reset()`이 그것까지 지우는데, 이 함수는 세이브를 만든 **뒤에** 도는
  // 프레임에서 불린다 — 그래서 전당등록 뒤의 자리로 뛰어들어도 그 플래그가
  // 없는 채로 떴다 (시원이 「아직」이라고 했다). 시험용이고 평소에는 비어 있다
  for (const flag of forcedFlags) vars.setFlag(flag)
  for (const [id, value] of forcedVars) vars.set(id, value)
  // ⚠️ **가방은 스크립트가 안 준다.** 새 판을 여는 코드가 직접 켠다
  // (`game_start.c`의 `StartNewSave`). 스크립트에도 `GiveBag`이 있기는 한데
  // 그 자리는 원본이 안 쓰는 `…_Unused2` 안이라 어디서도 안 불린다 — 이 줄이
  // 없으면 시작 메뉴에 가방이 영영 안 뜬다
  vars.setFlag(SYSTEM_FLAG.bagAcquired)
  fieldScripts.varsReady = true
  return true
}

export function loadVars(saved: Uint16Array, flags: Uint8Array): void {
  const target = fieldScripts.vars
  target.saved.set(saved.subarray(0, target.saved.length))
  target.flags.set(flags.subarray(0, target.flags.length))
  fieldScripts.varsReady = true
}

/** 스크립트가 돌고 있는가. 이동·조우 시스템이 이걸 보고 비켜선다 */
export function scriptBusy(): boolean {
  return fieldScripts.ctx !== null || native !== null
}

// ── 우리 글로 도는 대사 (SIWON.md) ──────────────────────────────────────────
//
// 롬 바이트코드가 아닌 말을 창에 올리는 유일한 길이다. 창을 살리고 인쇄기를
// 굴리는 것은 원작 대사와 **똑같은 부품**을 쓴다 — `showText`는 원작에도 있는
// 길이고(트레이너 대사) 쪽 넘김(`\r`)도 인쇄기가 알아서 한다.
//
// ⚠️ **발을 묶는 것을 잊으면 안 된다.** 스크립트가 도는 동안 원작이 `LockAll`로
// 세워 두는 것과 같은 일을 여기서도 해야 한다 — 안 하면 대사창을 띄운 채로
// 걸어 나갈 수 있다

/** 우리 글 끝에 붙는 메뉴 — 글이 다 찍히면 뜬다 (`askOurs`) */
type OurMenu =
  | { kind: 'yesno', cursor: number }
  | {
    kind: 'list'
    /** `alt`은 커서를 올린 줄의 설명 창이다 (`AddListMenuEntry`의 셋째 인자와 같은 자리) */
    entries: readonly { text: string, value: number, alt?: string | null }[]
    cursor: number
    canCancel: boolean
  }

/** 지금 도는 우리 대사. 끝나면 `after`가 한 번 돈다 — 메뉴가 붙었으면 고른 값을 받는다 */
let native: {
  after: ((choice: number) => void) | null
  menu?: OurMenu
  /** 메뉴를 띄웠는가. 띄운 뒤에는 세계의 메뉴가 닫히기를 기다린다 */
  opened?: boolean
  /** 메뉴 답이 잠깐 들어가는 변수의 원래 값 — 끝나면 되돌린다 */
  saved?: number
} | null = null

/**
 * 메뉴 답을 받는 변수. 세계의 메뉴는 답을 **변수에** 적는다 (`FieldWorld.choose`).
 * 스크립트 임시 변수 하나를 잠깐 빌리고 끝나면 원래 값을 되돌린다
 */
const OUR_MENU_VAR = 0x8008

/**
 * 우리 글 한 덩이를 창에 올리고, 다 읽고 버튼을 누르면 `after`를 부른다.
 *
 * 여러 쪽은 글 안의 `\r`이 나눈다 — 덩이를 쪼개 놓고 여기서 세지 않는다.
 * 그래야 넘기는 규칙이 원작 대사와 한 벌이다
 */
function showOurText(text: string, after: (() => void) | null, menu?: OurMenu): void {
  const { world } = fieldScripts
  if (world === null) { after?.(); return }
  native = menu === undefined ? { after } : { after, menu }
  world.showText(text)
}

/**
 * 우리 글 한 덩이 — 다 읽고 버튼을 누르면 풀린다 (배틀팩토리 장면 · `state/factoryScene`).
 * 세계가 없으면 곧바로 풀린다
 */
export function sayOurs(text: string): Promise<void> {
  return new Promise((resolve) => { showOurText(text, () => { resolve() }) })
}

/**
 * 떠 있는 우리 글을 누름 없이 거둔다 — 원작 `Text_RemovePrinter`처럼 연출이 스스로 글을 내릴 때다(창기둥 영상의 마지막 대사).
 * 기다리던 쪽은 풀린다. 메뉴가 붙은 글은 안 건드린다
 */
export function dropOurs(): void {
  const now = native
  if (now === null || now.menu !== undefined) return
  native = null
  fieldScripts.world?.closeBox(true)
  now.after?.(0)
}

/**
 * 글을 띄우고 다 찍히면 메뉴를 연다 — 원작의 `Message` 뒤 `ShowYesNoMenu`·`ShowListMenu`와 같은 차례다.
 * 예/아니오는 `MENU_YES`·`MENU_NO`(B는 아니오), 목록은 항목 값(B는 `MENU_CANCEL`)을 돌려준다
 */
export function askOurs(text: string, menu: OurMenu): Promise<number> {
  return new Promise((resolve) => {
    if (fieldScripts.world === null) { resolve(MENU_CANCEL); return }
    showOurText(text, null, menu)
    native!.after = (choice) => { resolve(choice) }
  })
}

/** 우리 대사 한 프레임. 스크립트 VM 자리에서 대신 돈다 */
function stepOurText(world: FieldWorld): void {
  worldState.input.move.set(0, 0)
  worldState.player.velocity.set(0, 0, 0)
  const now = native
  if (now?.opened === true) {
    chooseFromMenu(world)
    world.tick()
    if (world.menu !== null) return
    // ⚠️ **변수는 16비트다** — B로 물러나면 `MENU_CANCEL`(−2)이 0xFFFE로 읽힌다. 스크립트는 같은 폭으로 견주니 괜찮지만
    // 우리 쪽은 수로 받으므로 되돌려 준다. 안 그러면 꽃집·팩토리 목록이 B를 「65534번째 항목」으로 읽는다
    const raw = fieldScripts.vars.get(OUR_MENU_VAR)
    const choice = raw === (MENU_CANCEL & 0xffff) ? MENU_CANCEL : raw
    fieldScripts.vars.set(OUR_MENU_VAR, now.saved ?? 0)
    native = null
    world.closeBox(true)
    now.after?.(choice)
    return
  }
  // ⚠️ **쪽을 넘긴 누름으로 창까지 닫지 않는다.** 마지막 쪽은 `printed`가 곧바로 참이라(원작 `Message`와 같다),
  // 이번 프레임의 누름이 앞 쪽을 넘긴 것이면 그 쪽을 한 번은 보여 줘야 한다
  const shown = world.printed
  world.tick()
  if (!world.printed) return
  // 메뉴가 붙은 글은 **누름을 안 기다린다** — 다 찍히면 곧바로 메뉴가 뜬다
  if (now?.menu !== undefined) {
    now.saved = fieldScripts.vars.get(OUR_MENU_VAR)
    const menu = now.menu
    if (menu.kind === 'yesno') {
      world.openYesNo(OUR_MENU_VAR)
      world.menuCursor = menu.cursor
    } else {
      world.initMenu(OUR_MENU_VAR, menu.cursor, menu.canCancel, 'local')
      for (const entry of menu.entries) world.addMenuEntryText(entry.text, entry.value, entry.alt ?? null)
      // 우리 목록을 띄우는 두 자리(배틀팩토리 · 꽃집)가 원작에서는 쪽 넘김 없는 `ListMenu`다
      // (`ov104_02231F74.c` · `accessory_shop.c`의 `PAGER_MODE_NONE`)
      world.showMenu('list', 1, { widget: 'listMenu', pager: false })
    }
    now.opened = true
    return
  }
  if (!shown || !frameInput.pressed) return
  native = null
  world.closeBox(true)
  // ⚠️ **닫은 누름을 여기서 쓴다.** 같은 프레임의 `scriptStepSystem`이 `tryStartScripts`를 다시 돌며 아직 참인 `edges.a`를
  // 새 말 걸기로 읽었다 — 시원의 마지막 쪽을 A로 닫으면 대화가 곧바로 다시 열려 A로는 영영 못 빠져나왔다(2026-10-14 탐침 ·
  // 「locked」 두 쪽을 A로 열 번 넘겨도 `talk`이 1). 롬 스크립트는 그 프레임에 `ctx`가 남아 있어 안 걸린다
  edges.a = false
  edges.b = false
  now?.after?.(0)
}

/**
 * 막힌 시설의 문 앞 (`world/frontierGate`). 워프가 터지기 직전에 `warpSystem`이 묻는다 —
 * 막으면 우리 글 한 덩이를 띄우고 true
 */
function refuseDeferredWarp(to: number): boolean {
  const text = deferredFacilityNotice(to, locale)
  if (text === null || native !== null || fieldScripts.world === null) return false
  showOurText(text, null)
  return true
}

/**
 * 막아 둔 롬 스크립트 (`world/frontierGate`의 `deferredScriptNotice`) — 대습초원 전망대 망원경이다. `start()`가 맨 앞에서 묻는다.
 *
 * ⚠️ **스크립트가 서기 전에 끊는다.** 그 스크립트는 100원을 받고(`RemoveMoney`) 계산대 소리까지 낸 **뒤에야** 안 만든
 * `StartGreatMarshLookout`에 닿는다 — 명령 쪽에서 막으면 돈만 먹는 기계가 된다. 막은 판은 롬 스크립트가 한 줄도 안 돈다.
 * 소리는 그 스크립트의 첫 줄(`PlaySE SEQ_SE_CONFIRM`) 하나만 남긴다 — 말을 건 것에 대한 대답이다
 *
 * @returns 막았으면 true. 이미 우리 글이 떠 있어도 롬 스크립트는 안 건다
 */
function refuseDeferredScript(scriptID: number): boolean {
  const text = deferredScriptNotice(mapWorld.mapId, scriptID, locale)
  if (text === null) return false
  if (native === null) {
    fieldScripts.services.sound?.playEffect(SFX.MENU)
    showOurText(text, null)
  }
  return true
}

/** 시원이 이번에 할 일을 세우고 밟는다 */
function talkToSiwon(mapFile: number): void {
  const { world, vars, services } = fieldScripts
  if (world === null) return
  const siwon = services.siwon
  const party = services.party
  const bag = services.bag
  if (!siwon || !party || !bag) return

  const plan = planSiwonTalk({
    locale,
    given: siwon.given(),
    probe: {
      flag: (id) => vars.checkFlag(id),
      variable: (id) => vars.get(id),
      hasFatefulRegigigas: siwon.hasFatefulRegigigas,
    },
    canFitItem: (item) => bag.canFit(item, 1),
    hasPartyRoom: () => party.count() < PARTY_SLOTS,
    giveFateful: (species, level) => party.giveFateful(species, level),
    // 화강돌은 원작에서 그냥 잡는 마리라 표시를 안 붙인다 (`world/siwon`)
    giveMon: (species, level) => party.give(species, level, 0),
    // 알 서비스는 값을 안 돌려준다 — 파티가 늘었는지로 줬는지를 잰다
    giveEgg: (species) => {
      const before = party.count()
      services.giveEgg?.(species, EGG_GIVER_TRAVELING_MAN)
      return party.count() > before
    },
    setVar: (id, value) => { vars.set(id, value) },
    countGiven: () => { siwon.gave() },
  })

  showOurText(plan.text, () => {
    // 마리·알은 여기서 준다. 물건은 아래에서 공용 스크립트가 시작된 뒤에 부른다
    if (plan.giveItem === null) plan.commit?.()
    // 가방에 넣는 것과 「받았다」는 **원작 공용 스크립트**가 한다. 그래야 그
    // 한 줄이 롬의 글 그대로다 (SIWON.md §4)
    if (plan.giveItem !== null) {
      // ⚠️ **문맥을 세운 뒤에 적는다.** 0x8004·0x8005는 스크립트 **지역** 칸이고
      // `start()`가 첫머리에서 `resetLocals()`로 지역 칸을 통째로 비운다 — 먼저
      // 적어 두면 시작하는 그 순간 0이 된다. 실측: 시원에게 첫 선물을 받으면
      // 「**없음**을 손에 넣었다!」가 뜨고 가방에는 아무것도 안 들어갔다
      // 시작이 거절되면 배포 변수도 「주었다」 수도 올리지 않는다 — 다시 말을 걸면 같은 선물이 나온다
      if (start(COMMON_SCRIPT_GIVE_ITEM, mapFile)) {
        vars.set(VAR_GIVE_ITEM, plan.giveItem)
        vars.set(VAR_GIVE_COUNT, 1)
        plan.commit?.()
      }
    }
  })
}

/** 파티 자리 수. `PARTY_MAX`와 같은 수인데 엔진 안에서 다시 부르지 않는다 */
const PARTY_SLOTS = 6

/**
 * 전당등록 직전, 리그 복도에서의 기습 등장 (SIWON.md §6).
 *
 * ⚠️ **원작 스크립트보다 먼저 선다.** 복도의 `OnFrame`이 난천과 마박사를
 * 부르는데 그 한복판에는 못 끼우므로(롬 바이트코드다) 그 앞에 세운다
 *
 * @returns 이번 프레임을 우리가 가져갔으면 true
 */
function trySiwonCameo(): boolean {
  const siwon = fieldScripts.services.siwon
  if (!siwon || mapWorld.mapId !== SIWON_CAMEO_MAP || siwon.met()) return false
  siwon.meet()
  showOurText(siwonCameoText(locale), null)
  return true
}

let locale: DataLocale = 'ko'

/** 공용 뱅크 7의 「예」「아니오」 줄 번호 (미국 번호 82·83) */
export const YESNO_BANK = 7
export const YESNO_AT = [82, 83] as const

/**
 * 뱅크가 오기 전에도 en/ja 롬에서 한국어 선택지가 뜨지 않게 하는 내림.
 * 값은 뱅크 7의 82·83번 줄을 세 언어에서 직접 읽은 것과 같다
 */
export const YESNO_FALLBACK: Readonly<Record<DataLocale, readonly [string, string]>> = {
  ko: ['예', '아니오'], en: ['Yes', 'No'], ja: ['はい', 'いいえ'],
}

/** 이 언어의 예/아니오 두 줄을 월드에 건다. 롬 줄이 오면 그것으로 덮는다 */
function applyYesNo(which: DataLocale): void {
  const world = fieldScripts.world
  if (world) world.yesNoTexts = YESNO_FALLBACK[which]
  loadDialogueBank(which, YESNO_BANK)
    .then((bank) => {
      if (which !== locale || !fieldScripts.world) return
      const yes = bank[YESNO_AT[0]]
      const no = bank[YESNO_AT[1]]
      if (yes && no) fieldScripts.world.yesNoTexts = [yes, no]
    })
    .catch(() => { /* 내림 값이 남는다 */ })
}

/**
 * 바이트코드와 명령표를 받는다. 한 번만 하면 된다.
 *
 * 대사 뱅크는 여기서 안 받는다 — 맵마다 다르고 맵이 정해진 뒤에야 알 수 있다
 */
export async function initFieldScripts(which: DataLocale = 'ko'): Promise<void> {
  // 자료는 한 번만 받으면 되지만, 언어는 그 사이에 바뀌었을 수 있다
  if (fieldScripts.data !== null) { setFieldLocale(which); return }
  locale = which
  const [meta, bytes] = await Promise.all([loadScriptMeta(), loadScriptBytes()])
  fieldScripts.data = { meta, bytes }
  fieldScripts.commands = buildCommands(meta.commands)
  // 사람이 혼자 하는 짓도 같은 파일에서 온다. 안 붙이면 온 신오가 마네킹이고
  // `LockAll`이 멈출 것을 못 찾는다
  setAmbientTables(meta)
  fieldScripts.world = makeWorld(fieldScripts.vars)
  warpGateBridge.refuse = refuseDeferredWarp
  // 전역 메뉴가 항목 글을 여기서 읽는다. 맵과 무관하므로 한 번만 받는다
  loadDialogueBank(which, MENU_ENTRIES_BANK)
    .then((bank) => { if (fieldScripts.world) fieldScripts.world.menuEntryTexts = bank })
    .catch(() => { /* 전역 메뉴 글만 빈다 */ })
  applyYesNo(which)
}

/** `TEXT_BANK_MENU_ENTRIES` — 전역 메뉴가 쓰는 항목 글 280개 (미국 번호) */
const MENU_ENTRIES_BANK = 361

/**
 * 언어가 바뀌었다.
 *
 * `initFieldScripts`는 두 번째부터 곧바로 돌아오므로(자료는 한 번만 받으면
 * 된다) 그쪽으로는 언어를 못 바꾼다. **지금 서 있는 맵의 글**을 다시 받는 것이
 * 여기서 할 일이다 — 안 그러면 설정에서 바꾼 뒤에도 말을 걸 때까지 옛 언어가
 * 남아 있다가, 맵을 옮기는 순간 갑자기 바뀐다
 */
function setFieldLocale(which: DataLocale): void {
  if (which === locale) return
  locale = which
  applyYesNo(which)
  loadDialogueBank(which, MENU_ENTRIES_BANK)
    .then((bank) => { if (fieldScripts.world) fieldScripts.world.menuEntryTexts = bank })
    .catch(() => { /* 전역 메뉴 글만 옛 언어로 남는다 */ })
  // 받아 둔 구역 뱅크는 옛 언어다. 비워야 다음 간판부터 새 언어로 온다
  fieldScripts.banks.clear()
  const bank = fieldScripts.bank
  if (bank < 0) return
  loadDialogueBank(which, bank)
    .then((messages) => {
      if (fieldScripts.bank !== bank) return
      fieldScripts.world?.setMessages(messages)
    })
    .catch(() => { /* 맵 글만 옛 언어로 남는다 */ })
}

/**
 * 세계 하나. 버튼을 이 모듈이 읽는 프레임 입력에 묶는다 —
 * 그 배선이 어긋나면 대사창이 영영 안 넘어간다
 */
export function makeWorld(
  vars: VarStore, messages?: readonly string[], movements?: MovementTable,
): FieldWorld {
  const world = new FieldWorld({
    vars,
    messages,
    movements: movements ?? fieldScripts.data?.meta.movements,
    objects: (localID) => {
      if (localID === LOCALID_PLAYER) return playerMovable
      // ⚠️ **동행에게는 번호가 없다** (`GetLocalMapObjByIndex`). 원작이 이
      // 번호만은 **이동 유형으로** 찾는다 — 셰릴이든 라이벌이든 지금
      // 따라다니고 있는 사람 하나다. 번호로 찾으면 아무도 안 나온다
      if (localID === LOCALID_FOLLOWER) return npcByMovementType(MOVEMENT_FOLLOW_PLAYER)
      return npcActors.byLocalID.get(localID) ?? null
    },
    input: () => frameInput,
    // 이름은 세이브가 복원되면 바뀌므로 그때그때 물어본다. 여기서 값을
    // 붙잡아 두면 세이브보다 먼저 만들어진 세계가 영영 빈 이름을 쓴다
    names: {
      player: () => fieldScripts.names.player(),
      rival: () => fieldScripts.names.rival(),
      counterpart: () => fieldScripts.names.counterpart(),
    },
    services: fieldScripts.services,
  })
  world.player = playerMovable
  return world
}

/**
 * 걸어서 밟는 워프가 이 값을 보고 멈춘다 (`map/world`의 `warpSystem`).
 *
 * 컷신이 도는 동안 문으로 걸어 들어가면 **장면이 딴 맵에서 이어진다** —
 * 그 자리의 실측이 `warpSystem`에 적혀 있다
 */
scriptBridge.running = () => fieldScripts.ctx !== null || native !== null

/** `constants/scrcmd.h` — 이동 명령이 주인공을 가리키는 번호 */
const LOCALID_PLAYER = 0xff
/** 같은 표의 「지금 따라다니는 사람」. 배치표 번호가 아니다 */
const LOCALID_FOLLOWER = 0xf2
/** `MOVEMENT_TYPE_NONE`. 변장이 풀린 사람이 이걸로 갈린다 */
const MOVEMENT_NONE = 0

/**
 * 주인공을 이동 명령이 만질 수 있는 모양으로 감싼다.
 *
 * 좌표계가 다르다 — NPC는 타일 번호로 서 있고 주인공은 타일 **가운데**에 있다.
 * 그래서 0.5를 빼고 더한다. 방향도 다르다: 우리는 라디안이고 원작은 0 북 · 1 남 ·
 * 2 서 · 3 동이다
 */
const playerMovable: Movable = {
  get x() { return worldState.player.position.x - 0.5 },
  set x(v: number) { worldState.player.position.x = v + 0.5 },
  get z() { return worldState.player.position.z - 0.5 },
  set z(v: number) { worldState.player.position.z = v + 0.5 },
  // 높이는 칸 그대로다 — 깨어진 세계의 벽 걸음(`WALL_STEP_ACTIONS`)만 옮긴다
  get y() { return worldState.player.position.y },
  set y(v: number) { worldState.player.position.y = v },
  get dir() { return QUARTER_TO_DIR[quarterOf(worldState.player.facing)]! },
  set dir(v: number) { worldState.player.facing = DIR_TO_FACING[v] ?? 0 },
  // ⚠️ **그림이 이 값을 본다** (`EngineDriver`). 그냥 칸이던 동안은 `SET_INVISIBLE`이 적기만 하고 아무도 안 읽어서,
  // 배에 올라탄 주인공이 부두에 그대로 서서 떠나는 배를 봤다
  get visible() { return !worldState.player.hidden },
  set visible(v: boolean) { worldState.player.hidden = !v },
}

/** 사분면(0 +z · 1 +x · 2 −z · 3 −x) → 원작 방향 */
const QUARTER_TO_DIR = [DIR.south, DIR.east, DIR.north, DIR.west]
/** 원작 방향 → `facing` 라디안. `atan2(vx, vz)`라 0이 +z(남쪽)다 */
const DIR_TO_FACING = [Math.PI, 0, -Math.PI / 2, Math.PI / 2]

/**
 * 원작 방향 번호(북 0 · 남 1 · 서 2 · 동 3) → `facing` 라디안.
 *
 * ⚠️ **이 표 하나만 쓴다.** 워프 도착 쪽이 따로 들고 있던 표가 한 칸씩 밀려 있어서(북 → 서 · 동 → 남)
 * 스크립트 `Warp`가 적은 방향과 다르게 섰다 — 배틀팩토리에 `DIR_EAST`로 들어가면 남쪽을 봤다
 */
export function facingOfDir(dir: number): number {
  return DIR_TO_FACING[dir] ?? 0
}

/**
 * 맵에 들어섰다. NPC를 세우고 그 맵의 대사 뱅크를 받는다.
 *
 * NPC 세우기는 **동기**여야 한다 — 화면이 같은 프레임에 그 목록을 그린다.
 * 대사는 늦어도 되고, 실패해도 게임은 계속 돈다(글만 빈다)
 */
/** `FLAG_STRENGTH_ACTIVE` (`generated/vars_flags.txt`) — `commands.ts`의 `DoStrengthFunc`와 같은 번호 */
const FLAG_STRENGTH_ACTIVE = 2402

/**
 * @param arrival 워프로 들어섰으면 원작이 적은 도착 칸(`location`). 진입 스크립트가 도는 동안만
 *   `GetPlayerMapPos`가 이 칸을 본다 (`mapWorld.arrival`). 존만 넘은 것이면 없다 — 걸어서 선 칸이 곧 그 칸이다
 */
/** `MAP_TYPE_CAVE` (`data/map_headers.h`의 `enum MapType`) */
const MAP_TYPE_CAVE = 3

/**
 * 워프로 굴이 **아닌** 맵에 들어서면 플래시·안개제거 표식을 지운다
 * (`FieldSystem_InitFlagsWarp`, `field_map_change_flags.c` 80–85 — `!MapHeader_IsCave`).
 *
 * ⚠️ 날씨를 정하기(`field_map_change.c` 275) **전에** 지운다 — 그래서 안개 맵에 다시 들어서면 안개가 다시 낀다.
 * 굴은 표식이 남는다. 존만 넘는 이동(`FieldSystem_InitFlagsOnMapChange`)은 이 줄이 없다
 */
export function clearLightFlagsOnWarp(
  vars: { clearFlag(flag: number): void }, mapType: number,
): void {
  if (mapType === MAP_TYPE_CAVE) return
  vars.clearFlag(SYSTEM_FLAG.flashActive)
  vars.clearFlag(SYSTEM_FLAG.defogActive)
}

function clearCyclingRoadOnWarp(vars: { clearFlag(flag: number): void }): void {
  vars.clearFlag(SYSTEM_FLAG.onCyclingRoad)
  setOnCyclingRoad(false)
}

/**
 * 맵에 들어선다.
 *
 * `resumed`는 **워프가 아니라 이미 선 맵을 다시 세우는 것**이다 — 이어하기에서 스크립트 자료가 격자보다 늦게 왔을 때
 * (`scene/MapStreamer`의 값 붓기). 덮개를 안 걷고 맵 지역 값을 안 비운다. 그때는 복원 잠금(`worldState.restoring`)이 이미 풀려
 * 있어서, 이 표시가 없으면 방금 부은 리포트의 지역 값이 지워지고 검은 덮개도 걷혔다
 */
export function enterMap(
  mapId: number, arrival?: { x: number; z: number }, { resumed = false }: { resumed?: boolean } = {},
): void {
  // 맵을 옮기면 창에 걸린 구역 뱅크는 뜻이 없다. 맵 뱅크가 다시 기준이다
  endCommon()
  bankPending = false
  // ⚠️ **도는 스크립트가 있으면 그 뱅크는 그대로 둔다.** `Warp`는 스크립트
  // 한복판에서 걸리고(천계의피리가 그렇다) 워프 뒤에도 같은 스크립트가 제
  // 뱅크로 말을 이어간다 — 여기서 걷으면 「빛의 계단이 나타났다!」가 맵 뱅크의
  // 엉뚱한 문장으로 갈린다.
  //
  // ⚠️ **장부만 비우면 안 된다.** 창에 얹힌 뱅크는 그대로인데 `activeBank`만
  // 비면 다음 `switchBank(null)`이 "이미 맵 뱅크다"라고 보고 그냥 지나간다.
  // 실측: 피리로 시작의 방에 올라가면 아르세우스의 「구콰-쾅!!」 자리에
  // **포켓몬센터 접수원의 인사**가 떴다 (뱅크 213의 0번). 걷는 자리는
  // `finish()`다 — 스크립트가 끝날 때 제 뱅크를 내려놓는다
  if (fieldScripts.ctx === null) switchBank(null)
  // ⚠️ **순서가 뜻을 가진다.** 앞 맵의 배치표 수정을 버리고 → 이 맵의
  // `OnTransition`을 돌려 배치표를 고치고 → 그 결과로 사람을 세운다. 원작도
  // 이 순서다 (`field_map_change.c`가 맵을 올리기 전에 `ON_TRANSITION`을 돈다)
  clearNpcPlacement()
  clearWarpOverrides()
  // 맵 지역 표식·변수는 맵(존)을 옮길 때마다 비운다 — `OnTransition`보다 먼저다 (REPAIR §126 ·
  // `FieldMapChange_UpdateGameData`의 첫 줄들 · 존 갈이도 같은 함수를 지난다 `fieldmap.c:417`)
  // ⚠️ **이어하기는 안 비운다** (REPAIR §168). 원작의 이어하기(`FieldTask_LoadSavedGameMap`)는 `UpdateGameData`를 안 지나고
  // 세이브의 값을 그대로 쓴다 — 비우면 사천왕 방의 「들어서며 두 칸 걷기」(`VAR_MAP_LOCAL_0x01`)가 다시 돈다
  if (!worldState.restoring && !resumed) fieldScripts.vars.clearMapLocals()
  // 워프(도착 칸이 있는 것)만이다. 이어하기가 저장한 자리를 세우는 것은 워프가 아니다
  if (arrival && !worldState.restoring) {
    clearLightFlagsOnWarp(fieldScripts.vars, mapById(mapId)?.mapType ?? 0)
    // 자전거로드 표식도 워프마다 지운다 (`FieldSystem_InitFlagsWarp` → `SystemFlag_CheckOnCyclingRoad`가 `ClearFlag`,
    // `field_map_change_flags.c:66` · `system_flags.c:432`). 206번도로로 돌아 들어오면 `OnResume`의 게이트 갈래가 다시 세운다.
    // 몸의 「자전거로드 위」 비트도 같이 푼다 — 롬 스크립트에 `ForceBicycling FALSE`가 0건이라 끄는 길이 이것뿐이다
    clearCyclingRoadOnWarp(fieldScripts.vars)
  }
  // 스크립트 · 자전거가 가로챈 곡을 놓는다 (`FieldBGM_ClearOverride` — 같은 함수의 **첫 줄**이다). 안 놓으면 그 방에서
  // 튼 곡이 신오 전역을 따라온다. ⚠️ **스크립트보다 먼저다** — 206번도로의 `OnResume`이 여기서 자전거로드 곡을
  // 거는데(`SetCyclingBGM`), 뒤에서 비우면 걸자마자 지워진다
  fieldBgm.override = null
  mapWorld.arrival = arrival ?? null
  runFixedInit(mapId, INIT_SCRIPT.onTransition)
  spawnNpcs(mapId, fieldScripts.vars)
  // 맵이 다 올라온 뒤 도는 것. 워프 자리를 옮기는 자리가 여기다
  runFixedInit(mapId, INIT_SCRIPT.onLoad)
  // 그리고 **다 그린 뒤** 도는 것 (`INIT_SCRIPT_ON_RESUME` — `fieldmap.c` 224줄, `ON_LOAD`(205줄) 다음).
  // 서른여섯 맵이 쓴다 — 자전거로드에서 다시 자전거에 묶고(206번도로), 교신 대기실에서 주인공을 숨기고
  // (센터 2F 공용 9000), 오박사의 방향을 돌린다(224번도로)
  runFixedInit(mapId, INIT_SCRIPT.onResume)
  mapWorld.arrival = null
  // ⚠️ 덮개도 걷는다. 아웃만 걸고 워프하는 스크립트가 있어서, 안 걷으면 도착한
  // 맵이 검은 화면 그대로 남는다
  if (!resumed) resetFade()
  // 괴력은 맵마다 다시 쓴다 — 원작도 맵을 옮기면 풀린다
  worldState.player.strength = false
  // ⚠️ **표식도 같이 푼다** (REPAIR §125 · `FieldSystem_InitFlagsOnMapChange`·`_InitFlagsWarp`의
  // `SystemFlag_HandleStrengthActive(…, HANDLE_FLAG_CLEAR)` — 깨어진 세계 층 갈이도 같다). 원작은 이 표식 하나가 괴력
  // 상태다. 우리 몸 쪽만 풀면 한 번 괴력을 쓴 뒤로 표식이 세이브에 남아, 다음 바위에서 스크립트가 「이미 괴력을
  // 쓰고 있다」(`FieldMoves_StrenghtAlreadyActive`)로 빠지고 몸은 안 켜져 **어느 바위도 못 밀었다**(탐침 p6·p21 — 천관산 2F ·
  // 깨어진 세계 B5F)
  fieldScripts.vars.clearFlag(FLAG_STRENGTH_ACTIVE)
  // 얼음에서 미끄러지던 중에 워프하면 도착한 맵에서도 그 방향으로 밀린다
  // (`actor/ice`). 선단신전은 층마다 얼음이라 실제로 걸리는 자리다
  clearIceSlide()
  // ⚠️ **도는 판도 같이 푼다** (`actor/slidePanel`). 안 풀면 골풀무제철소를
  // 나간 뒤에도 「미끄러지는 중」이 서 있어서, 다음 맵에서 첫 프레임에
  // 「칸이 끝났다」로 읽고 **속도를 0으로 덮어 사람이 안 움직인다**
  clearPanelSlide()
  resetTriggerTile()
  // 맵에 들어선 그 칸에서 곧바로 눈이 마주치면 안 된다 — 문에서 나오자마자
  // 배틀이 시작되면 어디서 걸린 것인지 화면에서 안 보인다
  resetSightTile()
  frameHeld = 0
  const header = mapById(mapId)
  if (!header || header.msg === fieldScripts.bank) return
  fieldScripts.bank = header.msg
  // ⚠️ **글이 오기 전에는 맵이 스스로 거는 스크립트를 안 돌린다.** 매 프레임
  // 표는 들어선 **첫 프레임**에 걸리는데(§2.10) 뱅크는 fetch로 오므로, 안 막으면
  // 처음 가는 맵마다 첫 대사가 빈 창으로 지나간다. 좌표 트리거는 몇 프레임 뒤에
  // 밟히므로 이 문제가 거의 안 나던 자리다
  mapBankPending = true
  loadDialogueBank(locale, header.msg)
    .then((bank) => {
      // 받는 사이에 맵이 또 바뀌었으면 늦게 온 것을 버린다
      if (fieldScripts.bank !== header.msg) return
      fieldScripts.world?.setMessages(bank)
    })
    .catch(() => { /* 글이 비는 것으로 끝난다 */ })
    .finally(() => {
      if (fieldScripts.bank === header.msg) mapBankPending = false
    })
}

/** 이 맵의 대사 뱅크가 아직 오는 중인가 */
let mapBankPending = false

// ── 맵 초기화 스크립트 ───────────────────────────────────────────────────────

/** 파일 번호 → 읽어 둔 표. 바이트는 안 바뀌므로 한 번만 읽는다 */
const initCache = new Map<number, InitScripts>()

/** 이 맵의 초기화 표. 맵 헤더의 `initScripts`가 가리키는 파일이다 */
export function initScriptsOf(mapId: number): InitScripts | null {
  const { data } = fieldScripts
  const header = mapById(mapId)
  if (data === null || !header) return null
  const file = header.initScripts
  const hit = initCache.get(file)
  if (hit) return hit
  const info = data.meta.files[file]
  if (!info) return null
  const parsed = parseInitScripts(fileBytes(data, file))
  initCache.set(file, parsed)
  return parsed
}

/**
 * 한 번에 끝나는 초기화 스크립트를 돌린다 (`FieldSystem_RunScript`).
 *
 * 원작도 **한 프레임 안에 끝까지** 돌린다 — 대사도 이동도 없는 스크립트라야
 * 한다는 뜻이다. 그렇지 않은 것이 들어오면 상한에 걸려 예외가 나는데, 그때도
 * 맵에는 들어가야 하므로 여기서 삼키고 오류만 남긴다
 */
function runFixedInit(mapId: number, type: number): void {
  const { data, commands, world, vars } = fieldScripts
  if (data === null || commands === null || world === null) return
  const scriptID = initScriptsOf(mapId)?.fixed.get(type)
  if (scriptID === undefined) return
  const header = mapById(mapId)
  if (!header) return
  const target = resolveScript(data.meta, scriptID, header.scripts)
  if (!target) return
  const info = data.meta.files[target.file]
  if (!info || target.entry >= info.entries) return

  // ⚠️ **도는 스크립트가 있으면 지역 칸(0x8000~)을 안 비운다.** 원작의 지역 칸은
  // 스크립트 관리자 하나에 붙어 있고(`FieldSystem_GetVarPointer` →
  // `FieldSystem_GetScriptMemberPtr`) 초기화 스크립트도 그 칸을 같이 쓴다
  // (`FieldSystem_RunScript`는 관리자를 새로 안 만든다). 배틀에서 돌아와
  // `OnLoad`가 도는 자리가 바로 그렇다 — 트레이너 스크립트가 배틀 전에 적어 둔
  // `VAR_0x8004`(트레이너 번호)를 여기서 지우면 `SetTrainerFlag`가 0번을 세운다
  const keepLocals = fieldScripts.ctx !== null
  if (!keepLocals) vars.resetLocals()
  const ctx = new ScriptContext(
    { vars, world, commands: commands.map, common: commonScripts },
    fileBytes(data, target.file), target.file,
  )
  ctx.start(entryOffset(data, target.file, target.entry))
  scriptSpy.start?.({ script: scriptID, file: target.file, entry: target.entry, local: 0, kind: 'init' })
  try {
    ctx.step(STEP_CAP)
  } catch (e) {
    noteScriptError(e, `초기 스크립트 파일 ${String(target.file)}#${String(target.entry)}`)
  }
  scriptSpy.end?.('init')
  if (!keepLocals) vars.resetLocals()
}

/**
 * 배틀에서 필드로 돌아왔다 — **맵을 다시 올린다** (`FieldTransition_StartMap`).
 *
 * 원작은 배틀에 들어가며 필드를 통째로 내리고(`FieldTransition_FinishMap`),
 * 돌아올 때 다시 세운다. 다시 세우는 `FieldMap_Init`이 `INIT_SCRIPT_ON_LOAD`를
 * 돌린다 (`overlay005/fieldmap.c` 205줄). **`OnTransition`은 안 돈다** — 그것은
 * 맵을 옮길 때만이다 (`field_map_change.c` 299줄).
 *
 * 이 한 번에 기대는 스크립트가 열두 곳이다. 전설 스크립트가 전부 같은 꼴이다:
 *
 *   SetFlag FLAG_MAP_LOCAL_REMOVE_OBJECT
 *   StartLegendaryBattle …          ← 여기서 필드가 내려갔다 올라오며 OnLoad가 돈다
 *   ClearFlag FLAG_MAP_LOCAL_REMOVE_OBJECT
 *
 *   …_OnLoad:  GoToIfSet FLAG_MAP_LOCAL_REMOVE_OBJECT, …_Remove   → 그 포켓몬을 지운다
 *
 * 깨어진 세계의 기라티나 방은 **진행도 14도 여기서만** 세운다
 * (`scripts_distortion_world_giratina_room.s` 19–27). 이게 없으면 기라티나가 그 자리에
 * 남고, 진행도 14에 서는 차원문(#131)이 영영 안 나와 **세계를 못 나간다**.
 * 물 빠진 진실호수의 찌르꼬, 연고 체육관의 말뚝도 이 길로 치운다.
 *
 * ⚠️ **진 판에는 안 돈다.** 스크립트가 연 배틀에서 지면 원작은 필드를 다시
 * 안 세우고 스크립트로 돌아간다(`FieldTask_Encounter`의
 * `CheckPlayerWonEncounter == FALSE` 갈래) — 스크립트가 `BlackOutFromBattle`을
 * 건다. 풀숲 야생에서 지면 곧바로 전멸 태스크로 넘어간다. 그래서 가르는 것은
 * 부르는 쪽(`scene/fieldServices`)이 `CheckPlayerWonBattle`로 한다.
 *
 * `ON_RESUME`도 같은 자리에서 `ON_LOAD` 다음에 돈다(`fieldmap.c` 224줄) — 자전거로드에서 배틀을 치르고
 * 돌아오면 206번도로의 `OnResume`이 다시 자전거에 묶는다
 */
export function reloadFieldMap(): void {
  const mapId = mapWorld.mapId
  if (mapId < 0) return
  runFixedInit(mapId, INIT_SCRIPT.onLoad)
  runFixedInit(mapId, INIT_SCRIPT.onResume)
}

/**
 * 매 프레임 표를 본다 (`INIT_SCRIPT_ON_FRAME_TABLE`).
 *
 * ⚠️ **좌표 트리거가 아니다.** 조건은 변수 하나뿐이고 어디에 서 있든 걸린다 —
 * 방에서 일어나 라이벌이 뛰어드는 장면, 예진호수에서 마박사가 돌아보는 장면이
 * 전부 이 길로 온다. 걸린 스크립트가 **스스로 그 변수를 바꾸므로** 한 번만 돈다.
 *
 * 원작도 이것을 다른 무엇보다 먼저 본다 (`FieldInput_Process`의 첫 줄)
 */
function tryFrameTable(): void {
  const header = mapById(mapWorld.mapId)
  const init = initScriptsOf(mapWorld.mapId)
  if (!header || init === null || init.frame.length === 0) return
  const script = frameTableScript(init, (id) => fieldScripts.vars.get(id))
  if (script !== null) start(script, header.scripts)
}

// ── 한 프레임 ────────────────────────────────────────────────────────────────

/**
 * 이번 프레임의 버튼. 한 프레임 안에서는 누가 물어도 같은 값이어야 한다 —
 * 인쇄기와 대기 명령이 같은 프레임에 따로 물어보기 때문이다
 */
let frameInput: PrinterInput = { pressed: false, held: false }
/** 스크립트가 설 때 이미 누르고 있던 A · B — 손을 뗄 때까지 `fresh`가 아니다 */
let staleHold = false

/** 눌린 순간만 잡는다(`JOY_NEW`). 누르고 있는 동안 계속 참이면 메뉴가 한 번에 지나간다 */
const edges = { a: false, b: false, up: false, down: false, left: false, right: false }
const last = { a: false, b: false, up: false, down: false, left: false, right: false }

/**
 * 누르고 있으면 되풀이되는 방향 (`JOY_REPEAT`) — **목록 메뉴 커서만** 읽는다(`ListMenu_ProcessInput`).
 * 대사 넘김과 `Menu`는 `edges`다 — 거기에 되풀이가 섞이면 쪽이 저절로 넘어간다
 */
const repeats = { up: false, down: false, left: false, right: false }

/**
 * 되풀이 박자 (`system.c`의 `gSystem.autorepeatDelay` 8 · `autorepeatRate` 4 — 필드는 `SetAutorepeat`로 안 바꾼다).
 * 처음 누른 프레임에 한 번, 같은 키를 그대로 누르고 있으면 8프레임 뒤부터 4프레임마다 한 번이다
 */
const AUTOREPEAT_DELAY = 8
const AUTOREPEAT_RATE = 4

/** 지난 프레임에 누르고 있던 키 묶음과 남은 박자 — 원작처럼 **키 묶음 하나**로 잰다(하나라도 바뀌면 처음부터) */
const pad = { held: 0, timer: AUTOREPEAT_DELAY }

/** 방향키가 이만큼 기울면 눌린 것으로 본다 */
const STICK = 0.5

const KEYS = ['a', 'b', 'up', 'down', 'left', 'right'] as const

function readInput(): void {
  const input = worldState.input
  const now = {
    a: input.interact,
    b: input.cancel,
    up: input.move.y < -STICK,
    down: input.move.y > STICK,
    left: input.move.x < -STICK,
    right: input.move.x > STICK,
  }
  let held = 0
  KEYS.forEach((key, i) => {
    edges[key] = now[key] && !last[key]
    last[key] = now[key]
    if (now[key]) held |= 1 << i
  })
  // `ReadKeypadAndTouchpad` — 새로 눌린 키, 또는 묶음이 그대로일 때 박자가 다 되면 누르고 있는 키 전부
  let repeatable = held & ~pad.held
  if (held !== 0 && held === pad.held) {
    if (--pad.timer === 0) {
      repeatable = held
      pad.timer = AUTOREPEAT_RATE
    }
  } else {
    pad.timer = AUTOREPEAT_DELAY
  }
  pad.held = held
  for (const key of ['up', 'down', 'left', 'right'] as const) {
    repeats[key] = (repeatable & (1 << KEYS.indexOf(key))) !== 0
  }
  // A와 B 둘 다 대사창을 넘긴다 (`ScriptContext_CheckABPress`)
  const ab = now.a || now.b
  if (!ab) staleHold = false
  frameInput = { pressed: edges.a || edges.b, held: ab, fresh: ab && !staleHold }
}

/** 필드 태스크가 필드를 쥐고 있는가 (`FieldServices.taskUp` — 전멸 과제) */
const taskHeld = (): boolean => fieldScripts.services.taskUp?.() === true

/**
 * 맵이 스스로 거는 장면(`OnFrame` 표)이 **걸려야 하는데 아직 안 걸렸는가.**
 *
 * 원작은 들어선 첫 프레임에 그 장면이 입력보다 먼저 걸린다(`FieldInput_Process`의 첫 줄) — 장면보다 주인공이 먼저 걷는 일이 없다.
 * 우리는 여러 까닭으로 그 장면을 몇 프레임 미룬다: 맵 글이 fetch로 오는 중(`start`의 `mapBankPending`), 배틀 화면이 아직 안 내려감 등.
 * 그 틈에 발이 풀려 있으면 주인공이 먼저 걸어가고, 장면의 걸음이 엉뚱한 자리에서 시작한다.
 *
 * 실측(최종 연쇄 8936cf39 · 135f093b 칸 1 · 2026-10-27, 기계가 몹시 붐빈 판 둘): 모래시티 연구소를 나온 뒤 `OnFrame_ExitLab`이
 * 15칸 · 7칸 늦게 걸려, 그 장면의 「동쪽 9칸 · 10칸」이 주인공을 마을 끝 너머 막힌 칸 (202, 844) · (194, 845)에 세웠다. 0.1초 추적을 건
 * 판 셋(같은 부하 포함)은 전이가 끝나는 프레임에 바로 걸려 재현되지 않았다 — 미룬 까닭을 하나로 못 박지 못해, **까닭을 가리지 않고**
 * 걸릴 장면이 남아 있는 동안 발을 묶는다.
 *
 * ⚠️ **끝없이 묶지 않는다.** 장면이 어떤 까닭으로 영영 안 걸리면 주인공이 갇힌다 — 맵에 들어선 뒤 `FRAME_HOLD_STEPS`만큼만 묶고 경고를 남긴다
 */
function frameSceneWanted(): boolean {
  if (mapWorld.pending !== null || !fieldScripts.varsReady) return false
  if (fieldScripts.ctx !== null || native !== null) return false
  // 배틀 화면 · 필드 태스크가 쥔 동안은 원작도 장면을 안 건다 — 그 시간은 기다림으로 안 센다. 확인 지점이 방에 서자마자 배틀을 여는
  // 판(gym3 · elite · champion)에서 사천왕 방의 문 닫는 장면이 배틀 내내 「안 걸렸다」로 세어져 10초 한도를 다 쓰고 경고를 냈다
  if (fieldScripts.services.battleUp?.() === true || taskHeld()) return false
  const init = initScriptsOf(mapWorld.mapId)
  if (init === null || init.frame.length === 0) return false
  return frameTableScript(init, (id) => fieldScripts.vars.get(id)) !== null
}

/** 걸릴 장면을 기다리며 발을 묶는 한도 — 고정 스텝(60Hz) 600번 = 10초 */
const FRAME_HOLD_STEPS = 600
/** 이 맵에 들어선 뒤 장면을 기다리며 묶은 스텝 수 (`enterMap`이 0으로) */
let frameHeld = 0

/** 이번 스텝에 발을 묶어야 하나 — 묶으면 한도를 하나 쓴다 */
function holdForFrameScene(): boolean {
  if (!frameSceneWanted()) return false
  if (frameHeld >= FRAME_HOLD_STEPS) {
    if (frameHeld === FRAME_HOLD_STEPS) {
      frameHeld++
      console.warn(`맵 ${String(mapWorld.mapId)}의 OnFrame 장면이 10초 동안 안 걸려 발을 풀었다`)
    }
    return false
  }
  frameHeld++
  return true
}

export const scriptSystem = {
  fixedUpdate(): void {
    readInput()

    const { ctx, world } = fieldScripts
    // 스크립트가 도는 중인지를 문서에 적어 둔다 — 읽기 전용이고 `data-boot`과
    // 같은 자리다 (`sceneMark.ts`). 이게 없으면 **발이 묶인 것과 벽에 막힌
    // 것이 밖에서 똑같이 보인다** — 둘 다 대사도 없고 걸음도 없다
    // ⚠️ 필드 태스크(전멸)가 쥔 동안도 「묶였다」로 적는다 — 옛 스크립트가 끝나고 검은 줄이 뜨기까지의
    // 틈에 표식이 비면, 밖에서는 「다 끝났다」로 읽고 손을 놓는다
    markScript(ctx !== null || native !== null || taskHeld() || frameSceneWanted())
    // 우리 글이 도는 중이면 그것이 먼저다. 원작 스크립트와 **같이 돌지 않는다**
    if (native !== null && world !== null) { stepOurText(world); return }
    if (ctx !== null && world !== null) {
      // 스크립트가 도는 동안은 발이 묶인다. 입력 시스템 다음에 돌아야
      // 이 지우기가 이동 시스템보다 먼저다
      worldState.input.move.set(0, 0)
      worldState.player.velocity.set(0, 0, 0)
      if (world.menu !== null) chooseFromMenu(world)
      step(ctx, world)
      return
    }
    /**
     * ⚠️ **스크립트가 없는 프레임에도 페이드는 굴러야 한다.**
     *
     * 진하기를 굴리는 것은 `world.tick()`인데 그것은 위 두 갈래에서만 돈다 —
     * 즉 **스크립트가 도는 동안만** 페이드가 흘렀다. 스크립트 밖에서 거는
     * 페이드가 생기면서(문·계단 워프의 덮개, `scene/MapStreamer`) 그 자리가
     * 드러났다: 덮개가 0에 멈춘 채로 아웃이 영영 안 끝난다.
     *
     * 두 번 세지 않는다 — 위 갈래는 `return`으로 빠지고, `tryStartScripts`가
     * 이 프레임에 스크립트를 걸어도 그쪽의 첫 `step`은 다음 프레임이다
     */
    tickFade()
    // 필드 태스크가 쥔 동안은 발도 묶인다 — 검은 화면 밑에서 걸어 나가지 않는다 (`HandleFieldInput`)
    // 필드 태스크가 쥔 동안은 묶는다. 맵이 스스로 거는 장면이 아직 안 걸렸어도 묶는다 (`holdForFrameScene`) —
    // ⚠️ **장면을 걸어 본 뒤에** 본다. 이번 스텝에 걸렸으면 아래 이동 시스템이 이 스텝에 한 걸음 내딛지 않게 같이 지운다
    const held = taskHeld()
    tryStartScripts()
    // ⚠️ **맵을 갈아 끼우는 중(`mapWorld.pending`)에도 묶는다.** 원작은 맵 교체가 필드 태스크라 그동안 필드 입력을 안 받는다. 우리는 워프 뒤
    // 새 맵의 파이프라인을 굽고 밝힐 때까지 전이를 쥐는데(`scene/MapStreamer`), 그동안 발이 풀려 있었다 — 굽기가 1~2초면 안 드러나다가 기계가 몹시
    // 붐빈 판(최종 연쇄 ad38c15f 칸 1)에서 전이가 60초를 쥐는 동안 주인공이 떡잎마을을 걸어 라이벌 집 문에 닿았고, 전이 중이라 문이 안 열려
    // 라이벌을 못 만났다. 같은 틈에 `OnFrame` 장면도 미뤄진다(`tryStartScripts`의 `warp`) — 모래시티 연구소를 나온 뒤 7 · 15칸을 먼저 걸은 판이 그것이다
    if (held || mapWorld.pending !== null || fieldScripts.ctx !== null || holdForFrameScene()) {
      worldState.input.move.set(0, 0)
      worldState.player.velocity.set(0, 0, 0)
    }
  },
}

/**
 * 밟은 자리를 **한 번 더** 본다 — 이동 시스템 뒤 · 워프 앞이다.
 *
 * ⚠️ **차례가 규칙의 일부다.** 원작은 걸음이 끝난 자리에서 `Field_ProcessStep`이
 * 먼저 돌고 맵 이동 판정(`Field_CheckMapTransition`)은 그 뒤다. 우리 루프는
 * `Script → NPC → Movement → Warp`라, 밟은 자리를 `scriptSystem`에서만 보면
 * **워프가 좌표 트리거보다 한 프레임 빠르다** — 주인공이 그 칸에 발을 들이는
 * 것은 `Movement`인데 워프는 그 뒤에서, 스크립트는 그 앞에서 보기 때문이다.
 *
 * 실측(용식이 집 문 앞): 145번째 프레임에 문 워프가 잡히고 146번째에 411번
 * 맵의 좌표 트리거가 걸렸다. 맵은 이미 412로 갈린 뒤라 411에서 시작한 장면이
 * 집 안에서 이어졌고, 그 장면의 「주인공은 남쪽으로 한 걸음」(`ApplyMovement`
 * 255번 = 주인공)이 집 안의 **벽 속**에 주인공을 세웠다. 벽 속에 서면 충돌이
 * 통째로 꺼져서(`actor/player`의 `stuck`) 검은 공간을 걸어 다니게 된다.
 *
 * 여기서 트리거가 먼저 걸리면 워프가 스스로 멈춘다 (`map/world`의 `scriptBridge`).
 * `scriptSystem`에서도 그대로 보는 것은 **말 걸기·눈 마주침이 걸음보다 먼저**
 * 걸려야 하기 때문이다 — 그쪽은 이동 앞에서 봐야 한 프레임 안 늦는다
 */
export const scriptStepSystem = {
  fixedUpdate(): void {
    if (fieldScripts.ctx !== null || native !== null) return
    tryStartScripts()
    markScript(fieldScripts.ctx !== null || native !== null || taskHeld())
  },
}

/** 지금 자리에서 걸릴 스크립트를 찾는다. 이미 도는 것이 있으면 아무것도 안 건다 */
function tryStartScripts(): void {
  // ⚠️ **배틀 위에서는 새 스크립트를 시작하지 않는다.** 원작은 배틀에 들어가며
  // 필드를 내리는데 우리 루프는 계속 돌아서, 눈 마주침도 `OnFrame`도 살아 있다 —
  // 그러면 관장의 인사 대사창이 배틀 화면 **위에** 떠서 키를 먹는다
  // (`FieldServices.battleUp`이 실측을 적어 뒀다). 도는 중인 스크립트는 안 막는다:
  // 배틀을 연 것이 그 스크립트고, 끝나기를 기다리는 것도 그것이다
  if (fieldScripts.services.battleUp?.() === true) { triggerWatch.skipped.battle++; return }
  // ⚠️ **필드 태스크가 쥐고 있으면 아무것도 안 건다** (`FieldServices.taskUp`). 전멸 과제가 그렇다 —
  // 원작은 그동안 필드 입력을 안 받아서, 깨어난 자리의 스크립트가 도착한 맵의 `OnFrame`보다 먼저다
  if (taskHeld()) { triggerWatch.skipped.task++; return }
  // ⚠️ **맵을 갈아 끼우는 중에는 아무것도 안 건다** (`mapWorld.pending`). 원작은 맵 교체가 필드 태스크라
  // 그동안 `FieldInput_Process`가 안 돈다. 우리는 교체가 몇 프레임 늦게 소비되므로, 그 틈에 **떠나는 맵의**
  // `OnFrame` 표를 보면 방금 세운 변수로 엉뚱한 장면이 걸린다 — 실측(e2e ㉖ 10-06 · 10-07): 모래시티가
  // `VAR_SANDGEM_TOWN_STATE=1`을 세우고 연구소로 `Warp`한 틈에 `OnFrame_ExitLab`이 걸려, 그 걸음(동쪽 19칸)이
  // 연구소 안에서 돌아 주인공이 벽 밖 (26,7)에 섰다
  if (mapWorld.pending !== null) { triggerWatch.skipped.warp++; return }
  // ⚠️ **세이브 값이 붓기 전에는 아무것도 안 건다** (`varsReady`). 그전에는
  // 모든 변수가 0이라 표와 트리거가 전부 「아직 안 봤다」로 읽힌다
  if (!fieldScripts.varsReady) { triggerWatch.skipped.vars++; return }
  // ⚠️ **우리 사람이 원작 연출보다 먼저다** (SIWON.md §6). 복도의 `OnFrame`이
  // 시작하면 그 안에는 못 끼어든다
  if (trySiwonCameo()) { triggerWatch.skipped.cameo++; return }
  // 맵이 스스로 거는 것이 제일 먼저다 (`FieldInput_Process`)
  tryFrameTable()
  // ⚠️ **운하시티 체육관의 판이 좌표 트리거보다 먼저다** (`Field_ProcessStep`의
  // 첫 줄). 그 방은 단추도 트리거도 없고 **밟는 것**으로 판이 움직인다 —
  // 태웠으면 그 걸음은 여기서 끝이다
  if (fieldScripts.ctx === null) tryStepFeature()
  // 그 다음이 밟아서 걸리는 것. 원작도 이동이 끝난 자리에서 좌표를 본다
  if (fieldScripts.ctx === null) tryTrigger(); else triggerWatch.skipped.script++
  // 그 다음이 눈이 마주치는 것이다. 내가 A를 누르기 전에 저쪽이 먼저 온다
  if (fieldScripts.ctx === null) trySight()
  // ⚠️ **깊은 진흙에 붙들린 동안은 말을 못 건다** — 그 사이가 필드 태스크라(`FieldTask_StuckInDeepMud`)
  // 원작 `HandleFieldInput`이 A를 안 받는다. 앞에 사람이 서 있어도 버둥거리기만 한다
  if (fieldScripts.ctx === null && edges.a && !deepMud.stuck) tryTalk()
}

/**
 * 메뉴 커서.
 *
 * 예/아니오는 B가 곧바로 "아니오"다 — 원작도 B로 물러난다. 목록 메뉴의 B는
 * 취소(−2)고, 그마저 막힌 메뉴가 있어서 세계가 걸러낸다.
 *
 * 소리는 `SEQ_SE_CONFIRM` 하나다 — 커서가 **실제로 움직였을 때**, 고를 때, B로 물러날 때
 * (`Menu_ProcessInput` · `ListMenuSysTaskCallback`). 막힌 B와 끝에 닿아 안 움직인 커서는 조용하다
 *
 * 차례도 원작대로다 — A, B, ↑, ↓, ←, → 가운데 **처음 걸린 하나만** 한다. 방향은 부품마다 읽는 것이 다르다:
 * `Menu`는 눌린 순간(`JOY_NEW`), `ListMenu`는 되풀이(`JOY_REPEAT`)다 (`world`의 `MenuWidget`)
 */
function chooseFromMenu(world: FieldWorld): void {
  const beep = (): void => { fieldScripts.services.sound?.playEffect(SFX.MENU) }
  if (world.menu?.kind === 'yesno') {
    if (edges.a) { beep(); world.choose(world.menuCursor); return }
    if (edges.b) { beep(); world.choose(MENU_NO); return }
  } else if (edges.a) {
    beep(); world.chooseAtCursor(); return
  } else if (edges.b) {
    if (world.menu?.canCancel === true) beep()
    world.choose(MENU_CANCEL)
    return
  }
  const keys = world.menu?.widget === 'listMenu' ? repeats : edges
  const before = world.menuCursor
  if (keys.up) world.moveCursor(-1)
  else if (keys.down) world.moveCursor(1)
  else if (keys.left) world.moveCursor(0, -1)
  else if (keys.right) world.moveCursor(0, 1)
  if (world.menuCursor !== before) beep()
}

function step(ctx: ScriptContext, world: FieldWorld): void {
  try {
    // 글 뱅크가 오는 중이면 아무도 안 밟는다. 창은 계속 살아 있어야 하므로
    // `world.tick()`은 돈다
    if (bankPending) { world.tick(); return }
    // 공용 스크립트가 도는 동안은 그쪽이 먼저다 — 부모는 그것이 끝나기를
    // 기다리는 중이다(`ScriptContext_WaitSubContext`)
    const sub = common.ctx
    if (sub !== null) {
      if (!sub.step(STEP_CAP)) endCommon()
      world.tick()
      return
    }
    if (!ctx.step(STEP_CAP)) {
      finish()
      return
    }
    world.tick()
  } catch (e) {
    // 한 스크립트가 터졌다고 오버월드까지 멎으면 안 된다. 창을 닫고 놓아준다
    noteScriptError(e, `맵 ${String(mapWorld.mapId)}`)
    finish()
  }
}

/**
 * 공용 스크립트가 끝났다. 부모를 놓아준다.
 *
 * 글은 **부모의 뱅크**로 되돌린다 — 부모도 구역 스크립트일 수 있다
 */
function endCommon(): void {
  if (common.ctx === null && !common.busy) return
  common.ctx = null
  common.busy = false
  switchBank(common.parentBank)
}

function finish(): void {
  endCommon()
  // ⚠️ **끝난 스크립트의 뱅크를 창에 남겨 두지 않는다.** `endCommon`은 **부른**
  // 공용 스크립트만 걷는다 — 도구나 좌표 사건처럼 공용 스크립트를 **바로**
  // 시작한 판은 안 걷힌다. 남으면 다음 스크립트가 남의 뱅크에서 같은 번호를
  // 읽고, 글자는 멀쩡히 나오므로 눈으로는 그냥 지나간다
  switchBank(null)
  fieldScripts.ctx = null
  fieldScripts.world?.closeBox(true)
  fieldScripts.world?.reset()
  fieldScripts.vars.resetLocals()
  scriptSpy.end?.()
  fieldScripts.onScriptEnd?.(fieldScripts.vars)
}

/**
 * 도는 스크립트를 **중간에** 끊는다. 시험용 순간이동 전용이다
 * (`app/devWarp` · `engine/dev`).
 *
 * ⚠️ 확인 지점은 새 판을 열고 뛰어드는데, 그때 주인공 방의 TV 방송 스크립트가
 * 이미 돌기 시작한 뒤다. 그냥 옮기면 **딴 맵에서 그 대사창이 뜨고 플레이어가
 * 잠긴 채로 서 있는다** — 걸어도 안 움직이는 것을 "이동이 깨졌다"로 읽기
 * 십상이다. 실제로 컷신 확인 한 판을 그렇게 날렸다.
 *
 * 이야기 진행은 안 건드린다. 끊긴 스크립트가 세운 플래그는 그대로 남는다 —
 * 순간이동이 이미 그런 자리라 여기서만 다르게 굴 이유가 없다
 */
export function abortScript(): void {
  if (fieldScripts.ctx === null && !common.busy) return
  finish()
}

// ── 말 걸기 ──────────────────────────────────────────────────────────────────

/** 바라보는 방향의 단위 벡터. `facing`은 `atan2(vx, vz)`라 0이 +z다 */
const FACING_STEP = [
  { x: 0, z: 1 }, // 0  +z
  { x: 1, z: 0 }, // 1  +x
  { x: 0, z: -1 }, //  2  −z
  { x: -1, z: 0 }, // 3  −x
] as const

/** 지금 바라보는 앞 타일 */
export function tileInFront(x: number, z: number, facing: number): { x: number, z: number } {
  const quarter = ((Math.round(facing / (Math.PI / 2)) % 4) + 4) % 4
  const step = FACING_STEP[quarter]!
  return { x: Math.floor(x) + step.x, z: Math.floor(z) + step.z }
}

/**
 * 그 자리에 서 있는 NPC.
 *
 * ⚠️ **배치표가 아니라 지금 서 있는 자리를 본다.** 원작도 그렇다 —
 * `sub_0203C9D4`가 `mapObjMan`(살아 있는 객체 관리자)에 좌표를 묻는다. 배치표를
 * 보면 스크립트가 걸어 옮긴 사람에게는 원래 자리에서만 말이 걸리고, 정작 지금
 * 서 있는 자리에서는 안 걸린다.
 *
 * ⚠️ **다른 층 사람에게는 말이 안 걸린다** (`sub_0203C9B0` — 주인공과 그 사람의 높이가 같아야 한다). `stand`를
 * 주면 그 사람의 바닥을 그 사람의 판으로 읽어 견준다(`actor/obstacles`의 `onOtherFloor` — 막기와 같은 잣대).
 * 배치표의 `height`를 주인공 높이와 곧바로 빼지는 않는다 — 같은 체육관에서 0·10·20이 섞여 나오는 값이라
 * 판을 고르는 단서로만 쓴다. 206번도로 자전거로드 밑에서 동굴 입구를 보고 A를 누르면 다리 위 사이클리스트의
 * 대사가 떴다(2026-11-21).
 *
 * 플래그가 **서 있으면 숨은 것**이라는 규칙은 `spawnNpcs`가 이미 적용했다.
 */
export function npcAt(
  mapId: number, x: number, z: number, vars: VarStore,
  /**
   * 깨어진 세계에서만 — 앞 칸의 높이 (맵 안 칸 단위).
   *
   * 그 세계는 원작이 **x·y·z 셋을 다** 견준다 (`Field_DistortionInteract` — `MapObject_GetY() / 2`).
   * 벽에서는 앞뒤가 오르내림이라 x·z만 보면 같은 기둥의 딴 높이 사람에게 말이 걸린다
   */
  y?: number,
  /** 주인공이 선 높이 — 주면 다른 층 사람을 건너뛴다. 깨어진 세계(`y`를 줄 때)는 `y`가 가른다 */
  stand?: number,
): Npc | null {
  // 세워 둔 것이 **이 맵의 것일 때만** 쓴다. 아직 안 세웠으면 배치표로 떨어진다
  if (npcActors.mapId === mapId) {
    for (const actor of npcActors.list) {
      if (!actor.visible) continue
      if (y !== undefined && Math.round(actor.y) !== y) continue
      if (y === undefined && stand !== undefined && onOtherFloor(actor, stand)) continue
      if (Math.round(actor.x) === x && Math.round(actor.z) === z) return actor.info
    }
    return null
  }
  for (const npc of npcsOf(mapId)) {
    if (npc.x !== x || npc.z !== z) continue
    const hide = hideFlagOf(npc)
    if (hide !== null && vars.checkFlag(hide)) continue
    return npc
  }
  return null
}

/**
 * 이 트레이너 종류만 말을 걸어도 자기 스크립트가 안 돌고 0번(아무 일 없음)이 돈다.
 * 원작의 `if (MapObject_GetTrainerType(object) != 0x9)`
 */
const TRAINER_TYPE_NO_TALK = 9

/**
 * 우리 `facing` 사분면 → 원작 방향 번호.
 *
 * `quarterOf`가 0을 +z(남쪽)로 세는데 원작은 북 0 · 남 1 · 서 2 · 동 3이다
 */
const DIR_OF_QUARTER: readonly number[] = [1, 3, 0, 2]

function tryTalk(): void {
  const { world, vars } = fieldScripts
  if (world === null) return
  const header = mapById(mapWorld.mapId)
  if (!header) return

  const p = worldState.player
  /**
   * ⚠️ **앞 칸은 판이 정한다** (`frontTile`). 깨어진 세계 천장에서는 바라보는 각이 판 위의 로컬 각이라
   * x·z로 세면 **등 뒤 칸**을 집는다 — B4F 천장 물가에서 물을 보고 A를 눌러도 등 뒤 땅을 봐서 파도타기가
   * 안 떴다(REPAIR §85). 기술 창은 이미 이것을 썼다. 바닥 판과 판 밖에서는 값이 같다
   */
  const front = frontTile()

  // ⚠️ **장막시티 체육관의 샌드백이 사람보다 먼저다** (`field_control.c` 567줄).
  // 앞 칸에 샌드백이 있으면 말을 거는 대신 그것을 찬다 — 스크립트도 트리거도
  // 없이 A 하나로 도는 자리다
  if (fieldScripts.services.mapFeatures?.kickBag?.(
    front.x, front.z, DIR_OF_QUARTER[quarterOf(p.facing)] ?? 0) === true) return

  // ⚠️ **카운터 너머로 말을 건다** (`map/world`의 `talkTile`)
  const grid = mapWorld.grid
  const reach = grid
    ? talkTile(grid, front, FACING_STEP[quarterOf(p.facing)]!)
    : front

  const npc = npcAt(mapWorld.mapId, reach.x, reach.z, vars, front.y, p.position.y)
  if (npc && npc.script !== NO_SCRIPT) {
    // 우리가 얹은 사람은 롬 스크립트가 없다 (SIWON.md). 번호가 표시일 뿐이라
    // `start()`에 넘기면 엉뚱한 자리를 밟는다
    if (npc.script === SIWON_SCRIPT) { talkToSiwon(header.scripts); return }
    const id = npc.trainerType === TRAINER_TYPE_NO_TALK ? 0 : npc.script
    start(id, header.scripts, npc.localID)
    return
  }

  // 사람이 없으면 간판이다. 원작도 이 순서다 (`field_control.c`)
  const sign = signAt(mapWorld.mapId, front.x, front.z, quarterOf(p.facing), vars)
  if (sign) { start(sign.script, header.scripts); return }

  // ⚠️ **꿀 나무가 타일 판정보다 먼저다** (`field_control.c` 293줄) — 사람과
  // 간판 다음, `Field_TileBehaviorToScript` 앞이다
  if (tryHoneyTree(front, header.scripts)) return

  // 그래도 없으면 타일이 하는 말을 본다 (`Field_TileBehaviorToScript`)
  if (tryPC(front, header.scripts)) return
  if (tryTileScript(front, header.scripts)) return
  if (tryVillaFurniture(front, header.scripts)) return
  if (trySideTalk(front, header.scripts)) return
  tryFieldMove(front)
}

/**
 * 앞이 비었는데 몸이 옆 칸 쪽으로 치우쳐 있으면 **그 칸의 사람 · 간판도 눈앞이다** (`sideTalkTile`).
 *
 * 앞 칸이 말하는 것(사람 · 간판 · PC · 꿀 나무 · 타일 스크립트)은 이미 다 물은 뒤다 — 앞이 먼저고 옆은 앞이 빌 때만이다.
 * 기술 창(`tryFieldMove`)보다는 앞이다
 */
function trySideTalk(front: { x: number; z: number; y?: number }, mapFile: number): boolean {
  const grid = mapWorld.grid
  if (!grid) return false
  const p = worldState.player
  const q = quarterOf(p.facing)
  const side = sideTalkTile(grid, p.position, front, FACING_STEP[q]!)
  if (side === null) return false
  const vars = fieldScripts.vars
  const npc = npcAt(mapWorld.mapId, side.x, side.z, vars, front.y, p.position.y)
  if (npc && npc.script !== NO_SCRIPT && npc.script !== SIWON_SCRIPT) {
    const id = npc.trainerType === TRAINER_TYPE_NO_TALK ? 0 : npc.script
    return start(id, mapFile, npc.localID)
  }
  const sign = signAt(mapWorld.mapId, side.x, side.z, q, vars)
  return sign ? start(sign.script, mapFile) : false
}

/**
 * 별장의 산 가구에 A를 누른다 (`FieldSystem_TrySetVillaFurnitureScript` · `field_control.c` 313줄) — 타일 판정 다음이다.
 *
 * ⚠️ **텔레비전은 안 잇는다.** 공용 방송(10100)이 없어서(PARITY §7.5) 이으면 빈 창에서 선다 — 타일 TV와 같은 사정이다
 */
function tryVillaFurniture(front: { x: number; z: number }, mapFile: number): boolean {
  if (mapFeature() !== MAP_FEATURE.villa) return false
  const vars = fieldScripts.vars
  const north = QUARTER_TO_DIR[quarterOf(worldState.player.facing)] === DIR.north
  const script = villaTalkAt((t) => vars.checkFlag(FLAG_VILLA_FURNITURE_START + t), front.x, front.z, north)
  if (script === null || script === 'tv') return false
  return start(script, mapFile)
}

/** `SCRIPT_ID(COMMON_SCRIPTS, 8)` — `CommonScript_HoneyTree` */
const COMMON_SCRIPT_HONEY_TREE = 2008

/**
 * 앞의 꿀 나무에 A를 누른다 (`HoneyTree_TryInteract`).
 *
 * ⚠️ **북쪽을 볼 때만이다.** 원작이 `playerDir == DIR_NORTH`를 먼저 보고
 * 그다음에야 앞 칸의 소품을 찾는다 — 나무는 칸 하나를 통째로 채워서 옆이나
 * 위에서는 손이 안 닿는다. 이 조건이 없으면 나무 옆을 지나다 A를 눌러도
 * 「꿀을 바를까?」가 뜬다.
 *
 * ⚠️ **간판이 아니라 소품이다.** 스물한 그루에는 BG 이벤트가 하나도 안 붙어
 * 있고 배치표의 모델 번호(`honey_tree.nsbmd`)만이 나무를 가린다
 */
function tryHoneyTree(front: { x: number; z: number }, mapFile: number): boolean {
  const grid = mapWorld.grid
  if (!grid) return false
  if (QUARTER_TO_DIR[quarterOf(worldState.player.facing)] !== DIR.north) return false
  if (grid.propModelAt(front.x, front.z) !== HONEY_TREE_MODEL) return false
  return start(COMMON_SCRIPT_HONEY_TREE, mapFile)
}

/** `SCRIPT_ID(COMMON_SCRIPTS, 18)` — 공용 스크립트 표의 `CommonScript_PC` */
const COMMON_SCRIPT_PC = 2018

/**
 * PC 앞에서 A를 누르면 보관 시스템이 열린다 (`Field_TileBehaviorToScript`).
 *
 * ⚠️ **북쪽을 볼 때만 열린다.** 원작이 `playerDir == DIR_NORTH`를 함께 본다 —
 * PC는 벽에 붙어 있어서 옆이나 아래에서는 화면이 안 보인다. 이 조건이 없으면
 * 책상 옆을 지나다 A를 눌러도 PC가 켜진다.
 *
 * 여는 것은 우리 화면이 아니라 **원작 스크립트**다. 그래야 "어느 PC를
 * 사용하겠습니까?"부터 항목 다섯까지가 롬의 글 그대로 나온다
 */
function tryPC(front: { x: number; z: number }, mapFile: number): boolean {
  const grid = mapWorld.grid
  if (!grid) return false
  if (grid.behavior(front.x, front.z) !== TILE_BEHAVIOR_PC) return false
  if (QUARTER_TO_DIR[quarterOf(worldState.player.facing)] !== DIR.north) return false
  return start(COMMON_SCRIPT_PC, mapFile)
}

/**
 * 앞 칸의 거동값이 부르는 공용 스크립트 (`Field_TileBehaviorToScript` · `field_control.c:650-698`).
 *
 * 책장 넷 · 쓰레기통 · 가게 진열대 셋은 `BG_EVENTS`(2500~)의 한 줄짜리 `EventMessage`고, 벽 지도는 타운맵을
 * 보기 전용으로 연다(2508 · `OpenRegionMap`), 자전거 거치대는 공용 30번(2030)이다. 방향을 안 본다 — PC와 TV만 북쪽을
 * 볼 때 걸린다. ⚠️ 없던 동안 454칸 가운데 간판(BG 사건)이 덮은 10칸 말고는 A에 아무 반응이 없었다.
 *
 * ⚠️ **TV(0x86 → 10100)는 안 잇는다.** 방송이 없어서(PARITY §7.5) 이으면 `CallTVBroadcast`가 광고 갈래로 가고 그
 * 글(`MessageFromBank`)이 없어 빈 창에서 버튼을 기다린다
 */
const TILE_SCRIPTS: ReadonlyMap<number, number> = new Map([
  [0xe0, 2500], [0xea, 2501], [0xe1, 2502], [0xe2, 2503], [0xe4, 2504],
  [0xe5, 2505], [0xeb, 2506], [0xec, 2507], [0x85, 2508], [0xdb, 2030],
])

function tryTileScript(front: { x: number; z: number }, mapFile: number): boolean {
  const script = TILE_SCRIPTS.get(mapWorld.grid?.behavior(front.x, front.z) ?? -1)
  return script !== undefined && start(script, mapFile)
}

/**
 * `FIELD_MOVES` 스크립트 파일의 첫 번호 (`SCRIPT_ID(FIELD_MOVES, 0)`).
 *
 * `scripts.json`의 구간표가 `{from: 10000, file: 409, msg: 381}`이라 10000이
 * 0번 진입점이다. 진입점 차례는 `res/field/scripts/scripts_field_moves.s`의
 * `ScriptEntry` 순서 그대로다
 */
const FIELD_MOVES_SCRIPT = 10000

/**
 * **앞 칸이 부르는** 진입점 (`Field_TileBehaviorToScript`).
 *
 * 원작이 그 함수에서 돌려주는 번호 그대로다 — 폭포 6 · 록클라임 3 · 물 4.
 * 나무(0)·바위(1)·큰바위(2)는 여기 없다: 그 셋은 **배치 객체**라 말을 거는
 * 길로 이미 제 스크립트가 걸린다 (실측: `events.json`에 10000번 49개 ·
 * 10001번 590개 · 10002번 49개)
 */
const TILE_FIELD_MOVE_ENTRY: Partial<Record<FieldMoveId, number>> = {
  waterfall: 6,
  rockClimb: 3,
  surf: 4,
}

/**
 * **기술 창에서 고른** 진입점 (`FieldMoves_Set*Task`).
 *
 * 원작의 각 태스크가 `ScriptManager_Change(taskMan, SCRIPT_ID(FIELD_MOVES, n),
 * taskData->mapObj)`로 넘기는 번호다 (`field_move_tasks.c`)
 */
const MENU_FIELD_MOVE_ENTRY: Partial<Record<FieldMoveId, number>> = {
  cut: 8,
  rockSmash: 9,
  strength: 10,
  rockClimb: 11,
  surf: 12,
  waterfall: 13,
  defog: 14,
  flash: 15,
}

/**
 * 앞에 대고 A를 누르면 비전머신이 나간다 (`Field_TileBehaviorToScript`).
 *
 * 원작은 자격을 두 겹으로 본다 — 뱃지 하나와 `Party_HasMonWithMove` 하나다.
 * 둘 다 `engine/script/fieldMoves`에 표로 있고 여기서는 **결과만** 쓴다.
 *
 * ⚠️ **하는 일만 하지 않는다 — 원작 스크립트를 그대로 돌린다.** 한동안
 * `runFieldMove`를 바로 불렀는데, 그러면 「○○의 파도타기!」도 「쓰겠습니까?」도
 * 컷인도 여행기록도 통째로 빠진다. 그 셋이 다 그 스크립트 안에 있다:
 *
 *     FieldMoves_Water:  PlaySE · LockAll · CheckHasPartner · Message ·
 *                        ShowYesNoMenu · BufferPartyMonNickname · Message ·
 *                        UseSurf · CreateJournalEvent
 *
 * 실제로 움직이는 것은 그 안의 `UseSurf`·`UseWaterfall`·`UseRockClimb`이고,
 * 그 명령이 `fieldMoves.use`로 되돌아와 `runFieldMove`를 부른다 — **여기서
 * 다시 스크립트를 걸면 안 되는 자리가 거기다**
 *
 * ⚠️ **안개제거·플래시는 이 길로 안 온다.** 원작도 그렇다 —
 * `Field_TileBehaviorToScript`에 안개도 어둠도 갈래가 없고, `FIELD_MOVES`의
 * 안개 진입점(5번 `FieldMoves_Fog_Unused`)은 이름 그대로 안 쓰인다. 그 둘은
 * **기술 창에서만** 나간다 (`fieldMoveFromMenu`)
 */
function tryFieldMove(front: { x: number; z: number }): void {
  const spot = spotAt(front)
  if (spot === null) return
  // ⚠️ **날씨가 여는 둘은 이 길에서 빼고 본다.** 안개 낀 맵에서 벽에 대고
  // A를 누르면 「안개제거를 쓸 수 있다」가 걸려 버리는데, 원작의
  // `Field_TileBehaviorToScript`에는 그 갈래가 아예 없다 — 그 둘은 기술 창
  // 전용이다 (`MENU_FIELD_MOVE_ENTRY`)
  // ⚠️ 폭포·락클라임 벽은 자격이 없어도 스크립트가 돈다 — 거부 문구를 그 스크립트가 낸다 (`tileMoveFor`)
  const id = tileMoveFor(spot, trainerNow())
  if (id === null) return
  const entry = TILE_FIELD_MOVE_ENTRY[id]
  // 표에 없는 것은 배치 객체가 제 스크립트로 이미 처리한다 (나무·바위·큰바위는
  // `events.json`에 10000~10002번을 달고 있어서 말 거는 길로 걸린다). 여기 오는
  // 것은 그 객체에 스크립트가 없는 드문 자리뿐이다
  if (entry === undefined) { runFieldMove(id, front); return }
  start(FIELD_MOVES_SCRIPT + entry, currentMapFile())
}

/**
 * 헤엄치며 남쪽의 폭포를 밀었다 — 컷인 없이 내려간다 (`FieldTask_UseWaterfall`의 내려가는 갈래).
 *
 * 같은 거동이 이어지는 만큼 내려가고(오르는 쪽과 같은 규칙), 96프레임이다. 오르는 몸짓(`waterfall` 연출)은 안 건다 —
 * 원작도 이 길에는 컷인이 없고 몸이 물벽을 타는 것도 아니다. 내려설 칸이 막혔으면 안 내려간다
 */
function descendWaterfall(): boolean {
  const p = worldState.player
  const grid = mapWorld.grid
  if (!grid || p.hop.active || distortionBridge.inWorld?.() === true) return false
  const front = { x: Math.floor(p.position.x), z: Math.floor(p.position.z) + 1 }
  const spot = spotAt(front)
  if (spot === null) return false
  if (!autoDescendsWaterfall({ ...spot, quarter: 0 }, trainerNow().knows(FIELD_MOVES.waterfall.move))) return false
  let z = front.z
  while (grid.behavior(front.x, z + 1) === spot.frontBehavior) z++
  const landZ = z + 1
  if (grid.isBlocked(front.x, landZ)) return false
  hopTo(front.x + 0.5, landZ + 0.5, WATERFALL_SECONDS, 0)
  // 내려가는 쪽도 같은 소리다 (`SubTask_Waterfall_WaitForDescentCutIn`, `ov5_021DFB54.c:1352`)
  fieldScripts.services.sound?.playEffect(SFX.WATERFALL_CLIMB)
  return true
}
fieldMoveBridge.waterfallDescent = descendWaterfall

/** `TileBehavior_IsBridge`나 `_IsBridgeStart` — 내 칸이 다리인가 */
function isOnBridgeTile(behavior: number): boolean {
  return isBridge(behavior) || isBridgeStart(behavior)
}

/** 지금 앞에 무엇이 있는가. 격자가 없거나 뛰는 중이면 null */
function spotAt(front: { x: number; z: number; y?: number }): FieldSpot | null {
  const p = worldState.player
  if (p.hop.active) return null
  const grid = mapWorld.grid
  if (!grid) return null
  return {
    // 깨어진 세계의 물은 맵 격자가 아니라 판에 적혀 있다 (PARITY §6.10). 벽에서는 앞 칸이
    // 오르내림이라 **앞 칸의 높이**로 묻는다 (`PlayerAvatar_GetDistortionFacingTileBehaviour`)
    frontBehavior:
      distortionBridge.behaviorAt?.(front.x, front.y ?? p.position.y, front.z)
      ?? grid.behavior(front.x, front.z),
    frontSprite: obstacleAt(front.x, front.z)?.gfx ?? null,
    quarter: quarterOf(p.facing),
    surfing: p.surfing,
    onBridge: onElevatedBridge() && isOnBridgeTile(grid.behaviorAtWorld(p.position.x, p.position.z)),
    /**
     * ⚠️ **앞 칸이 아니라 날씨가 정하는 둘** (`FieldMoves_CanUseMoves`의 끝
     * `switch`). 원작이 보는 것은 맵 헤더가 아니라 **지금 걸린 날씨**다
     * (`FieldOverworldState_GetWeather`) — 그래야 안개제거를 쓴 뒤에 창이
     * 다시 안 권한다. `ScrCmd_0C4`가 그 값을 맑음으로 되돌린다.
     *
     * 한동안 이 두 줄이 비어 있어서 **안개제거와 플래시가 영영 안 나갔다.**
     * 「날씨 자료를 아직 안 뽑았다」고 적혀 있었는데 실제로는 뽑혀 있다 —
     * `maps.json`의 `weather`에 값 스물둘이 들어 있고, 안개(14)가 51개 맵 ·
     * 어둠(16)이 1개 맵이다
     */
    fog: overworldWeather.value === OVERWORLD_WEATHER.fog,
    dark: overworldWeather.value === OVERWORLD_WEATHER.darkFlash,
  }
}

/** 뱃지와 파티. 세이브에 있는 것이라 서비스로 받는다 */
function trainerNow(): Trainer {
  return {
    badges: fieldScripts.services?.fieldMoves?.badges() ?? 0,
    knows: (move) => fieldScripts.services?.fieldMoves?.knows(move) === true,
  }
}

/**
 * 지금 서 있는 자리에서 앞 칸.
 *
 * ⚠️ **깨어진 세계에서는 판이 앞을 정한다** — 바라보는 각이 판 위의 로컬
 * 각이라(`surfaceHeading`), 천장에서 x·z로 세면 등 뒤 칸을 집는다. 바닥 판과
 * 판 밖에서는 값이 같다
 */
export function frontTile(): { x: number; z: number; y?: number } {
  const p = worldState.player
  const dw = distortionBridge.frontTile?.(p.position.x, p.position.y, p.position.z, p.facing)
  if (dw !== null && dw !== undefined) return { x: dw.x, z: dw.z, y: dw.y }
  const front = tileInFront(p.position.x, p.position.z, p.facing)
  // 깨어진 세계는 판 밖에서도 높이까지 견준다 (`PlayerAvatar_GetFacingDistortionWorldPos` — 판 밖이면
  // 앞 칸의 높이가 지금 높이다). 그 밖의 맵은 높이를 안 넘긴다
  if (distortionBridge.inWorld?.() === true) return { ...front, y: Math.round(p.position.y) }
  return front
}

/**
 * 규칙을 막지 않는 짧은 3D 피드백을 시작한다.
 *
 * ⚠️ **씬 쪽도 부른다** (`scene/fieldServices`의 `breakObstacle`). 나무·바위는
 * 배치 객체라 **말을 거는 길로 원작 스크립트가 걸리고**, 그 스크립트가
 * `StartDestroyObstacleAnimation`으로 연출을 시킨다 — 여기를 안 열어 두면
 * 그 길에서는 나무가 소리 없이 사라진다
 */
export function showFieldAction(kind: FieldActionFxKind, duration: number): void {
  const fx = worldState.player.fieldAction
  fx.kind = kind
  fx.elapsed = 0
  fx.duration = duration
}

/** 그 연출이 다 끝났는가. 스크립트가 이걸 기다린다 */
export function fieldActionDone(): boolean {
  const fx = worldState.player.fieldAction
  return fx.kind === null || fx.elapsed >= fx.duration
}

/**
 * 기술 하나를 실제로 쓴다.
 *
 * ⚠️ 원작이 여는 `FIELD_MOVES` 스크립트(컷인과 대사)는 아직 안 돌린다. 하는
 * 일만 한다 — 연출이 빠진 것이지 조건이 다른 것은 아니다
 */
export function runFieldMove(id: FieldMoveId, front: { x: number; z: number }): boolean {
  const p = worldState.player
  const grid = mapWorld.grid
  if (!grid) return false
  const step = FACING_STEP[quarterOf(p.facing)]!
  switch (id) {
    case 'cut':
    case 'rockSmash': {
      // `RemoveObject VAR_LAST_TALKED`. 맵을 다시 들어오면 되살아난다 —
      // 원작도 플래그로 지우지 않는다
      const actor = obstacleAt(front.x, front.z)
      if (!actor) return false
      actor.visible = false
      showFieldAction(id, 0.65)
      return true
    }
    case 'strength':
      // 원작은 여기서 미는 것을 **허락만** 한다. 실제로 미는 것은 걸어가서 하는
      // 일이라 이동 시스템이 가져간다 (`actor/player`)
      p.strength = true
      showFieldAction('strength', 0.8)
      return true
    case 'surf':
      showFieldAction('surf', 0.7)
      // 파도타기는 아바타 상태 하나를 덮어 쓴다 — 자전거를 탄 채 시작해도 내려서 파도에 탄다 (`ov5_021DFB54.c:332`의
      // `PlayerAvatar_SetPlayerState(SURFING)`). 자전거 곡 가로채기도 놓는다 (`FieldTask_UseSurf` state 0의 `FieldBGM_SetOverride(SEQ_NONE)`).
      // 우리는 상태가 불리언 둘이라 `cycling`을 따로 꺼야 한다
      if (p.cycling) {
        p.cycling = false
        p.pedalling = 0
        fieldBgm.override = null
      }
      p.surfing = true
      hopTo(front.x + 0.5, front.z + 0.5)
      return true
    case 'waterfall':
    case 'rockClimb': {
      // 같은 거동이 이어지는 만큼 올라간다. 그 너머가 막혔으면 안 오른다
      const behavior = grid.behavior(front.x, front.z)
      let x = front.x, z = front.z
      while (grid.behavior(x + step.x, z + step.z) === behavior) { x += step.x; z += step.z }
      const landX = x + step.x, landZ = z + step.z
      if (grid.isBlocked(landX, landZ)) return false
      const tiles = Math.abs(landX - Math.floor(p.position.x))
        + Math.abs(landZ - Math.floor(p.position.z))
      const time = id === 'waterfall' ? WATERFALL_SECONDS : rockClimbSeconds(tiles)
      // ⚠️ **턱의 포물선을 쓰지 않는다.** 벽을 타고 오르는 것이라 뜨면 안 되고,
      // 오르는 높이는 지형이 준다 — `hopTo`가 매 프레임 격자에 물어본다
      hopTo(landX + 0.5, landZ + 0.5, time, 0)
      // 오르기 시작하는 순간 — 폭포는 `DP_FW463`(`SubTask_Waterfall_WaitForAscentCutIn`, `ov5_021DFB54.c:1235`),
      // 바위오르기는 `DP_UG_023`(`SubTask_RockClimb_CreateMount`, 1085줄)
      fieldScripts.services.sound?.playEffect(id === 'waterfall' ? SFX.WATERFALL_CLIMB : SFX.ROCK_MOVE)
      showFieldAction(id, time)
      return true
    }
    default:
      // 안개제거·플래시는 지울 날씨가 없고, 공중날기는 목적지를 화면이 고른다
      return false
  }
}

/** 기술 창에서 골랐을 때 어떻게 되는가 */
type FieldMoveVerdict = 'used' | 'fly' | 'badge' | 'party' | 'notHere' | 'partner' | 'state'

/**
 * 지금 여기서 날 수 있는가 (`FieldMoves_CheckFly`). 날 수 있으면 null.
 *
 * 시작 메뉴의 지름길 · 파티 화면의 갈래 · 타운맵의 마지막 한 걸음이 다 이것을
 * 본다 — 한 자리에서만 보면 다른 길로 새어 나간다 (REPAIR §91)
 */
export function flyVerdictNow(): FlyDenial | null {
  return flyDenial(trainerNow(), {
    flyAllowed: mapById(mapWorld.mapId)?.fly === 1,
    hasPartner: fieldScripts.vars.checkFlag(SYSTEM_FLAG.hasPartner),
    inSafari: fieldScripts.services.safari?.active?.() === true,
  })
}

/**
 * 뱃지 없는 기술(순간이동 · 구멍파기 · 달콤한향기 · 우유마시기 · 알낳기)을 지금 여기서 쓸 수 있는가.
 *
 * 기술 번호가 그 다섯이 아니면 null. 판정은 `fieldMoves`의 `menuMoveDenial`이 하고 여기서는 자리만 모은다 —
 * 실제로 쓰는 것은 화면 쪽이다(컷인 · 빙글 워프 · 분홍 덮개가 다 씬의 일이다)
 */
export function menuMoveVerdictNow(move: number): { id: MenuMoveId, denial: 'notHere' | 'partner' | null } | null {
  const id = menuMoveOf(move)
  if (id === null) return null
  const header = mapById(mapWorld.mapId)
  return {
    id,
    denial: menuMoveDenial(id, {
      flyAllowed: header?.fly === 1,
      mapType: header?.mapType ?? 0,
      escapeRopeAllowed: header?.escapeRope === 1,
      hasPartner: fieldScripts.vars.checkFlag(SYSTEM_FLAG.hasPartner),
      inSafari: fieldScripts.services.safari?.active?.() === true,
      inDistortion: distortionBridge.inWorld?.() === true,
    }),
  }
}

/** `SCRIPT_ID(RECORD_CHATOT_CRY, 0)` — `scripts.json`의 구간표가 `{from: 8900, file: 424}`다 */
const RECORD_CHATOT_CRY_SCRIPT = 8900

/**
 * 수다 — 페라페에게 말을 가르친다 (`FieldMoves_ChatterTask`).
 *
 * 원작 태스크가 하는 일이 둘뿐이다: 녹음 스크립트로 넘기고(`ScriptManager_Change`) 파티 자리를
 * `VAR_0x8000`에 넣는다(`FieldSystem_SetScriptParameters`). 창 · 대사 · 녹음은 스크립트가 낸다
 */
export function beginChatter(slot: number): boolean {
  if (!start(RECORD_CHATOT_CRY_SCRIPT, currentMapFile(), 0)) return false
  // ⚠️ **`start` 뒤다** — 그 안의 `resetLocals()`가 앞서 넣은 것을 지운다
  fieldScripts.vars.set(SCRIPT_LOCAL_VARS_START, slot)
  return true
}

/**
 * 파티 화면의 기술 칸에서 쓴다 (`FieldMoves_Set*Task`).
 *
 * 앞에 대고 A를 누르는 길(`Field_TileBehaviorToScript`)과 **조건이 같다** —
 * 원작도 두 길이 같은 `FieldMoves_Check*`를 지난다. 다른 것은 여기서는
 * "왜 안 되는지"를 돌려준다는 것뿐이다.
 *
 * 조건이 맞으면 **원작 스크립트로 넘긴다.** 원작의 각 태스크가 하는 일이
 * 그것이다 — 조건은 C가 보고(여기 위 세 줄), 대사와 컷인은 스크립트가 낸다:
 *
 *     FieldMoves_CutTask:
 *       ScriptManager_Change(taskMan, SCRIPT_ID(FIELD_MOVES, 8), taskData->mapObj)
 *       FieldSystem_SetScriptParameters(fieldSystem, fieldMonId, 0, 0, 0)
 *
 * 넘기는 것이 둘이다 — **말 상대**(`mapObj`, 곧 벨 나무·바위)와 **파티 자리**
 * (`VAR_0x8000`). 앞의 것이 없으면 `RemoveObject VAR_LAST_TALKED`가 0번 사람을
 * 지우고, 뒤의 것이 없으면 「○○의 」 자리에 0번 슬롯의 이름이 들어간다
 *
 * 공중날기만 여기서 안 끝난다 — 어디로 갈지는 화면이 고른다
 */
export function fieldMoveFromMenu(move: number): FieldMoveVerdict | null {
  const id = (Object.keys(FIELD_MOVES) as FieldMoveId[]).find((k) => FIELD_MOVES[k].move === move)
  if (id === undefined) return null
  // 공중날기는 앞 칸이 아니라 **맵**을 본다 — 헤더가 막으면 거기서 끝이다
  if (id === 'fly') return flyVerdictNow() ?? 'fly'
  const front = frontTile()
  const spot = spotAt(front)
  const who = trainerNow()
  // 뱃지와 파티가 먼저다 — 자리를 못 읽는 중(`spot` 없음)이어도 그 까닭을 먼저 말한다
  if (spot === null) return whyNot(id, who) ?? 'notHere'
  const denial = menuFieldMoveDenial(
    id, who, spot, fieldScripts.vars.checkFlag(SYSTEM_FLAG.hasPartner))
  if (denial !== null) return denial
  const entry = MENU_FIELD_MOVE_ENTRY[id]
  if (entry === undefined) return runFieldMove(id, front) ? 'used' : 'notHere'
  // `taskData->mapObj` — 벨 나무·깰 바위·밀 바위가 그것이다
  const target = obstacleAt(front.x, front.z)
  if (!start(FIELD_MOVES_SCRIPT + entry, currentMapFile(), target?.localID ?? 0)) {
    return runFieldMove(id, front) ? 'used' : 'notHere'
  }
  // `FieldSystem_SetScriptParameters(fieldSystem, fieldMonId, …)`.
  // ⚠️ **`start` 뒤다** — 그 안의 `resetLocals()`가 앞서 넣은 것을 지운다
  fieldScripts.vars.set(
    SCRIPT_LOCAL_VARS_START, fieldScripts.services.party?.findWithMove(move) ?? 0)
  return 'used'
}

/**
 * 스크립트가 실제로 그 기술을 쓴다 (`UseSurf` · `UseWaterfall` · `UseRockClimb`).
 *
 * ⚠️ **`fieldMoveFromMenu`로 되돌아가면 안 된다.** 그쪽은 이제 스크립트를 거는
 * 자리라, 스크립트 안에서 부르면 같은 스크립트를 무한히 다시 건다. 여기는
 * 조건을 다시 안 본다 — 스크립트에 닿았다는 것이 곧 조건이 맞았다는 뜻이다
 * (원작도 `FieldTask_StartUseSurf`가 검사를 안 한다)
 */
export function useFieldMoveNow(id: FieldMoveId): boolean {
  return runFieldMove(id, frontTile())
}

/**
 * 그 칸으로 뛴다.
 *
 * `rise`가 0이면 포물선 없이 곧게 간다 — 벽을 타고 오르는 갈래가 그렇다
 */
function hopTo(x: number, z: number, time = HOP_TIME, rise = HOP_RISE): void {
  const p = worldState.player
  p.hop = {
    active: true, t: 0, time, rise,
    fromX: p.position.x, fromZ: p.position.z, fromY: p.position.y, toX: x, toZ: z,
  }
}

/**
 * 앞 타일의 간판. 방향이 안 맞으면 없는 것으로 친다.
 *
 * 숨은 도구는 방향을 안 보는 대신 **이미 주웠는지**를 본다 — 그 플래그가
 * scriptID 안에 들어 있다(`Script_GetHiddenItemFlag`)
 */
export function signAt(
  mapId: number, x: number, z: number, facing: number, vars: VarStore,
): Sign | null {
  for (const sign of signsOf(mapId)) {
    if (sign.x !== x || sign.z !== z) continue
    if (sign.type === BG_EVENT_TYPE.hiddenItem) {
      if (vars.checkFlag(hiddenItemFlag(sign.script))) continue
      return sign
    }
    if (facesSign(sign.facing, facing)) return sign
  }
  return null
}

/** `BgEvent_CheckPlayerFacingDirection` */
function facesSign(want: number, facing: number): boolean {
  if (want === BG_EVENT_DIR.all) return true
  const dir = COMPASS[facing]
  if (dir === undefined) return false
  if (want === dir) return true
  if (want === BG_EVENT_DIR.westEast) return dir === BG_EVENT_DIR.west || dir === BG_EVENT_DIR.east
  if (want === BG_EVENT_DIR.northSouth) return dir === BG_EVENT_DIR.north || dir === BG_EVENT_DIR.south
  return false
}

/**
 * 우리 사분면 → 나침반.
 *
 * z가 커지는 쪽이 남쪽이다 — 떡잎마을(z≈875)에서 북쪽 201번도로(z≈856)로
 * 가면 z가 줄어든다. 간판 682개 중 방향이 붙은 것의 최다값이 북쪽인 것도
 * 이 배치와 맞는다(벽에 붙은 간판은 남쪽에 서서 북쪽을 보고 읽는다)
 */
const COMPASS: readonly number[] = [
  BG_EVENT_DIR.south, // 0  +z
  BG_EVENT_DIR.east, //  1  +x
  BG_EVENT_DIR.north, // 2  −z
  BG_EVENT_DIR.west, //  3  −x
]

function quarterOf(facing: number): number {
  return ((Math.round(facing / (Math.PI / 2)) % 4) + 4) % 4
}

/**
 * 숨은 도구의 "이미 주웠다" 플래그 (`Script_GetHiddenItemFlag`).
 *
 * scriptID가 도구 번호와 플래그를 한 수에 담고 있다 — 8000번대가 그 구역이고
 * 번호 차이가 곧 플래그 순번이다
 */
function hiddenItemFlag(scriptID: number): number {
  return HIDDEN_ITEM_FLAGS_START + (scriptID - SCRIPT_ID_OFFSET_HIDDEN_ITEMS)
}

/** `include/constants/scripts.h` */
const SCRIPT_ID_OFFSET_HIDDEN_ITEMS = 8000
/** 숨은 도구 구역의 끝 — 그다음이 사파리 게임이다 (`SCRIPT_ID_OFFSET_SAFARI_GAME`) */
const SCRIPT_ID_OFFSET_SAFARI_GAME = 8800

/** 자리 번호 → 숨은 도구 한 줄. 257개를 매번 훑지 않는다 */
const hiddenItemByScript = new Map(HIDDEN_ITEMS.map((row) => [row.script, row]))

/**
 * 숨은 도구 스크립트에 **무엇을 몇 개**인지 넣는다 (`ScriptManager_SetHiddenItem` · `script_manager.c:601`).
 *
 * ⚠️ **스크립트는 그 값을 안 들고 있다.** `scripts_hidden_items.s`는 `VAR_0x8000`(도구) · `0x8001`(개수) ·
 * `0x8002`(플래그)를 읽기만 하고, 넣는 것은 원작에서 스크립트를 세우는 C 쪽이다. 이 줄이 없어서 숨은 도구를
 * 주우면 `AddItem 0, 0`이 돌아 가방에 **도구 0 · 개수 0** 칸이 생겼고, 그 칸이 세이브 스키마(도구 ≥ 1)를 어겨
 * **그 뒤로 리포트를 한 번도 못 썼다** — 실측(2026-10-14 최종 연쇄 칸 7 · 탐침 `hidden.mjs`: 떡잎마을 8201을 걸자
 * 0x8000~0x8002가 0이고 주머니 0에 `{ item: 0, count: 0 }`). REPAIR §154
 */
function setHiddenItemParams(scriptID: number): void {
  if (scriptID < SCRIPT_ID_OFFSET_HIDDEN_ITEMS || scriptID >= SCRIPT_ID_OFFSET_SAFARI_GAME) return
  const row = hiddenItemByScript.get(scriptID - SCRIPT_ID_OFFSET_HIDDEN_ITEMS)
  if (row === undefined) return
  fieldScripts.vars.set(0x8000, row.item)
  fieldScripts.vars.set(0x8001, row.qty)
  fieldScripts.vars.set(0x8002, hiddenItemFlag(scriptID))
}
/** `generated/vars_flags.txt`의 `HIDDEN_ITEM_FLAGS_START` */
const HIDDEN_ITEM_FLAGS_START = 730

// 다우징머신도 같은 두 수로 「이미 주웠나」를 본다 (PARITY §7.3) — 베껴 적으면
// 한쪽만 고쳐진다
export { SCRIPT_ID_OFFSET_HIDDEN_ITEMS as HIDDEN_ITEM_SCRIPT_BASE }
export { HIDDEN_ITEM_FLAGS_START as HIDDEN_ITEM_FLAG_BASE }

// ── 좌표 트리거 ──────────────────────────────────────────────────────────────

/**
 * 지나온 칸을 세는 자 (PARITY §1.1).
 *
 * ⚠️ **「그 틱의 칸 하나」만 보면 새 나간다.** 좌표 트리거는 186자리이고
 * **그중 114자리가 1×1**이다. 달리면 한 틱에 축마다 0.094칸을 가므로 x와 z
 * 경계를 같은 틱에 넘으면 가운데 칸은 판정 자체가 안 돌았다 — 대각선으로
 * 모서리를 스치면 1×1 트리거를 그대로 지나칠 수 있었다
 */
const triggerTrace = new StepTrace()

/**
 * 도착한 칸을 "방금 밟았다"로 친다.
 *
 * 워프로 내린 자리가 트리거 상자 안일 수 있는데, 그걸 밟은 것으로 세면
 * 문에서 나오자마자 이야기가 시작된다. 조우 판정도 같은 이유로 이렇게 한다
 */
export function resetTriggerTile(): void {
  const p = worldState.player.position
  triggerTrace.reset(p.x, p.z)
}

/**
 * 지금 칸에 걸린 트리거 (`sub_0203CC14`).
 *
 * 상자 안에 있고 그 변수 값이 맞아야 한다. 조건 변수가 있어서 같은 자리를
 * 여러 번 지나도 이야기가 한 번만 돈다
 */
export function triggerAt(mapId: number, x: number, z: number, vars: VarStore): number | null {
  for (const t of triggersOf(mapId)) {
    if (x < t.x || x >= t.x + t.width) continue
    if (z < t.z || z >= t.z + t.length) continue
    if (vars.get(t.var) !== t.value) continue
    return t.script
  }
  return null
}

/**
 * 밟아서 도는 장치 (`Field_ProcessStep`).
 *
 * 지금은 운하시티 체육관의 뜨는 판 하나다. 좌표 트리거와 같은 자리에서
 * 「칸이 바뀌었나」를 보되, 트리거보다 **먼저** 묻는다
 */
function tryStepFeature(): void {
  const p = worldState.player.position
  // ⚠️ **칸이 바뀐 틱에 한 번이다.** `stepOnFeature`는 좌표를 안 받고 「지금
  // 밟았다」만 뜻하므로, 지나온 칸이 여럿이어도 여러 번 부를 것이 아니다
  if (stepFeatureTrace.advance(p.x, p.z).tiles.length === 0) return
  fieldScripts.services.mapFeatures?.stepOnFeature?.()
}

const stepFeatureTrace = new StepTrace()

/** 도착한 칸을 「방금 밟았다」로 친다. 판을 타고 내린 자리에서도 부른다 */
export function resetStepFeatureTile(): void {
  const p = worldState.player.position
  stepFeatureTrace.reset(p.x, p.z)
}

/**
 * **밟기 판정이 무엇을 봤는가** — 진단용. 판정에도 이야기에도 안 쓴다.
 *
 * ⚠️ **없는 값을 짐작으로 채우지 않으려고 둔다.** 실측(2026-09-22 · REPAIR §52):
 * 난천 좌표 이벤트가 세 판 중 한 판에서 안 돌았는데, 표(`triggerAt`)도 변수도
 * 「돌아야 한다」고 답했고 오류도 없었다. 밖에서는 **`tryTrigger`가 그 스텝에
 * 무슨 칸을 봤는지**를 알 길이 아예 없어서 원인을 못 좁혔다 — 그 하나를 연다.
 *
 * 값이 쌓이는 자리는 셋이다: 부른 횟수 · **굶은 까닭**(`tryStartScripts`가
 * 트리거 앞에서 빠져나간 갈래) · 최근에 본 칸과 그 답. 칸이 나온 스텝에만
 * 담으므로 평소에는 아무것도 안 쌓인다
 */
export const triggerWatch = {
  /** `tryTrigger`가 불린 횟수 */
  calls: 0,
  /** 칸이 나온 횟수 (= 밟은 칸이 바뀐 스텝) */
  stepped: 0,
  /** 스크립트를 실제로 건 횟수 */
  fired: 0,
  /** 트리거를 **못 본** 까닭별 횟수 */
  skipped: { battle: 0, task: 0, warp: 0, vars: 0, cameo: 0, script: 0 },
  /** 최근에 본 칸과 그 답. 뒤에서부터 예순넷만 남는다 */
  recent: [] as { x: number; z: number; script: number | null; map: number }[],
}

/** 진단 계측을 처음으로 (맵을 옮기거나 탐침이 구간을 가를 때) */
export function resetTriggerWatch(): void {
  triggerWatch.calls = 0
  triggerWatch.stepped = 0
  triggerWatch.fired = 0
  triggerWatch.skipped = { battle: 0, task: 0, warp: 0, vars: 0, cameo: 0, script: 0 }
  triggerWatch.recent = []
}

function tryTrigger(): void {
  triggerWatch.calls++
  const header = mapById(mapWorld.mapId)
  if (!header) return
  const p = worldState.player.position
  const tiles = triggerTrace.advance(p.x, p.z).tiles
  if (tiles.length === 0) return
  triggerWatch.stepped++
  // 한 칸 움직였으면 "그 자리에 서 있다" 표시를 지운다
  // (`FieldInput_Process`가 걸음마다 `SystemFlag_ClearStep`을 부른다)
  fieldScripts.vars.clearFlag(SYSTEM_FLAG.step)
  // ⚠️ **지나온 칸을 전부 차례로 묻는다.** 하나가 걸리면 거기서 멈춘다 —
  // 한 틱에 스크립트를 둘 돌릴 수는 없다
  for (const tile of tiles) {
    const script = triggerAt(mapWorld.mapId, tile.x, tile.z, fieldScripts.vars)
    if (triggerWatch.recent.length >= 64) triggerWatch.recent.shift()
    triggerWatch.recent.push({ x: tile.x, z: tile.z, script, map: mapWorld.mapId })
    if (script !== null) { triggerWatch.fired++; start(script, header.scripts); return }
  }
}

/**
 * 눈이 마주쳤는가.
 *
 * ⚠️ **지금까지 트레이너는 내가 먼저 말을 걸어야만 싸웠다.** 원작은 반대라
 * 길에 서 있는 사람이 시야에 들어오면 저쪽이 다가온다 — 그 긴장이 4세대 필드의
 * 절반이다. 규칙은 `engine/actor/sight`가 들고 있고 여기서는 밟은 칸이 바뀔
 * 때마다 한 번 묻는다.
 *
 * ⚠️ **그 사람의 스크립트를 바로 돌리지 않는다.** 원작은 다가오는 자리를
 * 적어 두고 **공용 스크립트**(`SCRIPT_ID(SINGLE_BATTLES, MAX_TRAINERS)` = 3928)를
 * 돌린다 — 그 안에서 곡이 깔리고, 걸어오고, 그다음에 대사가 뜬다.
 * 말을 걸어서 시작하는 길(`Battles_Trainer`)과 **다른 스크립트**다.
 */
function trySight(): void {
  const header = mapById(mapWorld.mapId)
  const grid = mapWorld.grid
  if (!header || !grid) return
  const p = worldState.player.position
  // ⚠️ **지나온 칸을 전부 묻는다.** 대각선으로 시야의 모서리를 스치면 그 칸에서
  // 눈이 마주칠 자리인데도 판정이 아예 안 돌았다 (좌표 트리거와 같은 갈래)
  for (const tile of sightTrace.advance(p.x, p.z).tiles) {
    if (sightAt(header, grid, tile.x, tile.z)) return
  }
}

/** 그 칸에서 눈이 마주쳤나. 마주쳤으면 다가오는 연출을 걸고 참을 준다 */
function sightAt(
  header: MapHeader, grid: NonNullable<typeof mapWorld.grid>, x: number, z: number,
): boolean {
  const p = worldState.player.position
  // ⚠️ **같은 시야 판정을 두 번 돌린다** — 둘째는 첫 사람을 뺀 채로다
  // (`FindUndefeatedTrainerInSight`의 `knownTrainer`). 그래서 묻는 것을 하나로 묶는다
  const look = (skip: Npc | null) => trainerInSight(
    // ⚠️ **배치표가 아니라 지금 선 칸이다** (`MapObject_GetX`). 순회·배회
    // 유형은 걸어 다니므로 처음 섰던 자리에 없다 — 217번도로 아홉 중 넷이
    // 30칸 넘게 떠나 있었고, 그 넷은 배치표 자리에서 허공을 보고 있었다.
    // 칸 사이를 걷는 중이면 반올림한다(`ambient`의 `partnerTile`과 같은 규약)
    // ⚠️ **다른 층의 트레이너는 못 본다** — 원작 시선은 마지막 칸에서 「사람만 막는다」(`sub_02063F00`의 `|Δy| < 2`)를
    // 요구한다. 판을 주인공 높이로 고르는 아래 `heightAt`만으로는 자전거로드 위 사이클리스트가 다리 밑 땅의 주인공을 봤다
    npcActors.list.filter((a) => !onOtherFloor(a, p.y)).map((a) => ({
      npc: a.info, x: Math.round(a.x), z: Math.round(a.z), facing: a.dir,
    })),
    x, z,
    {
      // 지형·물체·사람이 다 막는다 (`sub_02063E94`의 1·2번 비트)
      blocked: (bx, bz) => grid.isBlocked(bx, bz)
        || obstacleAt(bx, bz) !== null
        || npcActors.list.some((a) =>
          a.visible && Math.round(a.x) === bx && Math.round(a.z) === bz && !onOtherFloor(a, p.y)),
      // ⚠️ **판을 고르는 단서는 주인공의 지금 높이다** — 다리와 그 밑처럼
      // 판이 겹치는 자리에서 어느 층을 읽을지 가른다. 씬이 층을 세는 자리도
      // 같은 값이다 (`MapStreamer`의 `Math.round(p.y)`).
      // 높이 자료가 없는 맵이면 온통 0이라 차도 0이 된다
      heightAt: (bx, bz) => grid.heightAtWorld(bx + 0.5, bz + 0.5, p.y) ?? 0,
    },
    // ⚠️ **이미 이긴 트레이너는 안 덤빈다.** 원작이 `Script_IsTrainerDefeated`로
    // 거른다 — 이게 없으면 이긴 사람 앞을 지날 때마다 다시 싸우게 된다.
    // 배틀 스크립트가 아닌 사람(3000 미만)은 애초에 트레이너가 아니다
    (npc) => npc === skip
      || npc.script === NO_SCRIPT
      || npc.script < SCRIPT_ID_OFFSET_SINGLE_BATTLES
      || fieldScripts.vars.checkFlag(TRAINER_DEFEATED_FLAGS_START + trainerIdOf(npc.script)),
  )
  const seen = look(null)
  if (!seen) return false

  // ⚠️ **더블 트레이너는 짝과 함께 온다** — 짝을 못 찾으면 혼자 온다.
  // 원작의 `FindTrainerPartner`는 같은 트레이너 번호를 가리키는 다른 객체를
  // 찾는데, 우리 배치표에서는 `trainerType`이 같고 아직 안 이긴 이웃이다
  const world = fieldScripts.world
  if (world === null) return false
  const double = fieldScripts.services.trainer?.(trainerIdOf(seen.npc.script))?.double === true
  // 두 마리가 싸울 수 있는가 (`FieldInput_Process` — `Party_HasTwoAliveMons`).
  // ⚠️ **동행이 붙어 있으면 늘 참이다** — 편이 자리 b를 채운다 (`field_control.c` 184)
  const twoAlive = (fieldScripts.services.aliveMons?.() ?? 0) >= 2
    || fieldScripts.vars.checkFlag(SYSTEM_FLAG.hasPartner)
  // ⚠️ **더블 트레이너는 두 마리가 없으면 아예 안 온다** (`FieldSystem_
  // CheckForTrainersWantingBattle` — `isDoubleBattle`이면 `!hasTwoAliveMons`에서
  // 곧장 거짓). 말을 걸면 「포켓몬이 두 마리 필요하다」가 뜨는 그 사람들이다
  if (double && !twoAlive) return false
  // ⚠️ **혼자 오는 트레이너 뒤에 둘째가 있으면 둘이 같이 온다** (`APPROACH_TYPE_VS2`).
  // 원작은 첫 사람을 뺀 채로 시야를 한 번 더 훑어, 둘째가 있으면 트레이너 둘과의
  // 2vs2다 (`trainer_encounter.c` 96~108). 한동안 이 갈래가 없어서 두 사람의 시야가
  // 겹치는 자리에서 한 사람과만 싸우고 다른 한 사람은 그 뒤에 따로 걸어왔다
  const other = !double && twoAlive ? look(seen.npc) : null
  const type = double ? APPROACH_TYPE.doubles
    : other !== null ? APPROACH_TYPE.vs2 : APPROACH_TYPE.singles
  const first: ApproachingTrainer = {
    localID: seen.npc.localID,
    trainerID: trainerIdOf(seen.npc.script),
    direction: seen.facing,
    sightRange: seen.distance,
    type,
  }
  // ⚠️ **적는 것이 스크립트를 시작한 뒤다.** 시작이 `world.reset()`을
  // 부르는데 그 안에서 지우면 첫 명령이 빈 자리를 읽는다
  start(APPROACHING_TRAINER_SCRIPT, header.scripts, seen.npc.localID)
  world.approaching[0] = first
  // ⚠️ **짝은 트레이너 번호가 같은 다른 사람이다** (`FindTrainerPartner`) —
  // 더블 한 쌍은 표에 트레이너 하나로 있고 맵에만 둘이 서 있다. 짝을 못
  // 찾으면 혼자 온다 (원작은 그 자리에서 `GF_ASSERT`로 선다)
  world.approaching[1] = double
    ? partnerOf(seen.npc, first)
    : other !== null
      // 둘째는 **제 시야**로 온다 — 거리와 방향이 제 것이다 (`ApproachingTrainer_Init`)
      ? {
        localID: other.npc.localID,
        trainerID: trainerIdOf(other.npc.script),
        direction: other.facing,
        sightRange: other.distance,
        type,
      }
      : null
  // ⚠️ **머리 위 느낌표가 이 자리에서 뜬다** (`ApproachingTrainerTask_Unk_05`의
  // `ov5_021F5D8C`). 그리는 장치는 진작 있었는데 아무도 안 불러서, 눈이 마주친
  // 트레이너가 말없이 걸어왔다. 걷는 동작 목록이 이 표시의 길이만큼 앞에서
  // 멈춰 서 있다 (`actor/approach`의 `delaySteps(EMOTE_FRAMES)`)
  fieldScripts.services.emote?.(first.localID, 'exclaim')
  // ⚠️ **둘째 트레이너(VS2)의 느낌표는 그 사람이 걸어 나올 때다.** 원작은 느낌표를
  // 다가오는 작업 안에서 띄우고(`ApproachingTrainerTask`), VS2 스크립트는 첫 사람의
  // 말이 끝난 뒤에야 둘째의 작업을 건다 (`Battles_ApproachingTrainerVS2`) —
  // `StartApproachingTrainerTask`가 그 자리에서 띄운다. 더블의 짝은 같이 걸어서 지금이다
  const partner = world.approaching[1]
  if (partner !== null && type === APPROACH_TYPE.doubles) {
    fieldScripts.services.emote?.(partner.localID, 'exclaim')
  }
  return true
}

/**
 * 눈이 마주쳤을 때 도는 공용 스크립트 (`SCRIPT_ID(SINGLE_BATTLES, MAX_TRAINERS)`).
 *
 * ⚠️ **트레이너 번호가 아니다.** 928은 트레이너 표의 끝(`MAX_TRAINERS`)이고,
 * 그 자리에 「다가오는 트레이너」 스크립트가 놓여 있다
 */
const APPROACHING_TRAINER_SCRIPT = SCRIPT_ID_OFFSET_SINGLE_BATTLES + 928

/**
 * 더블 한 쌍의 나머지 하나 (`FindTrainerPartner` · `trainer_encounter.c` 356).
 *
 * ⚠️ **스크립트가 아니라 트레이너 번호로 찾는다.** 둘의 스크립트는 다르다 — 첫 사람이
 * 3000+번호−1, 짝이 5000+번호−1이다(209번도로 쌍둥이 3293·5293). 스크립트가 같기를
 * 바라면 짝이 영영 안 걸려서 한 사람만 걸어오고, 짝의 대사가 비고, `StartTrainerBattle`이
 * 둘째 인자 0으로 열린다. 시야 거리와 방향은 **첫 사람 것을 그대로 쓴다**
 * (`ApproachingTrainer_Init`)
 */
function partnerOf(npc: Npc, first: ApproachingTrainer): ApproachingTrainer | null {
  const id = trainerIdOf(npc.script)
  for (const actor of npcActors.list) {
    if (actor.info.localID === npc.localID) continue
    if (trainerIdOf(actor.info.script) !== id) continue
    const type = actor.info.trainerType
    if (type !== TRAINER_TYPE.normal && type !== TRAINER_TYPE.viewAllDirections) continue
    return { ...first, localID: actor.info.localID }
  }
  return null
}

const sightTrace = new StepTrace()

export function resetSightTile(): void {
  const p = worldState.player.position
  sightTrace.reset(p.x, p.z)
}

/**
 * 스크립트 하나를 건다.
 *
 * @param scriptID 맵 이벤트가 들고 있는 번호. 2000 이상은 공용 구역이다
 * @param mapFile  지금 맵의 스크립트 파일 (`맵 헤더의 scripts`)
 * @param localID  말을 건 상대. `VAR_LAST_TALKED`로 스크립트가 읽는다
 */
export function start(scriptID: number, mapFile: number, localID = 0): boolean {
  const { data, commands, world, vars } = fieldScripts
  if (data === null || commands === null || world === null) return false
  // 막아 둔 스크립트면 우리 안내 한 쪽으로 닫는다 — 돈을 받는 줄보다 앞이어야 한다
  if (refuseDeferredScript(scriptID)) return true

  const target = resolveScript(data.meta, scriptID, mapFile)
  if (!target) return false
  const info = data.meta.files[target.file]
  if (!info || target.entry >= info.entries) return false

  /**
   * ⚠️ **이 맵의 글이 오기 전에는 맵 뱅크를 읽는 스크립트를 안 건다.**
   *
   * 뱅크는 fetch로 오는데(`enterMap`) 원작은 통째로 램에 있다 — 그 틈은
   * 우리한테만 있다. 그 사이에 걸면 **앞 맵의 뱅크로 이 맵의 번호를 읽는다**:
   * 글자는 멀쩡히 나오므로 눈으로는 "번역이 이상한가" 싶게 지나가고, 아직
   * 아무 뱅크도 없으면 빈 창이 한 번 번쩍하고 닫힌다.
   *
   * ⚠️ **제 뱅크를 든 스크립트는 안 막는다.** `target.msg`가 있으면 그쪽으로
   * 갈아 끼우므로 맵 뱅크와 상관이 없다 — 트레이너(3000번대는
   * `TEXT_BANK_COMMON_STRINGS`) · 간판(2500번대) · 숨은 도구(8000번대)가
   * 그렇고, 실측으로 간판 292개 중 262개가 그 길이다. 그걸 같이 막으면
   * **기다릴 이유가 없는 것까지 기다린다.**
   *
   * 막힌 프레임은 그냥 지나간다 — 좌표 트리거와 눈 마주침은 다음 프레임에
   * 다시 보고, 한 번 받은 뱅크는 `gameData`가 들고 있어 두 번째부터는 안 선다
   */
  if (target.msg === null && mapBankPending) return false

  // ⚠️ **변장이 여기서 풀린다** (PARITY §1.15). 원작은 다가오는 연출의 마지막에
  // 이동 유형을 `NONE`으로 갈아 끼운다 (`ApproachingTrainerTask_SwitchMovementTypeNone`)
  // — 그 한 값이 곧 「정체가 드러났다」다. 눈이 마주쳤든 말을 걸었든 그 사람의
  // 스크립트가 도는 순간이므로 자리가 여기 하나면 된다
  if (localID !== 0 && disguiseOf(npcActors.byLocalID.get(localID)) !== null) {
    switchMovementType(localID, MOVEMENT_NONE)
  }

  vars.resetLocals()
  vars.set(VAR_LAST_TALKED, localID)
  setHiddenItemParams(scriptID)
  staleHold = frameInput.held
  world.reset()
  world.target = npcActors.byLocalID.get(localID) ?? null
  world.lastMessage = null
  world.scriptID = scriptID
  world.services = fieldScripts.services

  // ⚠️ **구역마다 글 뱅크가 다르다.** 간판이 대표적이다 — 292개 중 262개가
  // 2500번대(`TEXT_BANK_BG_EVENTS`)라, 맵 뱅크로 읽으면 같은 번호의 엉뚱한
  // 문장이 나온다. 글자는 나오므로 눈으로는 "번역이 이상한가" 싶게 지나간다
  switchBank(target.msg)

  const ctx = new ScriptContext(
    { vars, world, commands: commands.map, common: commonScripts },
    fileBytes(data, target.file), target.file,
  )
  ctx.start(entryOffset(data, target.file, target.entry))
  scriptSpy.start?.({ script: scriptID, file: target.file, entry: target.entry, local: localID })
  fieldScripts.ctx = ctx
  fieldScripts.lastError = null
  return true
}

/**
 * `CallCommonScript`가 부르는 손잡이.
 *
 * 명령 표는 스크립트 자료를 모른다(`commands.ts`는 `ctx.host`만 본다). 파일을
 * 찾고 문맥을 만드는 일은 여기서 한다
 */
const commonScripts: CommonScripts = {
  call(id) {
    const { data, commands, world, vars } = fieldScripts
    if (data === null || commands === null || world === null) return false
    const target = resolveScript(data.meta, id, mapWorld.mapId >= 0 ? currentMapFile() : -1)
    if (!target) return false
    const info = data.meta.files[target.file]
    if (!info || target.entry >= info.entries) return false

    common.busy = true
    common.parentBank = activeBank
    switchBank(target.msg)
    const ctx = new ScriptContext(
      { vars, world, commands: commands.map, common: commonScripts },
      fileBytes(data, target.file), target.file,
    )
    ctx.start(entryOffset(data, target.file, target.entry))
    scriptSpy.start?.({ script: id, file: target.file, entry: target.entry, local: 0, kind: 'call' })
    common.ctx = ctx
    return true
  },
  running: () => common.busy,
}

/** 지금 맵의 스크립트 파일. 공용 구역 밖 번호를 부를 때만 쓴다 */
function currentMapFile(): number {
  return mapById(mapWorld.mapId)?.scripts ?? -1
}
