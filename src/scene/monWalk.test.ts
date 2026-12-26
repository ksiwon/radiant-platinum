import { describe, expect, it } from 'vitest'
import { AnimationClip, AnimationMixer, Object3D, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three'
import { loopInPlace, makeMonWalk, walkClipOf, walkRate } from './monWalk'

const walk = () => new AnimationClip('pm0025_00_00_fi20_walk01', 0.5, [
  new VectorKeyframeTrack('Origin.position', [0, 0.25, 0.5], [0, 0, 0, 0.1, 0.2, 0.05, 0, 0, 0.1]),
  new QuaternionKeyframeTrack('Hips.quaternion', [0, 0.5], [0, 0, 0, 1, 0, 0.1, 0, 0.995]),
])
const wait = () => new AnimationClip('pm0025_00_00_ba10_waitA01', 1, [
  new VectorKeyframeTrack('Origin.position', [0, 1], [0, 0, 0, 0, 0, 0]),
])

function stand(clips: AnimationClip[]) {
  const root = new Object3D()
  const origin = new Object3D(); origin.name = 'Origin'
  const hips = new Object3D(); hips.name = 'Hips'
  root.add(origin); origin.add(hips)
  const mixer = new AnimationMixer(root)
  const action = mixer.clipAction(clips[0]!)
  action.play()
  return { root, origin, hips, mixer, clips, action }
}

describe('필드 포켓몬의 걸음', () => {
  it('걷는 클립은 `fi20`이다', () => {
    expect(walkClipOf([wait(), walk()])?.name).toContain('fi20')
    expect(walkClipOf([wait()])).toBeNull()
  })

  it('뿌리는 앞뒤 · 좌우로 안 나가고 위아래만 남는다', () => {
    const v = loopInPlace(walk()).tracks[0]!.values
    for (let i = 0; i < v.length; i += 3) { expect(v[i]).toBe(0); expect(v[i + 2]).toBe(0) }
    expect(v[4]).toBeCloseTo(0.2)
  })

  it('끝에 첫 자세가 붙어 이음새가 이어진다. 원본은 그대로다', () => {
    const source = walk()
    const clip = loopInPlace(source)
    const v = clip.tracks[1]!.values
    expect([...v.slice(-4)]).toEqual([...v.slice(0, 4)])
    expect(clip.duration).toBeCloseTo(0.5 + 1 / 30)
    expect(source.tracks[0]!.values[8]).toBeCloseTo(0.1)
    expect(loopInPlace(source)).toBe(clip)
  })

  it('빠르기는 몸길이를 따르고 한계 안에 든다', () => {
    expect(walkRate(3.75, 0.5, 1)).toBeCloseTo(3.75 * 0.5 / 1.2)
    expect(walkRate(3.75, 2.67, 0.3)).toBe(2.4)
    expect(walkRate(0.2, 0.5, 2)).toBe(0.6)
  })

  it('움직이면 걷기로 섞이고 멈추면 서기로 돌아온다', () => {
    const b = stand([wait(), walk()])
    const w = makeMonWalk(b, 0.5, 0.5)
    const run = (n: number, speed: number) => { for (let i = 0; i < n; i++) { w.update(1 / 60, speed); b.mixer.update(1 / 60) } }
    run(30, 3.75)
    expect(b.action.getEffectiveWeight()).toBe(0)
    expect(b.hips.quaternion.y).not.toBe(0)
    run(30, 0)
    expect(b.action.getEffectiveWeight()).toBe(1)
  })

  it('걷는 클립이 없는 옛 설치본은 튀며 가고, 멈추면 바닥에 선다', () => {
    const b = stand([wait()])
    const w = makeMonWalk(b, 0.5, 1)
    let top = 0
    for (let i = 0; i < 40; i++) { w.update(1 / 60, 3.75); top = Math.max(top, b.root.position.y) }
    expect(top).toBeGreaterThan(0.04)
    for (let i = 0; i < 40; i++) w.update(1 / 60, 0)
    expect(b.root.position.y).toBeCloseTo(0)
  })
})
