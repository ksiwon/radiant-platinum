// 땅이 주인공을 가릴 때 필드 카메라를 얼마나 올릴까
//
// 우리 3인칭은 주인공 남쪽 8칸 · 위 4칸에서 26.6도로 본다. 원작은 59도로 내려다본다(`FIELD_CAMERA_PITCH`). 그래서 남쪽에
// 절벽이 서 있으면 원작에서는 보이던 사람이 우리 화면에서는 땅에 묻힌다 — 216번도로 굴 앞이 그랬다. 걸어 닿는 바깥 칸
// 45,312 가운데 565칸에서 머리까지 다 가려졌다 (REPAIR §204).
//
// 가리는 칸에서만, 보일 만큼만 올린다. 빗변은 그대로라 사람 크기는 안 변한다. 다 재 보면 3%의 칸에서만 오른다
//
// ⚠️ **오르기 시작하는 기준과 오른 뒤의 기준이 다르다.** 무릎까지 가리면 오르게 했더니 206번도로의 낮은 계단 넷을 지나는
// 동안 카메라가 두 번 솟았다 — 종아리가 잠깐 가린 것뿐인데 바로 앞의 턱을 넘겨다보려면 17도를 올려야 한다. 가슴 밑까지
// 가려야 오르고, 한번 오르면 무릎부터 보이게 하고, 무릎이 다 보이는 자리에 가서야 돌아온다

/** 그 자리에 그려진 땅의 윗면 높이. 그려진 땅이 없으면 null */
export type LandTop = (x: number, z: number) => number | null

/** 카메라가 설 자리를 옮기는 규칙. 굴에서는 통로 안으로 물린다 (`clampToRoom`) — 가리는지는 정말 서는 자리에서 재야 한다 */
type EyeSeat = (eye: { x: number, z: number }) => void

/** 오른 뒤에 보여야 하는 높이(발에서, 타일). 무릎께부터 보이면 누가 어디 섰는지 읽힌다 */
const SHOW_FROM = 0.5
/** 여기까지 가려야 오르기 시작한다(발에서, 타일). 머리끝이 1.4쯤이다 */
const HIDDEN_TO = 0.9
/**
 * 이보다 낮은 턱(발에서, 타일)은 안 친다. 한 단짜리 턱은 바로 뒤에 붙어 서도 허리까지만 가리는데, 그것을 넘겨다보려면
 * 56도까지 올려야 했다
 */
const LOW_LEDGE = 1.1
/** 시선과 땅 사이에 남기는 틈 */
const SIGHT_GAP = 0.1
/** 카메라가 제 밑의 땅에서 떨어질 높이 — 붙으면 화면 아래가 땅 속이다 */
const CAMERA_GAP = 0.6
/** 몸 반폭. 가운데 한 줄만 보면 어깨가 묻힌다 */
const BODY_HALF = 0.35
/** 땅을 재는 간격(타일) */
const SAMPLE = 0.25
/** 처음 재는 자리. 더 가까우면 제가 딛은 비탈이 가린 것으로 잡힌다 */
const FIRST_SAMPLE = 0.5
/** 각을 올려 보는 간격(도) */
const PITCH_STEP = 2.5
/** 제 자리의 땅이 이보다 높으면 다리나 굴 밑이다 — 위에서 보면 더 가려지므로 안 올린다 */
const OVERHEAD = 1

const DEG = Math.PI / 180

const eye = { x: 0, z: 0 }

/** 내림각 `deg`에서 주인공의 발 위 `from`과 카메라 사이가 트였는가 */
function clearAt(
  at: { x: number, y: number, z: number }, deg: number, slant: number, top: LandTop, from: number, seat?: EyeSeat,
): boolean {
  const up = slant * Math.sin(deg * DEG)
  eye.x = at.x
  eye.z = at.z + slant * Math.cos(deg * DEG)
  seat?.(eye)
  const back = Math.hypot(eye.x - at.x, eye.z - at.z)
  if (back < FIRST_SAMPLE) return true
  const ax = (eye.x - at.x) / back
  const az = (eye.z - at.z) / back
  const under = top(eye.x, eye.z)
  if (under !== null && under > at.y + up - CAMERA_GAP) return false
  for (let d = FIRST_SAMPLE; d <= back; d += SAMPLE) {
    const sight = at.y + from + ((up - from) * d) / back - SIGHT_GAP
    for (let side = -BODY_HALF; side <= BODY_HALF; side += BODY_HALF) {
      const land = top(at.x + ax * d + az * side, at.z + az * d - ax * side)
      if (land !== null && land > sight && land > at.y + LOW_LEDGE) return false
    }
  }
  return true
}

