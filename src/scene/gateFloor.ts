// 관문 안의 바닥을 벽에서 떼어 낸다
//
// 관문(`BarrierGate`) 밑에는 땅이 없고, 바닥은 안쪽 벽과 한 메시다(`RoomInner_13`). 카메라를 가리는 관문은 통째로 걷히므로(`fieldFade`)
// 문 앞에 서면 그 자리가 하얀 구멍으로 보였다(213번도로). 벽까지 남기면 이번에는 안에 선 주인공을 가린다. 그래서 눕혀 놓은 면만 따로 세워
// 그것은 안 걷는다.
//
// 바깥이 걷혔을 때 바닥만 덩그러니 남지 않게, 안쪽 벽은 **카메라 쪽 벽**과 나머지로 한 번 더 가른다 — 안에 선 주인공을 가리는 것은
// 카메라 쪽(남쪽) 벽뿐이라 그것만 걷고 뒤와 옆은 세워 둔다. 관문마다 놓인 방향이 달라 사본(`InstancedMesh`)도 하나씩 따로 세운다
// (사본으로 두면 `fieldFade`가 나무로 읽어, 카메라가 다가가면 벽이 땅으로 줄었다)
//
// 문간 디딤판 그림은 모서리가 둥글어 네 귀가 투명하다. 땅은 관문 둘레에서 딱 끊기므로 그 귀로 하늘(하얀 틈)이 비쳤다. 바닥 밑에 문밖의 땅을
// 이어 깐다(`layUnder`)
import {
  BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, Mesh, Vector3, type InstancedBufferAttribute, type Material, type Object3D,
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

/** 땅 재질 */
export const GROUND = /_Ground_/
/** 이어 까는 땅을 바닥보다 이만큼(칸) 내린다 — 같은 높이면 겹쳐 떨린다 */
export const UNDER = 0.015
/** 문간 끝에서 이만큼(칸) 더 내민다 — 문밖 땅의 끝과 바닥의 끝이 딱 안 맞아 한 줄 틈이 남는다 */
const LIP = 0.15
/** 문밖 이만큼(칸) 안에 있는 땅만 잇는다 */
const DOORSTEP = 1.5

/** 문밖의 한 점에서 가장 가까운 땅 삼각형 */
interface GroundAt { mesh: Mesh, tri: [number, number, number], far: number, /** 그 땅의 높이(월드) */ y: number }

export function nearestGround(grounds: readonly Mesh[], x: number, y: number, z: number): GroundAt | null {
  let best: GroundAt | null = null
  const v = [new Vector3(), new Vector3(), new Vector3()]
  for (const mesh of grounds) {
    const g = mesh.geometry
    const pos = g.getAttribute('position')
    const n = g.index?.count ?? pos.count
    for (let i = 0; i + 2 < n; i += 3) {
      const tri = [0, 1, 2].map((k) => g.index?.getX(i + k) ?? i + k) as [number, number, number]
      // 지역 하나의 땅은 삼각형이 수만 개다 — 한 꼭짓점이 멀면 나머지는 안 푼다 (땅 한 장이 네 칸을 안 넘는다)
      v[0]!.fromBufferAttribute(pos, tri[0]).applyMatrix4(mesh.matrixWorld)
      if (Math.abs(v[0]!.x - x) > DOORSTEP + 4 || Math.abs(v[0]!.z - z) > DOORSTEP + 4) continue
      let cx = 0, cz = 0, off = 0
      tri.forEach((k, j) => {
        const p = v[j]!.fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld)
        cx += p.x / 3; cz += p.z / 3; off = Math.max(off, Math.abs(p.y - y))
      })
      if (off > 0.2) continue
      const area = Math.abs((v[1]!.x - v[0]!.x) * (v[2]!.z - v[0]!.z) - (v[1]!.z - v[0]!.z) * (v[2]!.x - v[0]!.x))
      const far = Math.hypot(cx - x, cz - z)
      if (area > 1e-4 && far < DOORSTEP && (best === null || far < best.far)) best = { mesh, tri, far, y: (v[0]!.y + v[1]!.y + v[2]!.y) / 3 }
    }
  }
  return best
}

