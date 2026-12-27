// 무대 거울 바닥 — 바닥에 몸 · 무대가 비친다 (REPAIR §174)
//
// 원작 무대 바닥 33재질이 `_ENVIRONMENTMAPENABLE_MIRRORMAP`을 켠다 — 체육관 · 사천왕 방 · 챔피언 방 · 몇 야외 바닥이다(`MIRROR_FLOORS`).
// `_MirrorMap`은 그림이 아니라 **실행 때 거울 카메라가 그리는 판**이고, 재질 값은 다 같다: `_Reflectivity` 0.5 · `_FresnelPower` 1
// (UnityPy로 g027 · g038 · g042를 읽었다). 원작 셰이더(`Delphis/Map/Standard`)는 Switch 바이너리라 섞는 식을 못 읽는다 —
// 우리 식은 `lerp(바닥, 비친 것, 0.5 × 프레넬)`이다. 프레넬은 `1 − |n·v|`의 1제곱이라 낮게 볼수록 더 비친다.
//
// 비친 것은 three의 `reflector`(평면 거울 · 반 해상도)가 그린다. 무대 파일은 캐시에 남아 배틀마다 재질을 나눠 쓰므로(`arenaCascade`의
// `swapped`) 거울도 재질마다 하나이고, **배틀마다 그 거울의 자리(`target`)를 이번 무대에 다시 단다**
import { Mesh, MeshStandardMaterial, type Material, type Object3D, type Texture } from 'three'
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu'
import { layerShare } from './arenaCascade'
import {
  float, materialReference, mix, normalView, positionViewDirection, reflector, texture, uv, vec4,
} from 'three/tsl'

/**
 * 거울 바닥 재질 — 무대 30벌 조사(`.audit/arena-mats-20261018/survey.json`의 `mirror`) 서른셋에서 **마른 바닥 열하나를 뺀** 스물둘과 바다 셋(g010 `Ground_19` · `_20` · g011 `Ground_14`).
 *
 * ⚠️ 거울을 켜 두고 반사율(`_Reflectivity` · 층 `_LayerReflectivity`)이 둘 다 0인 재질이 열다섯이다. 셰이더 식을 못 읽어 0이 「안 비춘다」인지는
 * 모른다. 그래서 눈으로 갈랐다(REPAIR §174의 표): 물과 얼음 넷(g020 `Ground_06` · `_53` · g018 `Floor_21` · g030 `Floor_06`)은 비추고, 모래 · 풀 · 타일 ·
 * 철판 열하나는 안 비춘다 — 비추면 모래가 하늘빛 회색이 된다
 */
export const MIRROR_FLOORS: ReadonlySet<string> = new Set([
  'M_B_010_Ground_18', 'M_B_010_Ground_19', 'M_B_010_Ground_20', 'M_B_011_Ground_07', 'M_B_011_Ground_14', 'M_B_016_Floor_07', 'M_B_018_Floor_21', 'M_B_020_Ground_06', 'M_B_020_Ground_53',
  'M_CB_026_Mark_01', 'M_CB_026_Floor_01', 'M_CB_026_Floor_06', 'M_CB_027_Floor_01', 'M_CB_027_Floor_06', 'M_CB_028_Floor_01',
  'M_CB_030_Floor_01', 'M_CB_030_Floor_06', 'M_CB_031_Floor_01', 'M_CB_031_Mark_03',
  'M_B_038_Floor_23', 'M_CB_039_Floor_23', 'M_CB_040_Floor_23', 'M_CB_041_Floor_23', 'M_B_042_Floor_12', 'M_B_042_Floor_06',
])

