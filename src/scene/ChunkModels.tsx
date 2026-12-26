// 청크 모델 렌더 (DATA.md §2.2)
//
// 블록아웃(색칠한 상자)을 원작 지오메트리로 바꾼다. 길·계단·물가·나무·건물이
// 전부 여기서 나온다 — 우리가 모양을 지어내지 않는다.
//
// 청크 좌표계: 모델이 −16~+16 타일로 **가운데 정렬**돼 있으므로 행렬 칸의
// 한가운데에 놓는다. 높이는 모델이 스스로 갖고 있어서 따로 안 올린다.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  ClampToEdgeWrapping, Color, DataTexture, DoubleSide, MeshBasicMaterial, NearestFilter,
  SRGBColorSpace, Vector3,
  type BufferAttribute, type BufferGeometry, type Material, type Texture,
} from 'three'
import type { MapGrid } from '../engine/map/grid'
import {
  dropMaterial, insetEdges,
  loadChunkMesh, loadPropMesh, loadPropSheet, loadTexNames, loadTexSheet, makeMaterial, ownMap, sliceTexture,
  releaseSplit,
  splitShadow,
  type ChunkMesh, type TexSheet,
} from './chunkMesh'
import {
  cachedSplit, canBorrowFloor, cellKey, cutoutGroups, floorPatch, floorSource, flowerColors, flowerSites,
  grassColors, groundRank, pickGround,
  plateColors, plateLumps, rockSites, shiftFloors, treeSites, trunkNudge, tuftTextures,
  waterColors,
  type FloorSource, type FloorTri, type GroundArea, type LumpSet,
} from './plates'
import { Foliage, type FoliageGroup } from './Foliage'
import { Rocks, plateBands, rockLook, type RockGroup } from './Rocks'
import { Flowers, type FlowerField } from './Flowers'
import { Grass, grassSpots, type GrassField } from './Grass'
// 어디가 풀숲인지는 그림이 아니라 거동값이 말한다 — `Grass`와 같은 잣대를 쓴다
import { isTuftTile } from '../engine/battle/encounter'
import { Water, waterField, type WaterField } from './Water'
import { shellPaint, shellPlates, wallSource, wallStrip } from './shell'
import { RING_BACKS, ringBack, ringStrip } from './ringBack'
import { cardShells, isSolidCard, type CardShells } from './cards'
import { floorRegions, floorTiles, roomWalls, type RoomWalls } from './roomWalls'
import { isOutdoors, mapById, warpsOf, world } from '../engine/map/world'
import { markTerrain, openTerrainRequest, traceTerrain } from './terrainMark'
import { cameraSystem, roomPitchDeg, type RoomBox } from '../engine/actor/camera'
import { applyLean, hasLean, leanAngle, leanRigOf } from './cardLean'
import { PropFade } from './PropFade'
import { RailVeil } from './gymRails'
import { mergeByMaterial } from './mergeGroups'
import { bestSet, lendersFor, lendKey, missingIn, pickSheet } from './chunkSheets'
import { planChunk, planterGroupOf, quadStarts } from './visual/chunkPlan'
import { Planters, type PlanterGroup } from './visual/Planters'
import { recipeMode, VISUAL_RECIPES } from './visual/recipes'
import { crossCards, dropClaims, propTree, shellBody, standProp, treeClaims, type PropTree } from './visual/propPlan'
import { propSeat } from './visual/seats'
import { propStairs } from './visual/stairs'
import { noteVisualDecisions } from './visual/readiness'
import type { PartDecision } from './visual/types'
import { isFeaturePlacement } from './movingProps'
import { isDistortionFloor } from './distortionCore'
import { AnimatedProp, hasPropAnim, usePropAnimSet } from './AnimatedProp'
import { ShipDrift } from './ShipDrift'
import { isShipProp } from '../engine/world/boatCutscene'
import { loadPropAnimSet } from './propAnim'
import { ALWAYS_ASYNC } from './asyncPipelines'
import { clothGeometry } from './cloth'
import { clothMaterial } from './clothMaterial'
import { roomToneOf, tonedStrip, toneMaterials } from './roomTone'
import { isStatueProp, loadStatue } from './statueModel'
import type { PlannedCloth } from './visual/chunkPlan'
import { clipToBoxes, dsPropsOverBdsp, dsTerrainBoxes, landTouches, spotsInBoxes, type DsBox } from './dsOverBdsp'

/** 한 청크가 몇 타일인가. 모델이 그 절반씩 양쪽으로 뻗는다 */
const CHUNK_TILES = 32

/** 화단 한 칸에 몇 송이. 원작 도트 화단 한 칸에 꽃이 네다섯 개다 */
const FLOWERS_PER_TILE = 4

/** 칸 안에서 송이를 흩는다. 자리가 정하므로 프레임마다 안 흔들린다 */
function flowerJitter(x: number, z: number, salt: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7 + salt * 51.3) * 43758.5453
  return 0.15 + (s - Math.floor(s)) * 0.7
}

/** 아직 재질을 못 만든 서브메시. 안 보이는 것보다 눈에 띄는 편이 낫다 */
const MISSING = new MeshBasicMaterial({ name: '(못 찾은 그림)', color: '#ff00ff', side: DoubleSide })

/** BDSP 위에서 안 그릴 서브메시 자리 (`keptOverBdsp`). three는 `visible`이 꺼진 재질의 무리를 건너뛴다 */
const SKIPPED = new MeshBasicMaterial({ name: '(BDSP가 그린다)', visible: false })

/** BDSP가 그 자리를 쥐어도 원작에서 세울 것 (`keptOverBdsp`) */
interface KeptOverBdsp {
  /** 소품 모델 번호 */
  models: ReadonlySet<number>
  /** 청크 서브메시의 그림 이름 */
  textures: ReadonlySet<string>
  /** 원작 벽을 BDSP 벽에 맞추는 이동 (타일) */
  shift: readonly [number, number, number]
}

/**
 * **BDSP 방에 없는 원작 그림** — BDSP가 그 자리를 쥐어도(`dsHidden`) 이것만은 원작에서 세운다. 열쇠는 행렬 번호다
 * (방 이름이 없는 맵은 같은 행렬의 방을 빌려 쓴다 — `BdspRoom.roomFor`).
 *
 * 연고 체육관 문 방(행렬 223 · 맵 89와 그 행렬을 같이 쓰는 92 · 94 · 96~99)은 BDSP 방 `c05gym0102`로 서는데, 그 방에는
 * 문짝이 없다 — 재질이 ComWall · Floor · Wall · Ceil · Accessory · FieldSmoke · EntranceLight · Mat뿐이고 북벽(z 3.0)은
 * x 1~14에 구멍 없는 판이다. 원작은 같은 행렬에 문 소품 260(`hearthome_gym_inside_door`) 셋(x 5.375 · 9.375 · 13.375 ·
 * z 2.375)과 그 앞 바닥의 표식 셋(`gm05_yuka_01~03` 동그라미 · 네모 · 세모, x 3.5~5.5 · 7.5~9.5 · 11.5~13.5 · z 2.5~4.5)을
 * 둔다. 둘 다 빠지면 고를 문도 문의 이름도 없어 방이 화면에서 성립하지 않는다.
 *
 * 자리는 **벽끼리 맞춘다.** 원작 북벽(`gym05_b`)과 바닥 끝(`gym05_c`)이 z 2.5이고 BDSP 북벽과 바닥 끝은 z 3.0이라
 * +0.5칸 민다 — 안 밀면 문(z 2.375~2.6875)이 BDSP 벽 뒤에 묻힌다. 바닥 표식은 BDSP 바닥(y 0)과 같은 높이라
 * 깊이 우선순위로 앞세운다 (`KeptLand`).
 *
 * ⚠️ **입구 방(88 · `c05gym0101`)은 안 넣었다.** BDSP 문짝(`Door_01`)이 그 방 2층(y 10~11.8)에 있고 원작 문(260 ·
 * (5.375, −0.1875, 2.375))과 짝이 안 맞는다 — 방 생김부터 원작과 다르다. 다섯 문 방(90 · 행렬 224)은 BDSP 방이 없어
 * 원작이 그대로 선다
 */
const KEPT_OVER_BDSP: ReadonlyMap<number, KeptOverBdsp> = new Map([
  [223, {
    models: new Set([260]),
    textures: new Set(['gm05_yuka_01', 'gm05_yuka_02', 'gm05_yuka_03']),
    shift: [0, 0, 0.5] as const,
  }],
])

/** 그 행렬에서 BDSP 위에도 세울 원작 그림. 없으면 null */
export function keptOverBdsp(matrix: number): KeptOverBdsp | null {
  return KEPT_OVER_BDSP.get(matrix) ?? null
}

interface Placed {
  key: string
  index: number
  x: number
  z: number
  mesh: ChunkMesh
  /** 판때기 나무를 뺀 지오메트리. 나무는 `Foliage`가 입체로 세운다 */
  geometry: BufferGeometry
  materials: Material[]
}

/**
 * 지형이나 소품 하나. **그림자를 던지는 면과 안 던지는 면을 갈라 그린다.**
 *
 * ⚠️ **섞는 면이 검은 그림자를 지고 있었다.** `castShadow`는 오브젝트마다라
 * 재질 무리별로 못 끄는데, 빛기둥·물·연기는 `alphaTest: 0`이라 깊이 패스에서
 * 꽉 찬 실루엣으로 찍힌다 (`chunkMesh`의 `castsShadow`). 실측으로 천관산에서
 * 화면의 0.15%가 달라졌고 그중 610화소가 그 자국이다.
 *
 * ⚠️ **드로우콜은 안 는다.** three가 재질 무리마다 콜 하나를 내므로, 무리를
 * 두 메시에 나눠 담아도 총 콜 수는 같다. 정점 버퍼도 나눠 쓴다
 */
function TerrainMesh({ geometry, materials, name = '지형' }: {
  geometry: BufferGeometry, materials: Material[], name?: string,
}) {
  const split = useMemo(() => splitShadow(geometry, materials), [geometry, materials])
  return (
    <>
      <mesh name={name} geometry={split.solid} material={materials} castShadow receiveShadow />
      {split.soft && (
        <mesh name={`${name} 반투명`} geometry={split.soft} material={materials} receiveShadow />
      )}
    </>
  )
}

/**
 * BDSP가 그 자리를 안 지은 상자에서만 세우는 원작 지형 (`dsOverBdsp`). 상자 안 · BDSP 땅보다 높은 삼각형만 남긴 사본이라 배치와 같이 버린다
 */
function KeptTerrain({ land, boxes }: { land: Land, boxes: readonly DsBox[] }) {
  const clipped = useMemo(
    () => clipToBoxes(land.merged ?? land.geometry, land.x, land.z, boxes),
    [land, boxes],
  )
  useEffect(() => () => { clipped?.dispose() }, [clipped])
  if (clipped === null) return null
  return <TerrainMesh geometry={clipped} materials={land.materials} name="원작 지형 (BDSP 위)" />
}

const lookDir = new Vector3()

/**
 * 세운 판을 **보는 각에 맞춰 도로 눕힌다** (`cardLean` · REPAIR §16).
 *
 * 방에서만 건다 — 원작 렌즈 각을 쓰는 곳이 방이고(`roomPitchDeg`), 들판은 우리 26.6° 렌즈라
 * 세운 판이 원작과 거의 같게 읽힌다(비끼는 각 26.6° → 0.89배). 비율은 화면이 **지금
 * 내려다보는 각**이 준다: 3인칭 방은 원작 45° 그대로 · 1인칭 수평 시선은 세운 판 그대로다
 */
function LeanCards({ lands }: { lands: readonly Land[] }) {
  const leaning = useMemo(() => lands.filter((p) => hasLean(p.merged)), [lands])
  useFrame(({ camera }) => {
    if (leaning.length === 0) return
    const lens = roomPitchDeg()
    camera.getWorldDirection(lookDir)
    const view = (Math.asin(Math.max(-1, Math.min(1, -lookDir.y))) * 180) / Math.PI
    // 눕힐 각은 판마다 원작 각(45° · 63.4°)에 이 비율을 곱한 것이다
    const ratio = lens === null ? 0 : leanAngle(view, lens, 1)
    for (const p of leaning) if (p.merged) applyLean(p.merged, ratio)
  })
  return null
}

/** 청크 지형. 소품과 달리 숲 바닥을 메울 판을 하나 더 갖는다 */
interface Land extends Placed {
  /**
   * 지형·메운 바닥·판 옆면을 **한 기하로** 합친 것 (`mergeGroups`).
   *
   * 셋이 같은 재질 배열을 쓰는데 메시가 셋이라 드로우콜도 셋 몫이 나갔다.
   * 합치면 재질 하나가 콜 하나다. 배치마다 새로 만드니 **버려야 한다**
   */
  merged: BufferGeometry | null
  /** 원작이 안 만든 실내 앞벽. 출입구만 비우고 세운다 (`roomWalls.ts`) */
  room: RoomWalls | null
  /**
   * 천으로 다시 건 깃발 — 서브메시(그림)마다 하나 (`cloth.ts` · `clothMaterial`).
   *
   * 지형에 안 합친다: 재질이 다르다(정점을 셰이더가 흔든다). 기하는 청크 보관함 것이라 안 버리고(`clothChunkCache`),
   * 재질은 이 배치의 보관함에 들어 배치와 함께 간다
   */
  cloth: { key: string, geometry: BufferGeometry, material: Material }[]
}

/**
 * **요청 한 건이 낳은 것 전부.** 신원과 결과와 그 배치가 소유한 자원이 한 덩이다.
 *
 * ⚠️ **셋을 따로 들면 서로 다른 건의 것이 섞인다.** 앞서는 신원도 재질도 ref였다.
 * 그러면 워프 둘이 한 커밋에 겹칠 때 「새 건의 신원 + 옛 건의 땅」이 함께 게시되어
 * **밖에서는 틀린 화면이 준비됐다고 보인다.** state 하나로 묶으면 커밋된 것만이
 * 곧 게시된 신원이고, 버릴 재질도 제 배치를 따라간다
 */
