// 던전을 **BDSP 던전**으로 세운다 (docs/orders/VISUAL_20260930.md §1)
//
// 호수 · 숲 · 동굴 · 탑은 원작이 제 행렬을 쓰는 맵이라 원작 그림이 그대로 섰고, 1인칭으로 돌아보면 합성 벽(갈색 상자)과 검은
// 하늘이 드러났다. BDSP는 같은 던전을 입체로 다시 지었다(`Environments/prefab_map/d##…` 138벌 · `models/dungeon/*.glb`).
//
// ⚠️ **좌표는 대개 그대로다.** 방과 같다 — 원작 칸 좌표로 지어져 있어 행렬 원점에 놓는다(`d27r0101` 상자 −2~68 × 0~64).
// 짝도 방과 같은 규칙이다(`roomFor` — 이름 → 같은 행렬의 형제). 충돌 · 높이 · 워프 · 사람은 원작 자료가 쥔다 — 이 층은 그림만이다.
// 예외 둘은 실측으로 옮긴다:
// · **여러 맵이 한 행렬을 나눠 쓰면** glb는 그 맵 청크의 제 좌표다(대습초원 여섯 · `dungeonOrigin`)
// · **바닥이 원작 높이와 통째로 어긋난** 던전은 들어 올린다(`DUNGEON_LIFT`)
//
// ⚠️ **천장은 1인칭에서만 보인다** (`isCeiling`). BDSP는 부감 게임이라 실내형 던전(숲의 양옥집 · 배틀타워 로비)에 천장이 덮여 있고
// 3인칭 카메라는 그 위에 있다 — 방(`BdspRoom`)과 같은 규칙이다. 하늘이 안 서는 던전(`coverKind`)은 1인칭에서 둘레 벽 띠와
// 천장 판으로 덮는다(`dungeonCover`) — 부감용 디오라마라 벽 위 · 바깥이 검은 허공이다
//
// ⚠️ **그림은 glb 밖에 있다.** 던전끼리 한 벌을 나눠 쓰므로(`tex/{해시}.png`) glb를 풀기 전에 그 주소를 설치본 주소로 잇는다
import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { create } from 'zustand'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import {
  AdditiveBlending, Box3, BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, LoadingManager, Mesh,
  Matrix4, MeshBasicMaterial, MeshStandardMaterial, Vector3, type Group, type Material, type Object3D,
} from 'three'
import { assets } from '../data/providers/assetProvider'
import { firstPersonView } from '../engine/actor/camera'
import type { MatrixMeta } from '../engine/map/grid'
import { mapById, world } from '../engine/map/world'
import { splitInstances } from './instanceCells'
import { hideTreesOnPath } from './treesOnPath'
import { worldState } from '../state/worldState'
import { hideDevices, roomFor } from './BdspRoom'
import { liftDecal } from './roomShell'
import { bdspLights, type BdspLights } from './bdspLights'
import { disposeTree } from './disposeTree'
import { fieldFade, type FieldFade } from './fieldFade'
import { useBdspMark } from './bdspReady'
import { liveWater, lowestGround } from './BdspField'
import { liveMotion, liveMotionMaterials, type BdspMotion } from './bdspMotion'
import { FieldFx } from './FieldFx'
import { setDungeonLow } from './OuterFloor'
import { projectGround } from './bdspProjection'
import { holdBdspDoors } from './DoorAnimations'
import { holdBdspSigns } from './ObjectProps'

const ROOT = 'models/dungeon'

let index: Promise<ReadonlySet<string>> | null = null
/** 구워 둔 던전들 (`models/dungeon/index.json`). 없는 설치본이면 빈 목록 — 그때는 원작 그림 그대로다 */
function dungeonIndex(): Promise<ReadonlySet<string>> {
  index ??= assets().text(`${ROOT}/index.json`)
    .then((t) => new Set(((JSON.parse(t) as { dungeons?: { name: string }[] }).dungeons ?? []).map((d) => d.name)))
    .catch(() => new Set<string>())
  return index
}

/** 지금 맵의 던전 이름 — 목차가 오기 전과 던전이 없는 맵은 `null` */
export function useBdspDungeon(mapId: number): string | null {
  const [names, setNames] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    let alive = true
    void dungeonIndex().then((n) => { if (alive) setNames(n) })
    return () => { alive = false }
  }, [])
  if (!names) return null
  const own = roomFor(mapId, names)
  if (own !== null) return own
  const alias = DUNGEON_ALIAS[mapById(mapId)?.name.toLowerCase() ?? '']
  return alias !== undefined && names.has(alias) ? alias : null
}

/**
 * BDSP에 없는 던전이 빌려 쓰는 던전.
 *
 * 창기둥 디아루가 · 펄기아 판(`MAP_HEADER_SPEAR_PILLAR_DIALGA` 584 · `_PALKIA` 585 — `D05R0118` · `D05R0119`)은 엔딩 뒤 금강옥 ·
 * 백옥을 들고 오르는 **창기둥 그 자리**다. 땅 네 칸(행렬 280 · 281의 땅 635~642)이 창기둥(220 · 행렬 22의 375~378)과 **바이트까지
 * 같다**(md5 대조 2026-10-16). BDSP는 리메이크라 이 두 판을 따로 안 지었고(DATA.md — 플래티넘에만 있음) 원작 그림이 하늘 없이
 * 검은 데 떠 있었다. 같은 땅이므로 같은 던전을 세운다 — 들어 올림(`DUNGEON_LIFT`)도 그 이름으로 따라간다
 */
const DUNGEON_ALIAS: Readonly<Record<string, string>> = {
  d05r0118: 'd05r0114',
  d05r0119: 'd05r0114',
}

/**
 * 하늘이 트인 던전인가 — 원작 배틀 배경이 풀밭 ~ 눈이다 (`generated/battle_backgrounds.txt`: 0 PLAIN · 1 WATER · 2 CITY · 3 FOREST ·
 * 4 MOUNTAIN · 5 SNOW · 6~8 INDOORS · 9~11 CAVE).
 *
 * ⚠️ **헤더의 맵 갈래로는 못 가른다.** 호수 입구 · 영원의 숲 · 동굴이 다 같은 던전형(`mapType` 3)이라 하늘이 안 서서, BDSP로 세운
 * 호숫가 위가 검게 비었다. 배틀 배경은 원작이 그 자리의 바깥을 적어 둔 값이다 — 풀밭 ~ 눈으로 찍힌 던전은 호수 셋의 입구 ·
 * 영원의 숲 · 대습초원 · 꽃향기의 꽃밭 · 만월섬 · 신월섬 · 송별의 샘 · 자랑의 뒷마당 · 천관산 바깥 · 창기둥이다.
 *
 * 원작 그림이 서는 던전에는 안 쓴다 — 3인칭 부감용 판때기라 가장자리 너머에 하늘을 걸면 공중에 뜬 널판이 된다 (`MapStreamer`)
 */
