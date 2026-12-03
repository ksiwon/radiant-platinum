// 키보드가 없어 보이는 기기를 가른다 — 데스크톱·헤드리스 길(any-pointer: fine)은 그대로 false여야 한다
import { describe, expect, it } from 'vitest'
import { keyboardLikelyMissing, type InputProbeWindow } from './inputProbe'

/** 참인 질의만 적는다 — 나머지는 거짓 */
function fake(truthy: string[], maxTouchPoints?: number): InputProbeWindow {
  return {
    matchMedia: (q) => ({ matches: truthy.includes(q) }),
    ...(maxTouchPoints === undefined ? {} : { navigator: { maxTouchPoints } }),
  }
}

describe('keyboardLikelyMissing', () => {
  it('matchMedia가 없으면 모르는 것이다 — false', () => {
    expect(keyboardLikelyMissing({})).toBe(false)
    expect(keyboardLikelyMissing({ navigator: { maxTouchPoints: 5 } })).toBe(false)
  })

  it('정밀한 포인터가 있으면 false — 터치 겸용 노트북도', () => {
    expect(keyboardLikelyMissing(fake(['(any-pointer: fine)']))).toBe(false)
    expect(keyboardLikelyMissing(fake(['(any-pointer: fine)', '(any-pointer: coarse)'], 10))).toBe(false)
  })

  it('거친 포인터만 있으면 true — 폰·태블릿', () => {
    expect(keyboardLikelyMissing(fake(['(any-pointer: coarse)']))).toBe(true)
  })

  it('둘 다 거짓이어도 터치 점이 있으면 true', () => {
    expect(keyboardLikelyMissing(fake([], 5))).toBe(true)
  })

  it('둘 다 거짓이고 터치도 0이거나 모르면 false', () => {
    expect(keyboardLikelyMissing(fake([], 0))).toBe(false)
    expect(keyboardLikelyMissing(fake([]))).toBe(false)
  })
})