interface LandBatch {
  /** 이 건의 번호 (`openTerrainRequest`) */
  req: number
  mapId: number
  matrix: number
  chunkIndex: number
  /** 받으려 한 청크 수 */
  want: number
  failed: boolean
  why: string | null
  lands: Land[]
  /** 이 배치가 **스스로 만든** 재질. 배치가 물러날 때 같이 버린다 */
  mats: Material[]
  /**
   * 카메라가 갇힐 방의 테두리.
   *
   * ⚠️ **배치 밖에서 먼저 게시하면 안 된다** (후속 §6). 예전에는 짓는 도중에
   * `cameraSystem.rooms`를 곧바로 갈아 끼웠다 — 그때 씬에 서 있는 땅은 아직
   * **앞 배치의 것**이라, 새 방의 상자가 옛 바닥에 걸려 있는 순간이 있었다.
   * 이제 커밋과 **같은 순간**에 간다
   */
  rooms: RoomBox[]
}

const EMPTY_BATCH: LandBatch = {
  req: 0, mapId: -1, matrix: -1, chunkIndex: -1, want: 0,
  failed: false, why: null, lands: [], mats: [], rooms: [],
}

interface Prop extends Placed {
  y: number
  rot: [number, number, number]
  scale: [number, number, number]
  /** 그림표. BTP0가 그림을 갈아 끼울 때 여기서 다시 자른다 */
  sheet: TexSheet | null
  /** 원작에 없는 면을 메운 판 (`shell.shellPlates`). 없으면 null */
  fill: BufferGeometry | null
}

/**
 * 재질 명세 + 시트 → three 재질. 같은 조합은 한 번만 만든다.
 *
 * `cutout`이 선 서브메시는 양면으로 만든다 — 오려 낸 그림은 판 한 장이라
 * 단면으로 두면 뒤에서 사라진다
 */
export function materialsFor(
  mesh: ChunkMesh, sheet: TexSheet | null, cache: Map<string, Material>,
  cutout: readonly boolean[] = [],
  /** 그 그림을 꺼낸 묶음. 한 배치에 묶음이 둘 이상 섞일 때 보관함을 가른다 */
  set?: number,
  /**
   * **이 묶음에 없는 그림을 빌려 올 자리** (`chunkSheets.lendersFor`).
   *
   * 한 청크가 두 묶음에 나뉜 그림을 함께 쓰는 자리가 있어서, 묶음 하나로는
   * 못 그린다 — 그러면 예전에는 그 서브메시가 통째로 자홍이었다
   */
  lend?: ReadonlyMap<string, { set: number, sheet: TexSheet, pal: string }>,
  /** 깊이 우선순위의 층 — 땅(`depthPriority`)인가, 땅보다 늘 앞서는 건물 · 소품(`propPriority`)인가 */
  layer: DepthLayer = 'land',
): Material[] {
  insetEdges(mesh, sheet)
  return mesh.materials.map((spec, i) => {
    const twoSided = cutout[i] === true
    const borrow = spec.tex === null || sheet?.items.some(
      (s) => s.tex === spec.tex && s.pal === (spec.pal ?? '')) === true
      ? undefined : lend?.get(lendKey(spec.tex, spec.pal))
    // 층도 열쇠다 — 같은 보관함에 땅과 소품이 섞이면 먼저 만든 쪽 눈금이 남의 것에 붙는다
    const key = materialKey(spec, twoSided, i, borrow === undefined ? set : borrow.set)
      + (layer === 'prop' ? '/prop' : '')
    const hit = cache.get(key)
    if (hit) return hit
    const from = borrow === undefined ? sheet : borrow.sheet
    const item = from?.items.find((s) => s.tex === spec.tex
      && s.pal === (borrow === undefined ? (spec.pal ?? '') : borrow.pal))
    // ⚠️ **그림이 없는 서브메시는 고장이 아니다.** 원작 DS는 텍스처 없이
    // 정점 색만으로 그리는 폴리곤을 쓴다 — 오버월드 소품 서브메시 442개 중
    // 두 개가 `tex: null`이다. 이걸 "못 만든 것"으로 돌리면 무쇠시티 프렌들리숍
    // 문틀에 **자홍색 선**이 그어진다. 실제로 그렇게 나와 있었다
    const made = item && from
      ? makeMaterial(spec, sliceTexture(from, item, spec.rep), twoSided)
      : spec.tex === null ? makeMaterial(spec, null, twoSided) : MISSING
    /**
     * ⚠️ **이 그림은 이 배치의 것이다.** `sliceTexture`는 부를 때마다 새
     * `DataTexture`를 만든다 — 나눠 쓰는 것은 **묶음 그림**(`TexSheet`)이지
     * 잘라 낸 조각이 아니다. 그런데 `Material.dispose()`는 `map`을 안 버리므로,
     * 버리는 쪽이 「이 그림도 내 것인가」를 알아야 한다.
     *
     * 다른 데서 온 그림을 문 재질도 있어서(소품 띠는 `cachedBack`이 든 것을
     * 나눠 쓴다) **표시가 있는 것만** 버린다
     */
    if (made !== MISSING) ownMap(made)
    if (made !== MISSING) (layer === 'prop' ? propPriority : depthPriority)(made, i)
    cache.set(key, made)
    return made
  })
}

/**
 * 서브메시 차례를 **깊이 우선순위**로 쓴다 (z-파이팅).
 *
 * ⚠️ **원작은 같은 평면에 두 겹을 겹쳐 놓는다.** 연고시티 관문에서 실측했다 —
 * 한 픽셀에 광선을 쏘면 `area4_gate_a`와 `ngrass`가 **거리 8.55로 똑같이**
 * 잡히고 월드 좌표도 (458.5, 5.1, 684)로 같다. 둘 다 z=684 한 평면에 놓인
 * 세로 판이고, 관문 띠가 잔디 벽 위에 덧그려진 것이다. 바로 위(y 78)와
 * 아래(y 108) 픽셀에서는 `ngrass` 하나만 잡히니 겹친 띠가 좁다.
 *
 * DS는 폴리곤을 **목록 차례대로** 그려서 나중 것이 이겼다. 우리는 깊이 버퍼로
 * 그리므로 깊이가 같으면 픽셀마다 승자가 갈려 **가로 줄무늬**가 된다.
 *
 * ⚠️ **자리를 옮겨서 고치지 않는다.** 정점을 법선 방향으로 밀면 그 판이
 * 옆면에서 떠 보이고, 얼마나 밀지도 거리마다 다르다. 깊이 값만 눈금
 * 한 칸씩 당기면 **깊이가 같을 때만** 순서가 갈린다 — 그 밖에는 아무 영향이 없다.
 */
function depthPriority(material: Material, submesh: number): void {
  material.polygonOffset = true
  // ⚠️ **기울기 몫도 준다.** 눈금만 당기면(기울기 몫 0) 1인칭처럼 바닥을 비껴 볼 때 두 삼각형의 깊이 보간 오차가
  // 그 한 눈금을 넘어 다시 줄무늬가 난다. 기울기 몫은 면이 비스듬할수록 커지므로 비껴 본 자리에서만 더 당긴다
  material.polygonOffsetFactor = DEPTH_SLOPE
  // 음수가 카메라 쪽이다. 차례가 뒤일수록 더 앞으로 — 원작의 그리는 차례다
  material.polygonOffsetUnits = -(submesh + 1)
}

/** 깊이 우선순위의 층 (`materialsFor`) */
type DepthLayer = 'land' | 'prop'

/** 깊이 우선순위의 기울기 몫 (`depthPriority` · `propPriority`) */
export const DEPTH_SLOPE = -1

/**
 * 건물 · 소품 몫의 첫 눈금 — 땅의 어느 서브메시보다 앞이다.
 *
 * 청크 한 벌의 서브메시는 많아야 42개다(실측 · 청크 666벌 · 323번). 빌려 온 바닥도 제 청크의 차례를 그대로 쓰므로
 * (`borrowFloors`) 땅의 눈금은 −1~−42 안에 든다. 그보다 넉넉히 64부터 센다
 */
export const PROP_DEPTH_BASE = 64

/**
 * 건물 · 소품 재질의 깊이 우선순위 — **땅보다 늘 앞선다.**
 *
 * 원작 건물 바닥은 청크 땅과 같은 높이에 깔린다. 파이트에어리어 관문은 안쪽 바닥(체크 · 빨간 매트)이 바깥 아스팔트와 한
 * 평면이라, 소품과 땅이 둘 다 `depthPriority`의 −1부터 받으면 같은 눈금끼리 픽셀마다 승자가 갈려 문턱에 서면 발밑이 톱니로
 * 깨졌다(`fight-1p-down`). DS는 땅을 먼저 그리고 소품을 그 위에 그렸다 — 그 차례를 깊이 눈금으로 옮긴다.
 * 소품 안의 서브메시끼리는 땅과 같은 규칙(차례가 뒤일수록 앞)이다
 */
export function propPriority(material: Material, submesh: number): void {
  material.polygonOffset = true
  material.polygonOffsetFactor = DEPTH_SLOPE
  material.polygonOffsetUnits = -(PROP_DEPTH_BASE + submesh)
}

/**
 * 재질 명세 하나의 열쇠. `materialsFor`가 이것으로 보관함을 나눈다.
 *
 * ⚠️ **확산색도 열쇠에 든다.** 텍스처가 없는 재질은 그것만으로 색이 갈리는데
 * (`kage`는 (0,0,0), 옆의 `lambert1`은 (99,99,99)) 빼면 한 청크의 흰 재질
 * 둘이 먼저 만들어진 하나로 뭉쳐서 그림자와 판이 같은 색이 된다
 */
function materialKey(
  spec: ChunkMesh['materials'][number], twoSided: boolean, submesh: number,
  /**
   * ⚠️ **묶음 번호도 열쇠다** (`chunkSheets`). 이웃 지역 청크를 제 집 묶음으로
   * 그리면 한 배치에 묶음이 둘이 되는데, 이름은 같고 픽셀이 다른 그림이 92종이다
   * (`firstPersonSources`) — 빼면 먼저 만든 쪽 그림이 남의 청크에 붙는다
   */
  set?: number,
): string {
  return `${spec.tex ?? ''}/${spec.pal ?? ''}/${String(spec.rep)}/${String(spec.a)}/${String(spec.f)}`
    // ⚠️ **서브메시 차례도 열쇠다.** `depthPriority`가 차례마다 다른 깊이 눈금을
    // 주므로, 이것을 빼면 먼저 만들어진 하나가 공유되어 그 눈금이 통째로 사라진다
    + `/${(spec.d ?? []).join(',')}/${String(twoSided)}/${String(submesh)}`
    + (set === undefined ? '' : `/s${String(set)}`)
}

/**
 * 바닥 삼각형 보관함. 쪼갠 결과와 마찬가지로 청크마다 늘 같으므로 한 번만 센다
 */
const floorCache = new Map<string, FloorSource>()

/** 막힌 칸 열쇠. 월드 타일이 0~1023이라 넉넉히 잡는다 */
const SOLID_SPAN = 4096
const solidKey = (tx: number, tz: number): number => tx * SOLID_SPAN + tz

/**
 * 나무가 들어가면 안 되는 칸.
 *
 * 두 갈래를 같이 담는다 — 배치 기록이 세우는 **소품**(집·간판·다리)과, 원작
 * 청크에 세워져 있는 **판**(울타리·표지판). 판은 소품이 아니라 청크 지오메트리라
 * 배치 기록에 없다 (`shell.ts`가 실루엣을 밀어 두께를 준다)
 */
function markBox(
  into: Set<number>, x0: number, x1: number, z0: number, z1: number,
): void {
  if (!Number.isFinite(x0) || !Number.isFinite(z0)) return
  for (let tz = Math.floor(z0); tz <= Math.floor(z1 - 1e-6); tz += 1) {
    for (let tx = Math.floor(x0); tx <= Math.floor(x1 - 1e-6); tx += 1) {
      into.add(solidKey(tx, tz))
    }
  }
}

/**
 * 세워 놓은 판이 덮은 칸. 판 한 장(정점 6개)씩 잘라 그 칸을 적는다.
 *
 * ⚠️ **통짜 상자로 보면 안 된다.** 이 지오메트리는 청크 하나의 판을 전부 모아
 * 둔 것이라, 하나의 상자로 보면 청크 전체가 막힌 것이 된다
 */
function markShells(into: Set<number>, shells: CardShells, originX: number, originZ: number): void {
  const pos = shells.geometry.getAttribute('position') as BufferAttribute
  const at = pos.array as ArrayLike<number>
  for (let i = 0; i + 6 <= pos.count; i += 6) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    for (let k = 0; k < 6; k += 1) {
      const x = at[(i + k) * 3]!, z = at[(i + k) * 3 + 2]!
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (z < z0) z0 = z
      if (z > z1) z1 = z
    }
    markBox(into, x0 + originX, x1 + originX, z0 + originZ, z1 + originZ)
  }
}

/**
 * 그 자리에서 제일 가까운 막힌 칸까지의 거리 (타일). 없으면 `Infinity`.
 *
 * 잎이 제일 멀리 뻗는 것이 1.4타일이라 ±2칸만 보면 된다
 */
const SOLID_LOOK = 2

function clearance(solid: ReadonlySet<number>, x: number, z: number): number {
  if (solid.size === 0) return Infinity
  let best = Infinity
  const cx = Math.floor(x), cz = Math.floor(z)
  for (let tz = cz - SOLID_LOOK; tz <= cz + SOLID_LOOK; tz += 1) {
    for (let tx = cx - SOLID_LOOK; tx <= cx + SOLID_LOOK; tx += 1) {
      if (!solid.has(solidKey(tx, tz))) continue
      const dx = Math.max(tx - x, 0, x - (tx + 1))
      const dz = Math.max(tz - z, 0, z - (tz + 1))
      const d = Math.hypot(dx, dz)
      if (d < best) best = d
    }
  }
  return best
}

/**
 * 오려 낸 판의 옆면 보관함. 쪼갠 결과와 마찬가지로 청크마다 늘 같다 —
 * 청크를 넘을 때마다 실루엣을 다시 훑으면 그 순간 끊긴다
 */