export function openAir(header: { battleBg?: number } | null | undefined): boolean {
  const bg = header?.battleBg ?? -1
  return bg >= 0 && bg <= OPEN_AIR_LAST
}
/** `BACKGROUND_SNOW` — 바깥 배경의 끝 */
const OPEN_AIR_LAST = 5

/** glb 안 JSON이 가리키는 바깥 그림 주소들 */
export function imageUris(glb: ArrayBuffer): string[] {
  const view = new DataView(glb)
  const length = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, length))) as { images?: { uri?: string }[] }
  return (json.images ?? []).flatMap((i) => (i.uri === undefined ? [] : [i.uri]))
}

/** 주인공의 어느 높이를 겨누는가 — `PropFade`의 `AIM_HEIGHT`와 같다 */
const AIM = 1.2

// ── 재질 갈래 ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * 천장 조각인가 — BDSP 재질 이름이 `…_Ceil_…`이다 (`BdspRoom`의 판별과 같다).
 *
 * 던전 138벌의 `_Ceil_` 재질은 스물셋이고 **전부 실내형의 평평한 판**이다(양옥집 `d25r01xx` `M_D_053_Ceil_01_C` y 3.1 · 배틀타워
 * `d31r02xx` `M_RO_018_Ceil_01` y 2.5 · `d02r0101` · `d04r0101` · `d10r03xx`). 동굴 · 숲에는 3인칭에서 보여야 할 바위 천장이 없다 —
 * 그래서 갈래를 안 가리고 다 1인칭 전용이다. 천장 등(`…_CeilLight_…`)은 걸리지 않는다
 */
export const isCeiling = (m: Material): boolean => /_Ceil_/.test(m.name)

/**
 * 바닥에 붙은 얇은 무늬 — 잔디 이음(`GrassSeam`) · 매트(`…_Mat_01`) · 바닥 마크(`…_Mark_01`). 바닥과 **같은 평면**이다
 * (`d31r0201` `M_C_001_Mat_01`이 y −2e−17 · 바닥이 y 0 — I-p18-15). 깊이로 못 가르니 깊이를 당겨 늘 바닥 위에 그리고, 바닥에
 * 그림자를 드리우지도(제 그림자에 덮여 검은 톱니가 졌다 — I-p18-10) 받지도 않는다
 */
export const isDecal = (m: Material): boolean => /GrassSeam|_Mat_\d+$|_Mark_\d+/.test(m.name)

/**
 * 창으로 드는 빛 · 조명 줄기 — **더해지는 빛**이다(`…_WindowLight_…` · `…_SpotLight_…` · `…_Light_…` · `EntranceLight`).
 * 방(`BdspRoom`)과 같은 사정이다 — 반투명 판으로 그리면 하얀 널빤지가 화면을 가로지른다. `SpotLight`는 배틀타워 광장
 * (`d31` `M_D_011_SpotLight_01`)에 있다
 */
export const isLightShaft = (m: Material): boolean => /_(Window|Spot)?Light_\d/.test(m.name) || /EntranceLight/.test(m.name)

/** 빛 줄기의 세기 — 더해지는 빛이라 1이면 바닥이 하얗게 탄다 (`BdspRoom`과 같은 값) */
const LIGHT_SHAFT = 0.35
/** 이보다 얇으면 평평한 판이다 (타일) */
const FLAT = 0.02

/** 불러온 던전의 메시마다 그림자 · 빛 · 무늬 깃발을 세운다. 천장 메시들을 돌려준다 — 1인칭에서만 보일 것들이다 */
export function dressDungeon(root: Object3D): Mesh[] {
  root.updateMatrixWorld(true)
  const ceilings: Mesh[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.receiveShadow = true
    o.castShadow = true
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (mats.some(isCeiling)) {
      // 3인칭에서는 숨는다. 1인칭에서 그림자를 드리우면 방 전체가 그늘이다
      o.castShadow = false
      ceilings.push(o)
    }
    if (mats.some(isLightShaft)) {
      for (const m of mats) {
        if (!isLightShaft(m)) continue
        m.blending = AdditiveBlending
        m.transparent = true
        m.depthWrite = false
        m.opacity = LIGHT_SHAFT
        // 더하는 빛으로 적어 둔다 — 흐림(`fieldFade`)이 가리는 것으로 안 세고, 발광(`bdspLights`)도 같은 길로 편다
        m.userData.add = true
      }
      o.castShadow = false
      o.receiveShadow = false
      o.renderOrder = 10
      return
    }
    if (mats.some(isDecal)) {
      for (const m of mats) {
        if (!isDecal(m)) continue
        m.polygonOffset = true
        m.polygonOffsetFactor = -1
        m.polygonOffsetUnits = -1
      }
      // 깊이 밀기만으로는 줄무늬가 남는다 — 방과 같이 몸을 띄운다 (`roomShell`의 `DECAL_LIFT`)
      liftDecal(o)
      o.castShadow = false
      o.receiveShadow = false
      o.renderOrder = 1
      return
    }
    // 평평한 컷아웃 판(`MASK`)은 그림자를 안 드리운다 — 같은 평면에 제 그림자로 줄무늬가 진다. 바위 · 벽은 그대로 진다.
    // ⚠️ 굽는 쪽이 불투명 재질도 다 `MASK`로 싣는다(`d01r0102` 재질 열여덟 모두) — 그래서 컷아웃인지는 두께로 본다
    const box = new Box3().setFromObject(o)
    if (box.max.y - box.min.y < FLAT && mats.every((m) => m.alphaTest > 0)) o.castShadow = false
  })
  return ceilings
}

/**
 * 던전이 제 하늘을 갖고 왔나 — 시원의 공간(`d05r0116` · `d05r0117`)의 `M_D_039_SkySphere_01`(반지름 238 · 구름바다 위 푸른 우주)
 * · `SkySphere_03`(반투명 별) · `SeaCloud_01`(y 200 구름 판). 던전 138벌 중 이 둘뿐이다.
 *
 * ⚠️ **한 번도 화면에 안 나왔다.** 셋이 막았다 — 필드 카메라 far가 200이라 반지름 238이 통째로 잘렸고(`fieldCamera`), 안 잘렸어도
 * 낮 안개(끝 130칸)에 안개색이 됐고, 그 앞에 우리 하늘 돔(반지름 190)이 섰다. 1인칭은 굴 덮개(`coverKind` — 원작 배틀 배경 9 굴)가
 * 위를 막았다. 그래서 안개를 끄고, `SKY_FIT`배로 줄여 **카메라를 수평으로 따라오게** 한다(`followOwnSky`) — 하늘은 멀리 있는 것이라
 * 어디서 봐도 같은 자리여야 한다
 */
const isOwnSky = (m: Material): boolean => /_(SkySphere|SeaCloud)_\d/.test(m.name)

