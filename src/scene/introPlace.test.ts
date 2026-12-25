// 볼 가운데 버튼이 화면 어디에 찍히는가.
//
// ⚠️ **눈으로 맞추면 안 된다.** 누르는 자리는 DOM 단추고 버튼은 3D라, 어긋나도
// 화면에는 「대충 볼 근처」로 보인다. 실제로 단추가 대사창 위 빈 곳의
// 한가운데(화면 위쪽)에 있었고 버튼은 화면 한가운데였다 — 둘 다 「가운데」라
// 코드만 읽어서는 안 보인다.
import { describe, expect, it } from 'vitest'
import { HIT_MARGIN, INTRO_BALL, INTRO_CAMERA, introBallButton, project } from './introPlace'

const VIEW = { width: 960, height: 640 }

describe('오프닝 — 볼 버튼의 화면 자리', () => {
  it('겨누는 자리는 정확히 화면 한가운데다', () => {
    const at = project(INTRO_CAMERA.target, 0, VIEW)
    expect(at.x).toBeCloseTo(VIEW.width / 2, 6)
    expect(at.y).toBeCloseTo(VIEW.height / 2, 6)
  })

  /** 대사창이 화면 아래에서 차지하는 높이 — 720p에서 창 위 끝이 480이다 */
  const DIALOGUE = 240

  it('사람이 화면을 크게 채우고, 발끝이 대사창에 안 가린다', () => {
    const view = { width: 1280, height: 720 }
    const head = project([0, 1.73, 0], 0, view)
    const feet = project([0, 0, 0], 0, view)
    const ring = project([0, 0, 0.49], 0, view)
    expect(head.y).toBeGreaterThan(24)
    expect(feet.y - head.y).toBeGreaterThan(370)
    expect(ring.y).toBeLessThan(view.height - DIALOGUE)
  })

  it('카메라가 사람을 10도 넘게 내려다보지 않는다', () => {
    const { eye, target } = INTRO_CAMERA
    const down = Math.atan2(eye[1] - target[1], eye[2] - target[2]) * 180 / Math.PI
    expect(down).toBeGreaterThan(0)
    expect(down).toBeLessThan(10)
  })

  it('볼이 통째로 대사창 위에 있고 버튼이 그 한가운데 줄에 있다', () => {
    const at = introBallButton(VIEW)
    expect(at.x).toBeCloseTo(480, 6)
    const ball = project(INTRO_BALL.at, INTRO_BALL.scale, VIEW)
    expect(ball.y + ball.radius).toBeLessThan(VIEW.height - DIALOGUE)
    expect(ball.y - ball.radius).toBeGreaterThan(0)
    expect(Math.abs(at.y - ball.y)).toBeLessThan(ball.radius * 0.3)
  })

  it('버튼 크기가 화면에서 70픽셀쯤이다', () => {
    // 그대로 누르기엔 좁아서 `HIT_MARGIN`만큼 넓히지만 자리는 안 옮긴다
    const at = introBallButton(VIEW)
    expect(at.radius * 2).toBeGreaterThan(60)
    expect(at.radius * 2 * HIT_MARGIN).toBeGreaterThan(70)
    expect(at.radius * 2 * HIT_MARGIN).toBeLessThan(120)
  })

  it('화면이 넓어져도 세로 자리는 안 변한다 — 화각이 세로다', () => {
    const wide = introBallButton({ width: 1920, height: 640 })
    const narrow = introBallButton({ width: 640, height: 640 })
    expect(wide.y).toBeCloseTo(narrow.y, 6)
    expect(wide.radius).toBeCloseTo(narrow.radius, 6)
    // 가로 한가운데라 폭이 달라져도 화면 한가운데다
    expect(wide.x).toBeCloseTo(960, 6)
    expect(narrow.x).toBeCloseTo(320, 6)
  })

  it('위에 있는 것은 화면 위쪽에 찍힌다', () => {
    const high = project([0, INTRO_BALL.at[1] + 1, 0], 0, VIEW)
    const low = project([0, INTRO_BALL.at[1], 0], 0, VIEW)
    expect(high.y).toBeLessThan(low.y)
  })

  it('카메라 뒤는 화면 한가운데로 떨어뜨린다 — 0으로 안 나눈다', () => {
    const behind = project([0, 2.6, 100], 1, VIEW)
    expect(behind.radius).toBe(0)
    expect(Number.isFinite(behind.x)).toBe(true)
  })
})
