// 땅이 주인공을 가릴 때만 카메라가 오르는가 (REPAIR §204)
import { describe, expect, it } from 'vitest'
import { freshLift, liftPitch, stepLift, type LandTop } from './cameraLift'

const BASE = (Math.atan2(4, 8) * 180) / Math.PI
const CAP = 59.05
const SLANT = Math.hypot(8, 4)
const at = { x: 375.5, y: 7, z: 405.5 }
const flat: LandTop = () => 7
/** 216번도로 굴 앞. 발밑 7에서 남쪽으로 네 칸을 비탈져 올라 11이 이어진다 (area009에서 잰 단면) */
const route216: LandTop = (_x, z) => Math.min(11, Math.max(7, 7 + (z - 406)))

/** 그 각에서 발에서 `h` 위가 보이는가 */
const sees = (deg: number, h: number, top: LandTop): boolean => {
  const up = SLANT * Math.sin((deg * Math.PI) / 180), back = SLANT * Math.cos((deg * Math.PI) / 180)
  for (let d = 0.5; d <= back; d += 0.05) if (top(at.x, at.z + d)! > at.y + h + ((up - h) * d) / back) return false
  return true
}

describe('땅에 가린 만큼만 오른다', () => {
  it('평지와 낮은 턱에서는 그대로다', () => {
    expect(liftPitch(at, BASE, CAP, SLANT, flat)).toBe(BASE)
    expect(liftPitch(at, BASE, CAP, SLANT, (_x, z) => (z > 409 ? 8 : 7))).toBe(BASE)
  })

  it('굴에서는 카메라가 물려 선 자리에서 잰다 — 가리는 턱보다 앞에 서면 안 오른다', () => {
    // 세 칸 남쪽부터 솟은 땅. 여덟 칸 뒤에서 보면 가리지만, 통로가 좁아 두 칸 뒤로 물린 카메라는 그 앞에 선다
    const ledge: LandTop = (_x, z) => (z > at.z + 3 ? 13 : 7)
    expect(liftPitch(at, BASE, CAP, SLANT, ledge)).toBeGreaterThan(BASE)
    const near = (eye: { z: number }): void => { eye.z = Math.min(eye.z, at.z + 2) }
    expect(liftPitch(at, BASE, CAP, SLANT, ledge, false, near)).toBe(BASE)
    // 옆으로 물리면 그 비스듬한 시선을 따라 잰다
    const right: LandTop = (x) => (x > at.x + 1 ? 13 : 7)
    const aside = (eye: { x: number }): void => { eye.x = at.x + 4 }
    expect(liftPitch(at, BASE, CAP, SLANT, right)).toBe(BASE)
    expect(liftPitch(at, BASE, CAP, SLANT, right, false, aside)).toBeGreaterThan(BASE)
  })

  it('⚠️ 216번도로 굴 앞 — 지금 각에서는 머리도 안 보이고, 오른 각에서는 무릎부터 보인다', () => {
    expect(sees(BASE, 1.35, route216)).toBe(false)
    const deg = liftPitch(at, BASE, CAP, SLANT, route216)
    expect(sees(deg, 0.5, route216)).toBe(true)
    // 필요한 만큼만 오른다 — 원작 각까지 다 올리지 않는다
    expect(deg).toBeGreaterThan(35)
    expect(deg).toBeLessThan(50)
  })

  it('바로 앞이 높은 벽이면 원작 각에서 멈춘다', () => {
    expect(liftPitch(at, BASE, CAP, SLANT, (_x, z) => (z > 406 ? 15 : 7))).toBe(CAP)
  })

  it('다리 밑이나 그려진 땅이 없는 곳에서는 안 오른다', () => {
    expect(liftPitch(at, BASE, CAP, SLANT, () => 11)).toBe(BASE)
    expect(liftPitch(at, BASE, CAP, SLANT, () => null)).toBe(BASE)
  })
})

describe('낮은 계단', () => {
  /** 206번도로 남쪽 어귀. 0.5씩 네 칸 오르고 평지가 이어진다 */
  const steps: LandTop = (_x, z) => 7 + Math.min(2, Math.max(0, Math.floor(z - 405)) * 0.5)

  it('⚠️ 종아리만 가리면 안 오른다 — 계단을 지날 때마다 카메라가 솟으면 멀미가 난다', () => {
    for (let z = 400; z < 412; z += 0.1) {
      const p = { x: 375.5, y: steps(0, z)!, z }
      expect(liftPitch(p, BASE, CAP, SLANT, steps), `z ${z.toFixed(1)}`).toBe(BASE)
    }
  })

  it('한 단짜리 턱 바로 뒤에 붙어 서도 안 오른다', () => {
    for (let gap = 0.1; gap < 4; gap += 0.1) {
      expect(liftPitch(at, BASE, CAP, SLANT, (_x, z) => (z > at.z + gap ? 8.05 : 7)), gap.toFixed(1)).toBe(BASE)
    }
  })

  it('한번 오른 뒤에는 무릎이 다 보여야 돌아온다', () => {
    const low: LandTop = (_x, z) => (z > 407 ? 8.3 : 7)
    expect(liftPitch(at, BASE, CAP, SLANT, low)).toBe(BASE)
    expect(liftPitch(at, BASE, CAP, SLANT, low, true)).toBeGreaterThan(BASE)
  })
})

describe('오르내림', () => {
  const run = (s: ReturnType<typeof freshLift>, top: LandTop, frames: number): number => {
    let deg = 0
    for (let i = 0; i < frames; i++) deg = stepLift(s, at, 1 / 60, false, BASE, CAP, SLANT, top)
    return deg
  }

  it('가리면 오르고, 벗어나면 제 각으로 돌아온다 — 한 프레임에 뛰지 않는다', () => {
    const s = freshLift()
    expect(run(s, flat, 1)).toBe(BASE)
    const want = liftPitch(at, BASE, CAP, SLANT, route216)
    let last = BASE
    let worst = 0
    for (let i = 0; i < 180; i++) {
      const deg = stepLift(s, at, 1 / 60, false, BASE, CAP, SLANT, route216)
      worst = Math.max(worst, Math.abs(deg - last))
      last = deg
    }
    expect(last).toBeCloseTo(want, 1)
    for (let i = 0; i < 300; i++) {
      const deg = stepLift(s, at, 1 / 60, false, BASE, CAP, SLANT, flat)
      worst = Math.max(worst, Math.abs(deg - last))
      last = deg
    }
    expect(last).toBe(BASE)
    expect(worst).toBeLessThan(1.5)
  })

  it('가렸다 트였다 하는 길에서 오르내림을 되풀이하지 않는다', () => {
    const s = freshLift()
    let last = BASE
    let turns = 0
    let way = 0
    // 0.2초마다 가림이 켜졌다 꺼진다
    for (let i = 0; i < 360; i++) {
      const deg = stepLift(s, at, 1 / 60, false, BASE, CAP, SLANT, Math.floor(i / 12) % 2 === 0 ? route216 : flat)
      const now = Math.abs(deg - last) > 0.01 ? Math.sign(deg - last) : 0
      if (now !== 0 && way !== 0 && now !== way) turns++
      if (now !== 0) way = now
      last = deg
    }
    expect(turns).toBeLessThanOrEqual(1)
  })

  it('맵이 갈린 프레임에는 곧바로 앉는다 — 굴에서 나오자마자 보인다', () => {
    const s = freshLift()
    run(s, flat, 5)
    expect(stepLift(s, at, 1 / 60, true, BASE, CAP, SLANT, route216))
      .toBe(liftPitch(at, BASE, CAP, SLANT, route216))
  })
})