/** 던전 하늘을 줄이는 배율 — 반지름 238 × 0.75 = 178이 카메라 far(200) 안에 든다 */
const SKY_FIT = 0.75

/**
 * 하늘 재질을 빛 안 받는 재질로 갈아 낀다.
 *
 * ⚠️ **알파를 투명도로 읽으면 하늘이 통째로 사라진다.** 굽는 쪽이 셋 다 `MASK`(문턱 0.5)로 실었는데 하늘 구 그림(`SkySphere_01`)의
 * 알파는 줄 평균 21~61/255라 거의 다 잘려 나가 배경색만 보였다(2026-10-16 · `.audit/sky-20261016`). BDSP 하늘 셰이더는 그 알파를
 * 안 쓴다 — 하늘 구는 불투명, 별 겹(`SkySphere_03` · `extras.add`)은 더하기, 구름 판(`SeaCloud_01`)은 알파로 섞는다
 */
function skyPaint(src: Material): MeshBasicMaterial {
  const map = (src as MeshStandardMaterial).map ?? null
  const m = new MeshBasicMaterial({ map, fog: false, side: DoubleSide, depthWrite: false })
  m.name = src.name
  if (/_SkySphere_01/.test(src.name)) return m
  if (src.userData.add === true || /_SkySphere_/.test(src.name)) {
    m.blending = AdditiveBlending
    m.transparent = true
    return m
  }
  m.transparent = true
  return m
}

/** 하늘 조각을 하늘로 세운다 — 빛 · 안개 · 그림자 · 깊이 쓰기를 끄고 맨 먼저 그린다. 세운 조각들을 돌려준다 */
function liftOwnSky(root: Object3D): Mesh[] {
  const skies: Mesh[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (!mats.some(isOwnSky)) return
    const painted = mats.map(skyPaint)
    for (const m of mats) m.dispose()
    o.material = Array.isArray(o.material) ? painted : painted[0]!
    o.castShadow = false
    o.receiveShadow = false
    o.renderOrder = -2
    o.frustumCulled = false
    o.scale.multiplyScalar(SKY_FIT)
    skies.push(o)
  })
  return skies
}

/** 하늘 조각의 가운데를 카메라 바로 위아래에 둔다 — `eye`는 월드 좌표, 조각은 `root` 바로 밑이라 그 원점을 뺀다 */
function followOwnSky(skies: readonly Mesh[], root: Object3D, eye: Vector3): void {
  for (const sky of skies) sky.position.set(eye.x - root.position.x, sky.position.y, eye.z - root.position.z)
}

/** 지금 선 던전이 제 하늘을 그리는가 — 그 동안 `MapStreamer`가 하늘 돔을 안 세운다 */
export const useDungeonSky = create<{ own: boolean }>()(() => ({ own: false }))

// ── 자리 ─────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * 던전이 놓일 자리(x · z) — **그 glb 이름의 맵이 행렬에서 차지한 청크의 원점**. 맵이 행렬을 혼자 쓰면 0이다.
 *
 * 대습초원 여섯(504~509 · `D06R0201`~`D06R0206`)은 행렬 240(`m_dun0602_` · 4 × 5청크) 하나를 같이 쓰는데, BDSP는 맵마다 glb를
 * **제 청크 좌표로** 지었다 — 505(`d06r0202`)의 glb 상자가 x −1~40 · z −8~33인데 그 맵은 청크 (2, 1) · 칸 x 64~96 · z 32~64에
 * 있어서, 원점에 세우면 64 · 32칸 비껴 주인공 발밑에 땅이 하나도 없었다(I-p11-0). 실측으로 맞다: 505의 원작 정류장 소품(모델 473)이
 * 행렬 (70, 40)이고 glb 정류장(`M_D_007_Station_01`)이 x 3.5~8 · z 4~12 — 청크 원점 (64, 32)을 더하면 같은 자리다.
 *
 * 형제 glb를 빌릴 때(`roomFor`)도 **glb 이름의 맵** 청크다 — 그 glb는 그 맵 자리에 지어졌다. 행렬에 맵 표(`zone`)가 없으면
 * (던전 138벌 중 대습초원 밖 전부) 0이다
 */
export function dungeonOrigin(
  name: string, meta: Pick<MatrixMeta, 'id' | 'width' | 'tileWidth' | 'chunks'> | null,
): { x: number, z: number } {
  const map = world.maps?.find((m) => m.name.toLowerCase() === name)
  if (!map || !meta || map.matrix !== meta.id) return { x: 0, z: 0 }
  const own = meta.chunks.filter((c) => c.zone === map.id)
  if (own.length === 0) return { x: 0, z: 0 }
  const n = meta.tileWidth / meta.width
  return { x: Math.min(...own.map((c) => c.mx)) * n, z: Math.min(...own.map((c) => c.my)) * n }
}

/**
 * **바닥이 원작 높이와 통째로 어긋난 던전** — 이만큼 들어 올린다 (타일).
 *
 * 원작 높이(BDHC · `public/data/bdhc.*`)는 주인공 · 사람 · 소품이 서는 높이다. glb 바닥이 그보다 낮으면 사람이 한 칸 떠 보였다
 * (창기둥 조무래기 둘 — I-p15-4). 잰 방법: 지나갈 수 있는 칸마다 한가운데에서 BDHC 판이 하나뿐인 자리를 골라, 같은 자리 glb의
 * 위 보는 면 중 BDHC에 가장 가까운 높이와의 차를 0.25 단위로 모았다(물 · 풀 · 그늘 · 빛 재질은 뺐다). **여러 단에서 같은 차**가
 * 나온 던전만 넣었다 — 단마다 다른 것(호수 셋 · 미혹의 동굴 · 철의 섬 일부)은 BDSP가 지형을 다시 지은 것이라 들어서 맞지 않는다.
 * 실측 (2026-10-01 · 차 = glb − BDHC, 그 차인 칸 / 잰 칸) — `BdspDungeon.test.ts`가 같은 방법으로 다시 잰다:
 *
 *   d03r0101 (203)  −1  1,602 / 1,607   BDHC 1 한 단
 *   d05r0105 (211)  +1    587 / 593     BDHC 2 · 3 · 4 · 5 · 6 · 7 · 10 · 11 · 12 · 14 열 단 모두
 *   d05r0114 (220)  −1    421 / 484     BDHC 1 · 1.5 · 2.5 · 3 — 나머지는 −0.25 · −1.25(계단 턱)
 *   d05r0115 (221)  −1    386 / 443     위와 같은 판
 *   d05r0116 (510)  −1    106 / 106     BDHC 1 ~ 16
 *   d13r0101 (256)  −1  3,044 / 3,044   BDHC 1 · 2
 *   d28r0101 (314)  −6    993 / 1,013   BDHC 0 ~ 6 일곱 단 모두
 *
 * ⚠️ **문에서 걸어 닿는 칸만 잰다** (2026-10-12 · `.audit/probe/dungeonAudit.mjs`). 던전이 청크(32칸)보다 작으면 나머지는 막히지 않은 빈 칸이라
 * 기본 높이 1의 판이 깔려 있고, 그 칸까지 세면 같은 던전이 단마다 다른 것처럼 보인다 — 미혹의 동굴이 전 칸으로는 +1 · −1이 섞이고(3,687칸 중
 * 최빈 +1이 6할) 닿는 칸으로는 1,477칸이 **전부** −1이다. 그래서 위 판정이 「들어서 맞지 않는다」로 뺀 일곱이 닿는 칸으로는 맞는다 —
 * 들어 올린 뒤 닿는 칸의 몫이 원작 높이 0.5칸 안인 비율(`liftOf`의 `within`):
 *
 *   d11r0101 (253)  −1    780 / 1,000   BDHC 1 · 2 · 3 — 들어 올리면 0.85 (안 올리면 0.05)
 *   d12r0101 (254)  −1    216 / 382     들어 올리면 1.00 (안 올리면 0.30 — 나머지는 반 칸 턱)
 *   d21r0101 (284)  −1  1,477 / 1,477   미혹의 동굴 1층. 들어 올리면 1.00
 *   d21r0102 (285)  −1    251 / 270
 *   d24r0104 (292)  −1    226 / 231     강철섬
 *   d27r0101 (311)  −1    126 / 126     시린호 입구 (변화 전)
 *   d27r0102 (312)  −1  1,296 / 1,296   시린호 (변화 후 — 물 아래 호수 바닥 빼고)
 */
