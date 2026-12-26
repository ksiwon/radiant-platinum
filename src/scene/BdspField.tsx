// 야외를 **BDSP 지역**으로 세운다 (docs/orders/VISUAL_20260929.md §2)
//
// 원작 야외는 저폴리 지형에 64px 안팎의 그림이라 가까이서 보면 벽 · 나무 · 언덕이 미완성으로 읽힌다(배포판에서 짚였다). BDSP는
// 같은 신오를 입체로 다시 지었다 — `Environments/fields`의 지역 13벌 + 대습지(`models/field/*.glb` · `import/bdsp/field.ts`).
//
// ⚠️ **좌표를 옮기지 않는다.** BDSP 야외는 원작 월드 좌표 그대로다(x만 뒤집혀 있고 변환기가 되돌린다) — 떡잎마을 집이 같은 칸에
// 서고 땅 높이도 같다(`field.ts` 머리말). 충돌 · 높이 · 워프 · 사람은 원작 자료가 그대로 쥔다 — 이 층은 그림만이다.
//
// ⚠️ **지역 통째로 받는다.** 한 지역이 260칸 사방이라 청크처럼 쪼개지 않는다. 플레이어 둘레(`reachFor`)에 상자가 걸리는 지역만 세운다
//
// ⚠️ **떼어도 곧바로 버리지 않는다** (`held`). 집에 들어가면 지역이 다 떨어지는데, 버리면 나올 때마다 20~36MB짜리 지역 glb를
// 처음부터 다시 받고 풀었다 — 덮개가 걷힌 뒤 마을이 몇 초 비었다. 뗀 지역은 `HELD`벌까지 쥐었다가 다시 붙이고, 밀려날 때만
// 버린다(`disposeTree` — 40b5d6b의 규칙: 쥐고 있는 것은 이 `HELD`벌로 묶인다)
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, Fog, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3,
  type AnimationClip, type Group, type Material, type Object3D,
} from 'three'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import {
  cameraPosition, color, cos, dot, float, mix, normalize, positionWorld, pow, saturate, time,
  transformNormalToView, vec3,
} from 'three/tsl'
import { assets } from '../data/providers/assetProvider'
import { worldState } from '../state/worldState'
import { cameraSubject, firstPersonView } from '../engine/actor/camera'
import { fieldFade, isGround, type FieldFade } from './fieldFade'
import { bdspLights, type BdspLights } from './bdspLights'
import { repaintStains } from './roomStains'
import { projectGround } from './bdspProjection'
import { disposeTree } from './disposeTree'
import { bdspFailed, bdspReady, bdspVersion, noteBdspAttached, subscribeBdsp, useBdspMark } from './bdspReady'
import { ALWAYS_ASYNC, beginAsyncPipelines, settleAsyncPipelines } from './asyncPipelines'
import { SEA_LEVEL, seaRects } from './seaApron'
import { trackWater, untrackWater } from './waterLevel'
import { holdBdspDoors } from './DoorAnimations'
import { holdBdspSigns } from './ObjectProps'
import { liveMotion, liveMotionMaterials, type BdspMotion } from './bdspMotion'
import { FieldFx } from './FieldFx'
import { applyVariants, variantNodes, type VariantNode } from './fieldVariants'
import { fieldScripts } from '../engine/script/field'
import { DAY } from './fx/sky'
import { applyLayoutFixes } from './bdspLayoutFixes'
import { splitInstances } from './instanceCells'
import { liftGateFloors } from './gateFloor'
import { revealGradually, type Reveal } from './fieldReveal'
import { hideTreesOnPath } from './treesOnPath'
import { loadedGrid } from './worldData'

const loader = new GLTFLoader()

/**
 * 지역을 세우는 거리(칸) — **안개가 다 덮는 거리**에 카메라 몫을 더한 것이다.
 *
 * ⚠️ **안개보다 가까이서 세우면 뿅 하고 튀어나온다.** 한동안 80칸이었는데 낮 안개(38~130칸)가 80칸에서 46%, 밤(26~100칸)이
 * 73%만 덮어서, 지역 경계 쪽으로 걸으면 산 · 숲이 반쯤 보이는 자리에서 한 프레임에 생겨났다. 안개 끝(`fog.far` — 시간대 ×
 * 날씨 배율 · `MapStreamer`)에서 세우면 생기는 순간이 안개 속이다. 3인칭 카메라가 주인공 뒤 9칸 남짓이라 그만큼 더 본다(`CAMERA_SLACK`).
 *
 * 실측 (바깥 워프 · 사람 1,477자리 · 지역 상자까지 곧은 거리): 80칸이면 평균 3.15지역(최대 6 · glb 합 평균 87MB),
 * 140칸이면 평균 4.95지역(최대 8 · 평균 136MB 최대 228MB)이다
 */
export function reachFor(fogFar: number): number {
  return Math.min(fogFar, DAY.fogFar) + CAMERA_SLACK
}
/** 3인칭 카메라가 주인공보다 앞서 보는 몫 (칸) */
const CAMERA_SLACK = 10
/** 이미 선 지역은 이만큼 더 멀어져야 뗀다 — 경계에서 반 초마다 붙였다 뗐다 하지 않게 */
const KEEP_SLACK = 16

