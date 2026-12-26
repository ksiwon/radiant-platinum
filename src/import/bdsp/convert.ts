// BDSP 브라우저 변환 (IMPORT.md §12 · §13-6)
//
// 여기가 `AssetAssistant` 폴더에서 glb를 굽는 자리다. 개발 추출기 셋
// (`bdspGlb.py` · `bdspPokemon.py` · `bdspArena.py`)이 하던 일을 Worker 안에서 한다.
//
// ⚠️ **산출물이 580MB다.** 그래서 `Produced` Map에 안 담고 `ctx.emit`으로 하나씩
// 흘려보낸다 (`convertTypes.ts`의 `put`). 모아 뒀다가 넘기면 Worker와 메인이 각각
// 그만큼을 들고, 탭이 죽는다.
//
// ⚠️ **한 벌을 못 구우면 거기서 선다** (`requireAll`). 번들 하나가 같은 폴더에
// 없는 CAB을 가리켜서 열다가 끊기는 것이 실제로 있는데, 그때 쓰는 **다음 후보**는
// 사람 쪽에 마련돼 있다(같은 번호의 필드 번들). 그 후보까지 다 떨어지면 그건
// 넘어갈 일이 아니라 실패다 — 조용히 넘어가면 그 포켓몬·그 무대·그 사람만 빠진
// 설치본이 `ready`로 완료되고, 무엇이 빠졌는지 세는 자가 아무 데도 없다
import { encodePng } from '../platinum/png'
import {
  breathe, check, json, put, requireBdsp,
  type BdspSource, type ConvertContext, type GroupSpec, type Produced,
} from '../platinum/convertTypes'
import { OVERWORLD_MON_KEYS } from '../../engine/actor/overworldMon'
import { EVERY_ARENA } from '../../engine/battle/arena'
import { berryPlantNames } from '../../engine/world/berryPlants'
import { GIMMICK_ANIMATED, GIMMICK_STATIC, gimmickNames } from '../../engine/world/gimmicks'
import {
  HERO_FIELD_CLIPS, NPC_BUNDLE, NPC_RECOLOR, baseBundle, buildOf, clipFilterFor, fieldClipDonor,
  modelFor,
  type NpcModelTable,
} from '../../engine/actor/npcModels'
import { bundleDeps } from './bundleDeps'
import { SPRITE_NAMES } from '../platinum/spriteTable'
import { openEnvironment, type Environment } from './environment'
import { exportModel } from './model'
import { bakeAlbedo } from './albedo'
import { exportArena } from './arena'
import { exportField, movingOf } from './field'
import { findRigs, pathHashes } from './rig'
import { convertBattleFx } from './fx'
import { className, openBundle, readSerializedFile } from './unityfs'
import type { UnityValue } from './typetree'

/** 뿌리 아래 자리들. 실측 덤프 구조 그대로다 (`scan.ts` 머리말) */
const CHARACTERS = 'Characters'
const PERSONS = 'Characters/persons'
const POKEMON_BATTLE = 'Pokemon Database/pokemons/battle'
const POKEMON_COMMON = 'Pokemon Database/pokemons/common'
const ARENA_GROUND = 'Environments/bg/arenas/ground'
/** 실내 방 (docs/orders/VISUAL_20260929.md §5 · `scene/BdspRoom`) */
const ROOMS = 'Environments/prefab_map'
/** 야외 지역 (docs/orders/VISUAL_20260929.md §2 · `scene/BdspField`) */
const FIELDS = 'Environments/fields'
/**
 * 야외 · 던전 재질이 **딴 번들에서** 끌어 쓰는 공용 그림 번들. 유니티 `PPtr`의 `m_FileID`가 0이 아니면 그 파일의 바깥 참조인데, 눈 땅 재질
 * (`M_C_001_Ground_03` · `…_SnowCover_01` · `…_SnowSeam_01` · `…_CliffSnow_01`)의 `_MainTex` · `_LayerTex`가 이 번들의 `snow`(512)를 가리킨다.
 * 이 번들을 같이 열지 않으면 그림이 없는 재질이 되어 눈 땅이 회색 0.9 한 색으로 구워졌다 — 천관산(`d05r0104` · `d05r0105`) · 신오 호수
 * 예지의 호수(`d29r0101` · `d29r0102`) · 키사키(`area009`). 환경이 PathID를 번들 가로질러 찾으므로(`environment.ts`) 그림만 얹으면 된다.
 * 덤프에 이 번들이 없으면 눈 땅만 그림 없이 굽고 나머지는 그대로 굽는다 — 설치가 막히지는 않는다
 */
const COMMON_RESOURCES = 'Dpr/common_resources'
/**
 * 방 그림 긴 변의 상한 — 노드 쪽 `bdspArena.py`의 `ROOM_TEXTURE`와 같아야 한다. 방 255벌을 원본 해상도(512~1024)로 구우면
 * 설치본이 수백 MB 는다
 */
const ROOM_TEXTURE = 512
/** 나무열매 나무 (docs/orders/BATTLE_FX_20261004.md §2 · `scene/BerryPatchProps`) */
const GIMMICK = 'Environments/gimmick'
/** 나무 그림 긴 변의 상한 — 노드 쪽 `bdspArena.py`의 `BERRY_TEXTURE`와 같아야 한다 */
const BERRY_TEXTURE = 256
/** 기믹 그림 긴 변의 상한 — 노드 쪽 `bdspArena.py`의 `GIMMICK_TEXTURE`와 같아야 한다 (원본이 넷은 256 · 꿀나무 512) */
const GIMMICK_TEXTURE = 512
const MASTERDATAS = 'Dpr/masterdatas'
/** 자전거. 오버월드에서 타는 물건이라 인물과 같은 자리에서 굽는다 */
// ⚠️ **`ob1003_00`이 아니다** — 원작이 주인공을 태우는 자전거는 이쪽이다
// (`engine/actor/bike`의 `BIKE` 머리말)
const BIKE = 'Characters/objects/ob1004_00'
/**
 * 길에 떨어진 도구로 서는 몬스터볼 (`scene/ItemBalls`). 원작 그림 87은 빨강·하양이다.
 *
 * ⚠️ **번호 순서로 고르지 않는다 — 텍스처로 확인한 번들이다.** 볼을 든 것은
 * `ob02xx_00` 줄이고 메시·UV 배치가 다 같아 이름(`openball02` · `ballupperSkin`)
 * 으로는 무슨 볼인지 모른다. 구워 윗반구 텍셀 평균(RGB)을 쟀다:
 * `ob0201` 보라에 분홍 혹·M (69,60,85 · 윗뚜껑 158,47,106) = 마스터볼 ·
 * `ob0202` 노랑 H (87,79,55) = 하이퍼볼 · `ob0203` 파랑 (50,78,95) = 슈퍼볼 ·
 * **`ob0204` 빨강 (114,57,59) · 아래 하양 = 몬스터볼**. 첫째(`ob0201`)를 집었을 때는
 * 길마다 마스터볼이 놓였다. `ob0204`에는 윗뚜껑 메시(`balluppertopSkin`)가 없어
 * 삼각형이 1,026개다
 */
export const POKEBALL = 'Characters/objects/ob0204_00'
/**
 * 주인공이 **들고 타는 것들**이 한 번들에 같이 있다.
 *
 * 필드 번들 161벌의 메시 이름을 전수로 훑어 나온 자리다
 * (`.audit/probe/fieldClipCensus.mjs`): 파도타기 몸 `naminori_00_00_BodySkin` ·
 * 공중날기 몸 `sora_00_00_BodyASkin` · 물뿌리개 `fo1013_00_wateringcanSkin` ·
 * 낚싯대 셋 `fo1005~1007_00_roadSkin`. 지금 쓰는 것은 파도타기뿐이다
 */
const PC_PARTS = 'Characters/persons/field/pc_parts'

/**
 * 텍스처 긴 변의 상한.
 *
 * 인물은 그대로 5.07MB인데 256으로 줄이면 2.58MB고 클립까지 빼면 1.06MB다.
 * 포켓몬은 배틀에서 화면을 채우는 크기가 400픽셀 남짓이라 256이면 텍셀이 남는다
 */
const MAX_TEXTURE = 256

/** 배틀에서 쓰는 동작만. 나머지 다섯은 아미티광장·필드용이고 애니 자료의 36%다 */
const BATTLE_CLIPS = /_ba\d\d_/
/** 필드에 서는 몸(`OVERWORLD_MON_KEYS`)은 걷기까지. 종마다 하나씩 있고 본 번들(`common`)에 들었다 */
const FIELD_CLIPS = /_(?:ba\d\d|fi20)_/

