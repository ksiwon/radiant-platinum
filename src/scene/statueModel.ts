// 체육관 입구 석상을 **입체**로 세운다 (감사 2026-12-25 V3)
//
// 원작 석상은 받침만 입체고 위의 포켓몬은 그림 한 장이다(소품 152 — `visual/recipes`의 `gym-obj1-statue`). BDSP 방이 서는
// 체육관에는 같은 석상의 입체 모델이 구워져 있는데(`M_C_001_Statue_01`), 방 생김이 달라 원작 그림으로 그리는 방
// (`BdspRoom.MISFIT_ROOMS` — 포켓몬리그 로비 · 운하 · 영원 · 장막 · 연고 체육관)과 BDSP 방이 없는 방에는 그림판이 섰다.
//
// ⚠️ **자리가 같다.** 리그 로비의 원작 배치 (9.5, 3.5) · (13.5, 3.5)와 BDSP 로비 석상의 한가운데가 같은 칸이고, 앞뒤 자리는
// 칸 한가운데에서 −0.57~+0.62다 (`c04gym0101.glb`: x 5.04~5.96 · z 8.93~10.12). 그래서 칸 한가운데를 원점으로 옮겨 쓴다.
//
// ⚠️ **새로 굽지 않는다.** 이미 깔린 방(`models/room`)에서 석상 메시 하나만 꺼낸다 — 다시 설치할 일이 없다. 방 그룹이 없는
// 설치본이면 원작 그림이 그대로 선다
import { BufferAttribute, BufferGeometry, Material, Mesh, type Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { assets } from '../data/providers/assetProvider'
import { disposeTree } from './disposeTree'

/** 원작 석상 소품 — 받침까지 똑같은 셋이다. 504 · 505는 사천왕 통로에 앞뒤로 겹쳐 두는 반쪽이라 뺀다(거기는 BDSP 방이 선다) */
const STATUE_PROPS: ReadonlySet<number> = new Set([152, 422, 523])

export function isStatueProp(model: number): boolean {
  return STATUE_PROPS.has(model)
}

/** 석상이 든 방 가운데 가장 작은 것 (500KB) */
const SOURCE = 'models/room/c04gym0101.glb'
const STATUE = /_Statue_\d/

interface StatueModel { geometry: BufferGeometry, material: Material }

/**
 * 석상 둘이 한 메시로 구워져 있다 — 왼쪽 하나만 남기고 **제 칸 한가운데 · 받침 바닥**을 원점으로 옮긴다.
 *
 * 칸 한가운데는 석상 폭의 한가운데(x)와, 그 한가운데가 든 칸의 `.5`(z)다
 */
export function oneStatue(both: BufferGeometry): BufferGeometry | null {
  const index = both.getIndex()
  const place = both.getAttribute('position')
  both.computeBoundingBox()
  const box = both.boundingBox
  if (index === null || box === null) return null
  const mid = (box.min.x + box.max.x) / 2
  const kept: number[] = []
  let right = -Infinity
  for (let i = 0; i + 2 < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    if (tri.some((v) => place.getX(v) > mid)) continue
    kept.push(...tri)
    for (const v of tri) right = Math.max(right, place.getX(v))
  }
  if (kept.length === 0) return null
  // 안 쓰는 정점도 뺀다 — 남기면 상자가 두 석상을 다 덮어, 카메라 앞을 비켜 주는 판정(`PropFade`)이 옆 칸까지 잡는다
  const used = [...new Set(kept)]
  const at = new Map(used.map((v, i) => [v, i]))
  const made = new BufferGeometry()
  for (const [name, from] of Object.entries(both.attributes)) {
    const size = from.itemSize
    const out = new Float32Array(used.length * size)
    used.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = from.getComponent(v, k) })
    made.setAttribute(name, new BufferAttribute(out, size))
  }
  made.setIndex(kept.map((v) => at.get(v)!))
  const midZ = Math.floor((box.min.z + box.max.z) / 2) + 0.5
  made.translate(-(box.min.x + right) / 2, -box.min.y, -midZ)
  // 소품은 재질 배열을 쓴다 — 무리가 없으면 배열 재질로는 아무것도 안 그려진다
  made.addGroup(0, kept.length, 0)
  made.computeBoundingBox()
  made.computeBoundingSphere()
  return made
}

let loading: Promise<StatueModel | null> | null = null

/** 석상 하나. 못 받으면 null — 원작 그림이 선다. 한 번 받으면 놓지 않는다 */
export function loadStatue(): Promise<StatueModel | null> {
  loading ??= (async () => {
    const provider = assets()
    const url = await provider.objectUrl(SOURCE)
    const gltf = await new GLTFLoader().loadAsync(url).finally(() => { provider.releaseObjectUrl(SOURCE) })
    gltf.scene.updateMatrixWorld(true)
    let found: StatueModel | null = null
    gltf.scene.traverse((o: Object3D) => {
      if (found !== null || !(o instanceof Mesh) || !(o.material instanceof Material)) return
      if (!STATUE.test(o.material.name)) return
      const both = (o.geometry as BufferGeometry).clone().applyMatrix4(o.matrixWorld)
      const geometry = oneStatue(both)
      both.dispose()
      if (geometry === null) return
      found = { geometry, material: o.material.clone() }
      // 나머지 방은 버린다. 석상의 그림은 사본이 나눠 쓰므로 빼 둔다
      ;(o.material as Material & { map: unknown }).map = null
    })
    disposeTree(gltf.scene)
    return found
  })().catch(() => null)
  return loading
}