interface FieldEntry { name: string, box: readonly [number, number, number, number] }

let index: Promise<readonly FieldEntry[]> | null = null
/** 구워 둔 지역들 (`models/field/index.json`). 없는 설치본이면 빈 목록 — 그때는 원작 그림 그대로다 */
function fieldIndex(): Promise<readonly FieldEntry[]> {
  index ??= assets().text('models/field/index.json')
    // ⚠️ **대습지(`safari`)는 안 세운다** — 상자가 (22~104, 24~128)라 바깥 좌표가 아니다(제 행렬의 좌표로 보인다). 짝을 재기 전까지 뺀다
    .then((t) => ((JSON.parse(t) as { fields?: FieldEntry[] }).fields ?? []).filter((f) => /^area\d+$/.test(f.name)))
    .catch(() => [])
  return index
}

/** 이 자리(칸)에서 지역 상자까지 곧은 거리 — 상자 안이면 0 */
export function boxDistance(box: FieldEntry['box'], x: number, z: number): number {
  return Math.hypot(Math.max(box[0] - x, 0, x - box[2]), Math.max(box[1] - z, 0, z - box[3]))
}

/** 지금 세울 지역 이름들 — 새로 세우는 것은 `reach` 안, 이미 선 것(`was`)은 `reach + KEEP_SLACK` 안 */
export function pickFields(
  fields: readonly FieldEntry[], x: number, z: number, reach: number, was: readonly string[],
): string[] {
  return fields
    .filter((f) => boxDistance(f.box, x, z) <= (was.includes(f.name) ? reach + KEEP_SLACK : reach))
    .map((f) => f.name).sort()
}

/** 이름들을 이 자리에서 가까운 지역부터 줄 세운다 */
export function nearestFirst(fields: readonly FieldEntry[], names: readonly string[], x: number, z: number): string[] {
  const far = (n: string): number => {
    const f = fields.find((e) => e.name === n)
    return f ? boxDistance(f.box, x, z) : Infinity
  }
  return [...names].sort((a, b) => far(a) - far(b) || (a < b ? -1 : 1))
}

/**
 * 이보다 가까운(칸) 지역만 덮개가 기다리고, 먼 지역은 가까운 것이 다 선 **뒤에** 받기 시작한다.
 *
 * 야외 이어하기는 둘레 지역 넷 안팎(벌마다 11~29MB)을 한꺼번에 받고 풀고 구웠다. 넷이 서로 밀어 발밑 지역까지 늦게 서고, 덮개는 넷을
 * 다 기다리다 시한(12초)에 걷혔다. 60칸이면 낮 안개(38~130칸)에 4분의 1쯤 잠겨 있어, 그 너머가 뒤에 서도 튀어나오는 느낌이 적다
 */
export const CLOSE_REACH = 60

/** 가까운 지역들 — 맨 앞(발밑)은 아무리 멀어도 든다. `near`는 거리순이다 (`nearestFirst`) */
export function closeFields(fields: readonly FieldEntry[], near: readonly string[], x: number, z: number): string[] {
  return near.filter((n, i) => {
    const f = fields.find((e) => e.name === n)
    return i === 0 || (f !== undefined && boxDistance(f.box, x, z) <= CLOSE_REACH)
  })
}

/**
 * 지역 하나의 파이프라인을 기다리는 상한 — 넘으면 남은 것은 동기로 굽는다 (`asyncPipelines`).
 *
 * ⚠️ 세우는 거리가 안개 끝(`reachFor` · 낮 140칸)이 되자 213번도로에서 지역 여섯을 한 번에 세우며 GPU 프로세스가 20초 넘게
 * 멎었다 — 파이프라인 367개를 첫 프레임에 동기로 구운 탓이었다(자바스크립트는 그동안 idle · `.audit/probe/saveFreeze.mjs`).
 * 지역마다 비동기로 굽게 한 뒤로 멎지 않는다. 하나씩 세우는 차례는 두지 않는다 — 뒤쪽 지역이 덮개 상한(12초)을 넘겨 서서
 * story가 반쯤 선 213번도로를 쟀다
 */
const FIELD_COMPILE_CAP_MS = 8_000

/** 세울 지역과 그중 가까운 것 */
interface Picked { near: readonly string[], close: readonly string[] }
const NO_FIELDS: Picked = { near: [], close: [] }

/**
 * 지금 세울 지역 이름들 — 바깥(행렬 0)에서 플레이어 둘레에 걸리는 것. 반 초마다 다시 본다(걷는 동안 지역 경계를 넘는다)
 */