/**
 * 쓰러짐 동작 — `PokemonMotion motion=17`(기절 시퀀스 `ee620` · `ee621`)이 트는 `ba41_down01`.
 *
 * ⚠️ **본 번들이 아니라 `battle/animations/<종>_<판>`에 있다.** 그 번들에는 대기 둘째(`waitB`) · 공격 둘째(`buturi02`) ·
 * 아미티광장 돌기(`kw11`)도 같이 들었는데 그것들은 **안 싣는다** — 화면이 한 갈래(`ba10` · `ba20` …)의 첫 클립만 고르므로
 * 실어도 안 쓰이고, 실으면 첫 클립이 바뀔 수 있다. 쓰러짐만 고른다(`monClipFilter`). 잉어킹처럼 그 번들에 아무것도
 * 없는 종도 있다 — 그때는 쓰러짐 없이 굽고 화면이 맞은 자세로 가라앉힌다
 */
const DOWN_CLIP = /_ba41_/

/** 종 하나의 추가 동작 번들 (`pm0025_00_00` → `battle/animations/pm0025_00`). 없으면 `null` */
function monAnimPath(at: Map<string, string>, name: string): string | null {
  return lookup(at, `${POKEMON_BATTLE}/animations/${name.replace(/_\d\d$/, '')}`)
}

/**
 * 본 번들의 배틀 동작 + 추가 번들의 쓰러짐만 남기는 거르개. 추가 번들에서 쓰러짐이 아닌 클립 이름을 빼는 꼴이다 —
 * 노드 추출기(`tools/extract/bdspPokemon.py`의 `clip_filter`)와 같은 규칙이다
 */
