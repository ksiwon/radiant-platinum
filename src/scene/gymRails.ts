// 장막 체육관 천장 레일이 주인공을 가리면 그 레일만 걷는다
//
// 샌드백이 매달린 레일은 높이 4.8칸이고 방 카메라는 그 바로 위(5.5칸 · 주인공 뒤 3칸)를 따라온다. 레일이 지나는 줄에 서면 폭 0.2칸짜리
// 레일이 카메라 코앞을 덮어 주인공이 통째로 안 보였다. 원작 카메라는 훨씬 멀어 그 줄이 가늘게 지나간다.
//
// 레일은 청크 메시 한 벌에 섞여 있어 따로 못 끈다 — 그 삼각형의 색인을 한 점으로 접었다가 되돌린다. 샌드백과 사슬은 다른 메시다 (`BagFade`)
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Box3, Vector3, type BufferGeometry, type Material } from 'three'
import { firstPersonView } from '../engine/actor/camera'
import { VEILSTONE_GYM_MAP } from '../engine/world/veilstoneGym'
import { worldState } from '../state/worldState'
import { crossesBox } from './bodyLine'

/** 레일의 긴 줄에 쓴 그림. 줄마다 여섯 삼각형이고, 이음매와 받침은 그 옆에 다른 그림으로 붙는다 */
const RAIL = 'gym07sen'
/** 이보다 높이 뜬 것만 레일이다 (칸) — 벽과 기둥은 바닥에서 올라온다 */
const OVERHEAD = 4.3
/** 이음매가 제 줄에서 떨어진 몫 (칸) */
const JOINT = 0.6
/** 걷을 때와 되돌릴 때 줄을 넓혀 재는 몫 (칸) — 되돌릴 때를 더 넓게 봐 경계에서 안 깜빡인다 */
const HIDE_PAD = 0.1
const SHOW_PAD = 0.3
/** 몸의 높이와 좌우 자리 (발에서 · 칸) */
const BODY_Y = [0.3, 0.9, 1.5]
const BODY_X = [-0.4, -0.2, 0, 0.2, 0.4]

interface Rails {
  /** 곧은 줄마다 상자 (지오메트리 좌표) */
  lanes: Box3[]
  /** 레일 삼각형 — 색인에서의 자리와 닿은 줄들 */
  tris: { at: number, lanes: number[] }[]
  /** 원래 색인 */
  index: Uint32Array
}

/** 지오메트리에서 레일을 찾는다. 없으면 null */
export function findRails(g: BufferGeometry, materials: readonly Material[]): Rails | null {
  const index = g.index
  if (index === null || !materials.some((m) => m.name === RAIL)) return null
  const pos = g.getAttribute('position')
  const v = new Vector3()
  const boxOf = (at: number): Box3 => {
    const b = new Box3()
    for (let k = 0; k < 3; k++) b.expandByPoint(v.fromBufferAttribute(pos, index.getX(at + k)))
    return b
  }
  const lanes: Box3[] = []
  const loose: { at: number, box: Box3 }[] = []
  for (const group of g.groups) {
    const rail = materials[group.materialIndex ?? 0]?.name === RAIL
    for (let at = group.start; at + 2 < group.start + group.count; at += 3) {
      const box = boxOf(at)
      if (box.min.y < OVERHEAD) continue
      loose.push({ at, box })
      if (!rail) continue
      const mine = lanes.find((l) => l.intersectsBox(box) && sameWay(l, box))
      if (mine) mine.union(box)
      else lanes.push(box.clone())
    }
  }
  if (lanes.length === 0) return null
  const wide = lanes.map((l) => l.clone().expandByScalar(JOINT))
  const tris = loose
    .map(({ at, box }) => ({ at, lanes: wide.flatMap((l, i) => (l.intersectsBox(box) && !crossing(lanes[i]!, box) ? [i] : [])) }))
    .filter((t) => t.lanes.length > 0)
  return { lanes, tris, index: Uint32Array.from(index.array) }
}

const eastWest = (b: Box3): boolean => b.max.x - b.min.x > b.max.z - b.min.z
const sameWay = (a: Box3, b: Box3): boolean => eastWest(a) === eastWest(b)
/** 긴 줄 삼각형이 다른 줄의 이음매로 읽히지 않게 — 한 칸 넘는 것은 제 방향의 줄에만 든다 */
const crossing = (lane: Box3, box: Box3): boolean =>
  Math.max(box.max.x - box.min.x, box.max.z - box.min.z) > 1 && !sameWay(lane, box)

const wide = new Box3()

/** 카메라와 몸 사이를 지나는 줄들. `eye` · `feet`는 지오메트리 좌표, `was`는 지금 걷혀 있는 줄이다 */
export function lanesInWay(rails: Rails, eye: Vector3, feet: Vector3, was: ReadonlySet<number>): Set<number> {
  const out = new Set<number>()
  rails.lanes.forEach((lane, i) => {
    wide.copy(lane).expandByScalar(was.has(i) ? SHOW_PAD : HIDE_PAD)
    if (BODY_Y.some((y) => BODY_X.some((x) =>
      crossesBox(wide, eye, feet.x + x, feet.y + y, feet.z)))) out.add(i)
  })
  return out
}

/** 걷은 줄에 닿은 삼각형을 한 점으로 접고, 나머지는 원래대로 되돌린다 */
export function hideLanes(g: BufferGeometry, rails: Rails, hidden: ReadonlySet<number>): void {
  const index = g.index
  if (index === null) return
  for (const t of rails.tris) {
    const gone = t.lanes.some((l) => hidden.has(l))
    for (let k = 0; k < 3; k++) index.setX(t.at + k, rails.index[t.at + (gone ? 0 : k)]!)
  }
  index.needsUpdate = true
}

const NONE: ReadonlySet<number> = new Set()

/** 장막 체육관의 땅 하나에 건다. 다른 맵에서는 아무것도 안 한다 */
export function RailVeil({ mapId, x, z, geometry, materials }: {
  mapId: number, x: number, z: number, geometry: BufferGeometry, materials: readonly Material[],
}): null {
  const rails = useMemo(
    () => (mapId === VEILSTONE_GYM_MAP ? findRails(geometry, materials) : null), [mapId, geometry, materials])
  const hidden = useRef<ReadonlySet<number>>(NONE)
  const eye = useRef(new Vector3())
  const feet = useRef(new Vector3())
  // 기하는 보관함과 나눠 쓸 수 있다 — 떠날 때 되돌려 놓는다
  useEffect(() => () => {
    if (rails !== null && hidden.current.size > 0) hideLanes(geometry, rails, NONE)
    hidden.current = NONE
  }, [rails, geometry])
  useFrame(({ camera }) => {
    if (rails === null) return
    const p = worldState.player.position
    camera.getWorldPosition(eye.current)
    eye.current.x -= x
    eye.current.z -= z
    const next = firstPersonView() ? NONE : lanesInWay(rails, eye.current, feet.current.set(p.x - x, p.y, p.z - z), hidden.current)
    if (next.size === hidden.current.size && [...next].every((i) => hidden.current.has(i))) return
    hidden.current = next
    hideLanes(geometry, rails, next)
  })
  return null
}