export const DUNGEON_LIFT: Readonly<Record<string, number>> = {
  d03r0101: 1,
  d05r0105: -1,
  d05r0114: 1,
  d05r0115: 1,
  d05r0116: 1,
  d13r0101: 1,
  d28r0101: 6,
  d11r0101: 1,
  d12r0101: 1,
  d21r0101: 1,
  d21r0102: 1,
  d24r0104: 1,
  d27r0101: 1,
  d27r0102: 1,
}

// ── 메움 면 ──────────────────────────────────────────────────────────────────────────────────────────────

/** 같은 그림이 깔린 넓이의 가운데 촘촘함보다 이만큼 넘게 성기면 메움 면이다 */
const FILL_SPARSE = 8
/** 메움 면을 찾는 재질 — 땅 · 절벽 · 바위 윗면. 굽도리 벽(`ComWall`)은 띠 그림이라 성긴 것이 제 모습이다 */
const FILL_MATERIAL = /_(Ground|Cliff|RockTop)/
/** 위를 보는 면 (법선 y) */
const UP = 0.7
/** 이보다 작은 삼각형은 촘촘함을 안 잰다 (타일²) */
const TINY = 1e-3

function triArea(a: Vector3, b: Vector3, c: Vector3): number {
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
}
function uvArea(u: readonly number[]): number {
  return Math.abs((u[2]! - u[0]!) * (u[5]! - u[1]!) - (u[4]! - u[0]!) * (u[3]! - u[1]!)) / 2
}

/** 메시의 삼각형을 월드 꼭짓점 · UV로 돈다 */
function eachTriangle(mesh: Mesh, fn: (t: number, p: readonly [Vector3, Vector3, Vector3], uv: readonly number[]) => void): void {
  const g = mesh.geometry as BufferGeometry
  // 인스턴스 메시는 첫 개체 자리로 잰다 — 무늬 결(칸당 UV)은 개체마다 같다
  const world = mesh instanceof InstancedMesh && mesh.count > 0
    ? new Matrix4().multiplyMatrices(mesh.matrixWorld, (() => { const m = new Matrix4(); mesh.getMatrixAt(0, m); return m })())
    : mesh.matrixWorld
  const pos = g.getAttribute('position'), tex = g.getAttribute('uv') as BufferAttribute | undefined
  const index = g.getIndex()
  const n = Math.floor((index ? index.count : pos.count) / 3)
  const p: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()]
  const uv = [0, 0, 0, 0, 0, 0]
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const i = index ? index.getX(t * 3 + k) : t * 3 + k
      p[k]!.fromBufferAttribute(pos, i).applyMatrix4(world)
      uv[k * 2] = tex ? tex.getX(i) : 0
      uv[k * 2 + 1] = tex ? tex.getY(i) : 0
    }
    fn(t, p, uv)
  }
}

function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[s.length >> 1]!
}

/**
 * **무늬가 한 점으로 뭉친 면에 무늬를 다시 편다.** 새로 세운 메시들을 돌려준다.
 *
 * BDSP 동굴은 벽 꼭대기 뚜껑(`M_C_001_Ground_05_02`)과 절벽 일부(`…_Cliff_01_01N` 등)의 UV가 거의 한 점이다 — 바닥(`Ground_05_01`)과
 * **같은 그림**인데 한 칸에 UV 0.006만 간다(바닥은 0.156 · 25배). 부감에서는 어두운 뚜껑으로 읽히지만 3인칭 · 1인칭에서는 무늬 없는
 * 갈색 판이 세트 뒷면처럼 화면을 덮었다(천관산 · 철의 섬 — I-p14-5 · I-p13-1). 같은 그림이 깔린 넓이의 가운데 촘촘함보다
 * `FILL_SPARSE`배 넘게 성긴 삼각형을 떼어, 그 재질 제 무늬의 촘촘함(없으면 그 가운데 값)으로 **월드 평면에 다시 편다** — 위 보는
 * 면은 x · z, 옆면은 가로 · 높이. 재질은 그대로 나눠 쓴다(뚜껑의 색 0.876이 남아 바닥보다 조금 어둡다). 던전 138벌에서 이렇게
 * 성긴 땅 · 절벽 재질은 `Ground_05_02`(동굴 39벌) · `M_D_00_001_Cliff_01_01`(칸당 0.006)이다.
 *
 * 떼어 낸 위 보는 면은 높이마다 한 벌이고 `userData.cap`을 단다 — 3인칭에서 주인공을 가리면 흐린다(`fieldFade`).
 *
 * ⚠️ **같은 형상을 여럿이 나눠 쓰면 안 건드린다** — 인덱스를 고치면 다른 자리도 바뀐다. 동굴 지형은 한 벌씩이다
 */