export function useBdspFields(outdoor: boolean): { fields: readonly FieldEntry[] } & Picked {
  const [fields, setFields] = useState<readonly FieldEntry[]>([])
  const [picked, setPicked] = useState(NO_FIELDS)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    let alive = true
    void fieldIndex().then((f) => { if (alive) setFields(f) })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (!outdoor || fields.length === 0) { setPicked(NO_FIELDS); return }
    const pick = (): void => {
      const p = worldState.player.position
      // 안개는 `MapStreamer`가 시간대 · 날씨로 매 프레임 맞춘다 — 그 값을 그대로 읽는다. 아직 없으면 낮 안개
      const fog = scene.fog as { far?: number } | null
      const reach = reachFor(fog?.far ?? DAY.fogFar)
      setPicked((was) => {
        const want = pickFields(fields, p.x, p.z, reach, was.near)
        // 가까운 지역부터 붙인다 — 먼저 붙인 것이 먼저 풀린다.
        // ⚠️ **집합이 같아도 거리순은 다시 맞춘다.** 맨 앞(`bdspShowing`이 보는 열쇠)이 「가장 가까운 지역」이어야 하는데, 집합이 안
        // 바뀌면 처음 줄 세운 채 남아 걷다가 이웃 지역이 더 가까워져도 앞이 안 바뀌었다. 순서가 같으면 같은 배열을 돌려준다
        const sorted = nearestFirst(fields, want, p.x, p.z)
        const close = closeFields(fields, sorted, p.x, p.z)
        return sorted.join() === was.near.join() && close.join() === was.close.join() ? was : { near: sorted, close }
      })
    }
    pick()
    const id = setInterval(pick, 500)
    return () => { clearInterval(id) }
  }, [outdoor, fields, scene])
  return { fields, ...picked }
}

/**
 * 창빛 · 조명 줄기 · 입구 빛 — 더해지는 빛으로 (`BdspRoom`과 같은 규칙).
 * `GuideLight` · `StreetLight` · `OutLight` · `PokeCenLight`는 줄기가 아니다 — 앞이 `_`가 아니라서 안 걸린다
 */
export const isLightShaft = (m: Material): boolean =>
  /_(Window|Spot)?Light_\d/.test(m.name) || /EntranceLight/.test(m.name)

// ── 풀 · 꽃 ──────────────────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ **1인칭에서 풀포기가 새까만 실루엣이었다** (I-p05-4 · I-p12-5 · I-p19-6 · I-p08-19). 굽는 쪽(`import/bdsp/arena.ts`)은
// 모든 재질을 양면(`doubleSided`)으로 싣는데, three는 양면 재질의 **뒷면에서 법선을 뒤집는다**(`negateOnBackSide`). 풀 판의
// 법선은 처음부터 위를 본다 — 지역 13벌을 재 보면 `ComGrass_01_1`은 세운 삼각형 144개가 전부 위 법선이다(굽는 쪽은 원작
// 법선을 x만 뒤집어 그대로 싣는다 — `field.ts`). 뒤에서 보면 그 법선이 아래로 뒤집혀
//
//   · 위에서 오는 빛(해 · 채움 · 뒤채움)이 0이 되어 반구 빛의 땅 색만 남고 — 아래 보는 면은 윗면의 11.8%다(`fx/sky`의 `faceLight`)
//   · 그림자를 찾는 자리도 그 법선을 따라(`ShadowNode`의 `normalWorld × normalBias`) **땅 밑**으로 내려가 땅의 그림자에 든다
//
// 3인칭(위에서 내려다본다)에서는 앞면만 보여 초록이고, 눈높이에서 돌아서면 검었다. `GimGrass`처럼 옆 법선인 잎은 해를 등진
// 쪽이 같은 꼴로 검다.
//
// 그래서 풀 · 꽃 재질만 노드 재질로 옮겨 **법선을 월드 위쪽으로 박는다**(`normalNode`는 뒷면 뒤집기를 안 탄다 — 물과 같은 길).
// 풀은 그림자도 **안 드리운다** — 두께 없는 판이 저와 옆 포기를 가렸다. 받기는 그대로 둔다: 나무 · 건물 그늘의 풀은 그늘이어야
// 하고, 법선이 위라 그림자 찾는 자리도 땅 위에 남는다.
//
// ⚠️ **알파 컷 · 양면으로 고르지 않는다.** 지역 재질 이름 430벌 중 360벌이 `MASK`이고 1,473벌 모두 양면이다 — 집 · 땅 ·
// 절벽까지 걸린다. 이름으로 고른다. 땅에 깔린 풀(`CliffGrass` · `PondGrass` · `GrassSeam`)은 땅이라 그대로, 나무(`Tree_*`)는
// 줄기와 잎이 한 재질이라 그대로다.
//
// 거울 인스턴스(행렬식 < 0)는 앞뒤가 바뀌어 같은 꼴로 검을 수 있지만 지역 13벌 59,644자리 중 0이다(시험이 잰다)

/** 풀포기 · 꽃 · 잎 재질 — 세운 판이라 법선을 위로 박는다 */
export const isFoliage = (m: Material): boolean => /_(Com|Gim)Grass_|Flower_\d|_Leaf_\d/.test(m.name)

/** 풀의 법선 — 월드 위쪽. 재질마다 같은 노드를 나눠 쓴다 */
export const FOLIAGE_NORMAL = transformNormalToView(vec3(0, 1, 0))

/** 풀 재질 하나 — 그림 · 색 · 컷 · 양면은 그대로, 법선만 위로 */
export function foliageMaterial(was: Material): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial().copy(was)
  // ⚠️ `NodeMaterial.copy`는 `alphaTest`를 놓친다 — `Material`의 접근자(`_alphaTest`)라 제 원형에도, 제 속성에도 없다.
  // 안 옮기면 풀이 오려지지 않고 네모 판으로 선다
  m.alphaTest = was.alphaTest
  m.normalNode = FOLIAGE_NORMAL
  return m
}

