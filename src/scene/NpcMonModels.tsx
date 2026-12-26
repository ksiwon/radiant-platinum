// 오버월드에 서 있는 **포켓몬**을 실제 모델로 세운다 (DATA.md §2.16)
//
// 사람은 `NpcModels`가 BDSP 등신 모델로 세우고, 그 짝이 없는 사람은
// `NpcSprites`가 원작 그림 그대로 판때기로 세운다. 포켓몬만 여기서 맡는다 —
// 배틀에 쓰는 그 모델이 이미 있어서 **새로 지어내지 않고** 세울 수 있는
// 유일한 갈래이기 때문이다.
//
// ⚠️ **없는 것을 그럴듯하게 채우지 않는다.** 한때 이 자리에 사람은 캡슐,
// 바위·나무·기계는 도형으로 세우는 층이 있었다. 색이 `hash(그림이름)`에서
// 나와서 원작 팔레트와 아무 상관이 없었고, 화면에는 얼굴 없는 마네킹이
// 늘어섰다 — 원작 그림을 그대로 쓰는 판때기보다 **못한** 것으로 바꾼 셈이다.
// 정식 모델이 없으면 판때기로 남긴다.
//
// ⚠️ **모델이 실제로 도착한 뒤에만 그 배치를 가져간다.** 받는 동안 미리
// 가져가면 판때기도 안 서고 모델도 아직 없어서 그 자리가 **빈다**
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Box3, Color, Group, Mesh, SRGBColorSpace, type Material } from 'three'
import type { WebGPURenderer } from 'three/webgpu'
import type { MapGrid } from '../engine/map/grid'
import { npcActors, type NpcActor } from '../engine/actor/npcs'
import { npcSprite } from '../engine/actor/sprites'
import { overworldMonOfGfx } from '../engine/actor/overworldMon'
import { DIR_STEP } from '../engine/script/movement'
import { worldState } from '../state/worldState'
import { world } from '../engine/map/world'
import { groundYAt } from './distortion'
import { addWhenWarm } from './warmPipelines'
import { TURN_RATE } from './NpcModels'
import { makeMonWalk, type MonWalk } from './monWalk'
import { loadMonModel, makeBody, play, type MonBody } from './battle/monModel'

/**
 * 동시에 세우는 수 — 사람 모델과 같다(24). 한 맵에 오버월드 포켓몬이 가장 많은 곳이 물 빠진 입지호수(`D28R0101`)의 잉어킹
 * 스물셋이다. 12로 두었을 때 그중 열하나가 판때기로 섰다 — 넘친 마리는 판때기(`NpcSprites`)로 선다
 */
const MAX = 24
/**
 * 그리는 거리(타일) — 판때기(48)와 같다. 24였을 때 24~48칸 사이의 마리가 판때기로 서 있다가 24칸 안에 들면 입체로 바뀌었다
 * (먼 포켓몬이 「판으로 튄다」 · docs/orders/BATTLE_FX_20261004.md §8)
 */
const RANGE = 48
/**
 * 오버월드에 세울 때의 키 상한(m). 이보다 크면 줄여서 길을 안 막는다.
 *
 * ⚠️ **모델의 날 키(`entry.height`)로 잰다.** `posedHeight`는 배틀 배율(`BattleScale`)을 곱한 값인데
 * glb 정점에는 그 배율이 안 구워져 있다 — 그 값으로 나누면 배율만큼 덜 줄어서, 오리진폼이 2.6m가 아니라
 * 5.2m로 서서 바로 앞 칸의 주인공을 몸 안에 삼켰다 (날 키 6.40m · 배율 0.5, glb 접근자 실측)
 */
const TALL_CAP = 2.6
/**
 * 마리별 키 상한(m). 원작 그림이 다른 마리보다 훨씬 큰 것만.
 *
 * 기라티나 오리진폼은 원작 그림이 128×64텍셀 = **8×4칸**이다(`npcSprites.json`, `TEXELS_PER_TILE`).
 * 3.5m는 그 압도감을 남기려고 사용자가 고른 우리 값이다(2026-10-05)
 */
const TALL_CAP_OF: Readonly<Record<string, number>> = { '487/1': 3.5 }
/** 몸 앞끝이 칸 가운데서 이만큼(m)을 넘으면 그만큼 뒤로 물린다 — 앞 칸은 말을 거는 자리다 */
const FRONT_REACH = 0.5

