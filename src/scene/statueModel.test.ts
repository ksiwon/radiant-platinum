import { describe, expect, it } from 'vitest'
import { BoxGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { isStatueProp, oneStatue } from './statueModel'

/** `c04gym0101`처럼 석상 둘이 한 메시에 든 모양 — 칸 (5, 9)와 (11, 9) */
function pair() {
  const at = (x: number) => new BoxGeometry(0.92, 2.44, 1.18).translate(x, 1.22 + 3, 9.52)
  return mergeGeometries([at(5.5), at(11.5)])
}

describe('입체 석상', () => {
  it('하나만 남기고 칸 한가운데 · 받침 바닥으로 옮긴다', () => {
    const one = oneStatue(pair())!
    const box = one.boundingBox!
    const index = one.getIndex()!
    const place = one.getAttribute('position')
    const xs = Array.from({ length: index.count }, (_, i) => place.getX(index.getX(i)))
    expect(Math.min(...xs)).toBeCloseTo(-0.46, 5)
    expect(Math.max(...xs)).toBeCloseTo(0.46, 5)
    expect(box.max.x - box.min.x).toBeCloseTo(0.92, 5)
    expect(box.min.y).toBeCloseTo(0, 5)
    expect(box.min.z).toBeCloseTo(9.52 - 0.59 - 9.5, 5)
  })

  it('배열 재질로 그려지게 무리가 하나 있다', () => {
    const one = oneStatue(pair())!
    expect(one.groups).toEqual([{ start: 0, count: one.getIndex()!.count, materialIndex: 0 }])
  })

  it('받침까지 같은 석상 소품만 바꾼다 — 반쪽씩 겹쳐 둔 504 · 505는 아니다', () => {
    expect([152, 422, 523].every(isStatueProp)).toBe(true)
    expect(isStatueProp(504) || isStatueProp(505) || isStatueProp(548)).toBe(false)
  })
})
