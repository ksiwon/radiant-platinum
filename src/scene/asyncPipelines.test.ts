import { describe, expect, it } from 'vitest'
import type { WebGPURenderer } from 'three/webgpu'
import { asyncPipelinesState, beginAsyncPipelines, installAsyncPipelines, settleAsyncPipelines } from './asyncPipelines'
import { perfSnapshot } from './sceneRefs'

/** three의 `Pipelines`가 받는 꼴만 흉내 낸다 — 배열을 받으면 비동기로 굽는다 */
function fakeRenderer() {
  const calls: (Promise<unknown>[] | null | undefined)[] = []
  const pipelines = {
    getForRender(_ro: unknown, promises?: Promise<unknown>[] | null) {
      calls.push(promises)
      if (promises) promises.push(Promise.resolve())
    },
    updateForRender(_ro: unknown) { throw new Error('감싸지 않았다') },
  }
  return { renderer: { _pipelines: pipelines } as unknown as WebGPURenderer, pipelines, calls }
}

describe('맵을 갈아 끼우는 동안만 파이프라인을 비동기로 굽는다 (REPAIR §8.3)', () => {
  it('덮개를 들기 전에는 동기로 · 든 동안은 비동기로 · 가라앉으면 다시 동기로', async () => {
    const { renderer, pipelines, calls } = fakeRenderer()
    installAsyncPipelines(renderer)
    pipelines.updateForRender({})
    expect(calls.at(-1)).toBeNull()

    beginAsyncPipelines()
    pipelines.updateForRender({})
    expect(Array.isArray(calls.at(-1))).toBe(true)
    expect(asyncPipelinesState()).toMatchObject({ on: true, pending: 1 })

    const done = await settleAsyncPipelines(() => true, 2_000)
    expect(done.compiled).toBe(1)
    expect(asyncPipelinesState()).toMatchObject({ on: false, pending: 0 })
    pipelines.updateForRender({})
    expect(calls.at(-1)).toBeNull()
  })

  it('지형이 안 서면 시한까지 쥐고 있다가 끈다 — 검은 화면에 갇히지 않는다', async () => {
    const { renderer } = fakeRenderer()
    installAsyncPipelines(renderer)
    beginAsyncPipelines()
    const done = await settleAsyncPipelines(() => false, 120)
    expect(done.waitedMs).toBeGreaterThanOrEqual(100)
    expect(asyncPipelinesState().on).toBe(false)
  })

  it('지역이 설 때까지는 더 긴 시한까지 기다리고, 서면 곧 걷는다 — 원작의 거친 지형이 먼저 보이지 않게', async () => {
    const { renderer } = fakeRenderer()
    installAsyncPipelines(renderer)
    beginAsyncPipelines()
    const from = performance.now()
    const late = await settleAsyncPipelines(() => performance.now() - from > 300, 100, 5_000)
    expect(late.waitedMs, '짧은 시한을 넘겨 지역이 선 뒤에').toBeGreaterThanOrEqual(290)
    expect(late.waitedMs, '긴 시한을 다 쓰지는 않는다').toBeLessThan(3_000)
    expect(asyncPipelinesState().on).toBe(false)
    // 끝내 안 서면 긴 시한에는 걷는다
    beginAsyncPipelines()
    const never = await settleAsyncPipelines(() => false, 50, 250)
    expect(never.waitedMs).toBeGreaterThanOrEqual(240)
    expect(asyncPipelinesState().on).toBe(false)
  })

  it('굽는 중에도 시한이 흐른다 — 한 묶음이 시한보다 오래 걸려도 덮개를 쥐고 있지 않는다', async () => {
    let finish = (): void => {}
    const slow = new Promise<void>((resolve) => { finish = resolve })
    const pipelines = {
      getForRender(_ro: unknown, promises?: Promise<unknown>[] | null) { if (promises) promises.push(slow) },
      updateForRender(_ro: unknown) { throw new Error('감싸지 않았다') },
    }
    installAsyncPipelines({ _pipelines: pipelines } as unknown as WebGPURenderer)
    beginAsyncPipelines()
    pipelines.updateForRender({})
    const done = await settleAsyncPipelines(() => true, 150)
    expect(done.waitedMs, '시한을 크게 넘기지 않는다').toBeLessThan(1_000)
    // 놔둔 것이 굽는 동안은 비동기 갈래를 쥔다 — 그 사이 처음 서는 것이 동기로 구워져 그 뒤에 줄을 서지 않게
    expect(asyncPipelinesState()).toMatchObject({ on: true, inflight: 1 })
    pipelines.updateForRender({})
    expect(asyncPipelinesState().pending, '새로 서는 것도 비동기로').toBe(1)
    // 놔둔 것은 다 구워지면 셈에서 빠지고, 그때 끈다
    finish()
    await new Promise((r) => setTimeout(r, 20))
    expect(asyncPipelinesState()).toMatchObject({ on: false, pending: 0, inflight: 0 })
  })

  it('안 그린 프레임은 조용해도 안 센다 — 덮개 밑에서는 드문드문 그린다', async () => {
    const { renderer } = fakeRenderer()
    installAsyncPipelines(renderer)
    const was = perfSnapshot.frames
    perfSnapshot.frames = 5
    let done = false
    beginAsyncPipelines()
    const wait = settleAsyncPipelines(() => true, 5_000).then(() => { done = true })
    await new Promise((r) => setTimeout(r, 150))
    perfSnapshot.frames = 6
    await new Promise((r) => setTimeout(r, 80))
    expect(done, '한 장으로는 모자란다').toBe(false)
    perfSnapshot.frames = 7
    await wait
    perfSnapshot.frames = was
  })

  it('둘이 겹쳐 켜면 먼저 끝난 쪽이 끄지 않는다 — 덮개와 늦게 서는 지역', async () => {
    const { renderer, pipelines, calls } = fakeRenderer()
    installAsyncPipelines(renderer)
    beginAsyncPipelines() // 이어하기 덮개
    beginAsyncPipelines() // 덮개가 걷히기 전에 선 지역
    await settleAsyncPipelines(() => true, 2_000)
    expect(asyncPipelinesState().on, '하나가 남았다').toBe(true)
    pipelines.updateForRender({})
    expect(Array.isArray(calls.at(-1))).toBe(true)
    await settleAsyncPipelines(() => true, 2_000)
    expect(asyncPipelinesState()).toMatchObject({ on: false, pending: 0 })
  })

  it('남이 꺼내 가 굽는 중이면 빈 줄을 「다 구웠다」로 읽지 않는다 — 덮개와 지역이 같이 기다린다', async () => {
    let finish = (): void => {}
    const slow = new Promise<void>((resolve) => { finish = resolve })
    const pipelines = {
      getForRender(_ro: unknown, promises?: Promise<unknown>[] | null) { if (promises) promises.push(slow) },
      updateForRender(_ro: unknown) { throw new Error('감싸지 않았다') },
    }
    installAsyncPipelines({ _pipelines: pipelines } as unknown as WebGPURenderer)
    beginAsyncPipelines() // 지역
    beginAsyncPipelines() // 워프 덮개
    pipelines.updateForRender({})
    const area = settleAsyncPipelines(() => true, 5_000)
    await new Promise((r) => setTimeout(r, 40)) // 지역 쪽이 꺼내 가서 굽는다
    expect(asyncPipelinesState()).toMatchObject({ pending: 0, inflight: 1 })
    let coverDone = false
    const cover = settleAsyncPipelines(() => true, 5_000).then(() => { coverDone = true })
    await new Promise((r) => setTimeout(r, 120))
    expect(coverDone, '덮개는 아직 굽는 것을 기다린다').toBe(false)
    finish()
    await Promise.all([area, cover])
    expect(asyncPipelinesState()).toMatchObject({ on: false, pending: 0, inflight: 0 })
  })
})