export function monClipFilter(extraNames: readonly string[], base: RegExp = BATTLE_CLIPS): RegExp {
  const drop = extraNames.filter((n) => !DOWN_CLIP.test(n))
  if (drop.length === 0) return base
  const esc = (n: string): string => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^(?!(?:${drop.map(esc).join('|')})$).*${base.source}`)
}

/** 종 하나를 굽는 번들들과 클립 거르개 — 본 번들 셋(`monPaths`) 뒤에 추가 동작 번들을 붙인다 */
async function monSources(
  src: BdspSource, at: Map<string, string>, name: string, paths: string[], base: RegExp = BATTLE_CLIPS,
): Promise<{ paths: string[], clipFilter: RegExp }> {
  const anim = monAnimPath(at, name)
  if (anim === null || paths.includes(anim)) return { paths, clipFilter: base }
  const animEnv = await environmentOf(src, [anim])
  if (!animEnv) return { paths, clipFilter: base }
  const names: string[] = []
  for (const e of animEnv.ofType('AnimationClip')) {
    const v = animEnv.readEntry(e) as Props | null
    if (typeof v?.m_Name === 'string') names.push(v.m_Name)
  }
  if (!names.some((n) => DOWN_CLIP.test(n))) return { paths, clipFilter: base }
  return { paths: [...paths, anim], clipFilter: monClipFilter(names, base) }
}

/** 포켓몬 셰이더의 알베도 자리. `_MainTex`도 같이 본다 — 몇몇 이펙트 재질이 그쪽이다 */
const MON_MAIN_PROPS = ['_Col0Tex', '_MainTex'] as const

/** 신오 도감의 마지막 번호 */
const LAST_DEX = 493

type Props = Record<string, UnityValue>

// ── 폴더 다루기 ──────────────────────────────────────────────────────────────

/** 대소문자를 안 따지고 자리를 찾는다. 덤프마다 `Dpr`/`dpr`이 갈린다 */
async function index(src: BdspSource): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const p of await src.list()) out.set(p.toLowerCase(), p)
  return out
}

/**
 * 굽겠다고 센 것 중 **하나라도 빠지면 던진다.**
 *
 * ⚠️ **예전 바닥은 「0개면 던진다」뿐이었다.** 그러면 557종 중 300종이 실패해도
 * 그룹은 성공으로 끝나고 `installer`가 `state: 'ready'`를 적는다 —
 * `required.ts`는 그룹 **이름**만 세고 `integrity.ts`는 **쓴 것이 그대로인지**만
 * 보므로, **안 만들어진 것을 세는 자가 아무 데도 없다.** 화면에는 그 포켓몬만
 * 안 서는 것으로 보이고, 사용자는 그게 고장인지 원래 없는 건지 알 수가 없다.
 *
 * ⚠️ **바닥 수를 지어내지 않는다.** 「적어도 몇 개」가 아니라 **이 덤프에서
 * 굽겠다고 센 수** 그대로를 기준으로 삼는다 — 판이 다른 덤프가 와도 기준이
 * 같이 움직이므로 상수를 다시 재지 않아도 된다.
 *
 * 실측 (Unity 2019.4.27f1 덤프 · `tools/spike/bdspGroups.mjs`로 세 그룹을 다 돌렸다):
 * 포켓몬 557/557 · 무대 30/30 · 사람 108/108(번들 116벌). **셋 다 빠진 것이 없다** —
 * 그래서 「하나라도 모자라면 선다」가 지금 덤프에서 거짓 실패를 안 낸다
 */
/**
 * 굽겠다고 **셀 것이 하나도 없으면** 던진다 — 목록을 덤프에서 세는 그룹(방 · 야외)은 BDSP 폴더가 비었을 때 0개를 「다 구웠다」로 치고
 * 빈 목차를 써서 **설치됨**이 됐다(e2e 09 — 롬만 준 판에서 `rooms=[]` · `fields=[]`). 그러면 나중에 BDSP를 넣어도 다시 안 굽는다
 */
function requireSome(what: string, found: number): void {
  if (found === 0) throw new Error(`BDSP ${what}을 하나도 못 찾았습니다 — 폴더에 없습니다`)
}

function requireAll(what: string, attempted: number, missing: readonly string[]): void {
  if (missing.length === 0) return
  const head = missing.slice(0, 5).join(' · ')
  throw new Error(
    `BDSP ${what} ${String(attempted)}개 중 ${String(missing.length)}개를 못 구웠습니다`
    + ` (${head}${missing.length > 5 ? ' …' : ''})`,
  )
}

const childrenOf = (at: Map<string, string>, dir: string): string[] => {
  const prefix = `${dir.toLowerCase()}/`
  const out: string[] = []
  for (const [lower, real] of at) {
    if (!lower.startsWith(prefix)) continue
    // 바로 아래 것만. 번들은 확장자가 없는 파일이다
    if (lower.indexOf('/', prefix.length) >= 0) continue
    out.push(real)
  }
  return out.sort()
}

const lookup = (at: Map<string, string>, path: string): string | null =>
  at.get(path.toLowerCase()) ?? null

/**
 * 번들 여럿을 한 환경으로. 하나라도 못 읽으면 null.
 *
 * `shared`는 **그림만 빌리는** 번들이다(`COMMON_RESOURCES`) — 재질이 딴 번들의 그림을 가리킬 때 PathID로 찾게 하려는 것이라 그림 오브젝트만 얹는다
 */
async function environmentOf(
  src: BdspSource, paths: readonly string[], shared: readonly string[] = [],
): Promise<Environment | null> {
  const parts: Uint8Array[] = []
  for (const p of paths) {
    const bytes = await src.read(p)
    if (!bytes) return null
    parts.push(bytes)
  }
  const lent: Uint8Array[] = []
  for (const p of shared) {
    const bytes = await src.read(p)
    if (!bytes) return null
    lent.push(bytes)
  }
  if (parts.length === 0) return null
  try { return openEnvironment(parts, lent) } catch { return null }
}

// ── 인물 이름표 ──────────────────────────────────────────────────────────────

/**
 * `tr0001_00_champion_body_col` — 번호 · 판번호 · **갈래** · 부위 · 쓰임.
 *
 * 앞 두 글자가 어느 뭉치인지를 말한다: `tr`은 배틀용 등신, `fc`는 오버월드 치비,
 * `pc`는 주인공 둘
 */
const TEXTURE_NAME = /^(?:tr|fc|pc)\d+_\d+_([A-Za-z][A-Za-z0-9]*)_/

/** 갈래가 아니라 부위·재질을 가리키는 낱말. 이름표로 세면 안 된다 */
const NOT_A_ROLE = new Set(['body', 'face', 'hair', 'wear', 'bag'])

/**
 * 번들 하나에 든 갈래 이름들.
 *
 * ⚠️ **텍스처 픽셀은 안 읽는다.** 이름만 필요한데 285벌을 통째로 디코딩하면
 * 설치가 몇 분 늘어난다. `m_Name`은 타입 트리 맨 앞이라 오브젝트만 훑으면 된다
 */
function tagsOf(bytes: Uint8Array): string[] {
  const found = new Set<string>()
  let bundle
  try { bundle = openBundle(bytes) } catch { return [] }
  for (const node of bundle.nodes) {
    if (/\.res[sS]$/.test(node.path)) continue
    let file
    try {
      file = readSerializedFile(bundle.data.subarray(node.offset, node.offset + node.size))
    } catch { continue }
    for (const o of file.objects) {
      if (className(o.classId) !== 'Texture2D') continue
      let v: UnityValue | null
      try { v = file.read(o) } catch { continue }
      const name = (v as Props | null)?.m_Name
      if (typeof name !== 'string') continue
      const m = TEXTURE_NAME.exec(name)
      if (m && !NOT_A_ROLE.has(m[1]!)) found.add(m[1]!)
    }
  }
  return [...found].sort()
}

/**
 * 어느 번들이 누구인가. 두 뭉치(등신·치비)를 따로 센다.
 *
 * ⚠️ **개발 쪽 `bdspNpc.py`가 만들던 `bdspNpc.json`을 여기서 다시 만든다.**
 * 공개 사용자에게는 그 파일이 없다. 규칙(`engine/actor/npcModels`)은 한 벌이고
 * 재료만 각자 만든다
 */
async function scanPersons(
  ctx: ConvertContext, src: BdspSource, at: Map<string, string>,
): Promise<NpcModelTable> {
  const table: NpcModelTable = {
    battle: { bundles: {}, vocabulary: [] },
    field: { bundles: {}, vocabulary: [] },
  }
  const builds = [['battle', `${PERSONS}/battle`], ['field', `${PERSONS}/field`]] as const
  const total = builds.reduce((a, [, dir]) => a + childrenOf(at, dir).length, 0)
  let done = 0
  for (const [build, dir] of builds) {
    const bundles: Record<string, string[]> = {}
    for (const path of childrenOf(at, dir)) {
      const bytes = await src.read(path)
      const name = path.slice(path.lastIndexOf('/') + 1)
      bundles[name] = bytes ? tagsOf(bytes) : []
      done++
      if (done % 4 === 0) { ctx.onProgress?.(done, total); await breathe(ctx) }
    }
    table[build] = {
      bundles,
      vocabulary: [...new Set(Object.values(bundles).flat())].sort(),
    }
  }
  return table
}

// ── npcModels ────────────────────────────────────────────────────────────────

/**
 * 주인공이면 치비에서 필드 동작을 꿔 온다 (`engine/actor/npcModels`의
 * `HERO_FIELD_CLIPS`). 다른 사람이면 빈 것을 돌려준다.
 *
 * ⚠️ **치비 번들을 통째로 안 연다.** 메시는 다른 번들에 나가 있어서 폴더를 다
 * 열어야 풀리지만(PLAN §16.9), 여기서 쓰는 것은 **Transform 계층과
 * AnimationClip뿐**이고 그 둘은 번들 하나에 다 들어 있다 — 실측으로
 * `fc0001_00` 하나에서 Transform 276개와 클립 56개가 나온다
 */
async function heroFieldClips(
  ctx: ConvertContext, src: BdspSource, at: Map<string, string>, bundle: string,
): Promise<{ clipsFrom?: Environment, borrowOnly?: ReadonlySet<string> }> {
  const donor = fieldClipDonor(bundle)
  if (donor === null) return {}
  const path = lookup(at, `${PERSONS}/field/${donor}`)
  const env = path ? await environmentOf(src, [path]) : null
  await breathe(ctx)
  if (!env) return {}
  return { clipsFrom: env, borrowOnly: new Set(HERO_FIELD_CLIPS) }
}

async function convertNpcModels(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()

  const table = await scanPersons(ctx, src, at)

  /** 후보 차례 → 그 차례를 쓰는 사람. 같은 차례는 한 번만 굽는다 */
  const wanted = new Map<string, readonly string[]>()
  /** 그림 번호 → 후보 번들들. 실제로 구워진 첫 번째가 그 사람이 된다 */
  const bySprite = new Map<number, readonly string[]>()
  for (const [id, name] of Object.entries(SPRITE_NAMES)) {
    const model = modelFor(name, table, Number(id))
    if (!model) continue
    bySprite.set(Number(id), model.bundles)
    wanted.set(model.bundles.join(' '), model.bundles)
  }
  if (wanted.size === 0) throw new Error('BDSP 인물 번들에서 세울 사람을 하나도 못 찾았습니다')

  const jobs = [...wanted.values()].sort((a, b) => a[0]!.localeCompare(b[0]!))
  const made = new Set<string>()
  const broken = new Set<string>()
  let done = 0

  /** 번들 하나. 이미 해 본 것은 다시 안 한다 — 여럿이 같은 몸을 쓴다 */
  const bake = async (bundle: string): Promise<boolean> => {
    if (made.has(bundle)) return true
    if (broken.has(bundle)) return false
    // 다시 칠한 판은 이름에 꼬리가 붙어 있다 — 원본은 꼬리 뗀 그 번들이다
    const path = lookup(at, `${PERSONS}/${buildOf(bundle)}/${baseBundle(bundle)}`)
    // ⚠️ **재질이 딴 번들에 있는 사람이 있다.** 유니티 `PPtr`의 `m_FileID`가 0이
    // 아니면 그 파일의 바깥 참조표를 가리키는데, 드래곤사역사(`tr1029_00`)는
    // 재질 아홉이 다 `objects/ob0204_00`에 있다. 같이 안 얹으면 재질을 못 찾은
    // 껍데기가 통째로 버려지고 배틀에 **캡슐 사람**이 선다 (`model.ts`의
    // 「재질을 못 찾으면」 자리). 어느 번들이 무엇을 가리키는지는 BDSP 번들
    // 매니페스트가 알고, 그 표를 노드 추출기와 **같이 본다**
    // (`bundleDeps` · `tools/extract/npcModels.mjs`)
    const deps = bundleDeps(`persons/${buildOf(bundle)}/${baseBundle(bundle)}`)
      .map((b) => lookup(at, `${CHARACTERS}/${b}`))
      .filter((p): p is string => p !== null)
    const env = path ? await environmentOf(src, [path, ...deps]) : null
    if (!env) { broken.add(bundle); return false }
    try {
      // ⚠️ **몸마다 싣는 것이 다르다** (`clipFilterFor`가 임자다). 등신은
      // 배틀에서 이어 붙는 넷, 주인공은 거기에 걷기·뛰기, 치비는 제 걷기 셋이다 —
      // 치비의 클립 쉰여섯을 다 실으면 한 명이 1.06MB에서 2.58MB가 된다
      // ⚠️ **레이어 색을 갈아 끼우는 표도 노드 추출기와 같이 본다**
      // (`NPC_RECOLOR`). 따로 적으면 개발 서버와 설치본의 사람 색이 갈린다
      const spec = NPC_RECOLOR[bundle]
      const { glb } = await exportModel(env, encodePng, {
        maxSize: MAX_TEXTURE,
        keepClips: true,
        clipFilter: clipFilterFor(bundle),
        ...(spec ? { recolor: spec.paint, ...(spec.drop ? { drop: spec.drop } : {}) } : {}),
        ...(await heroFieldClips(ctx, src, at, bundle)),
      })
      put(ctx, out, `models/npc/${bundle}.glb`, glb)
      made.add(bundle)
      return true
    } catch {
      broken.add(bundle)
      return false
    }
  }

  const missing: string[] = []
  for (const order of jobs) {
    check(ctx)
    // ⚠️ **한 번들에 걸지 않는다.** 어떤 배틀 번들은 같은 폴더에 없는 CAB을
    // 가리켜서 열다가 끊긴다 (`tr1085_00`의 재질). 그때 쓸 다음 후보가 **같은
    // 번호의 필드 번들**이다 — 안 그러면 그 사람만 통째로 사라진다
    let ok = false
    for (const bundle of order) {
      if (await bake(bundle)) { ok = true; break }
    }
    // ⚠️ **후보를 다 떨어뜨린 사람만 센다.** 앞 후보가 깨지는 것은 정상이고
    // 그러라고 순서가 있는 것이다 — 실패는 그 순서가 **끝까지** 빈 때뿐이다
    if (!ok) missing.push(order[0] ?? '?')
    done++
    ctx.onProgress?.(done, jobs.length + 2)
    await breathe(ctx)
  }
  requireAll('인물 모델', jobs.length, missing)

  // ⚠️ **구워 낸 것만 담는다.** 없는 glb를 받으러 가면 그 사람이 판때기로도
  // 안 서고 사라진다
  const sprites: Record<string, string> = {}
  for (const [sprite, order] of [...bySprite].sort((a, b) => a[0] - b[0])) {
    const bundle = order.find((b) => made.has(b))
    if (bundle !== undefined) sprites[String(sprite)] = bundle
  }
  put(ctx, out, 'data/npcModels.json', json(sprites))

  // ⚠️ **사람 말고도 이 그룹이 굽는 것이 넷 있다.** 자전거·몬스터볼·파도타기
  // 몸통·주인공 한 벌이 그것인데, 예전에는 못 구우면 `continue`로 넘어갔다 —
  // 그러면 자전거를 타도 아무것도 안 나오고 길의 도구가 볼 없이 서는데
  // 설치는 성공으로 끝난다. 사람과 같은 잣대로 센다
  const extra: string[] = []

  // 주인공. 화면 쪽이 `models/dawn.glb`로도 받는다
  {
    const path = made.has(NPC_BUNDLE.heroine)
      ? lookup(at, `${PERSONS}/battle/${NPC_BUNDLE.heroine}`)
      : null
    const env = path ? await environmentOf(src, [path]) : null
    if (!env) extra.push(NPC_BUNDLE.heroine)
    else {
      // ⚠️ **클립을 안 싣는다.** 이 파일을 읽는 화면이 없다 — 배틀에도 필드에도
      // 서는 것은 `models/npc/pc0002_00.glb`다 (`playerModelPath`). 노드
      // 추출기(`extract:player`)도 `--no-clips`로 굽는다. 여기만 셋을 실으면
      // 아무도 안 보는 자리에 설치본마다 몇백 KB가 더 실린다
      const { glb } = await exportModel(env, encodePng, {
        maxSize: MAX_TEXTURE, keepClips: false,
      })
      put(ctx, out, 'models/dawn.glb', glb)
    }
  }
  ctx.onProgress?.(jobs.length + 1, jobs.length + 2)
  await breathe(ctx)

  // 자전거와 몬스터볼
  for (const [bundle, name] of [
    [BIKE, 'models/bike.glb'], [POKEBALL, 'models/pokeball.glb'],
    [PC_PARTS, 'models/pcParts.glb'],
  ] as const) {
    const found = lookup(at, bundle)
    const env = found ? await environmentOf(src, [found]) : null
    if (!env) { extra.push(bundle); continue }
    const { glb } = await exportModel(env, encodePng, { maxSize: MAX_TEXTURE, keepClips: false })
    put(ctx, out, name, glb)
  }
  requireAll('사람과 함께 굽는 물건', 4, extra)
  ctx.onProgress?.(jobs.length + 2, jobs.length + 2)
  return out
}

// ── monModels ────────────────────────────────────────────────────────────────

/**
 * 종마다 배틀에서 곱하는 배율 (`PokemonInfo.Catalog.BattleScale`).
 *
 * ⚠️ **모델을 실측 크기로 세우면 안 된다.** 개굴닌자가 0.097m, 레쿠쟈가 10.9m라
 * 한 화면에 같이 세울 수가 없다. BDSP는 종마다 배율을 따로 적어 두었고 그걸로
 * 화면에 드는 크기를 좁힌다 — 우리가 지어낼 값이 아니다
 */
/** 배율표의 열쇠. 폼마다 다를 수 있어서 도감 번호만으로는 부족하다 */
const scaleKey = (dex: number, form: number): number => dex * 100 + form

function battleScales(env: Environment): Map<number, number> {
  const out = new Map<number, number>()
  const spare = new Map<number, number>()
  for (const e of env.ofType('MonoBehaviour')) {
    const v = env.readEntry(e) as Props | null
    if (!v || v.m_Name !== 'PokemonInfo') continue
    const rows = v.Catalog as Props[] | undefined
    if (!rows) continue
    for (const row of rows) {
      const no = row.MonsNo
      const scale = row.BattleScale
      if (typeof no !== 'number' || typeof scale !== 'number') continue
      const value = Math.round(scale * 1000) / 1000
      const form = typeof row.FormNo === 'number' ? row.FormNo : 0
      const key = scaleKey(no, form)
      if (!spare.has(key)) spare.set(key, value)
      // 같은 폼 안에서는 수컷 · 보통색이 우선이다
      if (row.Sex === 0 && row.Rare === 0) out.set(key, value)
    }
    break
  }
  for (const [key, scale] of spare) if (!out.has(key)) out.set(key, scale)
  return out
}

/**
 * 폼이 여럿인 종의 첫 판 번호.
 *
 * ⚠️ **판이 여럿인 종은 `_00`이 없다.** 안농·캐스퐁·테오키스·도롱마담·체리버·
 * 깝질무·트리토돈·로토무·기라티나·쉐이미·아르세우스 열둘이 그렇고, 판 번호가
 * **11부터** 시작한다 — `pm0479_11_00`이 로토무의 기본 모습이다. 그래서
 * 우리 폼 번호는 `판 번호 − 11`이다.
 *
 * 실측으로 그 열둘의 판 수가 원작 폼 수와 하나도 안 틀리고 같다 (안농 28 ·
 * 아르세우스 18 · 로토무 6 · 테오키스 4 · 캐스퐁 4 · 도롱마담 3 · 도롱충이 3 ·
 * 체리버 2 · 조개무지 2 · 트리토돈 2 · 기라티나 2 · 쉐이미 2)
 */
const FORM_BUNDLE_BASE = 11

/**
 * 구울 수 있는 것. `(도감 번호, 폼, 번들 이름)`.
 *
 * 폼도 전부 굽는다 (PARITY §3.4) — 로토무 가전 다섯이 다 같은 모습으로 서면
 * 가전 방이 아무 뜻이 없다
 */
function speciesBundles(at: Map<string, string>): { dex: number, form: number, name: string }[] {
  const battle = new Set(
    childrenOf(at, POKEMON_BATTLE).map((p) => p.slice(p.lastIndexOf('/') + 1)),
  )
  const out: { dex: number, form: number, name: string }[] = []
  for (let dex = 1; dex <= LAST_DEX; dex++) {
    const four = String(dex).padStart(4, '0')
    const plain = `pm${four}_00_00`
    if (battle.has(plain)) { out.push({ dex, form: 0, name: plain }); continue }
    const forms = [...battle].filter((n) => new RegExp(`^pm${four}_\\d\\d_00$`).test(n)).sort()
    for (const name of forms) {
      out.push({ dex, form: Number(name.slice(7, 9)) - FORM_BUNDLE_BASE, name })
    }
  }
  return out
}

/** 그 종의 첫 판이 들고 있는 메시 번들. 폼이 나눠 쓰는 자리다 */
function sharedMesh(at: Map<string, string>, name: string): string | null {
  const want = new RegExp(`^${name.slice(0, 6)}_\\d\\d$`)
  const found = childrenOf(at, POKEMON_COMMON)
    .map((p) => p.slice(p.lastIndexOf('/') + 1))
    .filter((n) => want.test(n))
    .sort()
  return found.length > 0 ? lookup(at, `${POKEMON_COMMON}/${found[0]!}`) : null
}

/**
 * 같은 종의 **세 토막짜리 텍스처 번들 전부** (`pm0115_51_00` 꼴).
 *
 * ⚠️ **색 그림이 다른 판의 번들에 있는 종이 있다.** 캥카(`pm0115_00_00`)의 몸
 * 재질은 `_Col0Tex`로 `pm0115_51_00_BodyA_col`을 가리키는데 그 그림은
 * `common/pm0115_51_00`에 있다 — 셋만 열면 그 재질이 통째로 안 구워지고 조각이
 * **흰색으로 남는다.** 안농도 같다(판 12~38이 판 11의 그림을 나눠 쓴다).
 *
 * ⚠️ **두 토막(`pm0115_00`)은 안 연다.** 그쪽에는 메시가 있어서 다른 판의 몸이
 * 섞인다. 세 토막은 실측으로 `Texture2D`만 들었다.
 *
 * ⚠️ **노드 추출기가 같은 것을 한다** (`tools/extract/bdspPokemon.py`의 `trio`).
 * 여기만 빠져 있어서 설치본의 서른여덟 마리가 흰 조각으로 구워졌고,
 * `run.mjs` ⑮의 넓힌 대조가 그것을 잡았다 (REPAIR §2.2)
 */
function kinTextures(at: Map<string, string>, name: string): string[] {
  const want = new RegExp(`^${name.slice(0, 6)}_\\d\\d_\\d\\d$`)
  return childrenOf(at, POKEMON_COMMON)
    .map((p) => p.slice(p.lastIndexOf('/') + 1))
    .filter((n) => want.test(n))
    .sort()
    .map((n) => lookup(at, `${POKEMON_COMMON}/${n}`))
    .filter((p): p is string => p !== null)
}

/** 바인드 포즈에서 잰 키(m). 종마다 크기가 다른 것을 이걸로 옮긴다 */
function glbHeight(glb: Uint8Array): number {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const jsonLength = view.getUint32(12, true)
  const text = new TextDecoder().decode(glb.subarray(20, 20 + jsonLength))
  const gltf = JSON.parse(text) as {
    meshes: { primitives: { attributes: Record<string, number> }[] }[]
    accessors: { min?: number[], max?: number[] }[]
  }
  let top = -Infinity
  let low = Infinity
  for (const mesh of gltf.meshes) {
    for (const prim of mesh.primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION!]
      if (!acc?.min || !acc.max) continue
      top = Math.max(top, acc.max[1]!)
      low = Math.min(low, acc.min[1]!)
    }
  }
  return Number.isFinite(top - low) ? Math.round((top - low) * 1000) / 1000 : 0
}

/**
 * 종 하나를 열려면 여는 번들들.
 *
 * ⚠️ **번들이 셋으로 갈려 있다.** 배틀 프리팹에 재질·뼈대·동작이 있고 메시와
 * 텍스처는 `pokemons/common` 쪽 번들 둘에 있다. 하나만 열면 「메시가 없다」로
 * 끝나고 그 종이 통째로 빠진다.
 *
 * ⚠️ **메시가 기본 판에만 있는 종이 있다.** 아르세우스·도롱충이·도롱마담·
 * 조개무지·트리토돈이 그렇다 — `common/pm0493_12`가 아예 없고 열여덟 판이
 * `common/pm0493_11` 하나를 나눠 쓴다. 제 것이 없으면 그 종의 첫 판을 연다.
 *
 * ⚠️ **이로치·암컷도 같은 규칙이다** (`tools/extract/bdspPokemon.py`의 `trio`) —
 * 그래서 한 자리에 둔다
 */
function monPaths(at: Map<string, string>, name: string): string[] {
  const stem = name.replace(/_\d\d$/, '')
  const mesh = lookup(at, `${POKEMON_COMMON}/${stem}`) ?? sharedMesh(at, name)
  return [...new Set([
    lookup(at, `${POKEMON_BATTLE}/${name}`),
    mesh,
    lookup(at, `${POKEMON_COMMON}/${name}`),
    // 색 그림이 다른 판에 있는 종이 있다 — 노드와 같은 규칙으로 같이 연다
    ...kinTextures(at, name),
  ].filter((p): p is string => p !== null))]
}

async function convertMonModels(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()

  const master = lookup(at, MASTERDATAS)
  const masterEnv = master ? await environmentOf(src, [master]) : null
  // 배율은 masterdatas가 임자다. 없으면 실측 크기 그대로 선다 — **지어내지 않는다**
  const scales = masterEnv ? battleScales(masterEnv) : new Map<number, number>()

  const todo = speciesBundles(at)
  if (todo.length === 0) throw new Error('BDSP 포켓몬 배틀 번들을 하나도 못 찾았습니다')

  // ⚠️ **평범한 객체에 담으면 차례가 갈린다.** JS는 `JSON.stringify`에서
  // **정수처럼 생긴 열쇠를 먼저** 오름차순으로 내보내고 나머지를 넣은 차례로
  // 내보낸다 — `201`·`202`…를 다 쓴 뒤에야 `201-1`(안농 판 하나)이 나온다.
  // 파이썬 dict는 넣은 차례 그대로라 `201` 다음이 `201-1`이다. 알맹이는 같은데
  // **바이트만 갈려서** ⑮가 붉어졌다. 넣은 차례를 들고 직접 엮는다
  const index2: [string, { file: string, height: number, scale: number }][] = []
  const missing: string[] = []
  let done = 0
  for (const { dex, form, name } of todo) {
    check(ctx)
    // ⚠️ **번들이 셋으로 갈려 있다.** 배틀 프리팹에 재질·뼈대·동작이 있고 메시와
    // 텍스처는 `pokemons/common` 쪽 번들 둘에 있다. 하나만 열면 "메시가 없다"로
    // 끝나고 그 종이 통째로 빠진다
    // 폼 0은 종 번호 그대로다 — 읽는 쪽이 폼을 모르는 자리가 아직 있다
    const key = form === 0 ? String(dex) : `${String(dex)}-${String(form)}`
    const made = await monSources(src, at, name, monPaths(at, name), OVERWORLD_MON_KEYS.has(key) ? FIELD_CLIPS : BATTLE_CLIPS)
    const env = await environmentOf(src, made.paths)
    if (!env) missing.push(name)
    else {
      try {
        const { glb } = await exportModel(env, encodePng, {
          maxSize: MAX_TEXTURE,
          keepClips: true,
          clipFilter: made.clipFilter,
          mainProps: MON_MAIN_PROPS,
        })
        const file = `${key}.glb`
        put(ctx, out, `models/pokemon/${file}`, glb)
        index2.push([key, {
          file,
          height: glbHeight(glb),
          // 폼 배율이 없으면 기본 모습 것으로 떨어진다
          scale: scales.get(scaleKey(dex, form)) ?? scales.get(scaleKey(dex, 0)) ?? 1,
        }])
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, todo.length)
    await breathe(ctx)
  }
  requireAll('포켓몬 모델', todo.length, missing)

  const rows = index2.map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',')
  put(ctx, out, 'models/pokemon/index.json', new TextEncoder().encode(`{"pokemon":{${rows}}}`))
  return out
}

// ── monVariants ──────────────────────────────────────────────────────────────

/**
 * 종·폼·성별·이로치 → 그 모습의 번들 이름과 배율 (`PokemonInfo.Catalog`).
 *
 * BDSP는 모습을 **성별 × 이로치** 네 벌로 나눠 둔다 — `_00_00` 수컷 보통,
 * `_00_01` 수컷 이로치, `_01_00` 암컷 보통, `_01_01` 암컷 이로치
 */
interface MonLook { bundle: string, scale: number, sex: number }

export function pokemonCatalog(env: Environment): Map<string, MonLook> {
  const out = new Map<string, MonLook>()
  for (const e of env.ofType('MonoBehaviour')) {
    const v = env.readEntry(e) as Props | null
    if (!v || v.m_Name !== 'PokemonInfo') continue
    const rows = v.Catalog as Props[] | undefined
    if (!rows) continue
    for (const row of rows) {
      const dex = row.MonsNo
      const bundle = row.AssetBundleName
      if (typeof dex !== 'number' || typeof bundle !== 'string') continue
      const form = typeof row.FormNo === 'number' ? row.FormNo : 0
      const sex = typeof row.Sex === 'number' ? row.Sex : 0
      const rare = typeof row.Rare === 'number' ? row.Rare : 0
      const scale = typeof row.BattleScale === 'number'
        ? Math.round(row.BattleScale * 1000) / 1000
        : 1
      out.set(`${String(dex)}/${String(form)}/${String(sex)}/${String(rare)}`,
        { bundle, scale, sex })
    }
    break
  }
  return out
}

const lookAt = (
  catalog: Map<string, MonLook>, dex: number, form: number, sex: number, rare: number,
): MonLook | undefined =>
  catalog.get(`${String(dex)}/${String(form)}/${String(sex)}/${String(rare)}`)

/**
 * 성별을 안 가리고 그 모습을 찾는다.
 *
 * ⚠️ **성별이 둘이 아니다.** 무성 종은 `Sex`가 2라, 0과 1만 물으면 전기공·
 * 메타몽·폴리곤·프리져 같은 **108종의 이로치가 통째로 빠진다** (실측: 브라우저
 * 449 vs 노드 557). 노드 추출기도 같은 자리에서 성별을 안 가린다
 * (`bdspPokemonVariants.py`의 `catalog_row`)
 */
export function anySex(
  catalog: Map<string, MonLook>, dex: number, form: number, rare: number,
): MonLook | undefined {
  for (const sex of [0, 1, 2, 3]) {
    const hit = lookAt(catalog, dex, form, sex, rare)
    if (hit) return hit
  }
  return undefined
}

/**
 * 구운 그림 이름 → 목차에 쓰는 이름.
 *
 * 재질 이름이 `pm0001_00_01-BodyA01_rare` 꼴이라 첫 `-` 뒤를 떼고 `_rare`를
 * 지운다 — 보통색 재질과 **같은 이름**이 되어야 화면이 갈아 끼울 수 있다
 * (`tools/extract/bdspPokemonVariants.py`의 `material_suffix`와 같은 규칙)
 */
export function variantSuffix(name: string): string {
  const at = name.indexOf('-')
  const tail = at < 0 ? name : name.slice(at + 1)
  return tail.endsWith('_rare') ? tail.slice(0, -'_rare'.length) : tail
}

/**
 * 이로치 색과 암컷 몸.
 *
 * ⚠️ **이로치는 그림만 굽는다.** 몸도 동작도 보통색과 같아서 glb를 한 벌 더
 * 구우면 수백 MB가 그대로 는다 — 알베도만 굽고 화면이 갈아 끼운다
 * (`scene/battle/monModel`). **암컷은 재질 칸 자체가 다른 벌이 있어서** 그런
 * 종만 glb로 굽는다 (실측 94종).
 *
 * ⚠️ **노드 추출기와 같은 규칙이다** (`tools/extract/bdspPokemonVariants.py`).
 * 그림 바이트는 인코더가 달라 안 같고(`platinum/png` 머리말) 목차는 같아야 한다
 */
async function convertMonVariants(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()

  const master = lookup(at, MASTERDATAS)
  const masterEnv = master ? await environmentOf(src, [master]) : null
  if (!masterEnv) throw new Error('BDSP masterdatas를 못 찾았습니다')
  const catalog = pokemonCatalog(masterEnv)
  if (catalog.size === 0) throw new Error('masterdatas에 PokemonInfo.Catalog가 없습니다')
  const scales = battleScales(masterEnv)

  const todo = speciesBundles(at)
  if (todo.length === 0) throw new Error('BDSP 포켓몬 배틀 번들을 하나도 못 찾았습니다')

  const shiny = new Map<string, Record<string, string>>()
  const female = new Map<string, { file: string, height: number, scale: number }>()
  const femaleShiny = new Map<string, { file: string, height: number, scale: number }>()
  let done = 0

  /** 암컷 한 벌. 제 그림이 없으면 수컷 그림 번들을 함께 연다 */
  const bakeFemale = async (
    key: string, label: string, look: MonLook, fallback: string,
  ): Promise<{ file: string, height: number, scale: number } | null> => {
    const paths = monPaths(at, look.bundle)
    if (lookup(at, `${POKEMON_COMMON}/${look.bundle}`) === null) {
      const spare = lookup(at, `${POKEMON_COMMON}/${fallback}`)
      if (spare !== null && !paths.includes(spare)) paths.push(spare)
    }
    const made = await monSources(src, at, look.bundle, paths)
    const env = await environmentOf(src, made.paths)
    if (!env) return null
    try {
      const { glb } = await exportModel(env, encodePng, {
        maxSize: MAX_TEXTURE,
        keepClips: true,
        clipFilter: made.clipFilter,
        mainProps: MON_MAIN_PROPS,
      })
      const file = `variants/${label}/${key}.glb`
      put(ctx, out, `models/pokemon/${file}`, glb)
      return { file, height: glbHeight(glb), scale: look.scale }
    } catch {
      return null
    }
  }

  for (const { dex, form } of todo) {
    check(ctx)
    const key = form === 0 ? String(dex) : `${String(dex)}-${String(form)}`
    const male = lookAt(catalog, dex, form, 0, 0) ?? anySex(catalog, dex, form, 0)
    // 무성 종은 여기서 성별을 안 가려야 나온다
    const rare = lookAt(catalog, dex, form, male?.sex ?? 0, 1) ?? anySex(catalog, dex, form, 1)

    if (rare) {
      const env = await environmentOf(src, monPaths(at, rare.bundle))
      if (env) {
        const textures: Record<string, string> = {}
        for (const mat of bakeAlbedo(env, { maxSize: MAX_TEXTURE, mainProps: MON_MAIN_PROPS })) {
          const suffix = variantSuffix(mat.name)
          const file = `models/pokemon/variants/shiny/${key}/${suffix}.png`
          put(ctx, out, file, await encodePng(mat.pixels, mat.width, mat.height))
          textures[suffix] = file
        }
        if (Object.keys(textures).length > 0) shiny.set(key, textures)
      }
    }

    // ⚠️ **대부분의 암컷은 수컷 것을 그대로 쓴다.** 번들 이름이 같으면 BDSP가
    // 모습을 안 바꾼 것이므로 굽지 않는다 — 실측으로 다른 것이 94종뿐이다
    const she = lookAt(catalog, dex, form, 1, 0)
    if (she && male && she.bundle !== male.bundle) {
      const made = await bakeFemale(key, 'female', she, male.bundle)
      if (made) {
        female.set(key, made)
        const sheRare = lookAt(catalog, dex, form, 1, 1)
        if (sheRare && rare) {
          const shinyMade = await bakeFemale(key, 'female-shiny', sheRare, rare.bundle)
          if (shinyMade) femaleShiny.set(key, shinyMade)
        }
      }
    }

    done++
    ctx.onProgress?.(done, todo.length)
    await breathe(ctx)
  }

  if (shiny.size === 0) throw new Error('이로치 그림을 하나도 못 구웠습니다')

  // ⚠️ **폼이 기본 색을 나눠 쓰는 자리가 있다** — 안농 글자와 재질만 다른 폼들.
  // 그 폼에도 열쇠를 남겨야 구운 glb마다 짝이 있다
  for (const { dex, form } of todo) {
    if (form === 0) continue
    const key = `${String(dex)}-${String(form)}`
    const base = shiny.get(String(dex))
    if (!shiny.has(key) && base) shiny.set(key, base)
  }
  // 배율이 목록에 없으면 종의 배율표로 떨어진다 — 지어내지 않는다
  for (const group of [female, femaleShiny]) {
    for (const [key, entry] of group) {
      const [d, f] = key.split('-')
      if (entry.scale === 1) {
        entry.scale = scales.get(scaleKey(Number(d), Number(f ?? 0))) ?? 1
      }
    }
  }

  // ⚠️ **키 차례를 파이썬과 맞춘다.** 노드 쪽은 `sort_keys=True`라 **글자순**인데
  // JS의 `JSON.stringify`는 정수처럼 생긴 키를 먼저 숫자순으로 낸다 — 알맹이가
  // 같아도 바이트가 갈려 ⑮가 붉어진다 (`convertMonModels`에서 겪은 자리다)
  //
  // ⚠️ **안쪽 표도 글자순이다** — `sort_keys`는 모든 깊이에 걸린다. 이로치 그림 표는 구운 차례(`BodyA01` · `BodyA03` ·
  // `BodyA02`)로 들어오므로 여기서 다시 줄 세운다
  const sorted = (m: Map<string, unknown>): string =>
    `{${[...m.keys()].sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(m.get(k))}`).join(',')}}`
  const byName = (t: Record<string, string>): Record<string, string> =>
    Object.fromEntries(Object.entries(t).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  const manifest = `{"female":${sorted(female)},"femaleShiny":${sorted(femaleShiny)}`
    + `,"shiny":${sorted(new Map([...shiny].map(([k, v]) => [k, { textures: byName(v) }])))}`
    + ',"version":1}'
  put(ctx, out, 'models/pokemon/variants/index.json', new TextEncoder().encode(manifest))
  return out
}

// ── arenas ───────────────────────────────────────────────────────────────────

/**
 * 구워야 할 무대들.
 *
 * ⚠️ **목록을 여기 적지 않는다.** 어느 배경이 어느 무대를 쓰는지는
 * `engine/battle/arena`가 유일한 임자다. 한 벌 더 적어 두면 표에 무대를 붙인 날
 * 굽는 것을 빠뜨리고, 그러면 그 배경을 쓰는 맵에서만 배틀이 빈 땅 위에 열린다
 */
export function arenaFiles(): string[] {
  return [...new Set(EVERY_ARENA.map((a) => a.file))].sort()
}

async function convertArenas(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()

  const files = arenaFiles()
  const made: string[] = []
  const missing: string[] = []
  let done = 0
  for (const file of files) {
    check(ctx)
    const name = file.replace(/\.glb$/, '')
    const path = lookup(at, `${ARENA_GROUND}/${name}`)
    const env = path ? await environmentOf(src, [path]) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb } = await exportArena(env, encodePng, { name, arena: true })
        put(ctx, out, `models/arena/${file}`, glb)
        made.push(file)
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, files.length)
    await breathe(ctx)
  }
  requireAll('배틀 무대', files.length, missing)
  put(ctx, out, 'models/arena/index.json', json({ arenas: made }))
  return out
}

