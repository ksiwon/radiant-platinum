// 도구를 쓰면 실제로 무슨 일이 일어나는가 (PARITY §4.1 · §4.4)
//
// **여는 길이 둘이라 여기 한 벌만 둔다.** 가방에서 고르는 길(`BagScreen`)과
// **등록한 도구를 필드에서 Y로 쓰는 길**(§4.4)이 같은 일을 해야 한다 —
// 원작도 둘 다 도구표의 같은 `fieldUseFunc`로 간다 (`sItemUseFuncs`).
//
// ⚠️ **무엇을 할지 정하는 것은 여기가 아니다.** 그쪽은 `engine/bag/fieldUse`가
// 도구표를 보고 답하고, 여기는 그 답을 **실제로 밟는다**. 나누는 이유는
// 앞쪽이 순수 함수라 시험이 표 전량을 훑을 수 있어서다
import { BIKE_PARTNER_LINE, BIKE_WHY_LINE, bikeBlock, isOnCyclingRoad } from '../../engine/actor/bike'
import { onElevatedBridge } from '../../engine/actor/bridge'
import { SFX } from '../../engine/audio/sfx'
import { azureFluteReady, BLOCKED_LINE_AT } from '../../engine/bag/fieldUse'
import type { FieldContext, FieldItemAction, PartyItemUse } from '../../engine/bag/fieldUse'
import { isRadarGrass } from '../../engine/battle/encounter'
import { isSurfable } from '../../engine/map/zone'
import { mapById, world } from '../../engine/map/world'
import { SYSTEM_FLAG } from '../../engine/script/commands'
import { fieldScripts, frontTile, start as startScript } from '../../engine/script/field'
import { castRod } from '../../scene/fishingSystem'
import { turnOnRadar } from '../../scene/pokeRadar'
import { SCRIPT_VS_SEEKER } from '../../scene/vsSeeker'
import type { MenuScreen as MenuScreenName } from '../../state/menuStore'
import { useSaveStore } from '../../state/saveStore'
import { gameLocale } from '../../state/optionsStore'
import { screenWords } from './screenWords'
import { worldState } from '../../state/worldState'
import { useMenuStore } from '../../state/menuStore'
import { fillMenuText, loadUiText } from '../../data/uiText'
import { DISTRIBUTION_EVENT, DISTRIBUTION_MAGIC, VAR_DISTRIBUTION_EVENT_FIRST } from '../../engine/world/siwon'
import { totalAccessories } from '../../engine/world/fashionCase'
import { totalSeals } from '../../engine/world/sealCase'
import { berryPatchAhead } from '../../scene/berryPatches'
import { beginEscapeRope, beginSweetScent } from '../../scene/fieldMoveTask'
import { withObject } from '../korean'

/** `VAR_0x8000` = `SCRIPT_DATA_PARAMETER_0` */
const SCRIPT_PARAM_0 = 0x8000

/** 가방 뱅크(`TEXT_BANK_BAG`)의 한 줄 알림 넷 — 57 코인 · 92 실 · 93 액세서리·벽지 · 97 BP (`BagContext_FormatUsageMessage`) */
const BAG_MESSAGE_LINE = { coins: 57, seals: 92, fashion: 93, points: 97 } as const
let bagText: string[] | null = null
/** 공용 뱅크(`TEXT_BANK_COMMON_STRINGS`) — 도구를 못 쓰는 일반 거절 한 줄이 여기 있다 */
let commonText: string[] | null = null
/** 가방을 열 때 한 번 받아 둔다 — 알림은 그 자리에서 바로 떠야 한다 */
function prefetchBagText(): void {
  if (bagText === null) void loadUiText('bag').then((t) => { bagText = t }).catch(() => { /* 알림이 빈다 */ })
  if (commonText === null) void loadUiText('common').then((t) => { commonText = t }).catch(() => { /* 알림이 빈다 */ })
}

/**
 * 자전거를 못 타는 까닭의 롬 글 (`BagContext_FormatErrorMessage`). 공용 줄은 주인공 이름이 칸 0이다.
 * 뱅크가 아직 안 왔으면 빈 글이다 — 우리가 지어 쓰지 않는다
 */
