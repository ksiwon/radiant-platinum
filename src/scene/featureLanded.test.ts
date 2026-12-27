// 장치 소품을 기다리는 한도 (`featureLanded` 머리말)
import { afterEach, describe, expect, it } from 'vitest'
import { featurePropsCount, featurePropsLanded, markFeatureProps, PROPS_WAIT_MS, propsAreLate } from './featureLanded'

describe('장치 소품을 기다리는 한도', () => {
  afterEach(() => { markFeatureProps(0, 0) })

  it('다 서면 곧바로 섰다고 하고, 늦었다고 적지 않는다', () => {
    markFeatureProps(3, 9, 1000)
    expect(featurePropsLanded(1500)).toBe(false)
    expect(featurePropsCount()).toEqual({ done: 6, total: 9 })
    markFeatureProps(0, 9, 1600)
    expect(featurePropsLanded(1600)).toBe(true)
    expect(propsAreLate()).toBe(false)
  })

  it('받기 시작하고 한도가 지나면 덮개를 놓아 주고, 그 뒤에 온 것은 늦은 것이다', () => {
    markFeatureProps(3, 9, 1000)
    // 하나가 와도 재는 때는 그대로다
    markFeatureProps(2, 9, 1000 + PROPS_WAIT_MS - 1)
    expect(featurePropsLanded(1000 + PROPS_WAIT_MS - 1)).toBe(false)
    expect(propsAreLate()).toBe(false)
    expect(featurePropsLanded(1000 + PROPS_WAIT_MS)).toBe(true)
    expect(propsAreLate()).toBe(true)
    // 다 온 뒤 다음 맵에서는 처음부터 다시 잰다
    markFeatureProps(0, 9, 9000)
    markFeatureProps(1, 1, 20_000)
    expect(featurePropsLanded(20_100)).toBe(false)
    expect(propsAreLate()).toBe(false)
  })
})