export function paintFills(root: Object3D): Mesh[] {
  root.updateMatrixWorld(true)
  const users = new Map<BufferGeometry, number>()
  root.traverse((o) => {
    if (o instanceof Mesh) users.set(o.geometry as BufferGeometry, (users.get(o.geometry as BufferGeometry) ?? 0) + 1)
  })
  interface Info { mesh: Mesh, key: unknown, density: number[], area: number[] }
  const infos: Info[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) return
    const mat = o.material as Material | Material[]
    if (Array.isArray(mat) || !(mat instanceof MeshStandardMaterial) || !mat.map || !FILL_MATERIAL.test(mat.name)) return
    const g = o.geometry as BufferGeometry
    if (!g.getAttribute('position') || !g.getAttribute('uv')) return
    const info: Info = { mesh: o, key: mat.map.source, density: [], area: [] }
    eachTriangle(o, (_t, p, uv) => {
      const a = triArea(p[0], p[1], p[2])
      info.area.push(a)
      info.density.push(a > 0 ? Math.sqrt(uvArea(uv) / a) : 0)
    })
    infos.push(info)
  })
  const typical = (i: Info, floor = 0): number | null => median(i.density.filter((d, t) => i.area[t]! > TINY && d >= floor))
  // 그 그림이 깔린 **넓이로 가운데** 촘촘함. 재질마다의 최댓값으로 잡으면 작은 조각 하나(미혹의 동굴 `Ground_05_01` 열두 삼각형 ·
  // 칸당 1.67)가 기준이 되어 바닥 2만 삼각형(칸당 0.156)이 통째로 메움으로 잡혔다
  const spread = new Map<unknown, [number, number][]>()
  for (const i of infos) {
    const list = spread.get(i.key) ?? []
    for (let t = 0; t < i.density.length; t++) if (i.area[t]! > TINY) list.push([i.density[t]!, i.area[t]!])
    spread.set(i.key, list)
  }
  const usual = new Map<unknown, number>()
  for (const [key, list] of spread) {
    list.sort((a, b) => a[0] - b[0])
    const half = list.reduce((s, x) => s + x[1], 0) / 2
    let run = 0
    for (const [d, a] of list) {
      run += a
      if (run >= half) { usual.set(key, d); break }
    }
  }
  const made: Mesh[] = []
  const w: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()]
  const e = new Vector3(), f = new Vector3()
  for (const info of infos) {
    const { mesh, density, area } = info
    const ref = usual.get(info.key) ?? 0
    const g = mesh.geometry as BufferGeometry
    const parent = mesh.parent
    if (ref <= 0 || (users.get(g) ?? 0) > 1 || g.groups.length > 0 || !parent) continue
    const sparse = ref / FILL_SPARSE
    const fills: number[] = []
    for (let t = 0; t < density.length; t++) if (area[t]! > TINY && density[t]! < sparse) fills.push(t)
    if (fills.length === 0) continue
    const k = typical(info, sparse) ?? ref
    const index = g.getIndex()
    const pos = g.getAttribute('position')
    const vertexOf = (t: number, c: number): number => (index ? index.getX(t * 3 + c) : t * 3 + c)
    /** 그 삼각형의 월드 꼭짓점을 `w`에 싣고 법선 y의 크기와 옆면의 가로축(x면 0 · z면 1)을 준다 */
    const face = (t: number): { up: boolean, alongZ: boolean } => {
      for (let c = 0; c < 3; c++) w[c].fromBufferAttribute(pos, vertexOf(t, c)).applyMatrix4(mesh.matrixWorld)
      const n = e.subVectors(w[1], w[0]).cross(f.subVectors(w[2], w[0])).normalize()
      return { up: Math.abs(n.y) > UP, alongZ: Math.abs(n.x) > Math.abs(n.z) }
    }
    // 높이마다(위 보는 면) 한 벌 · 옆면 한 벌
    const groups = new Map<string, number[]>()
    for (const t of fills) {
      const key = face(t).up ? `y${Math.round(((w[0].y + w[1].y + w[2].y) / 3) * 4) / 4}` : 'side'
      const list = groups.get(key)
      if (list) list.push(t)
      else groups.set(key, [t])
    }
    for (const [key, tris] of groups) {
      const out = new BufferGeometry()
      for (const [attr, src] of Object.entries(g.attributes)) {
        const size = src.itemSize
        const arr = new Float32Array(tris.length * 3 * size)
        tris.forEach((t, j) => {
          for (let c = 0; c < 3; c++) {
            for (let q = 0; q < size; q++) arr[(j * 3 + c) * size + q] = src.getComponent(vertexOf(t, c), q)
          }
        })
        out.setAttribute(attr, new BufferAttribute(arr, size))
      }
      // 월드 평면에 다시 편다 — 이웃 메시와 같은 좌표라 이음매에서 무늬 결이 같다
      const uv = out.getAttribute('uv') as BufferAttribute
      tris.forEach((t, j) => {
        const { up, alongZ } = face(t)
        for (let c = 0; c < 3; c++) {
          const q = w[c]
          if (up) uv.setXY(j * 3 + c, q.x * k, q.z * k)
          else uv.setXY(j * 3 + c, (alongZ ? q.z : q.x) * k, q.y * k)
        }
      })
      const fill = new Mesh(out, mesh.material)
      fill.name = `${mesh.name} 메움 ${key}`
      fill.position.copy(mesh.position)
      fill.quaternion.copy(mesh.quaternion)
      fill.scale.copy(mesh.scale)
      fill.castShadow = mesh.castShadow
      fill.receiveShadow = mesh.receiveShadow
      if (key !== 'side') fill.userData.cap = true
      parent.add(fill)
      made.push(fill)
    }
    // 원래 메시에서는 뗀다
    const gone = new Set(fills)
    const kept: number[] = []
    for (let t = 0; t < density.length; t++) if (!gone.has(t)) kept.push(vertexOf(t, 0), vertexOf(t, 1), vertexOf(t, 2))
    g.setIndex(kept)
    g.boundingBox = null
    g.boundingSphere = null
    if (kept.length === 0) mesh.visible = false
  }
  root.updateMatrixWorld(true)
  return made
}

// ── 1인칭 덮개 ───────────────────────────────────────────────────────────────────────────────────────────

/** `BACKGROUND_CAVE` 셋 (`generated/battle_backgrounds.txt`) */
const CAVE_FIRST = 9
const CAVE_LAST = 11

/**
 * 1인칭에서 덮을 갈래 — 하늘이 안 서는 던전이다(`openAir`의 반대쪽). 원작 배틀 배경 9~11이 굴(`cave`), 6~8이 실내(`indoor`).
 * 풀밭 ~ 눈(0~5)은 하늘이 서므로 안 덮는다
 */
export function coverKind(header: { battleBg?: number } | null | undefined): 'cave' | 'indoor' | null {
  const bg = header?.battleBg ?? -1
  if (bg >= CAVE_FIRST && bg <= CAVE_LAST) return 'cave'
  if (bg > OPEN_AIR_LAST && bg < CAVE_FIRST) return 'indoor'
  return null
}