const shellCache = new Map<string, CardShells | null>()

function cachedShells(
  key: string, mesh: ChunkMesh, cutout: readonly boolean[],
  split: ReturnType<typeof cachedSplit>, sheet: TexSheet, lumps: LumpSet,
): CardShells | null {
  const hit = shellCache.get(key)
  if (hit !== undefined) return hit
  const made = cardShells(
    mesh, cutout,
    (split.geometry.getAttribute('position') as BufferAttribute).array as Float32Array,
    sheet, lumps, leanRigOf(split.geometry))
  shellCache.set(key, made)
  return made
}

/**
 * 청크의 십자 카드. 소품의 `crossPropCache`와 같은 까닭으로 **안 버린다** — 합친
 * 기하가 좌표를 복사해 가므로 이 사본은 배치와 수명이 엮이지 않는다
 */
const crossChunkCache = new Map<string, BufferGeometry | null>()

function cachedCrossChunk(
  key: string, mesh: ChunkMesh, sheet: TexSheet, land: number, set: number,
): BufferGeometry | null {
  const hit = crossChunkCache.get(key)
  if (hit !== undefined) return hit
  const made = crossCards(mesh, sheet, land, VISUAL_RECIPES, recipeMode(), 'chunk', set)
  crossChunkCache.set(key, made)
  return made
}

/**
 * 청크의 천 기하 — 서브메시마다 하나. `crossChunkCache`와 같은 까닭으로 **안 버린다**: 청크 · 묶음 · 계획이 같으면
 * 늘 같은 천이고, 배치마다 다시 지으면 청크를 넘을 때마다 매인 변을 다시 잰다
 */
const clothChunkCache = new Map<string, { group: number, geometry: BufferGeometry }[]>()

function cachedCloth(key: string, cloths: readonly PlannedCloth[]): { group: number, geometry: BufferGeometry }[] {
  const hit = clothChunkCache.get(key)
  if (hit !== undefined) return hit
  const groups = [...new Set(cloths.map((c) => c.group))]
  const made = groups.flatMap((group) => {
    const geometry = clothGeometry(cloths.filter((c) => c.group === group).map((c) => c.panel))
    return geometry === null ? [] : [{ group, geometry }]
  })
  clothChunkCache.set(key, made)
  return made
}

function cachedFloors(
  key: string, mesh: ChunkMesh, split: ReturnType<typeof cachedSplit>,
): FloorSource {
  const hit = floorCache.get(key)
  if (hit) return hit
  // 물은 베껴 오지 않는다 — 숲 밑에 웅덩이가 깔린다 (`plates.canBorrowFloor`)
  const made = floorSource(split, (group) => canBorrowFloor(mesh, group))
  floorCache.set(key, made)
  return made
}

/**
 * 풀숲 그림 보관함. 같은 청크가 같은 자리에 놓이면 늘 같은 답이다 —
 * 거동값은 영역이 바뀌지 않는 한 안 변한다
 */
const tuftCache = new Map<string, Set<string>>()

/** 이 청크가 풀숲을 그리는 데 쓴 그림 이름들 (`plates.tuftTextures`) */
function cachedTufts(p: Piece, grid: MapGrid): Set<string> {
  const key = `${String(p.c.land)}/${String(p.originX)},${String(p.originZ)}`
  const hit = tuftCache.get(key)
  if (hit) return hit
  const made = tuftTextures(
    p.split,
    (g) => p.mesh.materials[g]?.tex ?? '',
    // 판 좌표가 청크 로컬이라 청크가 놓인 자리를 더해야 격자에 물을 수 있다
    (tx, tz) => isTuftTile(grid.behavior(tx + p.originX, tz + p.originZ)))
  tuftCache.set(key, made)
  return made
}

const areaCache = new Map<string, Map<string, number>>()

/**
 * 이 청크 바닥이 **그림마다 얼마나 넓은지.**
 *
 * ⚠️ **등급은 여기서 안 매긴다.** 무엇이 풀숲 그림인지는 창 전체를 모아야
 * 정해지는데(`tufts`), 창은 걸을 때마다 바뀐다. 넓이는 청크만 보면 정해지므로
 * 이것만 갈무리하고 등급은 쓸 때 매긴다
 */
function cachedArea(p: Piece): Map<string, number> {
  const key = `${String(p.c.land)}/${String(p.originX)},${String(p.originZ)}`
  const hit = areaCache.get(key)
  if (hit) return hit
  const made = new Map<string, number>()
  for (const f of p.source.floors) {
    const name = p.mesh.materials[f.group]?.tex ?? ''
    made.set(name, (made.get(name) ?? 0) + Math.abs(f.ux * f.vz - f.vx * f.uz) / 2)
  }
  areaCache.set(key, made)
  return made
}

/**
 * 청크 하나 몫의 재료. 빌려 오기가 이웃의 재질까지 봐야 해서 한 번에 들고 있는다
 */
interface Piece {
  c: { mx: number, my: number, land: number }
  mesh: ChunkMesh
  cutout: readonly boolean[]
  /** 담이 아니라 덩이인 판때기 사각형들 (`plates.plateLumps`) */
  lumps: LumpSet
  split: ReturnType<typeof cachedSplit>
  source: FloorSource
  /** 세워 놓은 판(울타리·표지판). 나무가 비켜설 자리를 여기서도 받는다 */
  shells: CardShells | null
  /** 십자로 한 벌 더 세우는 카드 (`visual/propPlan.crossCards`) — 화분 나무 */
  cross: BufferGeometry | null
  originX: number
  originZ: number
  /** 이 청크를 그리는 묶음 — 대개 현재 묶음이고, 모자라면 제 집 묶음이다 (`chunkSheets`) */
  sheet: TexSheet
  set: number
  /** 새 표현 계획. 레시피가 없는 청크는 null (`visual/chunkPlan`) */
  visual: ReturnType<typeof planChunk>
  /** 이 청크가 거는 천 (`cachedCloth`) */
  cloth: { group: number, geometry: BufferGeometry }[]
}

/**
 * 이웃 청크에서 바닥을 빌려 온다.
 *
 * 오버월드 배치 468개 중 46개가 이어 쓸 바닥 삼각형이 청크에 하나도 없다 —
 * 숲만 든 173번이 대부분이고, 그 46개가 잎 칸의 46.6%를 갖고 있다. 그대로 두면
 * 그 자리는 발밑이 통째로 뚫린다.
 *
 * 46개가 46개 다 **바로 옆 청크에 바닥이 있다**(실측). 그래도 고리를 넓혀 가며
 * 찾는 것은 창 가장자리에서 이웃이 안 실려 있을 수 있어서다.
 *
 * 빌려 온 삼각형의 재질은 이 청크 배열에 없다. **뒤에 덧붙이고** 그 번호를
 * 준다 — 땅 메시는 그 번호를 안 쓰므로 서로 간섭하지 않는다
 */
function borrowFloors(
  self: Piece, all: readonly Piece[],
  materials: Material[], cache: Map<string, Material>,
  pick?: string,
): FloorTri[] {
  /** 찾는 그림의 삼각형만. 통째로 베끼면 쓰지도 않을 것을 수만 개 옮긴다 */
  const only = (p: Piece): readonly FloorTri[] => (pick === undefined
    ? p.source.floors
    : p.source.floors.filter((f) => (p.mesh.materials[f.group]?.tex ?? '') === pick))
  for (let ring = 1; ring <= 4; ring++) {
    // ⚠️ **아무 이웃이나 잡으면 안 된다.** 찾는 그림을 가진 이웃이 이 고리에
    // 없으면 다음 고리로 넘어간다 — 안 그러면 절벽뿐인 옆 청크에서 절벽을
    // 빌려 와 놓고 「빌려 왔다」고 끝내 버린다
    const near = all.filter((p) =>
      p !== self && only(p).length > 0
      && Math.max(Math.abs(p.c.mx - self.c.mx), Math.abs(p.c.my - self.c.my)) === ring)
    if (near.length === 0) continue
    const added = new Map<string, number>()
    return near.flatMap((p) => shiftFloors(
      only(p), p.originX - self.originX, p.originZ - self.originZ,
      (from) => {
        const spec = p.mesh.materials[from]!
        // 빌려 온 바닥도 **원래 청크에서의 차례**를 그대로 쓴다 — 그래야
        // 깊이 우선순위(`depthPriority`)가 저쪽에서와 같은 순서로 갈린다
        // ⚠️ **빌려 준 청크의 묶음으로 꺼낸다.** 그 바닥은 저쪽 그림이다
        const key = materialKey(spec, false, from, p.set)
        const had = added.get(key)
        if (had !== undefined) return had
        const item = p.sheet.items.find((s) => s.tex === spec.tex && s.pal === (spec.pal ?? ''))
        let made = cache.get(key)
        if (!made) {
          // ⚠️ **여기 그림도 이 배치의 것이다.** 표시를 안 달아서 `dropMaterial`이
          // 그냥 지나갔다 — 실측(2026-09-09 `_land42` 22바퀴): 빌려 온 바닥의
          // 그림이 **왕복마다 7장씩** 늘어 한 번도 안 줄었다 (`texSpy`)
          made = item ? ownMap(makeMaterial(spec, sliceTexture(p.sheet, item, spec.rep))) : MISSING
          if (made !== MISSING) depthPriority(made, from)
          cache.set(key, made)
        }
        const at = materials.length
        materials.push(made)
        added.set(key, at)
        return at
      },
    ))
  }
  return []
}

/**
 * 소품 판 보관함. 한 소품은 늘 같은 판을 내므로 한 번만 만든다 —
 * 청크를 넘을 때마다 다시 만들면 그 순간 끊긴다.
 *
 * 그림(띠)도 여기 함께 둔다. 재질은 배치마다 새로 만들지만(`PropFade`) 그림은
 * 모델마다 하나면 된다
 */
interface Back {
  geometry: BufferGeometry | null
  /** 옆벽을 높이별 한 색으로 접은 띠의 그림. 없으면 벽 판이 없다는 뜻이다 */
  strip: Texture | null
  /** 띠가 물려받을 재질 명세 (알파·불투명도) */
  spec: ChunkMesh['materials'][number] | null
}

const backCache = new Map<number, Back>()

/**
 * **뚫린 칸만 메우는 소품** (`shell.facePlate`의 `holesOnly`).
 *
 * 축에 맞춘 판은 비주얼 헐 깊이에 선다. 둥글거나 안으로 들어간 건물은 헐이 건물보다 커서 판이 그 방향에서 보이는 원작 면 **앞에** 선다 —
 * 소품 590종을 다 재면(REPAIR §161) 가리는 칸이 470 `kingSta` 7,235 · 540 천막 4,285(둥근 처마라 `RING_BACKS`가 맡는다) · 541 프런티어 돔
 * 3,786 · 542 3,140 순이다. 이 소품들은 판 삼각형 가운데 그쪽을 보는 원작 면이 이미 덮는 칸에 떨어지는 것을 버린다(REPAIR §173)
 */
const HOLES_ONLY: ReadonlySet<number> = new Set([470, 541, 542])