/**
 * `root` 아래 풀 · 꽃 재질을 갈아 끼우고 그 메시는 그림자를 안 드리운다. 같은 재질을 나눠 쓰는 메시는 새 재질도 나눠 쓴다.
 * 갈아 끼운 수를 돌려준다
 */
export function liveFoliage(root: Object3D): number {
  const swapped = new Map<Material, MeshStandardNodeMaterial>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (!list.some((x) => x instanceof MeshStandardMaterial && isFoliage(x))) return
    const next = list.map((x) => {
      if (!(x instanceof MeshStandardMaterial) || !isFoliage(x)) return x
      let n = swapped.get(x)
      if (!n) { n = foliageMaterial(x); swapped.set(x, n) }
      return n
    })
    o.material = Array.isArray(o.material) ? next : next[0]!
    o.castShadow = false
  })
  for (const old of swapped.keys()) old.dispose()
  return swapped.size
}

// ── 물 ───────────────────────────────────────────────────────────────────────────────────────────────────
//
// BDSP 물 셰이더는 `_WaterColor`(물 빛) · `_SkyColor`(비친 하늘) · `_FresnelPower`로 그린다. 변환기(`import/bdsp/arena.ts`)는
// `_Color`만 실어서 물이 반사도 움직임도 없는 무광 판(roughness 0.9)이 됐고, 도로의 강(`R_2xx_Water_01`)은 `_Color`가 흰색이라
// 하얀 판, 용암은 `_Color`가 물과 같아 파란 판이었다. 1인칭 물가에서 「파란 장판」으로 읽혔다(`Water`의 머리말이 피하려던 그림).
//
// 그래서 물 재질만 이름으로 골라 갈아 끼운다: 빛깔은 아래 표(원작 재질 값), 결은 매끈하게(`WATER_ROUGHNESS`), 물결은 셰이더 시계로
// 노멀만 흔든다. **발광은 되살리지 않는다** — 물의 `_EmissionColor` 흰색 × 4.8은 반사에 쓰는 값이라 켜면 하얗게 탄다(`arena.ts`).
//
// 값의 출처: `raw/AssetAssistant/Environments/{fields,prefab_map}`의 재질을 UnityPy로 읽었다. 같은 이름은 어느 번들에서나 값이 같다
// (물 13종 · 번들 1~26개씩 · 갈래 1)

interface WaterLook {
  /** `_WaterColor` (선형) */
  water: readonly [number, number, number]
  /** `_SkyColor` (선형) */
  sky: readonly [number, number, number]
  /** `_FresnelPower` — 클수록 비스듬히 볼 때만 하늘이 비친다 */
  fresnel: number
  /** `_TimeScale` — 물결이 흐르는 빠르기와 방향. 없으면 1 */
  pace: number
}

const RIVER: WaterLook = { water: [0, 0.427, 1], sky: [0.269, 0.719, 1], fresnel: 3.5, pace: 0.5 }

/** 물 재질 이름 → 원작 값 */
export const WATER_LOOKS: Readonly<Record<string, WaterLook>> = {
  M_C_001_Water_03: { water: [0.228, 0.368, 0.65], sky: [0.41, 0.802, 1], fresnel: 3.5, pace: 1 },
  M_C_001_SeaWater_01: { water: [0, 0.281, 0.736], sky: [0.099, 0.718, 1], fresnel: 6, pace: 1 },
  M_C_001_SeaWater_03: { water: [0.012, 0.205, 0.62], sky: [0.099, 0.718, 1], fresnel: 3, pace: 0.5 },
  M_C_001_LakeWater_01: { water: [0.064, 0.175, 0.32], sky: [0.759, 0.925, 1], fresnel: 1, pace: 1.25 },
  M_C_001_Lava_01: { water: [1, 0.647, 0], sky: [0.406, 0.148, 0.094], fresnel: 7, pace: 1 },
  M_D_060_Water_01: { water: [0.149, 0.411, 0.736], sky: [0.133, 0.157, 0.274], fresnel: 1.2, pace: 1 },
  M_R_205_Water_01: RIVER,
  M_R_206_Water_01: RIVER,
  M_R_208_Water_01: RIVER,
  M_R_209_Water_01: RIVER,
  M_R_210_Water_01: RIVER,
  M_R_211a_Water_01: { ...RIVER, water: [0.157, 0.395, 1] },
  M_R_212_Water_01: { ...RIVER, pace: -0.75 },
}

/** 물의 결. 원작 셰이더는 반사 지도로 반짝이는데 우리에게는 그 지도가 없다 — 해 반사만 남도록 매끈하게 */
export const WATER_ROUGHNESS = 0.15
/** 물의 금속성 — 조금만. 올리면 비칠 환경이 없어 물이 검어진다 */
export const WATER_METALNESS = 0.08

/**
 * 물결 셋 — `[방향(라디안), 파장(칸), 기울기, 초당 마루 수]`. 앞의 둘은 원작 그림 경로의 물(`Water`의 `WAVES` — 진폭 0.055 ·
 * 0.032칸)과 같은 결이고(기울기 = 진폭 × 2π / 파장), 셋째는 해가 잘게 부서지도록 더한 잔물결이다
 */
