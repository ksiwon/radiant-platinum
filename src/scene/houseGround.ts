// 걷힌 건물의 밑 — 땅을 메우고 벽 밑 풀과 문짝을 같이 걷는다
//
// BDSP의 땅은 건물 자리를 도려낸 채로 온다. 카메라와 주인공 사이의 건물을 걷으면(`fieldFade`) 그 구멍으로 안개 바닥(`FogFloor`)이 희고 네모나게
// 보였고, 벽에 붙어 서 있던 풀 띠(`GrassSeam` · `SoilSeam`)는 안쪽 면이 검은 톱니 줄로 남았다(꽃향기마을 상점 앞 · 남쪽 집).
// 그래서 걷힌 동안만 문밖의 땅을 그 자리에 이어 깔고 풀 띠를 접는다. 문짝도 집과 다른 메시라 집이 걷힌 뒤 홀로 서 있었다 — 같이 접는다.
//
// ⚠️ **처음 걷힐 때 만든다.** 지역 하나에 건물이 수십이라 미리 다 깔면 지역이 서는 때가 길어진다. 하나 만드는 데 드는 것은 땅 삼각형을 한 번
// 훑는 몫뿐이다
import { Box3, InstancedMesh, Matrix4, Mesh, type Material, type Object3D } from 'three'
import { ALWAYS_ASYNC } from './asyncPipelines'
import { isDoorLeaf } from './DoorAnimations'
import { extendGround, GROUND, nearestGround, UNDER } from './gateFloor'

/** 땅에 바로 선 건물 — 울타리 · 부두 · 배처럼 밑이 뚫렸거나 물인 것은 뺀다 */
const HOUSE = /_(House|LogHouse|Apart|Shop|FShop|Warehouse|Station|PokeCen|Build|GingaBuild|HakutaiBuild|Container|Windmill)/
/** 벽 밑에 두른 풀 · 흙 띠 */
const SEAM = /_(Grass|Soil)Seam/
/** 이보다 좁은 것(창 · 간판)은 땅을 도려내지 않는다 (칸) */
const WIDE = 1.5
/** 벽에서 이만큼(칸) 안에 선 띠가 그 건물 것이다 */
const BESIDE = 0.4
/** 건물 끝에서 이만큼(칸) 더 깐다 — 구멍의 끝과 벽이 딱 안 맞는다 */
const LIP = 0.1

const materialsOf = (o: Mesh): Material[] => (Array.isArray(o.material) ? o.material : [o.material]) as Material[]

interface Under {
  patch: Mesh | null
  /** 접을 띠와 문짝 — 사본이면 번호가 있다. 층은 `fieldFade`가 쓰므로 한 벌짜리는 `visible`로 끈다 */
  seams: { mesh: Mesh, at: number | null, matrix: Matrix4 | null }[]
  folded: boolean
}

interface HouseGround {
  /** 이 건물(그 상자)이 `cur`만큼 남았다. 1이면 다 돌아온 것이다 */
  show(box: Box3, materials: readonly Material[], cur: number): void
}

export function houseGround(root: Object3D): HouseGround {
  const grounds: Mesh[] = []
  const seams: Mesh[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = materialsOf(o)
    if (mats.some((m) => SEAM.test(m.name) || isDoorLeaf(m))) seams.push(o)
    else if (!(o instanceof InstancedMesh) && mats.length === 1 && GROUND.test(mats[0]!.name)) grounds.push(o)
  })
  const made = new Map<Box3, Under>()
  const zero = new Matrix4().makeScale(0, 0, 0)

  const lay = (box: Box3): Mesh | null => {
    const mx = (box.min.x + box.max.x) / 2, mz = (box.min.z + box.max.z) / 2
    // 카메라가 남쪽에 있어 남쪽 땅이 바로 이어져 보인다 — 그쪽부터 찾는다
    const doors = [[mx, box.max.z + 0.3], [box.min.x - 0.3, mz], [box.max.x + 0.3, mz], [mx, box.min.z - 0.3]] as const
    for (const [x, z] of doors) {
      const at = nearestGround(grounds, x, box.min.y, z)
      if (at === null) continue
      const patch = extendGround(at, [box.min.x - LIP, box.min.z - LIP, box.max.x + LIP, box.max.z + LIP], at.y - UNDER)
      patch.name = '걷힌 건물 밑 땅'
      patch.receiveShadow = true
      // 정점 배치가 땅과 달라 파이프라인이 새로 선다 — 걷히는 그 순간 화면이 멎지 않게 비동기로 굽는다
      const mat = (at.mesh.material as Material).clone()
      mat.userData[ALWAYS_ASYNC] = true
      patch.material = mat
      patch.updateMatrix()
      patch.updateMatrixWorld(true)
      return patch
    }
    return null
  }

  const seamsBy = (box: Box3): Under['seams'] => {
    const near = box.clone()
    near.min.x -= BESIDE; near.min.z -= BESIDE; near.max.x += BESIDE; near.max.z += BESIDE
    near.min.y -= 0.5; near.max.y += 0.5
    const out: Under['seams'] = []
    const m = new Matrix4()
    const b = new Box3()
    for (const mesh of seams) {
      mesh.geometry.computeBoundingBox()
      const own = mesh.geometry.boundingBox
      if (own === null) continue
      if (mesh instanceof InstancedMesh) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m)
          if (!near.containsBox(b.copy(own).applyMatrix4(m.clone().premultiply(mesh.matrixWorld)))) continue
          out.push({ mesh, at: i, matrix: m.clone() })
        }
      } else if (near.containsBox(b.copy(own).applyMatrix4(mesh.matrixWorld))) {
        out.push({ mesh, at: null, matrix: null })
      }
    }
    return out
  }

  const fold = (u: Under, on: boolean): void => {
    if (u.folded === on) return
    u.folded = on
    for (const s of u.seams) {
      if (s.mesh instanceof InstancedMesh && s.at !== null && s.matrix !== null) {
        s.mesh.setMatrixAt(s.at, on ? zero : s.matrix)
        s.mesh.instanceMatrix.needsUpdate = true
      } else s.mesh.visible = !on
    }
  }

  return {
    show(box, materials, cur) {
      let u = made.get(box)
      if (u === undefined) {
        if (cur >= 1) return
        const wide = box.max.x - box.min.x >= WIDE && box.max.z - box.min.z >= WIDE
        const gate = materials.some((m) => m.name.includes('_BarrierGate'))
        const house = materials.some((m) => HOUSE.test(m.name))
        u = {
          patch: wide && house ? lay(box) : null,
          seams: wide && (house || gate) ? seamsBy(box) : [],
          folded: false,
        }
        made.set(box, u)
      }
      if (u.patch) u.patch.visible = cur < 1
      fold(u, cur < 0.5)
    },
  }
}
