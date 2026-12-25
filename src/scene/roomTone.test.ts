import { describe, expect, it } from 'vitest'
import { Color, DataTexture, MeshLambertMaterial } from 'three'
import { roomToneOf, toneColor, tonedStrip, toneMaterials } from './roomTone'

const TONE = { saturation: 0.5 }
const spread = (c: readonly number[]): number => Math.max(...c) - Math.min(...c)

describe('원작 그림 방의 색 낮추기', () => {
  it('포켓몬리그 로비(행렬 144)만 낮춘다', () => {
    expect(roomToneOf(144)).not.toBeNull()
    expect(roomToneOf(0)).toBeNull()
    expect(roomToneOf(114)).toBeNull()
  })

  it('원색은 옅어지고 회색은 그대로다', () => {
    expect(spread(toneColor(0, 0, 200, TONE))).toBeCloseTo(100, 5)
    expect(toneColor(120, 120, 120, TONE).map(Math.round)).toEqual([120, 120, 120])
  })

  it('파랑이 검정으로 가라앉지 않는다', () => {
    const [r, g, b] = toneColor(0, 40, 160, TONE)
    expect(b).toBeGreaterThan(120)
    expect(Math.min(r, g)).toBeGreaterThan(30)
  })

  const own = (): MeshLambertMaterial => {
    const m = new MeshLambertMaterial({ map: new DataTexture(new Uint8Array([0, 0, 200, 77]), 1, 1) })
    m.userData.ownsMap = true
    return m
  }
  const pixels = (m: MeshLambertMaterial): number[] => [...(m.map as DataTexture).image.data as Uint8Array]

  it('여러 청크가 나눠 쓰는 재질을 두 번 낮추지 않는다 · 투명도는 그대로다', () => {
    const m = own()
    toneMaterials([m], TONE)
    const once = pixels(m)
    expect(once).not.toEqual([0, 0, 200, 77])
    expect(once[3]).toBe(77)
    toneMaterials([m], TONE)
    expect(pixels(m)).toEqual(once)
  })

  it('나눠 쓰는 그림은 안 건드린다 — 다른 방까지 색이 바뀐다', () => {
    const m = own()
    m.userData.ownsMap = false
    toneMaterials([m], TONE)
    expect(pixels(m)).toEqual([0, 0, 200, 77])
    const strip = m.map as DataTexture
    const copy = tonedStrip(strip, TONE) as DataTexture
    expect(copy).not.toBe(strip)
    expect([...strip.image.data as Uint8Array]).toEqual([0, 0, 200, 77])
    expect([...copy.image.data as Uint8Array]).not.toEqual([0, 0, 200, 77])
  })

  it('그림이 없는 재질은 확산색을 낮춘다', () => {
    const m = new MeshLambertMaterial({ color: new Color(1, 0, 0) })
    toneMaterials([m], TONE)
    expect(spread([m.color.r, m.color.g, m.color.b])).toBeCloseTo(0.5, 5)
  })
})
