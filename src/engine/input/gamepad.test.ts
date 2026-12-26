import { describe, expect, it } from 'vitest'
import { PAD_NAMES, PadKeys, padCodes, padFace } from './gamepad'
import { BINDINGS } from './keys'
import { controlRows } from './controlLegend'

const pad = (on: number[], axes: number[] = [0, 0, 0, 0]) => ({
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: on.includes(i) })), axes,
})

describe('게임패드', () => {
  it('단추가 같은 일을 하는 키로 바뀐다', () => {
    expect([...padCodes(pad([0]))]).toEqual([BINDINGS.interact[0]])
    expect([...padCodes(pad([1]))]).toEqual([BINDINGS.cancel[0]])
    expect([...padCodes(pad([3]))]).toEqual([BINDINGS.menu[0]])
    // 메뉴 단추 둘은 같은 키 하나다
    expect([...padCodes(pad([3, 9]))]).toEqual([BINDINGS.menu[0]])
  })

  it('왼쪽 막대는 방향이고, 살짝 닿은 것은 안 센다', () => {
    expect([...padCodes(pad([], [0.9, 0.1, 0, 0]))]).toEqual(['ArrowRight'])
    expect([...padCodes(pad([], [-0.7, -0.7, 0, 0]))].sort()).toEqual(['ArrowLeft', 'ArrowUp'])
    expect(padCodes(pad([], [0.3, -0.3, 0, 0])).size).toBe(0)
  })

  it('누른 순간 한 번, 뗀 순간 한 번 보낸다. 되풀이는 방향만 한다', () => {
    const keys = new PadKeys()
    const go = new Set(['ArrowDown', 'Space'])
    expect(keys.step(go, 0).map((e) => `${e.type} ${e.code}`)).toEqual(['keydown ArrowDown', 'keydown Space'])
    expect(keys.step(go, 100)).toEqual([])
    expect(keys.step(go, 400)).toEqual([{ type: 'keydown', code: 'ArrowDown', repeat: true }])
    expect(keys.step(go, 420)).toEqual([])
    expect(keys.step(new Set(), 500).map((e) => e.type)).toEqual(['keyup', 'keyup'])
    expect(keys.step(new Set(), 520)).toEqual([])
  })

  it('키 안내의 글자가 같은 일을 하는 단추 이름으로 바뀐다', () => {
    expect(['Z', 'X', 'C', 'Q', 'E', 'Shift', '↑↓', 'Esc'].map(padFace)).toEqual(['A', 'B', 'Y', 'LB', 'RB', 'RT', '↑↓', 'Esc'])
  })

  it('조작 쪽지의 줄마다 패드 이름이 하나씩 있다', () => {
    expect(PAD_NAMES).toHaveLength(controlRows('ko').length)
  })
})