interface Slot {
  outer: Group
  body: MonBody | null
  /** 걸음 (`scene/monWalk`) */
  walk?: MonWalk
  disposed: boolean
  /** 어느 마리인가 (`번호/모습`). 자리를 뜨면 이 이름의 통으로 돌아간다 */
  kind: string
  /** 지금 걸린 몸빛 단계 (`Movable.darkness`) */
  dark?: number
  /**
   * 새 주인을 막 맞았다. 이 프레임은 감지 않고 바로 그 방향으로 세운다 —
   * 안 그러면 지난 주인의 각에서 한 바퀴 감아 돌아오는 것이 보인다
   */
  fresh: boolean
}

type Tinted = Material & { color?: Color }

/**
 * 몸빛을 검정 쪽으로 섞는다 — 원작은 팔레트 16색을 `base + ((0 − base) · level >> 4)`로 바꾼다
 * (`CalculateTintedColor(…, COLOR_BLACK, …)`). 그 식은 sRGB 5비트에서 `base · (1 − level/16)`이라
 * 재질 색에 그 배율을 sRGB로 건다.
 *
 * ⚠️ **처음 물들일 때 재질을 떼어 낸다.** 모델은 받은 것을 나눠 쓰므로(`loadMonModel`) 그대로 칠하면
 * 배틀의 같은 종도 같이 검어진다
 */
function applyDarkness(slot: Slot, level: number): void {
  if ((slot.dark ?? 0) === level || slot.body === null) return
  slot.dark = level
  const k = 1 - Math.min(16, Math.max(0, level)) / 16
  slot.body.root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const own = o.userData.darkOwn === true
    if (!own && level === 0) return
    if (!own) {
      o.material = Array.isArray(o.material) ? o.material.map((m: Material) => m.clone()) : (o.material as Material).clone()
      o.userData.darkOwn = true
    }
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Tinted[]) {
      if (m.color === undefined) continue
      const base = (m.userData.baseColor as Color | undefined) ?? m.color.clone()
      m.userData.baseColor = base
      m.color.setRGB(k, k, k, SRGBColorSpace).multiply(base)
    }
  })
}

interface Props {
  grid: MapGrid
  layer: number
  /** 사람 모델이 이미 가져간 배치. 겹쳐 세우지 않는다 */
  taken?: ReadonlySet<NpcActor>
  /** 모델이 **실제로 선** 배치. 판때기가 이 사람들을 건너뛴다 */
  onStanding: (standing: ReadonlySet<NpcActor>) => void
}

