// 넓게 흩어진 사본(나무 · 풀 · 울타리)을 칸으로 나누고, 자리표 길이를 몇 가지로 맞춘다
//
// BDSP 지역은 같은 나무를 **지역 전체에 한 벌**로 심는다(`EXT_mesh_gpu_instancing`). three는 사본 묶음을 통째로 거르므로, 그중 한
// 그루만 화면에 걸려도 지역의 나무 전부를 그린다. 그림자 판도 똑같다. 무쇠시티는 화면에 드는 삼각형이 20만인데 210만을 보냈고
// 그림자가 157만을 더 보냈다. 묶음을 `CELL`칸 네모로 나누면 화면 밖 네모가 통째로 빠진다.
//
//   자리 (둘레 140칸)     화면 삼각형          그림자 삼각형        그리기(화면+그림자)   파이프라인
//   무쇠시티              210만 → 46만         157만 → 20만         638 → 468             338 → 164
//   운하시티              179만 → 33만         138만 → 28만         269 → 201             194 → 116
//   축복시티              219만 → 73만         209만 → 71만         538 → 419             230 → 129
//   노모세 쪽 (560, 660)  259만 → 93만         252만 → 82만         486 → 368             211 → 101
//
// (glb와 3인칭 카메라 각뿔로 셈한 값이다. 실제 화면의 수는 REPAIR §201)
//
// ⚠️ **작은 묶음은 안 나눈다** (`HEAVY`). 다 나누면 메시가 두 배(1,271 → 2,382)가 된다. 나눌 값이 있는 것은 나무 · 풀 몇 종뿐이다.
// three는 사본 메시마다 셰이더 글을 따로 만들었는데, 자리표 길이가 같으면 나눠 쓰게 고쳤다(`patches/three` · `threePatch.test`)
//
// ⚠️ **자리표 길이가 곧 셰이더다.** three는 사본의 행렬을 유니폼 배열로 싣고 그 **길이를 셰이더 글에 박는다**
// (`createInstanceMatrixNode`). 같은 나무라도 37그루짜리와 38그루짜리가 다른 셰이더 · 다른 파이프라인이다. 길이를 4 · 16 · 64 · 256 ·
// 1024로 올려 잡고(그리는 수 `count`는 그대로) 같은 파이프라인을 나눠 쓰게 한다. 지역이 처음 설 때 굽는 파이프라인이 반으로 준다
import { InstancedBufferAttribute, InstancedMesh, Matrix4, type Object3D } from 'three'

/** 나누는 네모의 한 변 (칸) */
export const CELL = 48
/** 사본을 다 합친 삼각형이 이만큼은 되어야 나눈다 */
export const HEAVY = 20_000
/** 자리표 길이의 눈금. 끝(1024)을 넘으면 three가 유니폼이 아니라 정점 자료로 실어 길이가 셰이더에 안 박힌다 */
const SIZES = [4, 16, 64, 256, 1024] as const

/** `n`벌을 담을 자리표 길이 */
export function roomFor(n: number): number {
  return SIZES.find((s) => s >= n) ?? n
}

/** 자리표를 눈금에 맞춰 늘린다. 남는 자리는 크기 0이고 `count` 밖이라 안 그려진다 */
function pad(mesh: InstancedMesh): void {
  const want = roomFor(mesh.count)
  const was = mesh.instanceMatrix
  if (was.count === want) return
  const array = new Float32Array(want * 16)
  array.set(was.array.subarray(0, mesh.count * 16))
  const next = new InstancedBufferAttribute(array, 16)
  next.setUsage(was.usage)
  mesh.instanceMatrix = next
}

const triangles = (m: InstancedMesh): number =>
  ((m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3) * m.count

/**
 * `root` 아래 사본 묶음을 나누고 자리표 길이를 맞춘다. 나눈 묶음 수를 돌려준다.
 *
 * 사본의 **번호와 자리를 다 고친 뒤**에(`applyLayoutFixes` · `hideTreesOnPath`), 묶음을 쥐는 것들(`fieldFade` · `holdBdspDoors`)보다
 * **먼저** 부른다. 이미 누가 쥔 메시(`keep` — 던전의 천장)는 안 나눈다. 모양과 재질은 나눠 쓴다 — 버리는 쪽(`disposeTree`)은 같은 것을 두 번 버려도 된다
 */
export function splitInstances(root: Object3D, keep: readonly Object3D[] = []): number {
  root.updateMatrixWorld(true)
  const all: InstancedMesh[] = []
  root.traverse((o) => { if (o instanceof InstancedMesh) all.push(o) })
  const local = new Matrix4()
  const placed = new Matrix4()
  let split = 0
  for (const mesh of all) {
    // 사본마다 색이 있거나 딸린 것이 있는 묶음은 그대로 둔다 — 지금 BDSP 지역에는 없다
    const whole = mesh.instanceColor !== null || mesh.children.length > 0 || mesh.parent === null || keep.includes(mesh)
    if (whole || triangles(mesh) < HEAVY) { pad(mesh); continue }
    const cells = new Map<string, number[]>()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, local)
      const e = local.elements
      // 걷어 낸 사본(`hideTreesOnPath`가 크기 0으로 둔 것)은 안 옮긴다
      if (e[0] === 0 && e[5] === 0 && e[10] === 0) continue
      placed.multiplyMatrices(mesh.matrixWorld, local)
      const key = `${String(Math.floor(placed.elements[12] / CELL))},${String(Math.floor(placed.elements[14] / CELL))}`
      const at = cells.get(key)
      if (at) at.push(i)
      else cells.set(key, [i])
    }
    if (cells.size < 2) { pad(mesh); continue }
    for (const at of cells.values()) {
      const part = new InstancedMesh(mesh.geometry, mesh.material, roomFor(at.length))
      part.count = at.length
      at.forEach((from, to) => { mesh.getMatrixAt(from, local); part.setMatrixAt(to, local) })
      part.name = mesh.name
      part.position.copy(mesh.position)
      part.quaternion.copy(mesh.quaternion)
      part.scale.copy(mesh.scale)
      part.castShadow = mesh.castShadow
      part.receiveShadow = mesh.receiveShadow
      part.visible = mesh.visible
      part.renderOrder = mesh.renderOrder
      part.frustumCulled = mesh.frustumCulled
      part.layers.mask = mesh.layers.mask
      part.userData = { ...mesh.userData }
      mesh.parent!.add(part)
    }
    mesh.removeFromParent()
    split++
  }
  root.updateMatrixWorld(true)
  return split
}