/** `_Reflectivity`. ⚠️ 재질마다 0~1.0으로 갈린다 (REPAIR §174) — 여기 하나로 쓴다 */
const REFLECTIVITY = 0.5
/** 바탕(모래)은 안 비치고 층인 바닷물만 비치는 바닥 — 층이 덮은 만큼(`layerShare`)만 비춘다 */
const WATER_LAYER: ReadonlySet<string> = new Set(['M_B_011_Ground_07', 'M_B_011_Ground_14'])
/**
 * 거울의 높이. 거울 바닥은 모두 높이 0에 깔려 있다(실제로 쓰는 꼭짓점으로 쟀다).
 *
 * ⚠️ **메시 상자의 위를 쓰지 않는다.** 한 무대의 조각들이 꼭짓점 묶음 하나를 나눠 써서 상자에 둘레 언덕까지 든다 — 늪(g020)은 2.4,
 * 모래밭(g011)은 5.2로 나와 거울이 물 위에 떴고, 발밑의 포켓몬이 물에 안 비쳤다
 */
const MIRROR_Y = 0
/** 거울 판 해상도 — 화면의 반 */
const RESOLUTION = 0.5

type Reflector = ReturnType<typeof reflector>

interface Mirrored { material: MeshStandardNodeMaterial, mirror: Reflector }

/** 굽은 재질 → 거울 재질 · 거울 (무대 파일이 캐시에 남는 동안 같이 남는다) */
const made = new WeakMap<Material, Mirrored>()

/** 이 재질이 거울 바닥인가. 이름은 굽은 그대로다 — 섞기 재질(`cascadeMaterial`)도 이름을 물려받는다 */
export function isMirrorFloor(m: Material): boolean {
  return MIRROR_FLOORS.has(m.name)
}

function mirrored(was: MeshStandardMaterial | MeshStandardNodeMaterial): Mirrored {
  const mirror = reflector({ resolutionScale: RESOLUTION })
  // 거울 판은 위를 본다 — `target`의 +Z가 거울의 앞이다
  mirror.target.rotateX(-Math.PI / 2)
  let m: MeshStandardNodeMaterial
  let base: Node<'vec4'>
  if (was instanceof MeshStandardNodeMaterial && was.colorNode) {
    m = was
    base = was.colorNode as Node<'vec4'>
  } else {
    m = new MeshStandardNodeMaterial()
    m.name = was.name
    m.map = was.map
    m.color.copy(was.color)
    m.opacity = was.opacity
    m.transparent = was.transparent
    m.alphaTest = was.alphaTest
    m.depthWrite = was.depthWrite
    m.side = was.side
    m.blending = was.blending
    m.roughness = was.roughness
    m.metalness = was.metalness
    m.userData = was.userData
    const tint = vec4(
      materialReference('color', 'color') as unknown as Node<'vec3'>, materialReference('opacity', 'float') as unknown as Node<'float'>,
    )
    base = (was.map ? texture(was.map as Texture, uv()).mul(tint) : tint) as Node<'vec4'>
  }
  const fresnel = float(1).sub(normalView.dot(positionViewDirection).abs())
  const water = WATER_LAYER.has(was.name) ? layerShare.get(was) : undefined
  const k = water === undefined ? fresnel.mul(REFLECTIVITY) : fresnel.mul(REFLECTIVITY).mul(water)
  m.colorNode = mix(base, vec4(mirror.rgb, base.a), k)
  m.needsUpdate = true
  return { material: m, mirror }
}

/**
 * 무대의 거울 바닥을 켠다.
 * `liveArenaMaterials` **뒤에** 부른다 — 섞기 재질이면 그 색 위에 거울을 섞는다
 */
export function liveMirrors(root: Object3D): number {
  let count = 0
  const placed = new Set<Reflector>()
  root.traverse((o) => {
    if (!(o instanceof Mesh) || Array.isArray(o.material)) return
    const was = o.material as Material
    if (!isMirrorFloor(was)) return
    if (!(was instanceof MeshStandardMaterial) && !(was instanceof MeshStandardNodeMaterial)) return
    let hit = made.get(was)
    if (hit === undefined) {
      hit = mirrored(was)
      made.set(was, hit)
      made.set(hit.material, hit)
    }
    o.material = hit.material
    // 이번 무대에 거울 자리를 단다 — 지난 배틀의 무대에 달려 있었으면 옮겨 온다
    if (!placed.has(hit.mirror)) {
      hit.mirror.target.position.set(0, MIRROR_Y, 0)
      root.add(hit.mirror.target)
      placed.add(hit.mirror)
    }
    count++
  })
  return count
}