function cachedBack(mesh: ChunkMesh, sheet: TexSheet | null, id: number): Back {
  const hit = backCache.get(id)
  if (hit !== undefined) return hit
  // 세울 카드는 빼고 센다 — 안 빼면 눕힌 자리에 비석이 한 장 더 선다 (`propPlan.shellBody`)
  //
  // ⚠️ **입체로 바꾼 것(계단·방석·의자)도 뺀다.** 안 빼면 메운 판이 옛 우물 모양을 −z 면에
  // 눌러 담아, 새 계단의 옆벽과 **같은 평면**(소품 z −0.56)에 겹쳐 선다 — 3인칭에서
  // 우물 안에 비스듬한 실금으로 보였다 (`shots/room.png` · `--hit` 실측)
  const swapped = cachedSwapProp(id, mesh, sheet)
  const plain = shellBody(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
  const body = swapped === null ? plain : dropClaims(plain, swapped.claims)
  const paint = shellPaint(body, sheet)
  // ⚠️ **둥근 건물은 판을 안 세운다** — 축에 맞춘 판이 원작 면 앞에 서서 덩어리가 된다. 빈 뒤 호만 몸통으로 닫고,
  // 띠도 벽을 실제로 찍어 읽는다 (`ringBack` · 배틀프런티어 천막)
  const ring = RING_BACKS.get(id)
  const ringBand = ring ? ringStrip(body, sheet, ring) : null
  const band = ring
    ? (ringBand ? { ...ringBand, group: ring.walls[0]! } : null)
    : wallStrip(body, sheet, wallSource(body, paint))
  let strip: Texture | null = null
  if (band) {
    // 폭 1텍셀 × 높이 h. 세로만 늘어나므로 가로 물림은 뜻이 없다
    strip = new DataTexture(band.pixels, 1, band.h)
    // 이름은 **GPU 라벨로 그대로 간다** — three가 `texture.name`을 쓴다
    // (`WebGPUTextureUtils`). 안 붙이면 드라이버 오류가 `unlabeled`라고만 말해서
    // 임자를 못 짚는다 (REPAIR §48)
    strip.name = 'prop-band'
    strip.colorSpace = SRGBColorSpace
    strip.wrapS = ClampToEdgeWrapping
    strip.wrapT = ClampToEdgeWrapping
    strip.magFilter = NearestFilter
    strip.minFilter = NearestFilter
    strip.generateMipmaps = false
    strip.needsUpdate = true
  }
  const made: Back = {
    geometry: ring ? ringBack(body, ring) : shellPlates(body, paint, HOLES_ONLY.has(id)),
    strip,
    spec: band ? mesh.materials[band.group] ?? null : null,
  }
  backCache.set(id, made)
  return made
}

/**
 * 소품 몸통과 「채운 면」을 합친 기하. **모델마다 한 번만** 만든다.
 *
 * 재질 배열은 배치마다 새것이지만(`PropFade`가 배치 하나만 흐리게 하려고
 * 그렇게 한다) **같은 칸이 같은 재질로 풀리는 짜임은 늘 같다** — 합친 결과가
 * 배치와 무관하므로 여기 담아 둔다
 */
const mergedPropCache = new Map<number, BufferGeometry | null>()

/**
 * 십자로 한 벌 더 세우는 카드 (`visual/propPlan.crossCards` · FP-07).
 *
 * ⚠️ **모델마다 하나고 안 버린다** — 합친 기하(`mergedPropCache`)와 같은 자리에
 * 산다. 배치마다 만들면 놓는 자를 새로 정해야 하는데, 이 파생은 원본 attribute를
 * **안 나눠 쓰므로**(좌표를 새로 만든다) 원본을 버릴 때 같이 버릴 수도 없다
 */
const crossPropCache = new Map<number, BufferGeometry | null>()

function cachedCrossProp(id: number, mesh: ChunkMesh, sheet: TexSheet | null): BufferGeometry | null {
  const hit = crossPropCache.get(id)
  if (hit !== undefined) return hit
  const made = crossCards(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
  crossPropCache.set(id, made)
  return made
}

/**
 * 눕힌 카드를 세운 몸통 (`visual/propPlan.standProp`) — 묘비·체육관 석상·조각상.
 * 모델마다 하나고 안 버린다 (`crossPropCache`와 같은 까닭)
 */
const stoodPropCache = new Map<number, BufferGeometry | null>()

function cachedStoodProp(id: number, mesh: ChunkMesh, sheet: TexSheet | null): BufferGeometry | null {
  const hit = stoodPropCache.get(id)
  if (hit !== undefined) return hit
  const made = standProp(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
  stoodPropCache.set(id, made)
  return made
}

/**
 * 잎 카드를 입체 나무로 바꾼 소품 — 꿀나무 (`visual/propPlan.propTree`).
 * 몸통은 잎 카드를 접어 뺀 것이고, 나무는 `Foliage`가 세운다
 */
const treePropCache = new Map<number, { body: BufferGeometry, tree: PropTree } | null>()

function cachedTreeProp(
  id: number, mesh: ChunkMesh, sheet: TexSheet | null,
): { body: BufferGeometry, tree: PropTree } | null {
  const hit = treePropCache.get(id)
  if (hit !== undefined) return hit
  const tree = propTree(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
  const made = tree === null ? null : {
    body: dropClaims(mesh, treeClaims(mesh, sheet, id, VISUAL_RECIPES, recipeMode())).geometry,
    tree,
  }
  treePropCache.set(id, made)
  return made
}

/**
 * 원본 판을 **입체로 갈아 끼운** 소품 — 내려가는 계단(`visual/stairs.propStairs`) ·
 * 방석·의자(`visual/seats.propSeat`). 몸통은 맡은 삼각형을 접어 뺀 것이고, 새 입체는
 * 원본과 같은 재질 칸이라 합친 기하에 든다. 모델마다 하나고 안 버린다
 * (`crossPropCache`와 같은 까닭)
 */
interface SwapProp {
  body: BufferGeometry
  made: BufferGeometry
  /** 접어 뺀 원본 삼각형 — 메운 판을 셀 몸통에서도 뺀다 (`cachedBack`) */
  claims: ReadonlyMap<number, string>
}

const swapPropCache = new Map<number, SwapProp | null>()

function cachedSwapProp(id: number, mesh: ChunkMesh, sheet: TexSheet | null): SwapProp | null {
  const hit = swapPropCache.get(id)
  if (hit !== undefined) return hit
  const made = propStairs(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
    ?? propSeat(mesh, sheet, id, VISUAL_RECIPES, recipeMode())
  const out = made === null ? null : {
    body: dropClaims(mesh, made.claims).geometry, made: made.geometry, claims: made.claims,
  }
  swapPropCache.set(id, out)
  return out
}

function cachedMergedProp(
  id: number, mesh: BufferGeometry, back: BufferGeometry | null, cross: BufferGeometry | null,
  swapped: BufferGeometry | null, materials: Material[],
): BufferGeometry | null {
  const hit = mergedPropCache.get(id)
  if (hit !== undefined) return hit
  const made = back === null && cross === null && swapped === null
    ? null : mergeByMaterial([mesh, back, cross, swapped], materials)
  mergedPropCache.set(id, made)
  return made
}

/**
 * 그릴 몸통 — 세운 카드(`cachedStoodProp`) · 잎 카드를 뺀 것(`cachedTreeProp`) ·
 * 입체로 갈아 끼운 판을 뺀 것(`cachedSwapProp`) · 원본
 */
function bodyOf(id: number, mesh: ChunkMesh, sheet: TexSheet | null): BufferGeometry {
  return cachedStoodProp(id, mesh, sheet) ?? cachedTreeProp(id, mesh, sheet)?.body
    ?? cachedSwapProp(id, mesh, sheet)?.body ?? mesh.geometry
}

/**
 * 그 몸통을 든 모델. 바뀐 것이 없으면 **원본 그대로**다 — 새 객체를 주면 애니 소품이
 * 노드마다 다시 쪼갠다 (`AnimatedProp`의 `splitByNode`가 `mesh`에 걸려 있다).
 *
 * ⚠️ **관절 애니 소품은 합친 몸통을 안 쓴다** — 원본 모델을 노드마다 쪼개 그린다. 꿀나무
 * (소품 26 · 노드 넷)가 그래서 합친 몸통만 바꿨을 때 옛 잎 판이 그대로 섰다 (실측 `fp-honey`)
 */
const bodyMeshCache = new Map<number, ChunkMesh>()

function bodyMesh(id: number, mesh: ChunkMesh, sheet: TexSheet | null): ChunkMesh {
  const hit = bodyMeshCache.get(id)
  if (hit !== undefined) return hit
  const geometry = bodyOf(id, mesh, sheet)
  const made = geometry === mesh.geometry ? mesh : { ...mesh, geometry }
  bodyMeshCache.set(id, made)
  return made
}

/**
 * 장치가 세우는 소품(`FeatureProps`)이 그릴 몸통과 입체 나무 — 잎 카드를 나무로 바꾼 소품(꿀나무)만 있다.
 *
 * ⚠️ **장치 쪽이 원본을 그대로 그리고 있었다.** 꿀나무 스물한 그루는 늘 `FeatureProps`가 세우는데(`movingProps`), 거기는
 * 레시피를 안 거쳐서 **55°로 눕힌 잎 카드 세 장**이 그대로 섰다. 청크 쪽은 BDSP가 서면 통째로 숨으므로 입체 나무도 같이
 * 사라지고, 209번도로 같은 BDSP 바깥에는 검은 테두리 도트 판 더미만 남았다(`vsseeker-1p-0`). 없으면 null — 원본 그대로 그린다
 */
export function featureTree(
  id: number, mesh: ChunkMesh, sheet: TexSheet | null,
): { mesh: ChunkMesh, tree: PropTree } | null {
  const made = cachedTreeProp(id, mesh, sheet)
  return made === null ? null : { mesh: bodyMesh(id, mesh, sheet), tree: made.tree }
}

/** 배치가 저 혼자 갖고 있던 재질을 버린다. `MISSING`은 모두가 함께 쓰므로 뺀다 */
function disposeProps(list: readonly Prop[]): void {
  const seen = new Set<Material>()
  for (const p of list) {
    for (const m of p.materials) {
      if (m === MISSING || seen.has(m)) continue
      seen.add(m)
      dropMaterial(m)
    }
  }
}

/**
 * 재질 하나와 **그 재질이 제 것이라고 표시한 그림**을 버린다.
 *
 * ⚠️ **`Material.dispose()`가 `map`을 안 버린다.** GPU 자리의 대부분이
 * 그림인데 오래 그것을 안 버리고 있었다 — 실측(2026-09-08 `_land42`,
 * 축복시티↔201번도로 왕복): 씬에서 **닿는** 그림은 431~500장으로 평평한데
 * three가 세는 **만든** 그림은 242 → 3,496장으로 한 번도 안 줄고 올랐다.
 * 기하도 144 → 2,181로 같은 모양이다. 「메모리가 높다」가 아니라
 * **주인 없이 남은 것이 그만큼**이라는 뜻이다.
 *
 * ⚠️ **표시가 없는 그림은 남긴다.** 나눠 쓰는 것을 버리면 다음 배치가
 * 빈 그림을 문다 (`cachedBack`의 띠 그림이 그렇다)
 */


interface Props {
  grid: MapGrid
  /**
   * 청크를 갈아 끼운 횟수 (`MapGrid.revision` · `map/matrixSwaps`). 격자는 같은 객체라 이 값이 바뀌어야 다시 받는다 —
   * 파도의길을 연 뒤 224번도로 북쪽이 옛 벽 모델로 남지 않게
   */
  revision?: number
  chunkIndex: number
  radius: number
  /** 영역의 텍스처 묶음 번호 (`maps.json`의 areas[map.area].tex) */
  texSet: number
  /**
   * 원작 지형 · 소품을 **안 그린다** — BDSP 방(`BdspRoom`)이나 지역(`BdspField`)이 그 자리에 선다. 나무 · 바위 · 화단 · 풀 · 꽃 ·
   * 물도 같이 뺀다(BDSP가 제 것을 세운다). 배치 계산은 그대로 한다: 방 벽(1인칭 앞벽)과 카메라 방 상자가 원작 바닥에서 나온다
   */
  dsHidden?: boolean
}

export function ChunkModels({ grid, revision = 0, chunkIndex, radius, texSet, dsHidden = false }: Props) {
  // 나무가 설 땅. 플레이어가 밟는 것과 **같은 자료**라 밑동이 발밑과 어긋나지
  // 않는다 — 잎 아래끝에 세우면 48,525그루 중 48,331그루가 뜬다 (`Foliage`)
  const groundAt = useCallback(
    (x: number, z: number, near: number) => grid.heightAtWorld(x, z, near), [grid])
  const [batch, setBatch] = useState<LandBatch>(EMPTY_BATCH)
  const [foliage, setFoliage] = useState<FoliageGroup[]>([])
  const [rocks, setRocks] = useState<RockGroup[]>([])
  const [planters, setPlanters] = useState<PlanterGroup[]>([])
  /** 제출한 배치의 표현 결정. 커밋 effect가 `visual/readiness`에 옮긴다 (§4.5-9) */
  const visualDecisions = useRef<{ req: number, decisions: readonly PartDecision[] } | null>(null)
  const [grass, setGrass] = useState<GrassField | null>(null)
  const [flowers, setFlowers] = useState<FlowerField | null>(null)
  const [water, setWater] = useState<WaterField | null>(null)
  const [props, setProps] = useState<Prop[]>([])
  /** 소품이 세우는 입체 나무 — 꿀나무 (`cachedTreeProp`) */
  const [propTrees, setPropTrees] = useState<FoliageGroup[]>([])
  /** 소품 애니 표. 못 받으면 소품이 지금까지처럼 가만히 선다 */
  const anims = usePropAnimSet(loadPropAnimSet)
  /**
   * 나무가 못 들어가는 칸. **두 걸음으로 나눠 받는다.**
   *
   * ⚠️ **한 걸음에 받으려다 로딩을 통째로 늦췄다.** 소품 상자를 알려면 소품
   * 모델을 받아야 하는데, 그걸 청크 effect에서 같이 기다리게 했더니 **지형이
   * 건물 다운로드를 기다렸다** — 뜨는 시간이 1.6초에서 3.1~21.9초가 됐고
   * 축복시티는 아예 시간 초과였다 (`pnpm story` 실측).
   *
   * 그래서 청크가 아는 것(세운 판)은 청크 effect가, 소품은 소품 effect가 따로
   * 적는다. 소품 쪽이 늦게 와도 나무가 한 번 더 서는 것으로 끝난다
   */
  const [plateSolid, setPlateSolid] = useState<ReadonlySet<number>>(() => new Set())
  const [propSolid, setPropSolid] = useState<ReadonlySet<number>>(() => new Set())
  // 자리 하나에 최대 스물다섯 칸을 보므로 프레임마다 부를 것은 아니다 — 나무를
  // 세울 때 한 번씩만 쓴다 (`Foliage`의 `useMemo`)
  const clearAt = useCallback(
    (x: number, z: number) => Math.min(clearance(plateSolid, x, z), clearance(propSolid, x, z)),
    [plateSolid, propSolid])

  /**
   * **못 받았을 때 사용자가 회복할 길** (후속 §6).
   *
   * ⚠️ **공유 `format` 프로미스를 다시 부를 수 있게 한 것은 자동 복구가
   * 아니다.** 한 번 거절되면 그 배치는 실패로 게시되고 effect의 의존성은
   * 그대로라 **아무것도 다시 안 부른다** — 사용자가 보는 것은 지형 없는
   * 화면 한 장이고, 새로고침 말고는 길이 없었다.
   *
   * ⚠️ **무한 재시도도 캐시 전체 삭제도 안 한다.** 세 번까지, 0.5·1·2초를
   * 두고 다시 부른다. 다 쓰면 실패한 채로 남고 그 까닭이 `terrainMark`로
   * 밖에 나간다 — 못 고친 것을 고친 척하지 않는다
   */
  const RETRY_MAX = 3
  const [attempt, setAttempt] = useState(0)
  const tries = useRef(0)
  // 자리가 바뀌면 그 자리의 몫으로 다시 센다
  useEffect(() => { tries.current = 0 }, [grid, chunkIndex, radius, texSet])

  useEffect(() => {
    let alive = true
    let retry: ReturnType<typeof setTimeout> | null = null
    const around = [...grid.chunksAround(chunkIndex, radius)]
    /**
     * ⚠️ **신원은 여기서 굳는다.** 이번 건이 무엇을 받으러 갔는지는 effect가
     * 도는 이 순간의 사실이다 — 뒤에 `world`가 어디로 가든 이 건의 신원은 안 바뀐다
     */
    const asked = { mapId: world.mapId, matrix: world.matrix, chunkIndex, want: around.length }
    const req = openTerrainRequest(asked)
    /** 청크가 몇 개나 돌아왔나. 「끝내 안 끝났다」와 「받고도 못 세웠다」를 가른다 */
    let got = 0
    /**
     * **이 건이 만든 것들.** 커밋으로 소유권이 넘어가기 전까지는 여기 있다.
     *
     * ⚠️ **짓다 터지면 놓는 자가 없었다** (후속 §6). `catch`는 빈 배치를
     * 게시하지만, 그때까지 만든 재질·합친 기하·앞벽은 그대로 GPU에 남았다.
     * 그래서 만드는 족족 여기 적고, 실패·취소 자리에서 이것만 놓는다 —
     * **공유 보관함의 것은 여기 안 들어온다**
     */
    const madeHere: { mats: Map<string, Material> | null, lands: Land[] } = {
      mats: null, lands: [],
    }
    const dropMadeHere = () => {
      for (const p of madeHere.lands) {
        releaseSplit(p.merged)
        p.merged?.dispose()
        p.room?.geometry.dispose()
      }
      if (madeHere.mats !== null) {
        for (const m of madeHere.mats.values()) {
          if (m !== MISSING) dropMaterial(m)
        }
      }
      madeHere.lands = []
      madeHere.mats = null
    }
    /** 그 칸 맵의 묶음. 행렬에 맵이 없거나(-1) 가장자리(0 `EVERYWHERE`)면 없다 */
    const homeOf = (zone: number): number | null => {
      if (zone <= 0) return null
      const area = mapById(zone)?.area
      return area === undefined ? null : world.areas?.[area]?.tex ?? null
    }
    /** 창에 실린 맵들의 묶음 — 집 없는 청크의 후보다 (`chunkSheets`) */
    const windowSets = [...new Set(around.map((c) => homeOf(c.zone)).filter((s) => s !== null))]
    /**
     * 그 청크가 모자랄 때 볼 묶음. 제 집이 맨 앞이고, 집이 없으면 창의 묶음들,
     * 그래도 없으면 그림 목록에서 찾은 하나다 (`chunkSheets`)
     */
    const extra = new Map<number, number | null>()
    const candidatesOf = (zone: number, land: number): number[] => {
      const home = homeOf(zone)
      if (home !== null) return [home]
      const far = extra.get(land)
      return far === undefined || far === null ? windowSets : [...windowSets, far]
    }
    void Promise.all([
      loadTexSheet(texSet).then((v) => { traceTerrain(req, 'sheet-done'); return v }),
      Promise.all(around.map((c) => loadChunkMesh(c.land).then((mesh) => {
        got += 1
        if (got === around.length) traceTerrain(req, 'chunks-done')
        return { c, mesh }
      }))),
    ])
      .then(async ([sheet, loaded]) => {
        // 현재 묶음에 없는 그림을 쓰는 청크가 있으면 **그 청크의 후보 묶음만** 더 받는다
        const wanted = new Set<number>()
        const short = loaded.some(({ mesh }) => missingIn(sheet, mesh.materials) > 0)
        const names = short ? await loadTexNames() : null
        for (const { c, mesh } of loaded) {
          if (missingIn(sheet, mesh.materials) === 0) continue
          if (names !== null && homeOf(c.zone) === null) extra.set(c.land, bestSet(names, texSet, mesh.materials))
          for (const s of candidatesOf(c.zone, c.land)) if (s !== texSet) wanted.add(s)
        }
        const homes = new Map<number, TexSheet>()
        await Promise.all([...wanted].map((s) => loadTexSheet(s).then((h) => { homes.set(s, h) })))
        /**
         * **어느 후보로도 못 그리는 그림은 이름으로 빌려 온다** (FP-04 · 자홍 나머지).
         *
         * 여기까지 와도 못 찾는 그림이 있다 — 한 청크가 **두 묶음에 나뉜** 그림을
         * 함께 쓰는 자리다. 영원시티 집 셋의 청크가 묶음 57의 방 그림과 함께
         * `h_kage`(그림자)를 쓰는데 그 이름은 묶음 5·7·12·19·39·51·54에만 있다.
         * 예전에는 그 서브메시가 통째로 자홍이었다 (85삼각형 · 실측 2026-09-17).
         *
         * ⚠️ **청크의 묶음은 안 바꾼다.** 모자란 그림 하나만 남의 묶음에서 꺼낸다 —
         * 묶음을 통째로 바꾸면 나머지가 다 틀어진다
         */
        /**
         * 청크마다 **어느 묶음으로 그릴까**를 여기서 정한다.
         *
         * ⚠️ **빌릴 것을 고르기 전에 정해야 한다.** 예전에는 「창이 쥔 묶음
         * 어디에도 없는 것」만 빌렸는데, 청크가 그리는 묶음은 그중 **하나**다 —
         * 영원 체육관 위층은 묶음 12로 그리면서 `gym_obj1`은 묶음 25에만 있어
         * 「쥐고 있으니 안 빌린다」로 넘어갔고, 그 서브메시가 자홍이었다
         */
        const pickOf = new Map<number, { set: number, sheet: TexSheet }>()
        for (const { c, mesh } of loaded) {
          const cands = candidatesOf(c.zone, c.land).flatMap((s) => {
            const got = homes.get(s)
            return got === undefined ? [] : [{ set: s, sheet: got }]
          })
          const picked = pickSheet(sheet, cands, mesh.materials)
          pickOf.set(c.land, picked === null
            ? { set: texSet, sheet } : { set: picked, sheet: homes.get(picked)! })
        }
        const lend = new Map<string, { set: number, sheet: TexSheet, pal: string }>()
        if (names !== null) {
          const lacking = new Map<string, { tex: string, pal: string | null }>()
          for (const { c, mesh } of loaded) {
            const mine = pickOf.get(c.land)!.sheet
            for (const m of mesh.materials) {
              if (m.tex === null) continue
              if (mine.items.some((it) => it.tex === m.tex && it.pal === (m.pal ?? ''))) continue
              lacking.set(lendKey(m.tex, m.pal), { tex: m.tex, pal: m.pal })
            }
          }
          if (lacking.size > 0) {
            const rows = lendersFor(names, [...lacking.values()])
            const need = new Set(rows.map((r) => r.set))
            const got = new Map<number, TexSheet>()
            await Promise.all([...need].map((s) => loadTexSheet(s).then((h) => { got.set(s, h) })))
            for (const r of rows) {
              const from = got.get(r.set)
              if (from !== undefined) lend.set(r.key, { set: r.set, sheet: from, pal: r.pal })
            }
          }
        }
        return { sheet, loaded, lend, pickOf }
      })
      .then(({ sheet, loaded, lend, pickOf }) => {
        if (!alive) { traceTerrain(req, 'superseded', `청크 ${String(got)}/${String(around.length)}에서 물러났다`); return }
        traceTerrain(req, 'build-begin')
        // 같은 (그림, 팔레트, 반복) 조합은 한 번만 만든다. 청크마다 새로
        // 만들면 25청크 × 19재질 = 텍스처 475개가 GPU에 올라간다
        const cache = new Map<string, Material>()
        madeHere.mats = cache
        // 그림이 같은 나무는 청크를 넘어 한 덩어리로 모은다. 창 안에 2천 그루가
        // 서므로 청크마다 따로 그리면 드로우콜이 수십 개가 된다
        const byTexture = new Map<string, FoliageGroup>()
        // 물가의 바위도 판때기 한 장이다. 나무와 같은 길로 모은다 (`Rocks`)
        const byRock = new Map<string, RockGroup>()
        const byPlanter = new Map<string, PlanterGroup>()
        // 화단 자리와 꽃잎 색. 청크를 넘어 한 덩어리로 모은다 — 창 하나에
        // 수백 칸이라 청크마다 따로 그리면 드로우콜만 늘어난다
        const petals: number[] = []
        const tints = new Set<number>()
        // 빌려 오기가 이웃의 바닥과 재질을 봐야 해서 두 걸음으로 나눈다
        /**
         * ⚠️ **깨어진 세계에서는 잎 판을 세우지 않는다.**
         *
         * 그곳은 원작의 필드 카메라를 **그대로** 쓴다 — 41.683칸 뒤 · 화각
         * 8.0914도 · −59.0515도(PARITY §6.10). 원작이 45°로 눕혀 둔 판은 바로
         * 그 렌즈에서 나무로 보이라고 그린 것이다. 그 카메라를 쓰면서 판만
         * 세우면 원작이 맞춰 둔 짝이 깨져 **검고 각진 파편**이 흩어진다 —
         * B4F에서 여든한 그루가 그렇게 나왔다 (REPAIR §15).
         *
         * 다른 맵은 우리 3인칭·1인칭으로 보므로 세우는 것이 맞다. 여기만 다르다.
         */
        const keepFoliage = isDistortionFloor(world.mapId ?? -1)
        const pieces: Piece[] = loaded.map(({ c, mesh }) => {
          const { set: pSet, sheet: pSheet } = pickOf.get(c.land)!
          const cutout = cutoutGroups(mesh, pSheet)
          /**
           * **새 표현 계획** (FIRST_PERSON §4.5). 레시피가 맡은 사각형은 덩이·세우기·
           * 껍질에서 빼고, 대체물이 이 배치에 같이 설 때만 원본에서 지운다.
           * 계획이 없으면 아래는 예전과 똑같이 돈다
           */
          const vp = keepFoliage ? null : planChunk(mesh, pSheet, pSet, c.land, VISUAL_RECIPES, recipeMode())
          const claimed = vp === null ? undefined : quadStarts(mesh, vp.plan.suppressLegacyOffsets)
          const removed = vp === null ? undefined : quadStarts(mesh, vp.plan.removeOffsets)
          /**
           * ⚠️ **맡았다고 다 눕혀 두지 않는다.** `hold`에 든 사각형은 세우기에서
           * 빠진다 — 대체물이 그 자리에 서기 때문이다. 그런데 `geometry: 'original'`
           * 레시피는 대체물을 안 만들고 **원작처럼 세워야** 하는 것들이라
           * (자전거 거치대·금빛 기둥·해골몽 그림) `hold`에서 뺀다.
           * 덩이(`plateLumps`)에서는 `claimed`로 이미 빠져 있다
           */
          const stood = vp === null ? undefined : quadStarts(mesh, vp.plan.standOffsets)
          const hold = claimed === undefined ? undefined
            : new Set([...claimed].filter((q) => removed?.has(q) !== true && stood?.has(q) !== true))
          const key = `${String(c.land)}/${String(pSet)}${vp === null ? '' : `/v${vp.plan.key}`}`
          const lumps = plateLumps(
            mesh, pSheet, cutout,
            (mesh.geometry.getAttribute('position') as BufferAttribute).array as Float32Array,
            claimed)
          // 걷어낼 것 = 바위로 갈 덩이 + 준비된 교체
          const gone = removed === undefined || removed.size === 0 ? lumps : new Set([...lumps, ...removed])
          const split = cachedSplit(key, mesh, cutout, gone, keepFoliage, hold)
          return {
            c, mesh, cutout, lumps, split,
            source: cachedFloors(key, mesh, split),
            shells: cachedShells(key, mesh, cutout, split, pSheet,
              hold === undefined || hold.size === 0 ? gone : new Set([...gone, ...hold])),
            // 계획이 없으면 걸 레시피도 없다 — 청크마다 조각을 다시 세지 않는다
            cross: vp === null ? null : cachedCrossChunk(key, mesh, pSheet, c.land, pSet),
            originX: c.mx * CHUNK_TILES + CHUNK_TILES / 2,
            originZ: c.my * CHUNK_TILES + CHUNK_TILES / 2,
            sheet: pSheet,
            set: pSet,
            visual: vp,
            cloth: vp === null || vp.cloths.length === 0 ? [] : cachedCloth(key, vp.cloths),
          }
        })
        /**
         * 나무가 못 들어가는 칸 (`clearance`).
         *
         * ⚠️ **줄기를 막힌 칸 쪽으로 미는 것만으로는 모자랐다** (`trunkNudge`).
         * 그것은 「길 위에 서지 마라」는 규칙이라, 집도 울타리도 막힌 칸이니
         * 오히려 **집 안쪽으로** 밀어 넣었다 — 사용자가 찍어 보낸 포켓몬 센터
         * 앞의 나무가 그것이다
         */
        const header = mapById(world.mapId ?? -1)
        /**
         * ⚠️ **깨어진 세계는 실내로 세면 안 된다.** 헤더는 실내라고 적혀 있지만
         * 거기는 방이 아니라 **허공에 뜬 널판**이다 — 판마다 네 변이 전부
         * 「바닥이 끝나는데 벽이 없다」라, 세우면 판마다 상자가 씌워진다.
         *
         * 실측: 1F(573)에 벽 삼각형 292개 · B4F(577)에 330개가 섰고, 원작
         * 렌즈(8.09도)로 보면 그 판들이 화면을 가로지르는 검은 띠와 세로 실선으로
         * 찍힌다 (`node .audit/probe/distortionWalls.mjs` · REPAIR §15)
         */
        const indoor = header !== null && !isOutdoors(header)
          && !isDistortionFloor(world.mapId ?? -1)
        /**
         * 어느 칸이 **문간인가** (월드 타일).
         *
         * 그 칸에는 방 벽을 문 높이만큼 비워 세운다 — 다 메우면 문이 사라지고,
         * 다 비우면 정면이 통째로 검다 (`roomWalls.ts` 머리말).
         *
         * ⚠️ **폭을 넓히지 않는다.** 한때 「원작 문이 두 칸이니 워프 양옆도
         * 비운다」고 적혀 있었는데, 두 칸짜리 문은 **워프 칸이 둘**이라 이미
         * 자료에 들어 있다 (맵 414의 셋이 그렇게 따로 적혀 있다). 양옆까지
         * 넓히면 문이 아닌 벽에 구멍이 난다
         */
        const doorTiles = indoor ? warpsOf(world.mapId ?? -1) : []

        const plates = new Set<number>()
        for (const p of pieces) {
          if (p.shells) markShells(plates, p.shells, p.originX, p.originZ)
        }
        setPlateSolid(plates)
        /**
         * 원작이 풀숲을 그리는 데 쓴 그림들 (`plates.tuftTextures`).
         *
         * ⚠️ **창 전체에서 한 번에 모은다.** 이웃에서 빌려 온 바닥은 이 청크의
         * 서브메시가 아니어서, 청크마다 따로 세면 빌려 온 풀숲이 그대로 통과한다
         */
        const tufts = new Set<string>()
        for (const p of pieces) {
          for (const name of cachedTufts(p, grid)) tufts.add(name)
        }
        /**
         * 청크마다 나무 밑에 깔 **땅 한 가지** (`plates.pickGround`).
         *
         * ⚠️ **자기 청크만 보고 고르면 청크 선이 그대로 드러난다.** 예진호수
         * (0,0)은 제 바닥이 절벽뿐이라 분홍 바위로 792칸을 깔았고 바로 옆
         * (0,1)은 풀로 616칸을 깔았다 — 숲 한복판에 직선 경계가 그어진다.
         * 그래서 **자기 + 이웃 한 겹**(3×3)을 합쳐서 고른다. 맞닿은 두 청크는
         * 아홉 칸 중 여섯을 같이 보므로 답이 거의 늘 같아진다.
         *
         * 창 전체로 넓히지 않는 것은 설원과 초원이 한 창에 같이 실릴 때
         * 한쪽이 통째로 남의 땅이 되기 때문이다
         */
        // 그 이름을 **그 청크의 묶음**에서 잰다 — 제 집 묶음으로 그리는 청크의 그림은
        // 현재 묶음에 없어서, 현재 묶음으로 재면 늘 「그 밖의 땅」(1)으로 접힌다
        const rankOf = (name: string, from: TexSheet): number =>
          (tufts.has(name) ? 0 : groundRank(from, name))
        const picked = new Map<Piece, string | null>()
        for (const p of pieces) {
          const area: GroundArea = new Map()
          for (const q of pieces) {
            if (Math.max(Math.abs(q.c.mx - p.c.mx), Math.abs(q.c.my - p.c.my)) > 1) continue
            for (const [name, a] of cachedArea(q)) {
              const rank = rankOf(name, q.sheet)
              if (rank === 0) continue
              const had = area.get(name)
              if (had) had.area += a
              else area.set(name, { rank, area: a })
            }
          }
          picked.set(p, pickGround(area))
        }
        const next = pieces.map((p) => {
          const { c, cutout, mesh, split, originX, originZ } = p
          // 잎을 남긴 자리에는 세울 나무가 없다 — `treeSites`도 빈 배열이지만
          // 뜻을 여기서 한 번 더 적어 둔다
          for (const raw of keepFoliage ? [] : treeSites(split)) {
            // ⚠️ **걸어 다니는 칸에는 밑동을 안 세우거나 비켜 세운다.** 원작
            // 나무는 판 한 장이라 통행 가능한 칸 위에 걸쳐 있어도 그림으로만
            // 보였다. 그걸 그대로 입체로 세우면 **길 한복판에 나무가 서고 몸이
            // 그 안을 지나간다** (`trunkNudge`)
            const nudge = trunkNudge(
              (tx, tz) => grid.isBlocked(tx, tz), raw.x + originX, raw.z + originZ)
            if (!nudge) continue
            const site = nudge.dx === 0 && nudge.dz === 0
              ? raw
              : { ...raw, x: raw.x + nudge.dx, z: raw.z + nudge.dz }
            const spec = mesh.materials[site.cell.group]
            // 묶음이 다르면 같은 이름이라도 색이 다르다 (`chunkSheets`)
            const key = `${spec?.tex ?? ''}/${spec?.pal ?? ''}/s${String(p.set)}`
            let group = byTexture.get(key)
            if (!group) {
              const item = p.sheet.items.find(
                (s) => s.tex === spec?.tex && s.pal === (spec.pal ?? ''))
              const colors = item
                ? plateColors(p.sheet, item)
                : { leaf: [0x4f9e52], trunk: 0x4a3a24 }
              group = { key, ...colors, items: [] }
              byTexture.set(key, group)
            }
            group.items.push([site, originX, originZ])
          }
          // 세워 놓은 바위 판. 원작은 45°로 눕힌 사각형 한 장이라 세우면
          // 새까만 달걀이 된다 — 자리와 폭만 가져와 입체로 세운다 (`Rocks`)
          for (const site of rockSites(
            mesh, (mesh.geometry.getAttribute('position') as BufferAttribute)
              .array as Float32Array, p.lumps)) {
            const spec = mesh.materials[site.group]
            // ⚠️ 열쇠에 **그림 칸**이 들어간다. 한 그림에 바위와 화분이 같이
            // 있어서 이름만으로 묶으면 화분이 바위 색으로 칠해진다
            const key = `${spec?.tex ?? ''}/${spec?.pal ?? ''}/s${String(p.set)}`
              + `/${site.u0.toFixed(3)},${site.u1.toFixed(3)}`
              + `,${site.v0.toFixed(3)},${site.v1.toFixed(3)}`
            let group = byRock.get(key)
            if (!group) {
              const item = p.sheet.items.find(
                (s) => s.tex === spec?.tex && s.pal === (spec.pal ?? ''))
              group = {
                key,
                bands: item
                  ? plateBands(p.sheet, item, site.u0, site.u1, site.v0, site.v1)
                  : [0x8c8c84],
                // **문양은 그림에서 온다.** 층 색은 그림을 못 받았을 때의 길이다
                crop: rockLook(p.sheet, item, site).crop,
                items: [],
              }
              byRock.set(key, group)
            }
            group.items.push([site, originX, originZ])
          }
          // 새 표현이 세우는 화분 (`visual/Planters`) — 같은 모양끼리 청크를 넘어 모은다
          for (const one of p.visual?.planters ?? []) {
            let group = byPlanter.get(one.key)
            if (!group) {
              group = planterGroupOf(one)
              byPlanter.set(one.key, group)
            }
            group.items.push([one.site, originX, originZ])
          }
          // 바닥에 깔린 꽃 그림 위에 실제로 서는 송이를 얹는다 (`Flowers`)
          for (const site of flowerSites(mesh, split)) {
            for (const c of flowerColors(p.sheet, mesh, site.group)) tints.add(c)
            for (let k = 0; k < FLOWERS_PER_TILE; k++) {
              const jx = flowerJitter(site.x, site.z, k * 2)
              const jz = flowerJitter(site.x, site.z, k * 2 + 1)
              petals.push(site.x + originX + jx, site.y + 0.02, site.z + originZ + jz)
            }
          }
          // 몸통을 얻는 불투명 판(`cards.SOLID_CARDS` — 깃대)도 양면이다. 옆면 · 뒷면이 같은 재질이라 감는 방향을 안 탄다
          const materials = materialsFor(
            mesh, p.sheet, cache, p.cutout.map((c, g) => c || isSolidCard(mesh.materials[g]?.tex)), p.set, lend)
          const tone = roomToneOf(grid.meta.id)
          if (tone !== null) toneMaterials(materials.filter((m) => m !== MISSING), tone)
          // 깔 땅이 제 청크에 없으면 이웃에서 빌려 온다. 재질은 이 배열 뒤에 붙는다.
          //
          // ⚠️ **물·턱만 있는 청크도 "없는 것"으로 친다** (`plates.floorSource`).
          // 그 그림을 숲 밑에 깔면 잔디에 파란 마름모와 갈색 턱 띠가 그어진다.
          //
          // ⚠️ **「바닥이 하나도 없을 때만」으로 두었던 것이 고장이었다.** 예진호수
          // (0,0)에는 바닥이 있긴 있었다 — 절벽뿐이었을 뿐이다. 그래서 안 빌려
          // 오고 분홍 바위로 숲을 792칸 깔았다. 이제는 **고른 땅이 없으면** 빌린다.
          // 이웃에서도 못 빌려 오면 그때 마지막 보루를 쓴다 — 발밑이 뚫리는
          // 것보다는 낫다
          const pick = picked.get(p) ?? undefined
          const mine = pick !== undefined
            && p.source.floors.some((f) => (mesh.materials[f.group]?.tex ?? '') === pick)
          const borrowed = mine ? [] : borrowFloors(p, pieces, materials, cache, pick)
          const floors = borrowed.length > 0
            ? borrowed
            : p.source.floors.length > 0 ? [] : p.source.fallback ?? []
          // 원작 숲에는 바닥이 없다 — 잎에 가려 보일 일이 없어서 안 만든 것이다.
          // 그 칸에 깔 바닥 삼각형의 **서브메시와 UV 평면**을 이어 쓰되,
          // **한 그림으로 통일한다** (`plates.oneGround`) — 칸마다 제일 가까운
          // 것을 집으면 나무 밑이 눈·절벽·모래 누더기가 된다
          const floor = floorPatch(
            split, (x, z, near) => groundAt(x + originX, z + originZ, near),
            floors, p.source,
            // 풀숲 그림은 아예 후보에서 뺀다 — 깔면 숲 바닥이 통째로
            // 풀숲으로 보이는데 정작 인카운터 칸은 거기가 아니다
            (g) => {
              const name = materials[g]?.name ?? ''
              return { name, rank: rankOf(name, p.sheet) }
            },
            pick,
            // 머리 위를 덮은 판이 **벽인지 지붕인지**는 통행값이 가른다
            // (`plates.standLevel`) — 막힌 칸의 판은 건물 외벽이고, 걸어
            // 다니는 칸의 판은 성문 아치처럼 그 밑을 지나가는 것이다
            (x, z) => grid.isBlockedAtWorld(x + originX, z + originZ))
          const land: Land = {
            key: `${String(c.mx)},${String(c.my)},${String(c.land)}`,
            index: c.land,
            x: originX,
            z: originZ,
            mesh,
            geometry: split.geometry,
            materials,
            // 원작 실내는 카메라가 고정이라 **안 보이는 쪽 벽을 안 만들었다** —
            // 문이 있는 앞벽이 그렇다. 출입구까지 다 세운다 (`roomWalls.ts`).
            // 실외에는 안 건다: 거기서 바닥이 끝나는 자리는 맵 가장자리라
            // 벽을 세우면 세계가 상자 안에 갇힌다
            room: indoor
              ? roomWalls(split, (g) => cutout[g] !== true,
                // 워프는 맵 칸이고 `roomWalls`가 세는 것은 청크 로컬이다
                new Set(doorTiles.map((w) => cellKey(w.x - originX, w.z - originZ))))
              : null,
            // ⚠️ **방 벽은 안 합친다.** 나머지 셋은 그림자를 던지는데 방 벽은
            // 받기만 한다 — 합치면 안 보이는 앞벽이 방 안에 그림자를 드리운다
            merged: mergeByMaterial(
              [split.geometry, floor?.geometry, p.shells?.geometry, p.cross], materials),
            cloth: p.cloth.map(({ group, geometry }) => {
              // 그림은 원작 판 재질의 것을 나눠 쓴다 — 같은 재질이면 천 재질도 하나다(이 배치의 보관함)
              const from = materials[group]!
              const ck = `천/${from.uuid}`
              let material = cache.get(ck)
              if (material === undefined) {
                const tint = (from as Material & { color?: Color }).color?.clone() ?? new Color(1, 1, 1)
                const shade = p.visual?.cloths.find((c) => c.group === group)?.panel.tint
                if (shade) tint.multiply(new Color(shade[0], shade[1], shade[2]))
                material = clothMaterial((from as Material & { map?: Texture | null }).map ?? null, tint, from.name)
                cache.set(ck, material)
              }
              return { key: `${String(group)}`, geometry, material }
            }),
          }
          // ⚠️ **만들자마자 적는다** (§6). 다음 조각에서 터지면 여기까지가
          // 이 건이 만든 것이고, 놓는 자는 실패 경계다
          madeHere.lands.push(land)
          return land
        })
        // ⚠️ **카메라가 방 밖에 서지 않게 테두리를 넘긴다** (REPAIR §5).
        //
        // 3인칭이 여덟 칸 뒤에서 보므로 작은 방에서는 카메라가 바닥 밖으로
        // 나가고, 그러면 화면 아래가 통째로 검어진다 — 포켓몬센터가 7.5칸,
        // 들판 체육관이 7.5칸 밖이었다 (`node .audit/probe/roomBox.mjs`).
        //
        // ⚠️ **방을 아는 자료가 이것뿐이다.** 통행 격자는 방 밖도 「안 막힘」으로
        // 두고 높이 판은 행렬 전체를 덮는 맵이 있다 — **그려진 바닥**만이 방이다.
        // 그 칸은 `roomWalls`가 벽 세울 자리를 찾느라 이미 세고 있다.
        //
        // ⚠️ **실외에는 안 넘긴다.** 거기서 바닥이 끝나는 자리는 맵 가장자리라
        // 물리면 신오 끝에서 화면이 갇힌다 (`roomWalls`를 실외에 안 거는 것과 같다)
        //
        // ⚠️ **하나로 감싸면 안 된다.** 방에서 떨어진 바닥 한 칸이 상자를 통째로
        // 부풀린다 — 연고시티 체육관 문 방(89)이 방은 x 1~15 · z 3~10인데 상자는
        // x −2~24 · z 0~19였고, 그 여유만큼 카메라가 벽을 지나 밖으로 나가
        // 화면의 73.1%가 검었다 (REPAIR §13). **이어진 것끼리** 갈라 넘긴다
        let rooms: RoomBox[] = []
        if (indoor) {
          const tiles: number[] = []
          for (const p2 of pieces) {
            tiles.push(...floorTiles(p2.split, { x: p2.originX, z: p2.originZ }))
          }
          rooms = floorRegions(tiles, (x, z) => grid.isBlocked(x, z))
        }
        // ⚠️ **여기서 안 세운다** — 커밋과 같은 순간에 간다 (아래 effect, §6)

        // 이 배치가 만든 재질은 **배치와 함께** 간다 — 커밋 뒤에 앞 배치의 것을 버린다
        traceTerrain(req, 'submitted', `땅 ${String(next.length)}조각 · 재질 ${String(cache.size)}개`)
        tries.current = 0
        // ⚠️ **여기서 소유권이 옮겨 간다.** 이 줄 뒤로 `madeHere`는 비어 있어야
        // 한다 — 안 그러면 실패 정리가 **씬에 서 있는 것**을 놓는다
        inflight.current = { req, lands: next, mats: [...cache.values()] }
        madeHere.lands = []
        madeHere.mats = null
        setBatch({
          req, ...asked, failed: false, why: null, lands: next, mats: [...cache.values()],
          rooms,
        })
        setFoliage([...byTexture.values()])
        setRocks([...byRock.values()])
        setPlanters([...byPlanter.values()])
        // 대체물의 결정 — **커밋 뒤에** 적는다(아래 effect). 여기서는 들고만 있다
        visualDecisions.current = {
          req, decisions: pieces.flatMap((p): readonly PartDecision[] => p.visual?.plan.decisions ?? []),
        }
        // 풀숲 자리는 격자가 준다 — 그림이 아니라 타일 거동값이다. 색만
        // 이 영역 그림에서 가져온다
        setGrass({ spots: grassSpots(grid, chunkIndex, radius), colors: grassColors(sheet) })
        setFlowers(petals.length === 0 ? null : {
          spots: new Float32Array(petals),
          colors: [...tints].slice(0, 4),
          stem: 0x3f7a3a,
        })
        // 물도 자리는 거동값이 준다 — 색만 이 영역 그림에서 가져온다
        setWater({ ...waterField(grid, chunkIndex, radius), colors: waterColors(sheet) })
      })
      .catch((e: unknown) => {
        if (alive) {
          /**
           * ⚠️ **오래 이 자리가 조용했다.** 청크를 하나라도 못 받으면
           * `Promise.all`이 통째로 거절되고, 여기서 빈손으로 접은 뒤
           * **아무 자국도 안 남겼다** — 밖에서 보이는 것은 「지형 없는 하늘」
           * 한 장뿐이었고, 그것을 판정하는 자는 「덜 기다렸나」를 의심했다.
           * 삼키지 않고 적는다 (`scene/terrainMark`가 밖으로 낸다)
           */
          const why = String((e as Error | null)?.message ?? e).slice(0, 200)
          traceTerrain(req, 'failed', `청크 ${String(got)}/${String(around.length)} · ${why}`)
          // ⚠️ **빈 배치를 게시하기 전에 이 건이 만든 것을 놓는다** (§6)
          dropMadeHere()
          console.error(`[scene] 청크를 못 받아 지형을 비웠다 — 맵 ${String(world.mapId)}`
            + `/${String(world.matrix)} 칸 ${String(chunkIndex)} · ${why}`)
          setBatch({ req, ...asked, failed: true, why, lands: [], mats: [], rooms: [] })
          setFoliage([]); setRocks([]); setPlanters([])
          setGrass(null); setWater(null); setFlowers(null)
          if (tries.current < RETRY_MAX) {
            tries.current += 1
            const wait = 500 * 2 ** (tries.current - 1)
            traceTerrain(req, 'retry', `${String(tries.current)}/${String(RETRY_MAX)}번째를 ${String(wait)}ms 뒤에`)
            retry = setTimeout(() => { setAttempt((n) => n + 1) }, wait)
          } else {
            traceTerrain(req, 'gave-up', `${String(RETRY_MAX)}번 다시 불러도 안 됐다`)
          }
        }
        // ⚠️ **물러난 뒤에 온 실패도 만든 것을 놓아야 한다.** `alive`가 거짓인
        // 동안 게시는 안 하지만, 짓다 만 것이 있으면 그것은 여전히 우리 것이다
        if (!alive) dropMadeHere()
      })
    return () => {
      alive = false
      if (retry !== null) clearTimeout(retry)
      // ⚠️ **취소도 정리 경계다** (§6). 이 건이 이미 지어 놓은 것이 있으면
      // 그대로 남기지 않는다 — 커밋된 것은 위에서 `madeHere`를 비웠으므로
      // 여기서 놓이는 일이 없다
      dropMadeHere()
    }
  }, [grid, revision, chunkIndex, radius, texSet, groundAt, attempt])

  /**
   * **커밋이 끝났다 — 이제 씬에 있다.** 밖에서 「지형이 섰는가」를 상태로
   * 기다릴 수 있게 한 줄 적는다 (`scene/terrainMark`). 읽기만 되는 자리다
   */
  useEffect(() => {
    traceTerrain(batch.req, 'committed', `땅 ${String(batch.lands.length)}조각`)
    // 대체물은 땅과 같은 커밋에 섰다 — 그 결정을 이제 적는다
    const seen = visualDecisions.current
    noteVisualDecisions(batch.req, seen !== null && seen.req === batch.req ? seen.decisions : [])
    // ⚠️ **땅과 방 테두리가 같은 순간에 바뀐다** (후속 §6)
    cameraSystem.rooms = batch.rooms
    markTerrain({
      req: batch.req,
      mapId: batch.mapId, matrix: batch.matrix, chunkIndex: batch.chunkIndex,
      want: batch.want, placed: batch.lands.length, failed: batch.failed, why: batch.why,
    })
  }, [batch])

  // 소품(집·간판)은 청크 모델에 없다. 배치 기록이 번호와 자리를 준다
  useEffect(() => {
    let alive = true
    const spots = [...grid.chunksAround(chunkIndex, radius)]
      .flatMap((c) => grid.meta.buildings[String(c.i)] ?? [])
    const wanted = [...new Set(spots.map((b) => b.model))]
    // 석상이 있는 자리만 입체 석상을 받는다 (`statueModel`)
    const statues = wanted.some(isStatueProp) ? loadStatue() : Promise.resolve(null)
    void Promise.all([statues, Promise.all(wanted.map((id) =>
      Promise.all([loadPropMesh(id), loadPropSheet(id)])
        .then(([mesh, sheet]) => ({ id, mesh, sheet }))
        .catch(() => null)))])
      .then(([statue, loaded]) => {
        if (!alive) return
        const tone = roomToneOf(grid.meta.id)
        const byId = new Map(loaded.filter((x) => x !== null).map((x) => [x.id, x]))
        // 나무가 비켜설 자리. 모델을 이미 받았으므로 상자를 여기서 찍는다
        const blockers = new Set<number>()
        for (const b of spots) {
          const got = byId.get(b.model)
          if (!got) continue
          if (!got.mesh.geometry.boundingBox) got.mesh.geometry.computeBoundingBox()
          const box = got.mesh.geometry.boundingBox
          if (!box) continue
          // 오버월드 배치는 실측으로 회전 0 · 크기 1이지만, 던전·실내에 0이 아닌
          // 값이 있으므로 Y축 회전만큼 네 귀퉁이를 돌려 상자를 다시 잡는다
          const a = b.rot?.[1] ?? 0
          const [sx, sz] = [b.scale?.[0] ?? 1, b.scale?.[2] ?? 1]
          const cos = Math.cos(a), sin = Math.sin(a)
          let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
          for (const [px, pz] of [
            [box.min.x, box.min.z], [box.max.x, box.min.z],
            [box.min.x, box.max.z], [box.max.x, box.max.z]] as const) {
            const rx = (px * sx) * cos + (pz * sz) * sin
            const rz = -(px * sx) * sin + (pz * sz) * cos
            x0 = Math.min(x0, rx); x1 = Math.max(x1, rx)
            z0 = Math.min(z0, rz); z1 = Math.max(z1, rz)
          }
          markBox(blockers, b.x + x0, b.x + x1, b.z + z0, b.z + z1)
        }
        setPropSolid(blockers)
        // 잎 카드를 입체 나무로 바꾼 소품의 나무 자리. 몸통과 **같은 변환**으로 옮긴다
        // (위 상자와 같은 Y축 회전 · 크기)
        const trees = new Map<string, FoliageGroup>()
        for (const b of spots) {
          // 장치가 가져간 소품(꿀나무)은 나무까지 `FeatureProps`가 세운다 — 여기서도 세우면 두 그루가 겹친다
          if (isFeaturePlacement(b.model, b.x, b.z)) continue
          const got = byId.get(b.model)
          const made = got ? cachedTreeProp(got.id, got.mesh, got.sheet) : null
          if (!made) continue
          const t = made.tree
          const a = b.rot?.[1] ?? 0
          const [sx, sy, sz] = [b.scale?.[0] ?? 1, b.scale?.[1] ?? 1, b.scale?.[2] ?? 1]
          const x = b.x + (t.x * sx) * Math.cos(a) + (t.z * sz) * Math.sin(a)
          const z = b.z - (t.x * sx) * Math.sin(a) + (t.z * sz) * Math.cos(a)
          const key = `prop${String(got!.id)}`
          let group = trees.get(key)
          if (!group) { group = { key, leaf: t.leaf, trunk: t.trunk, items: [] }; trees.set(key, group) }
          group.items.push([{
            key: cellKey(Math.floor(x), Math.floor(z)),
            cell: { minY: b.y + t.minY * sy, maxY: b.y + t.maxY * sy, group: 0 },
            x, z,
          }, 0, 0])
        }
        setPropTrees([...trees.values()])
        setProps(spots.flatMap((b, i) => {
          const got = byId.get(b.model)
          if (!got) return []
          // ⚠️ **장치가 움직이는 소품은 여기서 안 그린다.** 배치 기록의 y는
          // 「처음 자리」 하나뿐이라, 여기서 그리면 승강판이 올라가도 그림이 그
          // 자리에 남는다. `FeatureProps`가 지금 자리에 세운다 (PARITY §7.12)
          if (isFeaturePlacement(b.model, b.x, b.z)) return []
          // ⚠️ 재질 보관함이 **배치마다** 새것이다. 나눠 쓰면 카메라를 막은 집
          // 하나를 흐리게 할 때 같은 모델의 다른 집까지 같이 흐려진다 (`PropFade`)
          const own = new Map<string, Material>()
          const key = `${String(b.model)}/${String(i)}/${String(b.x)}/${String(b.y)}/${String(b.z)}`
          // 그림판 석상 대신 입체 석상 — 재질은 배치마다 사본이다(`PropFade`). 그림은 나눠 쓴다
          if (statue !== null && isStatueProp(b.model)) {
            const material = statue.material.clone()
            material.userData[ALWAYS_ASYNC] = true
            return [{
              key, index: b.model, x: b.x, y: b.y, z: b.z, rot: b.rot, scale: b.scale,
              mesh: got.mesh, sheet: got.sheet, fill: null, geometry: statue.geometry, materials: [material],
            }]
          }
          const materials = materialsFor(
            // 소품은 **전부** 양면으로 그린다. 간판·그림자처럼 한 장짜리가
            // 98개나 되고, 그것들은 단면으로 두면 뒤에서 사라진다
            got.mesh, got.sheet, own, got.mesh.materials.map(() => true), undefined, undefined, 'prop')
          if (tone !== null) toneMaterials(materials.filter((m) => m !== MISSING), tone)
          const back = cachedBack(got.mesh, got.sheet, got.id)
          // 띠 재질은 소품 재질 배열 **뒤에** 붙는다 (`shell.stripGroup`). 배치마다
          // 새로 만들되 그림은 모델이 갖고 있는 것을 나눠 쓴다
          if (back.strip && back.spec) {
            const strip = tone === null
              ? makeMaterial(back.spec, back.strip, true)
              : ownMap(makeMaterial(back.spec, tonedStrip(back.strip, tone), true))
            propPriority(strip, materials.length)
            materials.push(strip)
          }
          // ⚠️ **소품은 지형이 선 뒤에 따로 붙는다** — 워프 덮개의 비동기 창(`terrainLanded`)이 그것을 안 기다려서, 창이 닫힌
          // 뒤에 붙는 소품은 동기로 구워져 멎었다(리그 로비 실측: 창 닫힌 뒤 동기 15건 중 소품 5 · 한 건에 230~410ms).
          // 늘 비동기로 굽게 해 둔다 — 창 안이면 창이 기다리고, 창 밖이면 구워질 때까지 몇 프레임 안 보일 뿐이다
          for (const m of materials) m.userData[ALWAYS_ASYNC] = true
          return [{
            // ⚠️ **y를 빼면 안 된다.** 깨어진 세계는 열 층이 같은 x·z 위에 세로로
            // 쌓여 있어서, 높이가 없으면 다른 층의 같은 소품이 같은 열쇠가 된다 —
            // React가 「중복 key」로 울고 한쪽이 안 그려진다
            key,
            index: b.model,
            x: b.x, y: b.y, z: b.z,
            rot: b.rot, scale: b.scale,
            // 세운 카드·잎 카드를 뺀 몸통을 애니 소품도 쓴다 (`bodyMesh`)
            mesh: bodyMesh(got.id, got.mesh, got.sheet),
            sheet: got.sheet,
            // 원작이 안 그린 면을 메운 판. 애니가 도는 소품은 몸통을 노드마다
            // 쪼개므로 합친 기하를 못 쓴다 — 이것만 따로 한 번 더 그린다
            fill: back.geometry,
            // 몸통과 채운 면을 합친 것. 합칠 것이 없으면 몸통 그대로다.
            // 눕힌 카드를 세운 모델은 세운 몸통을 쓴다 (`cachedStoodProp`)
            geometry: cachedMergedProp(
              got.id, bodyOf(got.id, got.mesh, got.sheet), back.geometry,
              cachedCrossProp(got.id, got.mesh, got.sheet),
              cachedSwapProp(got.id, got.mesh, got.sheet)?.made ?? null, materials,
            ) ?? bodyOf(got.id, got.mesh, got.sheet),
            materials,
          }]
        }))
      })
      .catch(() => { if (alive) { setProps([]); setPropTrees([]) } })
    return () => { alive = false }
  }, [grid, revision, chunkIndex, radius])

  // 소품 재질은 배치마다 새로 굽는다(위 참조). 창이 옮겨 가면 앞 창의 것을
  // 버려야 GPU에 쌓인다 — 그림 자체는 공유라 같이 안 버린다.
  //
  // **그린 다음에** 버린다. 새 목록이 화면에 붙은 뒤라야 방금 버린 재질을
  // 한 프레임 더 그리는 일이 없다
  const shown = useRef<Prop[]>([])
  useEffect(() => {
    const old = shown.current
    shown.current = props
    disposeProps(old)
  }, [props])
  useEffect(() => () => { disposeProps(shown.current) }, [])

  // 합친 청크 기하는 **배치마다 새것이다** — 메운 바닥이 이웃 지형에서 타일을
  // 빌려 오느라 자리에 매여 있어서 청크 번호로 나눠 쓸 수가 없다. 창이 옮겨
  // 가면 앞 창의 것을 버려야 GPU에 쌓인다.
  //
  // **그린 다음에** 버린다 — 새 목록이 붙은 뒤라야 방금 버린 것을 한 프레임
  // 더 그리는 일이 없다 (소품 재질과 같은 차례다)
  const standing = useRef<LandBatch>(EMPTY_BATCH)
  /**
   * **제출했지만 아직 커밋 안 된 것.** 소유권이 씬으로 넘어가기 전의 자리다
   * (후속 §6). 커밋되면 비우고, 커밋 전에 언마운트되면 여기서 놓는다
   */
  const inflight = useRef<{ req: number, lands: Land[], mats: Material[] } | null>(null)
  /**
   * 지형 재질과 그 그림을 같이 버린다.
   *
   * ⚠️ **`Material.dispose()`는 `map`을 안 버린다.** 그림이 GPU 자리의 대부분인데
   * 재질만 버리면 그대로 남는다 — 위 실측의 「그림 7,601장」이 그것이다.
   *
   * ⚠️ **`MISSING`은 건드리지 않는다.** 모듈이 하나 들고 온 나눠 쓰는 재질이라
   * 버리면 그다음 못 찾은 서브메시가 통째로 사라진다
   */
  const dropMaterials = (list: readonly Material[]) => {
    for (const m of list) {
      if (m === MISSING) continue
      dropMaterial(m)
    }
  }
  /**
   * 배치가 **제 것으로 만든 기하**를 전부 놓는다 (후속 §5·§6).
   *
   * ⚠️ **셋이다.** 합친 지형(`merged`)만 놓고 있었는데, 그림자를 가른 파생
   * 기하(`splitShadow`)와 실내 앞벽(`room`)도 이 배치가 만든 것이다 — 둘 다
   * 놓는 자가 없었다.
   *
   * ⚠️ **파생을 먼저 놓는다.** 파생은 원본과 attribute를 나눠 쓰므로 원본이
   * 살아 있는 동안 놓으면 안 된다 — 여기서는 셋이 **같은 순간에** 간다
   */
  const dropLands = (lands: readonly Land[]) => {
    for (const p of lands) {
      releaseSplit(p.merged)
      p.merged?.dispose()
      p.room?.geometry.dispose()
    }
  }
  useEffect(() => {
    const old = standing.current
    standing.current = batch
    // 커밋됐다 — 이제 이 배치의 소유권은 씬에 있다 (`inflight`가 놓는 일 없다)
    if (inflight.current?.req === batch.req) inflight.current = null
    if (old.req === batch.req) return
    dropLands(old.lands)
    dropMaterials(old.mats)
  }, [batch])
  useEffect(() => () => {
    dropLands(standing.current.lands)
    dropMaterials(standing.current.mats)
    /**
     * ⚠️ **제출했는데 커밋 못 한 것이 남는다.** `setBatch` 뒤에 그리기 전에
     * 언마운트되면 위 `[batch]` effect가 안 돌아 **소유권이 아무 데도 없다** —
     * 그때 만든 기하와 재질을 놓는 자가 없었다 (후속 §6)
     */
    if (inflight.current !== null) {
      dropLands(inflight.current.lands)
      dropMaterials(inflight.current.mats)
      inflight.current = null
    }
  }, [])

  /** BDSP가 쥔 자리에서도 원작에서 세울 것 (`keptOverBdsp`). 이 배치의 맵으로 고른다 — 땅과 같은 커밋이다 */
  const kept = dsHidden ? keptOverBdsp(mapById(batch.mapId)?.matrix ?? -1) : null
  /** BDSP가 안 지은 상자 — 그 안만 원작 지형을 세운다 (`dsOverBdsp`). 이 배치의 행렬로 고른다 */
  const dsBoxes = dsHidden ? dsTerrainBoxes(batch.matrix) : null
  const dsProps = dsHidden ? dsPropsOverBdsp(batch.matrix) : null
  const shownProps = dsHidden
    ? props.filter((p) => kept?.models.has(p.index) === true || dsProps?.has(p.index) === true)
    : props
  /** 상자를 통째로 원작이 쥐면 풀숲 포기도 그 안만 세운다 */
  const boxGrass = useMemo(() => (dsBoxes === null ? null : spotsInBoxes(grass, dsBoxes)), [grass, dsBoxes])

  return (
    <group>
      {!dsHidden && <LeanCards lands={batch.lands} />}
      {/*
        땅도 그림자를 던진다 — 나무·절벽이 청크 모델 안에 들어 있어서 여기서
        안 던지면 숲이 통째로 그림자를 안 만든다
      */}
      {batch.lands.map((p) => (
        <group key={p.key} position={[p.x, 0, p.z]}>
          {/*
            지형 + 숲 바닥의 구멍을 메운 판 + 울타리·표지판의 옆면.

            셋이 **같은 재질 배열**을 쓰는데 메시가 셋이라 청크마다 콜이 세
            몫 나갔다 — `poketch`에서 지형 230칸 · 메운 바닥 226칸 · 판 옆면
            109칸이다. 재질별로 색인을 다시 모아 하나로 합친다 (`mergeGroups`):

              메운 바닥 — 원작은 서 있는 잎 판이 제 바닥 판보다 옆으로 더 나가
                있어서, 걷어내고 나면 잎 칸의 15.6%가 발밑이 뚫린다
              판 옆면 — 원작 판 한 장은 옆에서 보면 선 하나로 사라진다.
                그림의 실루엣을 그대로 밀어내 두께를 준다

            ⚠️ **이름은 장식이 아니다.** `pnpm shot --hit`이 화면의 한 점에
            광선을 쏘아 "무엇이 거기 있느냐"를 되묻는다. 합치면서 셋을 가르는
            이름은 잃었고, 대신 방 벽은 그대로 제 이름으로 선다.

            ⚠️ 합치면 **메운 바닥도 그림자를 던진다.** 원래는 받기만 했다
          */}
          {!dsHidden && <TerrainMesh geometry={p.merged ?? p.geometry} materials={p.materials} />}
          {!dsHidden && (
            <RailVeil mapId={batch.mapId} x={p.x} z={p.z} geometry={p.merged ?? p.geometry} materials={p.materials} />
          )}
          {dsBoxes !== null && landTouches(p.x, p.z, dsBoxes) && <KeptTerrain land={p} boxes={dsBoxes} />}
          {/*
            원작이 안 만든 실내 앞벽. 카메라가 도는 화면에서는 그 자리가
            통째로 검게 뚫려 보인다 (`roomWalls.ts`)
          */}
          {p.room && !dsHidden && (
            <mesh name="방 벽" geometry={p.room.geometry} material={p.materials} receiveShadow />
          )}
          {kept !== null && kept.textures.size > 0 && <KeptLand land={p} kept={kept} />}
          {/* 깃발 — 원작 판 대신 펄럭이는 천 (`cloth.ts`). 판을 걷은 자리라 BDSP가 쥔 맵에서는 안 건다 */}
          {!dsHidden && p.cloth.map((c) => (
            <mesh key={c.key} name="천" geometry={c.geometry} material={c.material} castShadow receiveShadow />
          ))}
        </group>
      ))}
      {/*
        나무. 원작은 판때기 한 장이라 옆·뒤에서 종잇장이 된다 — 자리와 폭과
        색만 가져와 입체로 세운다 (`plates.ts`)
      */}
      {!dsHidden && <Foliage groups={foliage} ground={groundAt} clear={clearAt} />}
      {/*
        소품의 잎 카드를 바꾼 입체 나무 — 꿀나무. 비켜설 자리(`clear`)는 안 준다:
        막힘 상자에 **제 소품**(그루터기)이 들어 있어서 주면 제 자리에서 안 자란다
      */}
      {!dsHidden && <Foliage groups={propTrees} ground={groundAt} />}
      {/*
        물가의 바위. 원작은 45°로 눕힌 판 한 장이라(실측 1,001장이 전부 그렇다)
        세우면 새까만 달걀이 물 위에 늘어선다 — 자리와 폭만 가져온다 (`Rocks.tsx`)
      */}
      {!dsHidden && <Rocks groups={rocks} />}
      {!dsHidden && <Planters groups={planters} />}
      {/*
        긴 풀. 원작은 바닥 그림이라 1인칭에서 초록 장판이 된다 — 거동값
        `0x0002`인 칸에만 포기를 세운다 (`Grass.tsx`)
      */}
      {!dsHidden && <Grass field={grass} />}
      {boxGrass !== null && <Grass field={boxGrass} />}
      {/*
        화단. 원작은 바닥 그림이라 3인칭에서 잔디 위에 뿌린 색종이가 된다 —
        그 칸에 실제로 서는 꽃송이를 얹는다 (`Flowers.tsx`)
      */}
      {!dsHidden && <Flowers field={flowers} />}
      {/*
        물. 원작은 바닥 도트라 1인칭에서 파란 장판이 된다 — 거동값 `0x0015`·
        `0x0010`인 칸 위에 실제로 출렁이는 면을 얹는다 (`Water.tsx`)
      */}
      {!dsHidden && <Water field={water} />}
      {/*
        회전·크기는 배치 기록이 준다. 오버월드 468곳은 실측으로 전부 회전 0 ·
        크기 1이라 단위를 확인할 자리가 없다 — 0이 아닌 값이 나오는 실내·던전을
        붙일 때 라디안인지 다시 봐야 한다
      */}
      {shownProps.map((p) => (
        <PropPlace key={p.key} p={p} shift={kept?.shift}>
          {/*
            3인칭에서 카메라와 플레이어 사이에 든 건물은 흐려진다. 나무는 이미
            비켜 주는데 집은 안 비켜서 화면의 절반이 지붕이 됐다 (`PropFade`)
          */}
          <PropFade geometry={p.geometry} materials={p.materials} whole={isStatueProp(p.index)}>
            {/*
              몸통 + 빠진 면. 원작 소품은 면이 통째로 없다 — 배치 501개 기준
              −Z가 64% · −X가 40% · +Y가 31% · +X가 22%다. 그쪽으로 돌아가면
              반대편 벽의 **안쪽**이 보인다 (`shell.ts`).

              둘이 같은 재질 배열을 쓰므로 한 기하로 합쳐 둔다 (`mergeGroups`) —
              `poketch`에서 소품 124칸 + 채운 면 113칸이 따로 나가던 자리다
            */}
            {/*
              애니가 있는 소품 112개는 원작 클립이 돌린다 — 문짝이 노드로 돌고,
              폭포·용암이 UV로 흐르고, 에스컬레이터가 그림을 갈아 낀다
              (`AnimatedProp`). 표를 아직 못 받았으면 정적 메시가 그대로 선다
            */}
            {anims && hasPropAnim(anims, p.index) ? (
              <AnimatedProp
                model={p.index} tile={[Math.floor(p.x), Math.floor(p.z)]}
                mesh={p.mesh} sheet={p.sheet} materials={p.materials} set={anims}
                whole={p.geometry} fill={p.fill}
              />
            ) : (
              <TerrainMesh geometry={p.geometry} materials={p.materials} name="소품" />
            )}
          </PropFade>
        </PropPlace>
      ))}
    </group>
  )
}

/**
 * 소품 하나의 자리 — 배 소품(운하 34 · 선단 538)만 배로 건너가기가 밀 수 있게 감싼다 (`ShipDrift`).
 *
 * `shift`는 BDSP 위에 남긴 소품을 BDSP 벽에 맞추는 이동이다 (`keptOverBdsp`). ⚠️ **배치 자리(`p.x`·`p.z`)는 안 바꾼다** —
 * 문 애니가 그 칸으로 제 문을 찾는다 (`AnimatedProp`의 `tile`)
 */
function PropPlace({ p, shift, children }: {
  p: Prop, shift?: readonly [number, number, number], children: ReactNode,
}) {
  if (isShipProp(p.index)) {
    return <ShipDrift id={p.key} model={p.index} at={[p.x, p.y, p.z]} rotation={p.rot} scale={p.scale}>{children}</ShipDrift>
  }
  const [dx, dy, dz] = shift ?? [0, 0, 0]
  return <group position={[p.x + dx, p.y + dy, p.z + dz]} rotation={p.rot} scale={p.scale}>{children}</group>
}

/**
 * BDSP 위에 남길 원작 바닥 — 그 그림의 서브메시만 그린다 (`keptOverBdsp`).
 *
 * 기하를 새로 안 만든다 — 같은 기하에 **재질만** 갈아 끼우고 나머지 무리는 꺼진 재질(`SKIPPED`)로 건너뛴다. 갈라낸 기하는
 * 정점 버퍼를 원본과 나눠 써서 따로 버릴 수가 없다 (`chunkMesh.releaseSplit`).
 *
 * ⚠️ **BDSP 바닥과 같은 높이(y 0)다.** 땅 재질이 이미 깊이 우선순위(`depthPriority` · 기울기 몫 포함)를 갖고 있고 BDSP
 * 바닥은 안 갖고 있어서 원작 표식이 앞선다. 재질은 원본을 그대로 나눠 쓴다 — 버리는 것은 원본 배치의 몫이다
 */
function KeptLand({ land, kept }: { land: Land, kept: KeptOverBdsp }) {
  const materials = useMemo(
    () => land.materials.map((m) => (kept.textures.has(m.name) ? m : SKIPPED)),
    [land.materials, kept])
  if (!materials.some((m) => m !== SKIPPED)) return null
  return (
    <mesh
      name="원작 바닥 (BDSP 위)" position={[kept.shift[0], kept.shift[1], kept.shift[2]]}
      geometry={land.merged ?? land.geometry} material={materials} receiveShadow
    />
  )
}