// ── berry plants ─────────────────────────────────────────────────────────────
//
// **나무열매 나무를 BDSP 입체로** (docs/orders/BATTLE_FX_20261004.md §2). 열매마다 한 벌(`kino001`~`kino064`)과 싹(`kinoseeding`)이다.
// 무대와 같은 꼴(정적 메시 + 재질)이라 무대 변환기로 굽되, 뿌리 아래 자식(`Miki` · `Hana` · `Mi`)마다 노드를 따로 둔다 —
// 실행 쪽이 성장 단계에 맞는 노드만 켠다. 노드 쪽 `bdspArena.py --berries`와 같은 목록이다

async function convertBerryPlants(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()
  const names = berryPlantNames()
  const made: string[] = []
  const missing: string[] = []
  let done = 0
  for (const name of names) {
    check(ctx)
    const path = lookup(at, `${GIMMICK}/${name}`)
    const env = path ? await environmentOf(src, [path]) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb } = await exportArena(env, encodePng, { name, maxSize: BERRY_TEXTURE, groups: true, premultiplied: true, plant: true })
        put(ctx, out, `models/berry/${name}.glb`, glb)
        made.push(name)
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, names.length)
    await breathe(ctx)
  }
  requireAll('나무열매 나무', names.length, missing)
  put(ctx, out, 'models/berry/index.json', json({ berries: made.sort() }))
  return out
}