/** 덮개 둘레를 정하는 재질 — 땅 · 절벽 · 벽 · 바닥 · 못가 */
const COVER_TERRAIN = /_(Ground|Cliff|Floor|Wall|ComWall|RockTop|Pond)/
/** 굴 천장 높이 — 지형 꼭대기에서 이만큼 위. 눈은 BDHC + 1.38(`EYE_HEIGHT`)이고 BDHC는 glb 꼭대기를 안 넘는다 — 1.1칸 남는다 */
const CAVE_HEADROOM = 2.5
/** 실내 천장 판 — BDSP 천장(없으면 벽 꼭대기)에서 이만큼 위. 천장 등 판(`CeilLight` · y 3.0)이 그 앞에 그려지게 */
const CEIL_GAP = 0.02
/** 둘레 벽 띠를 지형 상자에서 이만큼 밖에 세운다 — 바깥 벽과 같은 평면이면 깊이 싸움이 난다 */
const BAND_OUT = 0.1
/** 띠를 지형 바닥보다 이만큼 아래부터 — 가장자리 틈으로 아래 허공이 안 보이게 */
const BAND_SKIRT = 0.5
/** 굴 천장 밝기 — 바닥 흙 그림을 어둡게 */
const CAVE_CEIL_SHADE = 0.45
/** 실내 천장 판 밝기 — 벽 그림을 어둡게 */
const INDOOR_CEIL_SHADE = 0.6
/** 천장이 스스로 내는 밝기 — 굴은 어둑하게, 실내는 방 천장(`CEIL_GLOW` 0.6)보다 조금 낮게 */
const CAVE_CEIL_GLOW = 0.3
const INDOOR_CEIL_GLOW = 0.45
/** 쓸 재질이 없을 때 — 어두운 바위색 */
const COVER_ROCK = 0x2a2118

/** 세운 면의 UV 결 — 가로로 `du`, 높이로 `dv`, 높이 0에서 `v0` */
interface WallUv { du: number, dv: number, v0: number }

const det3 = (x: readonly (readonly number[])[]): number =>
  x[0]![0]! * (x[1]![1]! * x[2]![2]! - x[1]![2]! * x[2]![1]!)
  - x[0]![1]! * (x[1]![0]! * x[2]![2]! - x[1]![2]! * x[2]![0]!)
  + x[0]![2]! * (x[1]![0]! * x[2]![1]! - x[1]![1]! * x[2]![0]!)

/**
 * 그 재질이 **실제로 벽에 깔린 UV 결** — 세운 삼각형마다 (가로, 높이) → UV를 풀어 넓이로 가장 많은 결. 양옥집 벽
 * `M_D_028_Wall_01`은 (0.25, −0.25, 0.75)이다 — 띠가 같은 결이면 굽도리 높이가 맞는다
 */
function wallUv(meshes: readonly Mesh[]): { uv: WallUv, area: number } | null {
  const votes = new Map<string, { area: number, uv: WallUv }>()
  const n = new Vector3(), e = new Vector3()
  for (const mesh of meshes) {
    eachTriangle(mesh, (_t, [a, b, c], uv) => {
      n.subVectors(b, a).cross(e.subVectors(c, a))
      const len = n.length()
      if (len < 1e-6 || Math.abs(n.y) / len > 0.2) return
      const h = Math.hypot(n.x, n.z)
      const s = (q: Vector3): number => (q.z * n.x - q.x * n.z) / h
      const m = [[s(a), a.y, 1], [s(b), b.y, 1], [s(c), c.y, 1]]
      const d = det3(m)
      if (Math.abs(d) < 1e-6) return
      const solve = (r: readonly number[]): number[] =>
        [0, 1, 2].map((col) => det3(m.map((row, i) => row.map((x, j) => (j === col ? r[i]! : x)))) / d)
      const [du, duy] = solve([uv[0]!, uv[2]!, uv[4]!]) as [number, number]
      const [dvs, dv, v0] = solve([uv[1]!, uv[3]!, uv[5]!]) as [number, number, number]
      // 돌려 깐 결(가로가 V)은 안 센다 — 띠는 가로가 U다
      if (Math.abs(duy) > 1e-3 || Math.abs(dvs) > 1e-3 || Math.abs(du) < 1e-4) return
      const key = `${Math.abs(du).toFixed(3)} ${dv.toFixed(3)} ${v0.toFixed(2)}`
      const hit = votes.get(key) ?? { area: 0, uv: { du: Math.abs(du), dv, v0 } }
      hit.area += len / 2
      votes.set(key, hit)
    })
  }
  let best: { area: number, uv: WallUv } | null = null
  for (const v of votes.values()) if (!best || v.area > best.area) best = v
  return best
}

/**
 * 띠에 깔 벽 — 재질마다 결(`wallUv`)을 재서 **결이 선 넓이가 가장 큰 재질**. 결이 안 서는 재질(UV가 한 점으로 뭉친 절벽 —
 * `paintFills`)은 안 고른다
 */
function bandWall(meshes: readonly Mesh[]): { paint: Material, uv: WallUv } | null {
  const byPaint = new Map<Material, Mesh[]>()
  for (const m of meshes) {
    const paint = m.material as Material
    byPaint.set(paint, [...(byPaint.get(paint) ?? []), m])
  }
  let best: { paint: Material, uv: WallUv, area: number } | null = null
  for (const [paint, list] of byPaint) {
    const got = wallUv(list)
    if (got && (!best || got.area > best.area)) best = { paint, ...got }
  }
  return best
}

/** 메시의 무늬 촘촘함 — 칸당 UV (가운데값) */
function densityOf(mesh: Mesh): number | null {
  const d: number[] = []
  eachTriangle(mesh, (_t, p, uv) => {
    const a = triArea(p[0], p[1], p[2])
    if (a > TINY) d.push(Math.sqrt(uvArea(uv) / a))
  })
  return median(d)
}

/** 덮개 재질 — 그 재질을 떠서 양면 · 불투명으로, 밝기만 `shade`배 */
function coverPaint(src: Material | undefined, shade: number): MeshStandardMaterial {
  const m = src instanceof MeshStandardMaterial ? src.clone() : new MeshStandardMaterial({ color: COVER_ROCK })
  m.name = `${src?.name ?? '바위'} 덮개`
  m.side = DoubleSide
  m.transparent = false
  m.opacity = 1
  m.alphaTest = 0
  m.color.multiplyScalar(shade)
  return m
}

/** 판 하나(삼각형 둘) — 꼭짓점 넷과 그 UV */
function quad(
  out: { pos: number[], uv: number[], normal: number[] },
  q: readonly (readonly number[])[], t: readonly (readonly number[])[], n: readonly number[],
): void {
  for (const i of [0, 1, 2, 0, 2, 3]) { out.pos.push(...q[i]!); out.uv.push(...t[i]!); out.normal.push(...n) }
}

function coverMesh(out: { pos: number[], uv: number[], normal: number[] }, material: MeshStandardMaterial, name: string): Mesh {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(out.pos), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(out.normal), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(out.uv), 2))
  const mesh = new Mesh(g, material)
  mesh.name = name
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.visible = false
  return mesh
}