function bikeRefusalLine(where: { bank: 'bag' | 'common', line: number }): string {
  const raw = (where.bank === 'bag' ? bagText : commonText)?.[where.line] ?? ''
  return fillMenuText(raw, [useSaveStore.getState().trainer.name])
}

/**
 * 못 쓰는 까닭의 롬 글 (`BagContext_FormatErrorMessage`). 줄 위치는 `BLOCKED_LINE_AT`다.
 * 뱅크가 아직 안 왔을 때만 `why`(대비 문장)로 내려간다
 */
function blockedLineText(action: Extract<FieldItemAction, { kind: 'blocked' }>): string {
  return bikeRefusalLine(BLOCKED_LINE_AT[action.line]) || action.why
}

function bagMessageLine(what: keyof typeof BAG_MESSAGE_LINE): string {
  const save = useSaveStore.getState()
  // 씰은 케이스에 든 총 장수다. 벽지(콘테스트 배경)는 콘테스트가 범위 밖이라 0장이다
  const values = what === 'coins' ? [String(save.coins)]
    : what === 'seals' ? [String(totalSeals(save.sealCase))]
      : what === 'fashion' ? [String(totalAccessories(save.fashionCase)), '0']
        : [String(save.battlePoints)]
  return fillMenuText(bagText?.[BAG_MESSAGE_LINE[what]] ?? '', values)
}

/**
 * 가방 뱅크의 「썼다!」 셋 (`UseItemInBag`) — 61 스프레이 · 63 하얀비드로 · 64 검은비드로.
 *
 * 롬 줄이 주인공 이름(칸 0)과 도구 이름(칸 1)을 받고 조사도 제가 고른다
 * (`{STRVAR_1 8, 1, 2}` — 을/를). ⚠️ **비드로도 「불었다」가 아니라 「썼다」다** —
 * 뒤에 출현률이 어떻게 바뀌었는지가 한 쪽 더 붙는다
 */
const BAG_USED_LINE = { repel: 61, whiteFlute: 63, blackFlute: 64 } as const

function usedLine(what: keyof typeof BAG_USED_LINE, item: string): string {
  const raw = bagText?.[BAG_USED_LINE[what]]
  // 뱅크가 아직 안 왔으면 같은 말을 조사만 골라 짓는다 — 「을(를)」을 찍지 않는다
  if (raw === undefined || raw === '') return `${withObject(item)} 썼다!`
  return fillMenuText(raw, [useSaveStore.getState().trainer.name, item])
}

/**
 * 지금 이 자리의 사정 (`engine/bag/fieldUse`의 `FieldContext`).
 *
 * **여는 길 둘이 같은 값을 봐야 한다** — 가방에서 고르든 Y로 바로 쓰든
 * 「앞에 물이 있는가」·「풀숲에 서 있는가」의 답이 달라지면 안 된다
 */
export function fieldContextNow(evoItems: ReadonlySet<string> | undefined): FieldContext {
  const header = mapById(world.mapId)
  const p = worldState.player
  const grid = world.grid
  const front = frontTile()
  prefetchBagText()
  return {
    mapId: world.mapId,
    mapType: header?.mapType ?? 0,
    berryAhead: berryPatchAhead(front.x, front.z),
    escapeRopeAllowed: header?.escapeRope === 1,
    repelSteps: useSaveStore.getState().steps.repel,
    waterAhead: grid !== null && isSurfable(grid.behavior(front.x, front.z)),
    onBridge: onElevatedBridge(),
    // ⚠️ 레이더는 **선** 칸을 본다 — 낚싯대가 앞 칸을 보는 것과 다르다
    inTallGrass: grid !== null
      && isRadarGrass(grid.behaviorAtWorld(p.position.x, p.position.z)),
    hasPartner: fieldScripts.vars?.checkFlag(SYSTEM_FLAG.hasPartner) === true,
    onBike: p.cycling,
    // VS시커는 신오 본판 위에서만 쓴다 (`MapHeader_IsOnMainMatrix`)
    mainMatrix: header?.matrix === 0,
    // 천계의피리의 문 (`CanUseAzureFlute`) — 명예의 전당 · 아르세우스 배포 표식 · 전국도감 · 창기둥
    azureFluteReady: azureFluteReady({
      mapId: world.mapId,
      gameCompleted: fieldScripts.vars?.checkFlag(SYSTEM_FLAG.gameCompleted) === true,
      arceusEvent: fieldScripts.vars?.get(VAR_DISTRIBUTION_EVENT_FIRST + DISTRIBUTION_EVENT.arceus)
        === DISTRIBUTION_MAGIC[DISTRIBUTION_EVENT.arceus],
      nationalDex: useSaveStore.getState().nationalDex,
    }),
    ...(evoItems === undefined ? {} : { evoItems }),
  }
}

