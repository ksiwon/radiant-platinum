// 관문 안의 바닥을 벽에서 떼어 낸다
//
// 관문(`BarrierGate`) 밑에는 땅이 없고, 바닥은 안쪽 벽과 한 메시다(`RoomInner_13`). 카메라를 가리는 관문은 통째로 걷히므로(`fieldFade`)
// 문 앞에 서면 그 자리가 하얀 구멍으로 보였다(213번도로). 벽까지 남기면 이번에는 안에 선 주인공을 가린다. 그래서 눕혀 놓은 면만 따로 세워
// 그것은 안 걷는다
import { BufferGeometry, InstancedMesh, Mesh, type InstancedBufferAttribute, type Material, type Object3D } from 'three'

const INNER = /_RoomInner_13(?:_|$)/
/** 바닥으로 볼 높이 — 가장 낮은 점에서 이만큼(칸) 안 */
const FLAT = 0.05
/** 떼어 낸 바닥의 `userData` 표식. `fieldFade`가 이것은 땅으로 친다 */
export const GATE_FLOOR = 'gateFloor'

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

/** `root` 아래 관문마다 바닥을 떼어 세운다. 떼어 낸 수를 돌려준다. `fieldFade`보다 먼저 부른다 */
export function liftGateFloors(root: Object3D): number {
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
    mesh.geometry = part(mesh.geometry, c.rest)
    mesh.parent?.add(floor)
    lifted++
  }
  return lifted
}