/**
 * **1인칭 덮개** — 지형 상자 둘레의 벽 띠와 천장 판. 1인칭에서만 보인다(부르는 쪽이 켜고 끈다). 좌표는 `root` 안 좌표다.
 *
 * BDSP 던전은 부감용 디오라마라 벽이 낮고(미혹의 동굴 `d21r0101` 꼭대기 y 2.2 · 눈은 BDHC 1 + 1.38) 바깥 · 위가 비었다 —
 * 1인칭으로 서면 위 절반이 검은 허공이었다(미혹의 동굴 · 챔피언로드 · 천관산 — I-p06-3 · I-p17-0 · I-b1-13). 실내형(숲의 양옥집)은
 * 카메라 쪽 남 · 동 벽이 없어 바닥 끝 너머가 새까맸다(I-p05-2). 그래서:
 *
 * · **띠** — 지형 상자(`COVER_TERRAIN`) 네 변에 바닥 아래(`BAND_SKIRT`)부터 천장까지. 굴은 그 굴의 절벽 재질(`…_Cliff_01_01[NSEW]`),
 *   실내는 그 glb의 벽 재질(`…_Wall_…`)이고 UV는 그 재질이 실제 벽에 깔린 결(`wallUv`)을 따른다
 * · **천장** — 굴은 지형 꼭대기 + `CAVE_HEADROOM`에 바닥 흙(`…_Ground_…` 중 가장 촘촘한 것)을 어둡게, 실내는 BDSP 천장(없으면 벽
 *   꼭대기) 바로 위에 벽 재질을 어둡게. BDSP 천장이 덮지 않은 가장자리 틈도 메운다
 *
 * ⚠️ 안쪽 통로 벽은 그대로다 — 미혹의 동굴처럼 벽이 눈보다 낮은 굴은 1인칭에서 벽 너머 통로가 여전히 보인다
 */
export function dungeonCover(root: Object3D, kind: 'cave' | 'indoor'): Mesh[] {
  root.updateMatrixWorld(true)
  const terrain = new Box3()
  let ceil = -Infinity
  const strict: Mesh[] = [], loose: Mesh[] = [], ground: Mesh[] = []
  const bandStrict = kind === 'cave' ? /_Cliff_01_01[NSEW]?$/ : /_Wall_/
  const bandLoose = kind === 'cave' ? /_Cliff_/ : /_ComWall_/
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    // ⚠️ **굴 절벽은 인스턴스 메시다**(`EXT_mesh_gpu_instancing` — 천관산 `d05r0109`의 절벽 열 벌이 전부). 상자는 안 넓히되 띠 재질
    // 후보로는 센다 — 안 세던 때 천관산 굴의 띠가 그림 없는 바위색 판으로 서서 1인칭 화면 절반을 덮었다(2026-10-15 3D 측정 I)
    const instanced = o instanceof InstancedMesh
    if (!instanced && mats.some(isCeiling)) { ceil = Math.max(ceil, new Box3().setFromObject(o).max.y); return }
    if (!mats.every((m) => COVER_TERRAIN.test(m.name))) return
    if (!instanced) terrain.union(new Box3().setFromObject(o))
    const name = mats.length === 1 ? mats[0]!.name : ''
    if (bandStrict.test(name)) strict.push(o)
    else if (bandLoose.test(name)) loose.push(o)
    if (/_Ground_/.test(name) && !instanced) ground.push(o)
  })
  if (terrain.isEmpty()) return []
  const picked = bandWall(strict) ?? bandWall(loose)
  const wallPaint = picked?.paint ?? (strict[0] ?? loose[0])?.material as Material | undefined
  const wall = picked?.uv ?? { du: 0.25, dv: -0.25, v0: 0 }
  const top = kind === 'cave'
    ? terrain.max.y + CAVE_HEADROOM
    : (Number.isFinite(ceil) ? ceil : terrain.max.y) + CEIL_GAP
  const x0 = terrain.min.x - BAND_OUT, x1 = terrain.max.x + BAND_OUT
  const z0 = terrain.min.z - BAND_OUT, z1 = terrain.max.z + BAND_OUT
  const y0 = terrain.min.y - BAND_SKIRT
  const v = (y: number): number => wall.v0 + wall.dv * y
  // 네 변 — 안쪽을 본다. 가로 UV는 둘레를 따라 이어 간다
  const band = { pos: [] as number[], uv: [] as number[], normal: [] as number[] }
  const edges: [number, number, number, number, number[]][] = [
    [x0, z0, x1, z0, [0, 0, 1]], [x1, z0, x1, z1, [-1, 0, 0]], [x1, z1, x0, z1, [0, 0, -1]], [x0, z1, x0, z0, [1, 0, 0]],
  ]
  let s = 0
  for (const [ax, az, bx, bz, n] of edges) {
    const len = Math.hypot(bx - ax, bz - az)
    const u0 = s * wall.du, u1 = (s + len) * wall.du
    quad(band, [[ax, y0, az], [bx, y0, bz], [bx, top, bz], [ax, top, az]], [[u0, v(y0)], [u1, v(y0)], [u1, v(top)], [u0, v(top)]], n)
    s += len
  }
  const out = [coverMesh(band, coverPaint(wallPaint, 1), '던전 둘레 벽 (1인칭)')]
  // 천장 — 아래를 본다
  let lid: { mesh: Mesh, d: number } | null = null
  if (kind === 'cave') {
    for (const m of ground) {
      const d = densityOf(m)
      if (d !== null && (!lid || d > lid.d)) lid = { mesh: m, d }
    }
  }
  const lidPaint = kind === 'cave' ? lid?.mesh.material as Material | undefined : wallPaint
  const k = lid?.d ?? wall.du
  const cap = { pos: [] as number[], uv: [] as number[], normal: [] as number[] }
  quad(cap, [[x0, top, z0], [x1, top, z0], [x1, top, z1], [x0, top, z1]],
    [[x0 * k, z0 * k], [x1 * k, z0 * k], [x1 * k, z1 * k], [x0 * k, z1 * k]], [0, -1, 0])
  const lidMat = coverPaint(lidPaint, kind === 'cave' ? CAVE_CEIL_SHADE : INDOOR_CEIL_SHADE)
  // ⚠️ **천장은 제 그림을 스스로 낸다** (방 천장 `CEIL_GLOW`와 같은 까닭). 아래를 보는 판이라 위에서 오는 빛을 못 받아, 덮개를 세운
  // 뒤에도 미혹의 동굴 1인칭 위쪽 절반이 새까만 허공으로 남았다 (`.audit/shots/review-after/places/wayward-1p-90.png`)
  if (lidMat.map) { lidMat.emissive.set(0xffffff); lidMat.emissiveMap = lidMat.map } else lidMat.emissive.copy(lidMat.color)
  lidMat.emissiveIntensity = kind === 'cave' ? CAVE_CEIL_GLOW : INDOOR_CEIL_GLOW
  out.push(coverMesh(cap, lidMat, '던전 천장 (1인칭)'))
  return out
}