/** 그 땅의 그림을 이어서 네모(월드 x0~x1 · z0~z1)를 높이 `y`에 깐다 — 자리마다 달라지는 값(uv 등)은 삼각형의 기울기로 늘린다 */
export function extendGround(at: GroundAt, [x0, z0, x1, z1]: readonly [number, number, number, number], y: number): Mesh {
  const { mesh, tri } = at
  const from = mesh.geometry
  const [a, b, c] = tri.map((k) => new Vector3().fromBufferAttribute(from.getAttribute('position'), k).applyMatrix4(mesh.matrixWorld)) as [Vector3, Vector3, Vector3]
  const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
  const corners = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]] as const
  const g = new BufferGeometry()
  const back = mesh.matrixWorld.clone().invert()
  g.setAttribute('position', new BufferAttribute(new Float32Array(corners.flatMap(([x, z]) => new Vector3(x, y, z).applyMatrix4(back).toArray())), 3))
  for (const [name, attr] of Object.entries(from.attributes)) {
    if (name === 'position') continue
    const slope = name.startsWith('uv')
    const out = new Float32Array(corners.length * attr.itemSize)
    corners.forEach(([x, z], i) => {
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d
      const w = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d
      for (let k = 0; k < attr.itemSize; k++) {
        out[i * attr.itemSize + k] = slope
          ? u * attr.getComponent(tri[0], k) + w * attr.getComponent(tri[1], k) + (1 - u - w) * attr.getComponent(tri[2], k)
          : attr.getComponent(tri[0], k)
      }
    })
    g.setAttribute(name, new BufferAttribute(out, attr.itemSize))
  }
  g.setIndex([0, 1, 2, 0, 2, 3])
  const patch = new Mesh(g, mesh.material)
  patch.name = '관문 밑 땅'
  patch.userData[GATE_FLOOR] = true
  patch.position.copy(mesh.position)
  patch.quaternion.copy(mesh.quaternion)
  patch.scale.copy(mesh.scale)
  mesh.parent?.add(patch)
  return patch
}

/** 바닥 하나(월드 상자) 밑에 두 문의 땅을 반씩 이어 깐다. 문은 긴 쪽의 두 끝에 있다 */
function layUnder(grounds: readonly Mesh[], floor: BufferGeometry, index: readonly number[], world: Matrix4): void {
  const pos = floor.getAttribute('position')
  const p = new Vector3()
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y = Infinity
  for (const k of index) {
    p.fromBufferAttribute(pos, k).applyMatrix4(world)
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); y = Math.min(y, p.y)
  }
  const along = z1 - z0 >= x1 - x0
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
  const halves = along
    ? [{ door: [mx, z0 - 0.3], box: [x0, z0 - LIP, x1, mz] }, { door: [mx, z1 + 0.3], box: [x0, mz, x1, z1 + LIP] }] as const
    : [{ door: [x0 - 0.3, mz], box: [x0 - LIP, z0, mx, z1] }, { door: [x1 + 0.3, mz], box: [mx, z0, x1 + LIP, z1] }] as const
  for (const { door, box } of halves) {
    const at = nearestGround(grounds, door[0], y, door[1])
    if (at !== null) extendGround(at, box, y - UNDER)
  }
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
  const grounds: Mesh[] = []
  root.traverse((o) => {
    if (o instanceof Mesh && !(o instanceof InstancedMesh) && !Array.isArray(o.material) && GROUND.test((o.material as Material).name)) grounds.push(o)
    if (o instanceof Mesh && !Array.isArray(o.material) && INNER.test((o.material as Material).name)) found.push(o)
  })
  let lifted = 0
  /** 바닥 하나는 재질마다 메시가 따로라 같은 자리가 여러 번 온다 — 땅은 한 번만 깐다 */
  const laid = new Set<string>()
  const world = new Matrix4()
  for (const mesh of found) {
    const c = cut(mesh.geometry)
    if (c === null) continue
    for (let i = 0; i < (mesh instanceof InstancedMesh ? mesh.count : 1); i++) {
      if (mesh instanceof InstancedMesh) { mesh.getMatrixAt(i, world); world.premultiply(mesh.matrixWorld) } else world.copy(mesh.matrixWorld)
      const key = [world.elements[12]!, world.elements[14]!].map((v) => v.toFixed(1)).join()
      if (laid.has(key) || Math.abs(world.determinant()) < 1e-6) continue
      laid.add(key)
      layUnder(grounds, mesh.geometry, c.floor, world)
    }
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