// ── gimmicks ─────────────────────────────────────────────────────────────────
//
// **필드 기믹을 BDSP 입체로** (docs/orders/BATTLE_FX_20261004.md §8 · `engine/world/gimmicks`). 바위깨기 · 풀베기 · 눈덩이 · 괴력은
// 정적 메시라 나무열매와 같은 길(무대 변환기 · 재질 색), 꿀나무는 뼈와 흔들림 클립이 있어 인물 변환기로 굽는다 — 클립 이름은
// `FieldEventEntity`의 이름표(`Wait` · `Move01~03`)다. 노드 쪽 `bdspArena.py --gimmicks`와 같은 목록이다

async function convertGimmicks(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()
  const names = gimmickNames()
  const made: string[] = []
  const missing: string[] = []
  let done = 0
  for (const name of names) {
    check(ctx)
    const path = lookup(at, `${GIMMICK}/${name}`)
    const env = path ? await environmentOf(src, [path]) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb } = GIMMICK_ANIMATED.includes(name)
          ? await exportModel(env, encodePng, { maxSize: GIMMICK_TEXTURE, keepClips: true, entityClips: true })
          : await exportArena(env, encodePng, { name, maxSize: GIMMICK_TEXTURE, groups: true, premultiplied: true, plant: true })
        put(ctx, out, `models/gimmick/${name}.glb`, glb)
        made.push(name)
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, names.length)
    await breathe(ctx)
  }
  requireAll('필드 기믹', GIMMICK_STATIC.length + GIMMICK_ANIMATED.length, missing)
  put(ctx, out, 'models/gimmick/index.json', json({ gimmicks: made.sort() }))
  return out
}