export function BdspDungeon({ name }: { name: string }) {
  const [scene, setScene] = useState<Group | null>(null)
  const [failed, setFailed] = useState(false)
  const fade = useRef<FieldFade | null>(null)
  const lights = useRef<BdspLights | null>(null)
  const motion = useRef<BdspMotion | null>(null)
  const eye = useRef(new Vector3())
  const tick = useRef(0)
  const cam = useRef(new Vector3())
  const aim = useRef(new Vector3())
  /** 원작 장치가 대신 그려서 숨긴 BDSP 장치(`hideDevices`)와 그때의 맵 — 한 던전을 이웃 맵이 같이 쓰므로 맵이 바뀌면 다시 고른다 */
  const devices = useRef<{ map: number, hidden: Mesh[] }>({ map: -1, hidden: [] })
  /** 1인칭에서만 보이는 것 — BDSP 천장(`isCeiling`)과 덮개(`dungeonCover`) */
  const firstOnly = useRef<readonly Mesh[]>([])
  /** 던전이 갖고 온 하늘 (`liftOwnSky`) — 카메라를 따라온다 */
  const skies = useRef<readonly Mesh[]>([])
  useBdspMark(name, scene !== null, failed)
  useFrame(({ camera }, dt) => {
    // ⚠️ **눈이 실제로 어디 있나로 가른다** (`firstPersonView`) — 설정 값을 보면 컷신 동안 3인칭 카메라가 천장에 막힌다
    const first = firstPersonView()
    for (const c of firstOnly.current) c.visible = first
    motion.current?.update(dt, camera.getWorldPosition(eye.current))
    if (scene && skies.current.length > 0) followOwnSky(skies.current, scene, eye.current)
    if (!fade.current) return
    if (scene && devices.current.map !== world.mapId) {
      for (const m of devices.current.hidden) m.visible = true
      devices.current = { map: world.mapId, hidden: hideDevices(scene, world.mapId) }
    }
    // 목표는 세 프레임에 한 번, 따라가기는 매 프레임 (`fieldFade`)
    if ((tick.current++ % 3) === 0) {
      lights.current?.update(worldState.time.gameHour)
      const p = worldState.player.position
      camera.getWorldPosition(cam.current)
      aim.current.set(p.x, p.y + AIM, p.z)
      fade.current.aim(cam.current, aim.current, !first)
    }
    fade.current.step(dt)
  })
  useEffect(() => {
    let alive = true
    const provider = assets()
    const held: string[] = []
    let built: Group | null = null
    let release: (() => void)[] = []
    const load = async (): Promise<Group> => {
      const glb = await provider.bytes(`${ROOT}/${name}.glb`)
      const urls = new Map<string, string>()
      for (const uri of new Set(imageUris(glb))) {
        const path = `${ROOT}/${uri}`
        held.push(path)
        urls.set(uri, await provider.objectUrl(path))
      }
      const manager = new LoadingManager()
      manager.setURLModifier((u) => urls.get(u) ?? u)
      const gltf = await new GLTFLoader(manager).parseAsync(glb, '')
      return gltf.scene
    }
    load()
      .then((root) => {
        if (!alive) { disposeTree(root); return }
        built = root
        const ceilings = dressDungeon(root)
        const own = liftOwnSky(root)
        // 월드 평면에 펴는 재질이 먼저다 — 메움 면 고치기(`paintFills`)는 그 뒤에도 성긴 것만 손댄다
        projectGround(root)
        paintFills(root)
        // 덮개는 원점에 선 채로 잰다 — `root` 안 좌표다. 흐림이 가리는 것으로 세지 않게 흐림 뒤에 붙인다.
        // 제 하늘이 있는 던전은 안 덮는다 — 덮으면 그 하늘이 1인칭에서 안 보인다
        const kind = own.length > 0 ? null : coverKind(mapById(world.mapId))
        const cover = kind ? dungeonCover(root, kind) : []
        const origin = dungeonOrigin(name, world.grid?.meta ?? null)
        root.position.set(origin.x, DUNGEON_LIFT[name] ?? 0, origin.z)
        // 원작 걷는 칸에 선 나무 · 바위를 걷는다 (`treesOnPath`) — 놓인 뒤라야 월드 좌표가 격자 칸이다
        if (world.grid) hideTreesOnPath(root, world.grid)
        splitInstances(root, [...ceilings, ...own])
        devices.current = { map: world.mapId, hidden: hideDevices(root, world.mapId) }
        liveWater(root)
        // 흐르는 그림 · 바람 흔들림 (`bdspMotion`) — 물 뒤 · 흐림 앞
        liveMotionMaterials(root)
        motion.current = liveMotion(root)
        // ⚠️ **흐림이 먼저다** — `BdspField`와 같은 까닭이다
        const made = fieldFade(root)
        fade.current = made
        lights.current = bdspLights(root)
        lights.current.update(worldState.time.gameHour)
        for (const c of cover) root.add(c)
        root.updateMatrixWorld(true)
        // 가장자리 너머를 받치는 원판의 높이 (`OuterFloor`). ⚠️ **제 하늘을 갖고 온 던전에는 안 깐다** — 시원의 공간은 구름바다 위 하늘에 뜬
        // 판이라 원판이 지평선 밑을 흰 땅으로 덮고, 유리 바닥 너머의 구름도 가렸다(DEFECTS_20261017 §3 · REPAIR §175)
        setDungeonLow(own.length > 0 ? null : lowestGround(root))
        firstOnly.current = [...ceilings, ...cover]
        for (const c of firstOnly.current) c.visible = firstPersonView()
        release = [holdBdspDoors(root), holdBdspSigns(root)]
        skies.current = own
        useDungeonSky.setState({ own: own.length > 0 })
        setScene(root)
        // 흐림의 파이프라인을 비동기로 미리 굽는다 — 처음 벽 앞에 설 때 동기로 안 굽게 (`FieldFade.warm`)
        made.warm()
      })
      .catch((e: unknown) => {
        console.error(`던전 ${name}을 못 세웠다`, e)
        if (alive) setFailed(true)
      })
      .finally(() => { for (const p of held) provider.releaseObjectUrl(p) })
    // ⚠️ **떼면 버린다** (`disposeTree`) — 나눠 쓰는 그림도 던전마다 새로 풀어 올리므로 그 벌은 이 던전 몫이다
    return () => {
      alive = false
      setDungeonLow(null)
      useDungeonSky.setState({ own: false })
      for (const r of release) r()
      motion.current?.dispose()
      motion.current = null
      if (built) disposeTree(built)
    }
  }, [name])
  return scene ? <><primitive object={scene} /><FieldFx root={scene} /></> : null
}
