// 관문 안의 바닥을 벽에서 떼어 낸다
//
// 관문(`BarrierGate`) 밑에는 땅이 없고, 바닥은 안쪽 벽과 한 메시다(`RoomInner_13`). 카메라를 가리는 관문은 통째로 걷히므로(`fieldFade`)
// 문 앞에 서면 그 자리가 하얀 구멍으로 보였다(213번도로). 벽까지 남기면 이번에는 안에 선 주인공을 가린다. 그래서 눕혀 놓은 면만 따로 세워
// 그것은 안 걷는다.
//
// 바깥이 걷혔을 때 바닥만 덩그러니 남지 않게, 안쪽 벽은 **카메라 쪽 벽**과 나머지로 한 번 더 가른다 — 안에 선 주인공을 가리는 것은
// 카메라 쪽(남쪽) 벽뿐이라 그것만 걷고 뒤와 옆은 세워 둔다. 관문마다 놓인 방향이 달라 사본(`InstancedMesh`)도 하나씩 따로 세운다
// (사본으로 두면 `fieldFade`가 나무로 읽어, 카메라가 다가가면 벽이 땅으로 줄었다)
import {
  BufferGeometry, InstancedMesh, Matrix4, Mesh, type InstancedBufferAttribute, type Material, type Object3D,
} from 'three'
import { worldTriangles } from './bodyLine'

const INNER = /_RoomInner_13(?:_|$)/
/** 바닥으로 볼 높이 — 가장 낮은 점에서 이만큼(칸) 안 */
const FLAT = 0.05
/** 떼어 낸 바닥의 `userData` 표식. `fieldFade`가 이것은 땅으로 친다 */
export const GATE_FLOOR = 'gateFloor'

/** 남쪽 끝에서 이만큼(칸) 안에 선 벽이 카메라 쪽이다 — 문간이 방보다 한 칸 튀어나와 있다 */
const NEAR_SIDE = 1.6

/** 삼각형을 바닥과 나머지로 가른다. 한쪽이 비면 null이다 */
function cut(g: BufferGeometry): { floor: number[], rest: number[] } | null {
  const pos = g.getAttribute('position')
  g.computeBoundingBox()
  const low = (g.boundingBox?.min.y ?? 0) + FLAT
  const n = g.index?.count ?? pos.count
  const floor: number[] = []
  const rest: number[] = []
  for (let i = 0; i + 2 < n; i += 3) {
    const t = [0, 1, 2].map((k) => (g.index ? g.index.getX(i + k) : i + k))
    ;(t.every((v) => pos.getY(v) <= low) ? floor : rest).push(...t)
  }
  return floor.length > 0 && rest.length > 0 ? { floor, rest } : null
}

function part(from: BufferGeometry, index: number[]): BufferGeometry {
  const g = new BufferGeometry()
  for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a)
  g.setIndex(index)
  return g
}

/** 벽을 카메라 쪽(남쪽을 보거나 등진 벽)과 나머지로 가른다. 놓인 방향마다 다르므로 월드에서 잰다 */
function sides(g: BufferGeometry, matrix: Matrix4): number[][] {
  const t = worldTriangles(g, matrix)
  let south = -Infinity
  for (let i = 2; i < t.length; i += 3) south = Math.max(south, t[i]!)
  const near: number[] = []
  const rest: number[] = []
  for (let i = 0; i < t.length; i += 9) {
    const ux = t[i + 3]! - t[i]!, uy = t[i + 4]! - t[i + 1]!, uz = t[i + 5]! - t[i + 2]!
    const wx = t[i + 6]! - t[i]!, wy = t[i + 7]! - t[i + 1]!, wz = t[i + 8]! - t[i + 2]!
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx
    const faces = Math.abs(nz) > 0.7 * Math.hypot(nx, ny, nz)
    const k = i / 3
    ;(faces && (t[i + 2]! + t[i + 5]! + t[i + 8]!) / 3 > south - NEAR_SIDE ? near : rest)
      .push(...[k, k + 1, k + 2].map((v) => g.index?.getX(v) ?? v))
  }
  return [near, rest].filter((x) => x.length > 0)
}

/** 바닥을 뗀 안쪽 벽을 관문마다 · 갈래마다 한 벌씩 세우고 원래 것은 뗀다 */
function standWalls(mesh: Mesh, walls: BufferGeometry): void {
  const at = new Matrix4()
  const world = new Matrix4()
  for (let i = 0; i < (mesh instanceof InstancedMesh ? mesh.count : 1); i++) {
    if (mesh instanceof InstancedMesh) { mesh.getMatrixAt(i, at); at.premultiply(mesh.matrix) } else at.copy(mesh.matrix)
    world.copy(at)
    if (mesh.parent) world.premultiply(mesh.parent.matrixWorld)
    for (const index of sides(walls, world)) {
      const wall = new Mesh(part(walls, index), mesh.material)
      wall.name = `${mesh.name} 벽`
      at.decompose(wall.position, wall.quaternion, wall.scale)
      mesh.parent?.add(wall)
    }
  }
  mesh.removeFromParent()
}

/** `root` 아래 관문마다 바닥을 떼어 세운다. 떼어 낸 수를 돌려준다. `fieldFade`보다 먼저 부른다 */
export function liftGateFloors(root: Object3D): number {
  root.updateMatrixWorld(true)
  const found: Mesh[] = []
  root.traverse((o) => {
    if (o instanceof Mesh && !Array.isArray(o.material) && INNER.test((o.material as Material).name)) found.push(o)
  })
  let lifted = 0
  for (const mesh of found) {
    const c = cut(mesh.geometry)
    if (c === null) continue
    const g = part(mesh.geometry, c.floor)
    let floor: Mesh
    if (mesh instanceof InstancedMesh) {
      const many = new InstancedMesh(g, mesh.material as Material, mesh.count)
      many.instanceMatrix = mesh.instanceMatrix.clone() as InstancedBufferAttribute
      floor = many
    } else floor = new Mesh(g, mesh.material as Material)
    floor.name = `${mesh.name} 바닥`
    floor.position.copy(mesh.position)
    floor.quaternion.copy(mesh.quaternion)
    floor.scale.copy(mesh.scale)
    floor.userData[GATE_FLOOR] = true
    mesh.parent?.add(floor)
    standWalls(mesh, part(mesh.geometry, c.rest))
    lifted++
  }
  return lifted
}