const RIPPLES: readonly (readonly [number, number, number, number])[] = [
  [0.0, 5.5, 0.063, 0.42],
  [2.1, 2.9, 0.069, 0.63],
  [4.0, 1.1, 0.05, 0.9],
]

/** 이 재질을 물로 다시 그릴 값. 물이 아니면 `null` */
export function waterLookOf(m: Material): WaterLook | null {
  return WATER_LOOKS[m.name] ?? null
}

/** 물 재질 하나 — 원작 빛깔에 하늘 반사와 흐르는 물결 */
export function waterMaterial(was: Material, look: WaterLook): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial()
  m.name = was.name
  m.side = was.side
  m.roughness = WATER_ROUGHNESS
  m.metalness = WATER_METALNESS
  const p = positionWorld.xz
  let dx: Node<'float'> = float(0)
  let dz: Node<'float'> = float(0)
  for (const [dir, length, slope, crests] of RIPPLES) {
    const ax = Math.cos(dir), az = Math.sin(dir)
    const k = (2 * Math.PI) / length
    const phase = p.x.mul(ax * k).add(p.y.mul(az * k)).sub(time.mul(2 * Math.PI * crests * look.pace))
    const c = cos(phase).mul(slope)
    dx = dx.add(c.mul(ax))
    dz = dz.add(c.mul(az))
  }
  const normal = normalize(vec3(dx.negate(), 1, dz.negate()))
  m.normalNode = transformNormalToView(normal)
  const view = normalize(cameraPosition.sub(positionWorld))
  const glance = pow(float(1).sub(saturate(dot(normal, view))), look.fresnel)
  m.colorNode = mix(color(...look.water), color(...look.sky), glance)
  return m
}

/**
 * 수면을 내리는 깊이(월드 단위 · 2cm).
 *
 * ⚠️ **부두 땅과 수면이 같은 높이다.** 해변시티 부두(C08)는 흙 바닥과 바다 판이 한 평면에 겹쳐 갈색 · 파란 가로 줄무늬가
 * 번갈아 졌고, 밤에는 바다가 이겨 선원이 물 위에 선 것처럼 보였다. 물 판은 땅 밑으로 이어 깔려 있으므로 조금 내려도 물가에 틈이
 * 안 생긴다 — 안개 끝(130칸)에서도 깊이 결이 1cm라 2cm면 땅이 늘 이긴다
 */
export const WATER_SINK = 0.02

const sinkScale = new Vector3()
/** 물 메시를 월드 아래로 `WATER_SINK`만큼 — 한 번만 */
function sinkWater(o: Object3D): void {
  if (o.userData.waterSink === true) return
  o.userData.waterSink = true
  if (o.parent) o.parent.getWorldScale(sinkScale)
  else sinkScale.set(1, 1, 1)
  o.position.y -= WATER_SINK / (sinkScale.y || 1)
  o.updateMatrix()
}

/**
 * `root` 아래 물 재질을 갈아 끼운다. 같은 재질을 나눠 쓰는 메시는 새 재질도 나눠 쓴다. 버린 재질은 놓는다.
 * 갈아 끼운 수를 돌려준다.
 *
 * ⚠️ **물은 그림자를 드리우지도 받지도 않는다.** 부르는 쪽(`BdspField` · `BdspRoom` · `BdspDungeon`)이 메시마다 그림자를 켠 뒤에
 * 부르므로 여기서 끈다. 두께 없는 수면이 저에게 그림자를 드리워 파이트에어리어 바다에 가로 줄무늬가 졌다(I-p18-6).
 * 그곳 바다 두 판(area014 메시 34 · 83)은 y 0.5에서 (32~92, 8~36)이 겹치지만 같은 재질이라 한 노드 재질을 나눠 쓴다 —
 * 색은 월드 자리와 눈으로만 정해지므로(`waterMaterial`) 어느 판이 이겨도 같은 픽셀이다
 */
export function liveWater(root: Object3D): number {
  const swapped = new Map<Material, MeshStandardNodeMaterial>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (!list.some((x) => waterLookOf(x) !== null)) return
    const next = list.map((x) => {
      const look = waterLookOf(x)
      if (!look) return x
      let n = swapped.get(x)
      if (!n) { n = waterMaterial(x, look); swapped.set(x, n) }
      return n
    })
    o.material = Array.isArray(o.material) ? next : next[0]!
    o.castShadow = false
    o.receiveShadow = false
    sinkWater(o)
    trackWater(o)
  })
  for (const old of swapped.keys()) old.dispose()
  return swapped.size
}

/** 주인공의 어느 높이를 겨누는가 — `PropFade`의 `AIM_HEIGHT`와 같다 */
const AIM = 1.2

/** 지역 하나가 세운 것들 — 떼었다 다시 붙일 때 그대로 되쓴다 */
interface Built {
  scene: Group
  fade: FieldFade
  lights: BdspLights
  /** 가장 낮은 땅 (`lowestGround`) — 안개 바닥이 쓴다 */
  low: number | null
  /** 이야기가 갈아 끼우는 물체 (`fieldVariants`) — 224번도로 `R224b` */
  variants: VariantNode[]
  /** 풍차 회전 · 석탄 더미 클립 (`bdspMotion`) */
  motion: BdspMotion
}

