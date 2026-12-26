import { describe, expect, it } from 'vitest'
import { SEEN_LEAST, seenShare } from './heroSeen.mjs'

/** 10×10 화면. `paint(x, y)`가 준 회색을 칠한다 */
function shot(paint) {
  const pixels = Buffer.alloc(300)
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) pixels.fill(paint(x, y), (y * 10 + x) * 3, (y * 10 + x) * 3 + 3)
  return { w: 10, h: 10, bpp: 3, pixels }
}
const BODY = (x, y) => x >= 4 && x < 6 && y >= 2 && y < 8
const BOX = [3, 2, 7, 8]

describe('주인공이 화면에 보이는가', () => {
  it('몸이 그려지면 끈 화면과 달라진 만큼이 보이는 몫이다', () => {
    const on = shot((x, y) => (BODY(x, y) ? 200 : 50))
    expect(seenShare(on, shot(() => 50), on, BOX)).toBeCloseTo(0.5)
  })

  it('앞의 것이 덮으면 끄나 켜나 같은 그림이다 — 자리가 맞아도 떨어진다', () => {
    const covered = shot(() => 120)
    expect(seenShare(covered, covered, covered, BOX)).toBeLessThan(SEEN_LEAST)
  })

  it('저절로 바뀌는 화소는 안 센다', () => {
    expect(seenShare(shot(() => 50), shot(() => 90), shot(() => 130), BOX)).toBe(0)
  })

  it('화면 밖으로 나간 몸은 안 보이는 것이다', () => {
    const on = shot((x) => (x === 9 ? 200 : 50))
    expect(seenShare(on, shot(() => 50), on, [9, 0, 29, 10])).toBeCloseTo(0.05)
    expect(seenShare(on, shot(() => 50), on, [20, 0, 30, 10])).toBe(0)
  })
})