/**
 * 주인공이 땅에 안 가리는 가장 낮은 내림각(도). `base`에서 보이면 `base`다.
 *
 * `cap`까지 올려도 가리면 `cap`이다 — 그 맵의 원작 각이라 원작이 보여 주던 만큼은 보인다. `up`은 이미 올라 있는가다
 */
export function liftPitch(
  at: { x: number, y: number, z: number }, base: number, cap: number, slant: number, top: LandTop, up = false,
  seat?: EyeSeat,
): number {
  const own = top(at.x, at.z)
  if (own !== null && own > at.y + OVERHEAD) return base
  if (!up && clearAt(at, base, slant, top, HIDDEN_TO, seat)) return base
  for (let deg = base; deg < cap; deg += PITCH_STEP) if (clearAt(at, deg, slant, top, SHOW_FROM, seat)) return deg
  return Math.max(base, cap)
}

/**
 * 올라갈 때와 돌아올 때의 용수철(초당 라디안, 임계 감쇠). 가려진 사람은 반 초 안에 보여 주고, 돌아올 때는 천천히 내린다.
 * 처음과 끝의 빠르기가 0이라 움직이기 시작하는 프레임이 튀지 않는다
 */
const RISE = 9
const FALL = 4
/** 덜 올려도 되는 자리가 이만큼(초) 이어져야 내린다. 턱이 띄엄띄엄 선 길에서 오르내림을 되풀이하지 않는다 */
const HOLD = 0.4
/** 다시 재기 전에 움직여도 되는 거리(타일) · 지나도 되는 시간(초). 지역이 늦게 서므로 서 있어도 다시 잰다 */
const MOVE = 0.1
const AGE = 0.25

export interface LiftState {
  /** 지금 내림각(도). 아직 안 쟀으면 null */
  pitch: number | null
  /** 초당 도 */
  speed: number
  goal: number
  /** 더 낮아도 된다고 나온 지 얼마나 됐나(초)와 그동안 필요했던 가장 높은 각 */
  easy: number
  need: number
  x: number
  y: number
  z: number
  age: number
}

export const freshLift = (): LiftState =>
  ({ pitch: null, speed: 0, goal: 0, easy: 0, need: 0, x: 0, y: 0, z: 0, age: 0 })

/** 한 프레임. 지금 쓸 내림각을 낸다. `snap`이면 미끄러지지 않고 앉는다(맵이 갈린 프레임) */
export function stepLift(
  s: LiftState, at: { x: number, y: number, z: number }, delta: number, snap: boolean,
  base: number, cap: number, slant: number, top: LandTop, seat?: EyeSeat,
): number {
  const fresh = s.pitch === null || snap
  s.age += delta
  const moved = Math.abs(at.x - s.x) > MOVE || Math.abs(at.y - s.y) > MOVE || Math.abs(at.z - s.z) > MOVE
  if (fresh || moved || s.age >= AGE) {
    const need = liftPitch(at, base, cap, slant, top, !fresh && s.goal > base, seat)
    if (fresh || need >= s.goal) {
      s.goal = need
      s.easy = 0
      s.need = base
    } else {
      s.easy += s.age
      s.need = Math.max(s.need, need)
      if (s.easy >= HOLD) {
        s.goal = s.need
        s.easy = 0
        s.need = base
      }
    }
    s.x = at.x
    s.y = at.y
    s.z = at.z
    s.age = 0
  }
  if (fresh || s.pitch === null) {
    s.pitch = s.goal
    s.speed = 0
    return s.pitch
  }
  // 임계 감쇠 용수철의 정확한 해 — 프레임이 길어도 넘치지 않는다
  const w = s.goal > s.pitch ? RISE : FALL
  const off = s.pitch - s.goal
  const push = (s.speed + w * off) * delta
  const fade = Math.exp(-w * delta)
  s.pitch = s.goal + (off + push) * fade
  s.speed = (s.speed - w * push) * fade
  // 끝에서 0에 끝없이 다가가지 않고 제 각에 앉는다
  if (Math.abs(s.pitch - s.goal) < 0.05 && Math.abs(s.speed) < 0.5) {
    s.pitch = s.goal
    s.speed = 0
  }
  return s.pitch
}