/** 이야기 깃발 하나를 읽는다 — 판 표식(`fieldVariants`)이 쓴다 */
const storyFlag = (id: number): boolean => fieldScripts.vars.checkFlag(id)

/** 뗀 지역을 이만큼(벌) 쥐고 있는다 — 집 한 채 드나드는 사이 둘레 지역(대개 1~2벌)이 남는다 */
export const HELD = 2
/** 쥐고 있는 지역 — 앞이 오래된 것 */
const held = new Map<string, Built>()

/** 뗀 지역을 쥔다. `HELD`벌이 넘으면 가장 오래된 것을 버린다 */
export function holdField(name: string, built: Built, drop: (b: Built) => void = dropBuilt): void {
  held.delete(name)
  held.set(name, built)
  while (held.size > HELD) {
    const [oldest, b] = held.entries().next().value as [string, Built]
    held.delete(oldest)
    drop(b)
  }
}

/** 쥐고 있던 지역을 꺼낸다 — 없으면 `null` */
export function takeField(name: string): Built | null {
  const b = held.get(name) ?? null
  held.delete(name)
  return b
}

/** 쥐고 있는 지역 이름들 — 오래된 것부터 */
export function heldFields(): string[] {
  return [...held.keys()]
}

function dropBuilt(b: Built): void { b.motion.dispose(); untrackWater(b.scene); disposeTree(b.scene) }

function build(scene: Group, animations: readonly AnimationClip[] = [], name = ''): Built {
  // 원작 칸과 어긋나게 지은 자리를 먼저 맞춘다 — 그림자 · 물 · 흐림 · 간판 자리(`holdBdspSigns`)가 맞춘 씬을 본다
  applyLayoutFixes(name, scene)
  // 원작 걷는 칸에 선 나무 · 바위를 걷는다 (`treesOnPath`) — 지역 glb는 월드 좌표라 오버월드 격자로 고른다
  const overworld = loadedGrid(0)
  if (overworld) hideTreesOnPath(scene, overworld)
  // 관문이 걷혀도 바닥은 남긴다 — 흐림(`fieldFade`)보다 먼저
  liftGateFloors(scene)
  // 사본의 자리를 다 고친 뒤, 묶음을 쥐는 것들(흐림 · 문 · 간판)보다 먼저 나눈다
  splitInstances(scene)
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.receiveShadow = true
    o.castShadow = true
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of mats) {
      if (!isLightShaft(m)) continue
      m.blending = AdditiveBlending
      m.transparent = true
      m.depthWrite = false
      m.opacity = 0.35
      o.castShadow = false
    }
  })
  liveWater(scene)
  liveFoliage(scene)
  // 흐르는 그림 · 바람 흔들림 — 물 · 풀 **뒤**에 (`liveMotionMaterials`). 흐림(`fieldFade`) · 빛(`bdspLights`)보다 먼저라 그쪽이 새 재질을 본다
  liveMotionMaterials(scene)
  // ⚠️ **판은 `lowestGround`보다 먼저 맞춘다** — 접어 둔 땅(`R224b`의 땅)이 안개 바닥 높이를 끌어내리지 않게
  const variants = variantNodes(scene)
  applyVariants(variants, storyFlag)
  // ⚠️ **흐림이 먼저다.** `fieldFade`가 건물 재질을 복제해 갈아 끼우므로, 빛을 먼저 펴면 발광을 맞추는 쪽이 버려진 재질을 쥔다
  const fade = fieldFade(scene)
  const lights = bdspLights(scene)
  return { scene, fade, lights, low: lowestGround(scene), variants, motion: liveMotion(scene, animations) }
}