// ── rooms ────────────────────────────────────────────────────────────────────
//
// **실내를 BDSP 방으로** (docs/orders/VISUAL_20260929.md §5). 방 번들은 무대와 같은 꼴(정적 메시 + 재질)이라 무대 변환기로 굽는다.
// 짝은 실행 때 맺는다(`scene/BdspRoom`의 `roomFor`) — 여기서는 번들 전부를 굽는다. 노드 쪽 `bdspArena.py --rooms`와 같은 목록이다

/** 방 번들 이름들 — `prefab_map` 바로 아래 파일 */
export function roomBundles(paths: Iterable<string>): string[] {
  const head = `${ROOMS.toLowerCase()}/`
  const out: string[] = []
  for (const p of paths) {
    const key = p.toLowerCase()
    if (!key.startsWith(head)) continue
    const rest = key.slice(head.length)
    // 던전(`d##`)은 여기서 안 굽는다 — 인스턴싱과 공용 그림으로 따로 굽는다(`convertDungeons`). 노드 쪽 `bdspArena.py`의 `DUNGEON`과 같다
    if (rest !== '' && !rest.includes('/') && !rest.startsWith('d')) out.push(rest)
  }
  return [...new Set(out)].sort()
}

async function convertRooms(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()
  const names = roomBundles(at.keys())
  requireSome('실내 방', names.length)
  const made: string[] = []
  const missing: string[] = []
  let done = 0
  for (const name of names) {
    check(ctx)
    const path = lookup(at, `${ROOMS}/${name}`)
    const env = path ? await environmentOf(src, [path]) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb } = await exportArena(env, encodePng, { name, maxSize: ROOM_TEXTURE, motion: true, moving: movingOf, rigging: { find: findRigs, hashes: pathHashes } })
        put(ctx, out, `models/room/${name}.glb`, glb)
        made.push(name)
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, names.length)
    await breathe(ctx)
  }
  requireAll('실내 방', names.length, missing)
  put(ctx, out, 'models/room/index.json', json({ rooms: made }))
  return out
}