export function NpcMonModels({ grid, layer, taken, onStanding }: Props) {
  const groupRef = useRef<Group>(null)
  const slots = useMemo(() => new Map<NpcActor, Slot>(), [])
  /**
   * 자리를 뜬 마리가 두고 간 칸. 같은 마리의 다음 배치가 그대로 쓴다.
   *
   * ⚠️ **버리고 새로 만들면 셰이더가 하나씩 쌓인다.** 포켓몬도 스킨 메시라
   * 복제 하나에 정점 프로그램 하나다 (`warmPipelines` · `NpcModels`)
   */
  const spare = useMemo(() => new Map<string, Slot[]>(), [])
  // 미리 굽는 데 쓴다 — 빛과 환경은 진짜 씬에서, 절두체는 진짜 카메라에서 온다
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const root = useThree((s) => s.scene)
  const cam = useThree((s) => s.camera)
  /** 지난번에 알린 집합. 안 바뀌었으면 다시 안 알린다 — 매 프레임 새 Set이면 무한 렌더다 */
  const told = useRef<ReadonlySet<NpcActor>>(new Set())

  useEffect(() => () => {
    const group = groupRef.current
    for (const slot of [...slots.values(), ...[...spare.values()].flat()]) {
      slot.disposed = true
      group?.remove(slot.outer)
    }
    slots.clear()
    spare.clear()
  }, [slots, spare])

  useFrame((_, delta) => {
    const group = groupRef.current
    if (group === null) return
    const player = worldState.player.position
    const seen = new Set<NpcActor>()
    const up = new Set<NpcActor>()
    let count = 0

    for (const actor of npcActors.list) {
      if (count >= MAX) break
      if (!actor.visible || taken?.has(actor) === true) continue
      if (Math.abs(actor.x - player.x) > RANGE || Math.abs(actor.z - player.z) > RANGE) continue
      // 그림 표에 줄이 없는 번호도 있다(따라다니는 마리 열 종) — 번호로 직접 찾는다
      const ref = overworldMonOfGfx(actor.gfx, npcSprite(actor.gfx)?.name ?? null)
      if (ref === null) continue

      const kind = `${String(ref[0])}/${String(ref[1])}`
      let slot = slots.get(actor)
      if (slot === undefined) {
        // 두고 간 칸이 있으면 그것을 쓴다 — 이미 구워져 있어 공짜다
        slot = spare.get(kind)?.pop()
      }
      if (slot === undefined) {
        slot = { outer: new Group(), body: null, disposed: false, kind, fresh: true }
        slots.set(actor, slot)
        group.add(slot.outer)
        const mine = slot
        void loadMonModel(ref[0], ref[1]).then((loaded) => {
          if (mine.disposed || loaded === null) return
          const body = makeBody(loaded)
          const cap = TALL_CAP_OF[kind] ?? TALL_CAP
          if (loaded.entry.height > cap) body.root.scale.setScalar(cap / loaded.entry.height)
          // 모델은 +z를 본다. 줄인 뒤의 앞끝이 앞 칸으로 넘어가면 몸을 뒤로 민다
          body.root.updateMatrixWorld(true)
          const box = new Box3().setFromObject(body.root)
          const front = box.max.z
          if (front > FRONT_REACH) body.root.position.z -= front - FRONT_REACH
          mine.body = body
          play(body, 'wait')
          mine.walk = makeMonWalk(body, box.max.z - box.min.z, box.max.y - box.min.y)
          // ⚠️ **붙이기 전에 굽는다.** 포켓몬도 스킨 메시라 한 마리에 정점
          // 프로그램 하나고, 붙는 프레임에서 링크 확인이 100ms 넘게 막는다
          // (`warmPipelines`). 씬 밖에서 구우면 병렬 갈래로 가서 0ms다
          addWhenWarm(gl, root, cam, mine.outer, body.root, () => !mine.disposed)
        }).catch(() => { /* 못 받으면 판때기가 계속 그 자리를 맡는다 */ })
      } else if (slots.get(actor) !== slot) {
        // 통에서 꺼낸 칸이다. 새 주인 자리에서 시작한다
        slots.set(actor, slot)
        slot.fresh = true
      }
      count++
      seen.add(actor)

      const y = groundYAt(grid, world.mapId, actor.x + 0.5, actor.z + 0.5, layer, actor.y, actor)
      // 연출이 걸려 있으면 그림만 그만큼 어긋난다 (`MapObject_SetSpritePosOffset`)
      slot.outer.position.set(
        actor.x + 0.5 + (actor.offsetX ?? 0),
        y + (actor.offsetY ?? 0),
        actor.z + 0.5 + (actor.offsetZ ?? 0),
      )
      // 방향 그림이 없는 마리(한 장짜리 앞모습)는 원작에서 늘 카메라 쪽, 곧 남쪽을 본다.
      // 배치표 방향(대개 북0)을 따르면 기라티나처럼 주인공에게 등을 보인다
      // 그림 표에 줄이 없는 따라다니는 마리는 걷는 쪽을 본다 (방향 그림이 있는 쪽)
      const step = DIR_STEP[(npcSprite(actor.gfx)?.directional ?? true) ? actor.dir & 3 : 1]!
      const want = Math.atan2(step.x, step.z)
      // ⚠️ **몸을 즉시 돌려세우지 않는다.** 방향 번호는 네 값뿐이라 그대로 넣으면
      // 90°가 한 프레임에 튄다. 사람 모델과 같은 빠르기로 최단 호를 감는다 (`NpcModels`)
      if (slot.fresh) { slot.outer.rotation.y = want; slot.fresh = false } else {
        let d = want - slot.outer.rotation.y
        d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2
        const max = TURN_RATE * delta
        slot.outer.rotation.y += Math.abs(d) <= max ? d : Math.sign(d) * max
      }
      slot.outer.visible = true
      if (slot.body !== null) {
        // 빠르기는 고정 스텝에서 잰 것이다 (`NpcActor.speed`)
        slot.walk?.update(delta, actor.speed)
        slot.body.mixer.update(delta)
        applyDarkness(slot, actor.darkness ?? 0)
        // ⚠️ **다 구워지길 기다렸다가 가져가면 안 된다.** 이 집합이 모델 붙는
        // 박자에 맞춰 흔들리면 부모 상태가 프레임마다 밀린다 (`NpcModels`의
        // 같은 자리에 실측을 적어 뒀다)
        up.add(actor)
      }
    }

    for (const [actor, slot] of slots) {
      if (seen.has(actor)) continue
      slot.outer.visible = false
      // 통에 넣어 둔다. 씬에는 그대로 두고 안 그리기만 한다
      slots.delete(actor)
      const pool = spare.get(slot.kind) ?? []
      pool.push(slot)
      spare.set(slot.kind, pool)
    }

    // 바뀐 프레임에만 알린다
    if (up.size !== told.current.size || [...up].some((a) => !told.current.has(a))) {
      told.current = up
      onStanding(up)
    }
  })

  return <group ref={groupRef} />
}
