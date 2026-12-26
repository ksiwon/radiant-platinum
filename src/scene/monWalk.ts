// 필드 포켓몬의 걸음 (PARITY 8.18)
//
// BDSP는 종마다 걷는 동작(`fi20_walk01`)을 하나씩 갖고 있고, 필드에 서는 몸에만 그것을 굽는다(`OVERWORLD_MON_KEYS`). 여기서 하는 일은 셋이다.
//
//   ① **제자리걸음으로 바꾼다.** 피카츄처럼 뿌리(`Origin`)가 앞으로 나가는 종이 있다 — 자리는 우리가 옮기므로 두 번 나간다
//   ② **발을 바닥에 맞춘다.** 한 바퀴에 나가는 거리를 몸길이로 어림해 빠르기를 늘이고 줄인다
//   ③ 서기와 걷기를 섞는다
//
// ⚠️ **옛 설치본에는 걷는 동작이 없다**(`GROUP_ACCEPTS.monModels`의 7). 그때는 서기 자세 그대로 가볍게 튀며 간다 — 미끄러지는 것보다 낫고,
// 다시 설치하라고 하지 않아도 된다
import {
  AnimationClip, LoopRepeat, MathUtils, type AnimationAction, type AnimationMixer, type KeyframeTrack, type Object3D,
} from 'three'

/** 한 바퀴에 나가는 거리 ÷ 몸길이. 네발은 한 바퀴에 몸 하나 남짓을 간다 */
const STRIDE_PER_BODY = 1.2
const STRIDE_MIN = 0.45
const STRIDE_MAX = 2.6
/** 걸음의 빠르기 한계. 넘으면 다리가 떨리는 것처럼 보인다 */
const RATE_MIN = 0.6
const RATE_MAX = 2.4
/** 서기 ↔ 걷기를 섞는 빠르기 (1초에) */
const BLEND_RATE = 7
/** 이보다 느리면 선 것이다 (타일/초) */
const STILL = 0.05
/** 걷는 동작이 없는 몸이 튀는 높이(키에 대한 비)와 한 번 튀는 데 가는 거리(타일) */
const HOP_HEIGHT = 0.07
const HOP_TILES = 0.5

const FRAME = 1 / 30

/** 걷는 클립. 없으면 `null` */
export const walkClipOf = (clips: readonly AnimationClip[]): AnimationClip | null =>
  clips.find((c) => c.name.includes('_fi20_')) ?? null

const inPlace = new WeakMap<AnimationClip, AnimationClip>()

/**
 * 제자리걸음 한 바퀴.
 *
 * 뿌리의 앞뒤 · 좌우 이동을 첫 자리에 묶고, 끝에 첫 자세를 한 칸 덧붙인다 — 구운 클립은 **마지막 칸이 첫 칸의 바로 앞**이라
 * 그대로 돌리면 이음새에서 몸통이 10도 넘게 튄다 (모부기 엉덩이 15.1도 · 피카츄 발끝 11.0도)
 */
export function loopInPlace(source: AnimationClip): AnimationClip {
  const had = inPlace.get(source)
  if (had) return had
  const tracks = source.tracks.map((from) => {
    const track = from.clone() as KeyframeTrack
    const size = track.getValueSize()
    const n = track.times.length
    if (/^Origin\.position$/.test(track.name)) {
      for (let i = 1; i < n; i++) {
        track.values[i * size] = track.values[0]!
        track.values[i * size + 2] = track.values[2]!
      }
    }
    if (n < 2) return track
    const times = new Float32Array(n + 1)
    times.set(track.times)
    times[n] = source.duration + FRAME
    const values = new Float32Array((n + 1) * size)
    values.set(track.values)
    values.set(track.values.subarray(0, size), n * size)
    track.times = times
    track.values = values
    return track
  })
  const clip = new AnimationClip(source.name, source.duration + FRAME, tracks)
  inPlace.set(source, clip)
  return clip
}

/** 이 빠르기(타일/초)로 갈 때 클립을 몇 배로 돌리는가 */
export function walkRate(speed: number, seconds: number, bodyLength: number): number {
  const stride = MathUtils.clamp(bodyLength * STRIDE_PER_BODY, STRIDE_MIN, STRIDE_MAX)
  return MathUtils.clamp(speed * seconds / stride, RATE_MIN, RATE_MAX)
}

export interface MonWalk {
  update: (dt: number, speed: number) => void
}

/**
 * 서 있는 몸에 걸음을 단다. `wait`는 이미 도는 서기 동작이다.
 *
 * @param length 세운 크기로 잰 몸 앞뒤 길이(m) · `tall` 세운 키(m)
 */
export function makeMonWalk(
  body: { root: Object3D, mixer: AnimationMixer, clips: readonly AnimationClip[], action: AnimationAction | null },
  length: number, tall: number,
): MonWalk {
  const wait = body.action
  const clip = walkClipOf(body.clips)
  const base = body.root.position.y
  let going = 0
  let travelled = 0
  let walk: AnimationAction | null = null
  if (clip) {
    walk = body.mixer.clipAction(loopInPlace(clip))
    walk.setLoop(LoopRepeat, Infinity)
    walk.enabled = true
    walk.setEffectiveWeight(0)
    walk.play()
  }
  return {
    update(dt, speed) {
      const moving = speed > STILL
      going = MathUtils.clamp(going + (moving ? 1 : -1) * BLEND_RATE * dt, 0, 1)
      if (walk && clip) {
        walk.setEffectiveWeight(going)
        wait?.setEffectiveWeight(1 - going)
        // 멈추는 동안은 마지막 빠르기로 섞여 나간다. 다 멈췄으면 다음 걸음이 첫 발부터 나가게 되감는다
        if (moving) walk.setEffectiveTimeScale(walkRate(speed, clip.duration + FRAME, length))
        else if (going === 0) walk.time = 0
        return
      }
      travelled = moving ? travelled + speed * dt : going === 0 ? 0 : travelled
      body.root.position.y = base + Math.abs(Math.sin(travelled / HOP_TILES * Math.PI)) * HOP_HEIGHT * tall * going
    },
  }
}