// ── dungeons ─────────────────────────────────────────────────────────────────
//
// **던전을 BDSP로** (docs/orders/VISUAL_20260930.md §1). 호수 · 숲 · 동굴 · 탑 138벌(`prefab_map/d##…`)이다. 방과 같은 자리
// (원작 칸 좌표 · 행렬 원점)에 서지만 굽는 법은 야외다 — 숲 · 동굴은 같은 나무 · 바위를 수백 번 세우므로 인스턴싱(`field.ts`)을 쓴다.
//
// ⚠️ **그림은 던전끼리 한 벌이다.** 던전마다 실으면 464MB이고 그중 약 ⅔가 같은 그림의 사본이다(쓰임 4,735 · 고유 983). 구운 픽셀이
// 같은 그림은 `models/dungeon/tex/{해시}.png` 한 장으로 두고 glb가 그 주소를 가리킨다 — 모두 156MB(glb 116 · 그림 407장 40).
// 해시는 픽셀의 SHA-1이라 굽는 차례와 상관없이 같은 이름이 나온다. ⚠️ **개발 산출물도 이 함수가 만든다** (`tools/spike/bdspGroups.mjs`)

/** 던전 번들 이름들 — `prefab_map` 바로 아래의 `d…` */
export function dungeonBundles(paths: Iterable<string>): string[] {
  const head = `${ROOMS.toLowerCase()}/`
  const out: string[] = []
  for (const p of paths) {
    const key = p.toLowerCase()
    if (!key.startsWith(head)) continue
    const rest = key.slice(head.length)
    if (/^d\d/.test(rest) && !rest.includes('/')) out.push(rest)
  }
  return [...new Set(out)].sort()
}

/** 픽셀 → 공용 그림 이름. 크기까지 넣어 잰다 — 같은 바이트가 다른 모양일 수 있다 */
export async function textureKey(rgba: Uint8Array, width: number, height: number): Promise<string> {
  const head = new TextEncoder().encode(`${String(width)}x${String(height)}:`)
  const all = new Uint8Array(head.byteLength + rgba.byteLength)
  all.set(head); all.set(rgba, head.byteLength)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', all))
  return [...digest.subarray(0, 10)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function convertDungeons(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()
  const names = dungeonBundles(at.keys())
  requireSome('던전', names.length)
  const made: { name: string, box: [number, number, number, number] }[] = []
  const missing: string[] = []
  const pooled = new Set<string>()
  const share = async (rgba: Uint8Array, width: number, height: number): Promise<string> => {
    const key = await textureKey(rgba, width, height)
    if (!pooled.has(key)) {
      pooled.add(key)
      put(ctx, out, `models/dungeon/tex/${key}.png`, await encodePng(rgba, width, height))
    }
    return `tex/${key}.png`
  }
  let done = 0
  for (const name of names) {
    check(ctx)
    const path = lookup(at, `${ROOMS}/${name}`)
    const common = lookup(at, COMMON_RESOURCES)
    const env = path ? await environmentOf(src, [path], common ? [common] : []) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb, stat } = await exportField(env, encodePng, { name, maxSize: ROOM_TEXTURE, share })
        put(ctx, out, `models/dungeon/${name}.glb`, glb)
        made.push({ name, box: stat.box })
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, names.length)
    await breathe(ctx)
  }
  requireAll('던전', names.length, missing)
  put(ctx, out, 'models/dungeon/index.json', json({ dungeons: made }))
  return out
}

// ── fields ───────────────────────────────────────────────────────────────────
//
// **야외를 BDSP 지역으로** (docs/orders/VISUAL_20260929.md §2 · `field.ts`). 지역 번들(`area###` · 대습지 `safari`)마다 glb 하나다.
// 배틀 배경용 `battle001`은 뺀다. ⚠️ **개발 산출물도 이 함수가 만든다** (`tools/spike/bdspGroups.mjs fields --out public`) —
// 파이썬 짝이 없으므로 두 굽는 쪽이 갈릴 자리가 없다

/** 야외 지역 번들 이름들 */
export function fieldBundles(paths: Iterable<string>): string[] {
  const head = `${FIELDS.toLowerCase()}/`
  const out: string[] = []
  for (const p of paths) {
    const key = p.toLowerCase()
    if (!key.startsWith(head)) continue
    const rest = key.slice(head.length)
    if (/^(area\d+|safari)$/.test(rest)) out.push(rest)
  }
  return [...new Set(out)].sort()
}

async function convertFields(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  const out: Produced = new Map()
  const names = fieldBundles(at.keys())
  requireSome('야외 지역', names.length)
  const made: { name: string, box: [number, number, number, number] }[] = []
  const missing: string[] = []
  let done = 0
  for (const name of names) {
    check(ctx)
    const path = lookup(at, `${FIELDS}/${name}`)
    const common = lookup(at, COMMON_RESOURCES)
    const env = path ? await environmentOf(src, [path], common ? [common] : []) : null
    if (!env) missing.push(name)
    else {
      try {
        const { glb, stat } = await exportField(env, encodePng, { name, maxSize: ROOM_TEXTURE })
        put(ctx, out, `models/field/${name}.glb`, glb)
        made.push({ name, box: stat.box })
      } catch { missing.push(name) }
    }
    done++
    ctx.onProgress?.(done, names.length)
    await breathe(ctx)
  }
  requireAll('야외 지역', names.length, missing)
  put(ctx, out, 'models/field/index.json', json({ fields: made }))
  return out
}