/** 지역 하나. `wait`면 받기를 미루고, `far`면 붙은 뒤 조금씩 내보인다 (`fieldReveal`) */
function FieldArea({ name, hidden, wait, far }: { name: string, hidden: boolean, wait: boolean, far: boolean }) {
  const [built, setBuilt] = useState<Built | null>(null)
  /** 받기 시작했는가. 한 번 시작하면 `wait`가 다시 서도 안 멈춘다 — 걷다가 새 지역이 가까워져도 먼 지역은 그대로 서 있다 */
  const [started, setStarted] = useState(!wait)
  if (!wait && !started) setStarted(true)
  const [failed, setFailed] = useState(false)
  const reveal = useRef<Reveal | null>(null)
  const gradual = useRef(far)
  useEffect(() => { gradual.current = far }, [far])
  /**
   * 제 파이프라인이 다 구워졌는가. ⚠️ **붙은 것만으로 「섰다」고 적지 않는다** — 비동기로 굽는 동안은 붙어 있어도 안 그려진다.
   * 붙자마자 적었더니 워프 덮개가 일찍 걷혀 story가 땅 없는 연고시티(삼각형 12.9k)를 쟀다
   */
  const [warm, setWarm] = useState(false)
  const tick = useRef(0)
  const cam = useRef(new Vector3())
  const aim = useRef(new Vector3())
  const subject = useRef(new Vector3())
  const eye = useRef(new Vector3())
  useBdspMark(name, built !== null && warm, failed)
  useFrame(({ camera }, dt) => {
    const b = built
    if (!b) return
    reveal.current?.step(dt * 1000)
    // 목표는 세 프레임에 한 번 — 인스턴스가 지역 하나에 수천이다. 따라가기는 매 프레임이다 (`fieldFade`)
    if ((tick.current++ % 3) === 0) {
      b.lights.update(worldState.time.gameHour)
      // 이야기 깃발이 바뀌면 판을 갈아 끼운다 — 지역을 다시 받지 않는다
      applyVariants(b.variants, storyFlag)
      const p = cameraSubject(subject.current)
      camera.getWorldPosition(cam.current)
      aim.current.set(p.x, p.y + AIM, p.z)
      // 설정이 아니라 지금 렌즈다 (`firstPersonView`) — 컷신이 카메라를 쥔 동안은 1인칭이어도 3인칭 렌즈라 비켜 줘야 한다
      b.fade.aim(cam.current, aim.current, !firstPersonView())
    }
    b.fade.step(dt)
    // 풍차 · 석탄 더미 — 가까운 것만 민다 (`bdspMotion`)
    b.motion.update(dt, camera.getWorldPosition(eye.current))
  })
  useEffect(() => {
    if (!started) return
    let alive = true
    let mine: Built | null = takeField(name)
    let release: (() => void)[] = []
    const attach = (b: Built): void => {
      b.lights.update(worldState.time.gameHour)
      applyVariants(b.variants, storyFlag)
      release = [holdBdspDoors(b.scene), holdBdspSigns(b.scene)]
      if (b.low !== null) standingGround.set(name, b.low)
      noteBdspAttached(name)
      setBuilt(b)
    }
    // 쥐어 둔 벌은 이미 구워 그렸던 것이다
    if (mine) { attach(mine); setWarm(true) }
    else {
      const path = `models/field/${name}.glb`
      const provider = assets()
      void (async () => {
        const url = await provider.objectUrl(path)
        const gltf = await loader.loadAsync(url).finally(() => { provider.releaseObjectUrl(path) })
        if (!alive) { untrackWater(gltf.scene); disposeTree(gltf.scene); return }
        // 재질이 합쳐지기 전에 칠한다 — 봉신마을 건물의 무늬 없는 뒷벽
        repaintStains(gltf.scene, name)
        // 땅 · 절벽 그림을 월드 평면에 편다 — 재질 이름을 보므로 재질을 갈아 끼우기 전이다
        projectGround(gltf.scene)
        const b = build(gltf.scene, gltf.animations, name)
        mine = b
        // ⚠️ **제 파이프라인은 비동기로 굽는다** (`asyncPipelines`). 덮개가 걷힌 뒤에 서는 지역이 첫 프레임에 동기로 구우면 GPU
        // 프로세스가 수 초 멎는다 — 먼 지역이 안개 속에서 한두 프레임 늦게 보이는 편이 낫다.
        // ⚠️ **씬에 붙은 뒤부터 센다.** 붙기(`setBuilt`)는 다음 커밋에 일어나서, 그 전에 조용한 두 프레임을 세면 한 번도 안 그려진
        // 채로 「구웠다」가 된다
        beginAsyncPipelines()
        const p = worldState.player.position
        const slow = gradual.current ? revealGradually(b.scene, p.x, p.z, b.variants.map((v) => v.object)) : null
        reveal.current = slow
        attach(b)
        await settleAsyncPipelines(() => b.scene.parent !== null && (slow?.left() ?? 0) === 0, FIELD_COMPILE_CAP_MS)
        if (alive) {
          setWarm(true)
          // 흐림의 파이프라인은 지역이 다 선 **뒤에** 비동기로 미리 굽는다 — 덮개를 기다리게 하지 않고, 처음 건물 앞에 설 때 동기로 안 굽게
          b.fade.warm()
        }
      })()
        .catch((e: unknown) => {
          console.error(`지역 ${name}을 못 세웠다`, e)
          if (alive) setFailed(true)
        })
    }
    // ⚠️ **떼면 쥔다** (`holdField`) — 버리는 것은 쥔 벌에서 밀려날 때다
    return () => {
      alive = false
      for (const r of release) r()
      reveal.current?.finish()
      reveal.current = null
      standingGround.delete(name)
      if (mine) holdField(name, mine)
    }
  }, [name, started])
  return built ? <><primitive object={built.scene} visible={!hidden} /><FieldFx root={built.scene} hidden={hidden} /></> : null
}

// ── 안개 바닥 ────────────────────────────────────────────────────────────────────────────────────────────
//
// ⚠️ **땅이 끝나는 금이 하늘에 칼로 자른 듯 선다** (연고시티 북쪽 1인칭 · 3인칭 화면 위 끝). 그 칸은 원작 행렬의 구멍이라 원작에도
// 없고 BDSP 지역도 풀밭 11칸으로 끝난다 — 산 · 숲은 롬 · BDSP 어디에도 근거가 없어 그리지 않는다(HANDOFF_20261003 §3-2).
// 거슬리는 것은 빈 것이 아니라 잘린 금이다. 그래서 주인공을 따라오는 넓은 바닥을 **선 지역의 가장 낮은 땅보다 조금 아래**에 깔고
// 그때의 안개 빛으로 칠한다. 진짜 땅이 있는 곳은 그 위에 서서 안 보이고, 땅이 끝나는 곳에서만 땅이 안개 속으로 이어지는 것처럼
// 읽힌다 — 새로 그린 사물은 0이다. 원작 행렬의 다른 구멍과 절벽 아래 허공도 같이 덮는다.
//
// 높이를 주인공 발밑에서 재지 않는 까닭 — 언덕 위에서 내려다보면 아랫마을이 바닥 밑으로 묻힌다. 지역마다 땅 재질(`isGround`)의
// 가장 낮은 높이를 세울 때 한 번 재 두고, 지금 선 지역 중 가장 낮은 것을 쓴다