/** 밟는 쪽이 대야 하는 바깥 세계 */
interface ItemActionDeps {
  /** 도구 번호와 그 이름·주머니 */
  readonly item: number
  readonly name: string
  readonly pocket: number
  /** 한 줄 알림. 가방은 바닥줄에, 필드는 대사창에 띄운다 */
  readonly say: (line: string) => void
  /** 개수를 깎는다 */
  readonly consume: (pocket: number, item: number, count: number) => void
  /** 한 단 물러난다. 필드에는 물러날 자리가 없어 아무 일도 안 한다 */
  readonly back: () => void
  /** 화면을 쌓아 올린다 */
  readonly push: (screen: MenuScreenName) => void
  /** 열린 화면을 다 닫는다 */
  readonly closeAll: () => void
  /** 파티에서 먹일 마리를 고르게 연다 */
  readonly openParty: (use: PartyItemUse) => void
}

/**
 * 정해진 갈래를 실제로 밟는다. 무언가 일어났으면 참.
 *
 * ⚠️ **`give`·`pick`은 여기 없다.** 「건네준다」로 열린 가방과 스크립트가
 * 고르라고 연 가방은 도구표의 갈래를 아예 안 보므로 가방 화면이 먼저 가로챈다
 */
export function performItemAction(action: FieldItemAction, deps: ItemActionDeps): boolean {
  switch (action.kind) {
    case 'bike': {
      const header = mapById(world.mapId)
      const p = worldState.player
      // 동행이 있으면 첫 검사에서 막힌다 (`CanUseBicycle`의 `hasPartner`) — 타고 있든 아니든이다
      if (fieldScripts.vars?.checkFlag(SYSTEM_FLAG.hasPartner) === true) {
        deps.say(bikeRefusalLine({ bank: 'bag', line: BIKE_PARTNER_LINE }))
        return false
      }
      const here = world.grid?.behaviorAtWorld(p.position.x, p.position.z) ?? null
      const why = bikeBlock(header, here, p.surfing, p.cycling, isOnCyclingRoad())
      if (why !== null) { deps.say(bikeRefusalLine(BIKE_WHY_LINE[why])); return false }
      p.cycling = !p.cycling
      p.pedalling = 0
      // 올라탈 때만 `SEQ_SE_DP_JITENSYA` — 내릴 때는 `RequestStateWalking`이라 소리가 없다 (`ov5_021DFB54.c:296`)
      if (p.cycling) fieldScripts.services.sound?.playEffect(SFX.BIKE_RIDE)
      deps.back()
      return true
    }
    case 'party':
      deps.openParty(action.use)
      return true
    case 'repel': {
      // `TryUseRepel` — 걸음을 세우고 한 개를 쓴다
      const steps = useSaveStore.getState().steps
      useSaveStore.setState({ steps: { ...steps, repel: action.steps } })
      deps.consume(deps.pocket, deps.item, 1)
      deps.say(usedLine('repel', deps.name))
      return true
    }
    case 'flute':
      // 걸음을 안 센다. 이 맵을 벗어나면 풀린다 (`FieldSystem_InitFlagsWarp`)
      // ⚠️ **피리는 안 줄어든다.** 원작은 가방에서 불 때 `selectedItemCount = 0`으로 두어 버리는 단계
      // (`TrashSelectedItem`)를 건너뛴다 (`applications/bag/main.c:2238-2245·2305`)
      useSaveStore.setState({ flute: action.factor })
      // `FLUTE_FACTOR_USED_BLACK` 1 · `_WHITE` 2 (`engine/bag/fieldUse`의 `fluteFactorOf`)
      deps.say(usedLine(action.factor === 1 ? 'blackFlute' : 'whiteFlute', deps.name))
      return true
    case 'escapeRope':
      // 빙글 돌며 하얗게 덮이고 굴 입구에 선다 (`FieldWarp_InitEscapeRope` · `scene/fieldMoveTask`).
      // 도착해서는 남쪽을 보고 선다 — 원작 들어오는 동작(`sFadeInWarpAnimation`)이 남쪽에서 끝난다
      if (!beginEscapeRope()) { deps.say(screenWords(gameLocale()).noWayBack); return false }
      deps.consume(deps.pocket, deps.item, 1)
      deps.closeAll()
      return true
    case 'honey':
      // 달콤한향기와 같은 과제를 컷인 없이 건다. 하나를 쓰는 것은 가방이다 (`UseHoneyFromMenu`의 `Bag_TryRemoveItem`)
      if (!beginSweetScent(null)) return false
      deps.consume(deps.pocket, deps.item, 1)
      deps.closeAll()
      return true
    case 'fish':
      // 던지는 순간 가방을 닫는다. 원작도 낚싯대를 쓰면 가방이 사라지고
      // 필드 과제(`FieldTask_Fishing`)가 화면을 가져간다
      castRod(action.rod)
      deps.closeAll()
      return true
    case 'screen':
      // 여는 것이 전부인 도구. 쌓아 올려서 B로 돌아온다
      deps.push(action.screen)
      return true
    case 'missing':
      // 이 게임에 없는 계통 (지하통로·포핀·통신). 문장은 `engine/bag/fieldUse`가 통째로 든다
      deps.say(action.messages[gameLocale()])
      return false
    case 'radar':
      // 켜는 순간 가방을 닫는다. 원작도 필드 과제(`RefreshRadarChain`)가
      // 화면을 가져간다 — 배터리가 덜 찼는지는 그쪽이 롬의 대사로 말한다
      turnOnRadar()
      deps.closeAll()
      return true
    case 'vsSeeker':
      // ⚠️ **여기서는 아무것도 안 정한다.** 배터리도, 주위에 누가 있는지도
      // 롬의 스크립트(`SCRIPT_ID(VS_SEEKER, 0)`)가 묻고 제 대사로 답한다 —
      // 우리가 여는 것은 그 스크립트 하나뿐이다 (PARITY §7.9)
      startScript(SCRIPT_VS_SEEKER, mapById(world.mapId)?.scripts ?? -1)
      deps.closeAll()
      return true
    case 'commonScript':
      // 천계의피리가 이 길이다. VS시커와 같다 — **쓸 수 있는지까지 롬이
      // 묻는다.** 창기둥이 아니면 원작이 「뜻이 없을 것 같다」로 닫는다
      //
      // 나무열매 밭 셋(심기 · 물뿌리개 · 퇴비)은 **앞의 밭을 상대로** 걸고 도구 번호를 0x8000에 넣는다
      // (`sub_020685AC` — 앞 객체로 `ScriptManager_Start` · `SCRIPT_DATA_PARAMETER_0` = 도구)
      if (!startScript(action.id, mapById(world.mapId)?.scripts ?? -1, action.localID ?? 0)) return false
      if (action.withItem === true) fieldScripts.vars.set(SCRIPT_PARAM_0, deps.item)
      deps.closeAll()
      return true
    case 'townMap':
      // 보기 전용 타운맵 (`TOWN_MAP_MODE_ITEM`). B로 가방에 돌아온다
      useMenuStore.getState().openTownMap()
      return true
    case 'bagMessage':
      deps.say(bagMessageLine(action.what))
      return true
    case 'mail':
      // ⚠️ **누구에게 지니게 할지부터 고른다** (`ItemUseFunc_Mail`). 글을 다
      // 쓴 뒤가 아니라 앞에서 고르는 것이 원작이고, 그래야 편지에 새길
      // 아이콘 셋(**고른 자리부터 파티 끝까지**)이 정해진다
      deps.openParty('mail')
      return true
    default:
      deps.say(blockedLineText(action))
      return false
  }
}