// ── motionTiming ─────────────────────────────────────────────────────────────
//
// **때리는 순간은 종마다 다르다.** 한 박자로 때리면 모부기도 리아코도 같은 때에
// 부딪히는데, 공식 리메이크는 종마다 타격 프레임을 적어 두었다 —
// `battle_masterdatas`의 `BattleDataTable.MotionTimingData` 1,008줄이다. 모부기는
// 물리 25프레임, 리아코는 14프레임이다.
//
// ⚠️ **단위는 30프레임/초다.** 표는 프레임 번호만 주고 초를 안 준다. 클립 길이와
// 견주는 것으로는 못 가른다 — 30fps로 읽든 60fps로 읽든 465종이 465종 다 클립
// 안에 든다. 가른 것은 **돌진의 정점**이다: `ba20` 클립에서 뿌리 뼈가 제자리에서
// 제일 멀리 나간 시각을 재어 표와 견주면, 454종 중 410종이 30fps 쪽에 더 가깝다
// (중앙 오차 0.23초 대 0.52초).

const BATTLE_MASTERDATAS = 'Battle/battle_masterdatas'
/** 표가 적어 둔 프레임 번호의 단위 */
const MOTION_FPS = 30
/** 폼 번호를 종 번호에 붙일 때 쓰는 자릿수. 폼이 100을 넘지 않는다 */
const FORM_BASE = 100

/** 표의 칸 이름 → 우리 동작 이름 (`scene/battle/monModel.MOTION`) */
const MOTION_FIELDS = {
  physical: 'Buturi01',
  special: 'Tokusyu01',
  cry: 'Cry',
  enter: 'LandingFall',
} as const

/** `BattleDataTable`의 `MotionTimingData` 줄들 */
function motionRows(env: Environment): Props[] {
  for (const e of env.ofType('MonoBehaviour')) {
    const v = env.readEntry(e) as Props | null
    if (!v || v.m_Name !== 'BattleDataTable') continue
    const rows = v.MotionTimingData as Props[] | undefined
    if (rows) return rows
  }
  throw new Error('battle_masterdatas에 BattleDataTable이 없습니다')
}

async function convertMotionTiming(ctx: ConvertContext): Promise<Produced> {
  const src = requireBdsp(ctx)
  const at = await index(src)
  ctx.onProgress?.(0, 2)

  const path = lookup(at, BATTLE_MASTERDATAS)
  const env = path ? await environmentOf(src, [path]) : null
  if (!env) throw new Error(`${BATTLE_MASTERDATAS} 번들을 못 읽었습니다`)
  const rows = motionRows(env)
  check(ctx)
  ctx.onProgress?.(1, 2)
  await breathe(ctx)

  const byKey = new Map<number, Props[]>()
  for (const row of rows) {
    const mons = row.MonsNo, form = row.FormNo
    if (typeof mons !== 'number' || typeof form !== 'number') continue
    const key = mons * FORM_BASE + form
    const group = byKey.get(key)
    if (group) group.push(row)
    else byKey.set(key, [row])
  }
  if (byKey.size === 0) throw new Error('MotionTimingData가 비어 있습니다')

  // ⚠️ **성별 칸을 버리기 전에 여기서 다시 센다.** 지금은 남녀가 다른 조합이
  // 0개라 버려도 되는데, 표가 바뀌면 그때 알아야 한다 — 조용히 첫 줄만 쓰면
  // 암컷만 다른 박자로 때리는 종이 생겨도 아무도 모른다
  const fields = Object.keys(rows[0] ?? {}).filter((k) => !['MonsNo', 'FormNo', 'Sex'].includes(k))
  let split = 0
  for (const group of byKey.values()) {
    if (group.length > 1 && fields.some((f) => group[0]![f] !== group[1]![f])) split++
  }
  if (split > 0) throw new Error(`성별로 값이 갈리는 조합이 ${String(split)}개다 — 성별을 버리면 안 된다`)

  const frames: Record<string, number[]> = {}
  for (const key of [...byKey.keys()].sort((a, b) => a - b)) {
    const row = byKey.get(key)![0]!
    frames[String(key)] = Object.values(MOTION_FIELDS).map((f) => {
      const v = row[f]
      if (typeof v !== 'number') throw new Error(`${f} 칸이 숫자가 아니다`)
      return v
    })
  }
  ctx.onProgress?.(2, 2)

  return new Map([
    ['data/motionTiming.json', json({
      fps: MOTION_FPS, order: Object.keys(MOTION_FIELDS), frames,
    })],
  ])
}

// ── 그룹 표 ──────────────────────────────────────────────────────────────────

export const BDSP_GROUPS: readonly GroupSpec[] = [
  {
    name: 'npcModels',
    outputs: ['models/npc/{번들}.glb', 'models/dawn.glb', 'models/bike.glb', 'models/pokeball.glb',
      'models/pcParts.glb', 'data/npcModels.json'],
    converter: 1,
    convert: convertNpcModels,
  },
  {
    name: 'monModels',
    outputs: ['models/pokemon/{도감}[-{폼}].glb', 'models/pokemon/index.json'],
    converter: 1,
    convert: convertMonModels,
  },
  {
    name: 'arenas',
    outputs: ['models/arena/{무대}.glb', 'models/arena/index.json'],
    converter: 1,
    convert: convertArenas,
  },
  {
    name: 'berryPlants',
    outputs: ['models/berry/{kino번호}.glb', 'models/berry/kinoseeding.glb', 'models/berry/index.json'],
    converter: 1,
    convert: convertBerryPlants,
  },
  {
    // 바위깨기 · 풀베기 · 괴력 바위 · 꿀나무 · 눈덩이 (docs/orders/BATTLE_FX_20261004.md §8 · DATA.md §2.17.9)
    name: 'gimmicks',
    outputs: ['models/gimmick/{번들}.glb', 'models/gimmick/index.json'],
    converter: 1,
    convert: convertGimmicks,
  },
  {
    // 포획 · 내보내기 · 기술 이펙트 — 원작 파티클 프리팹 그대로 (docs/orders/BATTLE_FX_20261004.md §4 · `import/bdsp/fx.ts`)
    name: 'battleFx',
    outputs: ['data/fx/prefab/{프리팹}.json', 'data/fx/tex/{그림}.png', 'data/fx/tex/index.json', 'data/fx/seq/{시퀀스}.json', 'data/fx/model/ew121_egg00.glb', 'data/fx/model/substitute_doll.glb', 'data/fx/index.json'],
    converter: 1,
    convert: convertBattleFx,
  },
  {
    name: 'rooms',
    outputs: ['models/room/{방}.glb', 'models/room/index.json'],
    converter: 1,
    convert: convertRooms,
  },
  {
    name: 'fields',
    outputs: ['models/field/{지역}.glb', 'models/field/index.json'],
    converter: 1,
    convert: convertFields,
  },
  {
    name: 'dungeons',
    outputs: ['models/dungeon/{던전}.glb', 'models/dungeon/tex/{해시}.png', 'models/dungeon/index.json'],
    converter: 1,
    convert: convertDungeons,
  },
  {
    name: 'motionTiming',
    outputs: ['data/motionTiming.json'],
    converter: 1,
    convert: convertMotionTiming,
  },
  /**
   * 이로치 색과 암컷 몸 (PLAN §16.10 · `scene/battle/monModel`).
   *
   * ⚠️ **늘 굽는다 — 필수 그룹이다** (`install/required.ts`). 노드 산출물 실측
   * 3,369개 · 246.8MB(이로치 그림 3,180 · 63.2MB, 암컷 몸 94 · 91.6MB, 암컷
   * 이로치 몸 94 · 91.7MB, 목차 1)로 설치에서 제일 무거운 축이지만, 빠지면
   * 이로치가 배틀에 **평범한 색으로 서고** 암컷 몸 94종이 수컷 몸으로 선다 —
   * 색 판정은 원작대로 도는데(`isShiny`) 화면만 그것을 못 보인다.
   * 필수 목록에 두는 것이 이미 깐 사람에게 이 그룹을 굽게 하는 길이기도 하다
   * (`required.ts`의 `particles` 옆 ⚠️)
   */
  {
    name: 'monVariants',
    outputs: ['models/pokemon/variants/shiny/{도감}[-{폼}]/{재질}.png',
      'models/pokemon/variants/female[-shiny]/{도감}[-{폼}].glb',
      'models/pokemon/variants/index.json'],
    converter: 1,
    convert: convertMonVariants,
  },
]