/** 바닥을 가장 낮은 땅보다 이만큼 내린다 (칸) — 먼 곳에서도 깊이가 안 싸운다 */
export const FOG_FLOOR_DROP = 0.3
/** 바닥의 반지름 (칸) — 안개 끝(낮 130칸)을 넉넉히 넘는다 */
const FOG_FLOOR_RADIUS = 600

/** 지금 붙은 지역의 가장 낮은 땅 높이 — 지역 이름 → y */
const standingGround = new Map<string, number>()

/** 지금 선 지역들 중 가장 낮은 땅 — 붙은 것이 없으면 `null` */
export function fogFloorY(lows: Iterable<number> = standingGround.values()): number | null {
  let low = Infinity
  for (const y of lows) low = Math.min(low, y)
  return Number.isFinite(low) ? low - FOG_FLOOR_DROP : null
}

/** `o`에서 `root`까지 접힌(`visible` false) 것이 없는가 */
function shownWithin(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p !== null; p = p.parent) {
    if (!p.visible) return false
    if (p === root) break
  }
  return true
}

/** `root` 아래 땅 재질 메시의 월드 최저 높이 — 접어 둔 것은 안 센다. 없으면 `null` */
export function lowestGround(root: Object3D): number | null {
  root.updateMatrixWorld(true)
  const box = new Box3()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (isGround(mats) && shownWithin(o, root)) box.expandByObject(o)
  })
  return box.isEmpty() ? null : box.min.y
}


// ── 바깥 바다 ────────────────────────────────────────────────────────────────────────────────────────────
//
// BDSP 지역이 안 그리는 대륙 둘레는 바다다(`seaApron`). 안 깔면 안개 바닥의 안개 색 판만 남아 허옇다. BDSP 바다와 같은 물 재질 값을
// 쓰고 월드 자리로만 물결을 계산하므로 이음매가 없다.

function SeaApron() {
  const [mesh] = useState(() => {
    const rects = seaRects()
    const pos = new Float32Array(rects.length * 18)
    rects.forEach((r, i) => {
      const [x0, x1, z0, z1] = [r.x, r.x + r.w, r.z, r.z + r.h]
      pos.set([x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0], i * 18)
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    const was = new MeshBasicMaterial({ side: DoubleSide })
    was.name = 'M_C_001_SeaWater_01'
    const m = waterMaterial(was, WATER_LOOKS[was.name]!)
    m.side = DoubleSide
    m.userData[ALWAYS_ASYNC] = true
    was.dispose()
    const o = new Mesh(g, m)
    o.name = '바깥 바다'
    o.position.y = SEA_LEVEL - WATER_SINK
    o.frustumCulled = false
    o.castShadow = false
    o.receiveShadow = false
    return o
  })
  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as Material).dispose()
  }, [mesh])
  return <primitive object={mesh} />
}

function FogFloor() {
  const scene = useThree((s) => s.scene)
  const [mesh] = useState(() => {
    const m = new Mesh(
      new CircleGeometry(FOG_FLOOR_RADIUS, 64).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ fog: true }),
    )
    m.name = 'fogFloor'
    m.castShadow = false
    m.receiveShadow = false
    m.frustumCulled = false
    m.visible = false
    return m
  })
  useEffect(() => () => {
    mesh.geometry.dispose()
    ;(mesh.material as Material).dispose()
  }, [mesh])
  useFrame(() => {
    const y = fogFloorY()
    mesh.visible = y !== null
    if (y === null) return
    const fog = scene.fog
    if (fog instanceof Fog) (mesh.material as MeshBasicMaterial).color.copy(fog.color)
    const p = worldState.player.position
    mesh.position.set(p.x, y, p.z)
  })
  return <primitive object={mesh} />
}

/**
 * 걷는 동안 지역이 바뀌면 그 자리에서 갈아 끼운다 — 목록이 곧 세울 것이다 (`useBdspFields`).
 * `hidden`이면 선 지역을 다 접는다 — 한 지역이 실패해 원작 땅이 서는 동안(`bdspDegraded`) 이웃 BDSP와 겹쳐 그려지지 않게.
 * 먼 지역은 `close`가 다 선 뒤에 받기 시작한다 (`CLOSE_REACH`)
 */
export function BdspField({ near, close = near, hidden = false }: {
  near: readonly string[], close?: readonly string[], hidden?: boolean,
}) {
  useSyncExternalStore(subscribeBdsp, bdspVersion)
  const first = close.every((n) => bdspReady(n) || bdspFailed(n))
  return <>
    {near.map((n, i) => (
      <FieldArea key={n} name={n} hidden={hidden} wait={!first && !close.includes(n)} far={i > 0 && first} />
    ))}
    {near.length > 0 && <FogFloor />}
    {near.length > 0 && <SeaApron />}
  </>
}
