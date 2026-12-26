// 펴는 워커가 죽거나 파일을 못 읽어도 소리 쪽이 멈추지 않는다 (`music.ts`)
//
// ⚠️ **답이 영영 안 오는 약속 하나가 게임을 세운다.** `playEffect`가 잡은 `ringing`이
// 상한(15초)까지 남으면 `WaitSE`를 기다리는 스크립트가 소리 하나마다 15초씩 선다.
// 워커가 실제로 죽는 것은 브라우저 없이 못 보므로 가짜 `Worker`로 잰다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Music } from './music'
import type { RenderReply, RenderRequest } from './renderWorker'
import { setAssetProvider, type AssetProvider } from '../../data/providers/assetProvider'

/** 효과음 하나 — 악기표 0이 창고 0 하나만 본다 */
const SONG = 5
const INDEX = {
  songs: Object.assign(Array<null>(SONG + 1).fill(null), {
    [SONG]: { name: 'SEQ_TEST', bank: 0, volume: 127 },
  }),
  banks: [{ wars: [0, null, null, null] }],
}

/** 만들어진 가짜 워커 전부. 차례대로 쌓인다 */
let workers: FakeWorker[] = []

class FakeWorker {
  onmessage: ((e: { data: RenderReply }) => void) | null = null
  onerror: ((e: { message: string, preventDefault: () => void }) => void) | null = null
  onmessageerror: (() => void) | null = null
  readonly posted: RenderRequest[] = []
  terminated = false
  constructor() { workers.push(this) }
  postMessage(req: RenderRequest): void { this.posted.push(req) }
  terminate(): void { this.terminated = true }
  /** 스크립트를 못 받았거나 죽었다 */
  die(): void { this.onerror?.({ message: 'boom', preventDefault: () => undefined }) }
  /** 마지막 요청에 소리 한 토막으로 답한다 */
  answer(): void {
    const req = this.posted.at(-1)!
    this.onmessage?.({
      data: {
        id: req.id, left: new Float32Array(480), right: new Float32Array(480),
        sampleRate: 48000, loopStart: null, loopEnd: null, stolen: 0,
      },
    })
  }
}

/** 노드 하나 — 잇고 끊기만 한다 */
const node = () => ({
  connect: vi.fn(), disconnect: vi.fn(),
  gain: { value: 1, setTargetAtTime: vi.fn() },
})

class FakeAudioContext {
  readonly sampleRate = 48000
  readonly currentTime = 0
  readonly state = 'running'
  readonly destination = node()
  resume = vi.fn(() => Promise.resolve())
  createGain = vi.fn(node)
  createBuffer(_channels: number, length: number, rate: number) {
    return { duration: length / rate, copyToChannel: vi.fn() }
  }
  createBufferSource() {
    return {
      ...node(), buffer: null as unknown, loop: false, loopStart: 0, loopEnd: 0,
      onended: null as (() => void) | null, start: vi.fn(), stop: vi.fn(),
    }
  }
}

/** 파일 읽기 — 경로별로 몇 번 읽혔나 세고, `fail`에 든 경로는 한 번 거절한다 */
function fakeAssets() {
  const reads = new Map<string, number>()
  const fail = new Set<string>()
  const provider: AssetProvider = {
    kind: 'test',
    exists: () => Promise.resolve(true),
    bytes: (path) => {
      reads.set(path, (reads.get(path) ?? 0) + 1)
      if (fail.delete(path)) return Promise.reject(new Error(`못 읽었다: ${path}`))
      return Promise.resolve(new ArrayBuffer(64))
    },
    text: () => Promise.resolve(JSON.stringify(INDEX)),
    blob: () => Promise.reject(new Error('안 쓴다')),
    objectUrl: () => Promise.reject(new Error('안 쓴다')),
    releaseObjectUrl: () => undefined,
  }
  return { provider, reads, fail }
}

/** 렌더 요청이 워커에 닿을 때까지 기다린다 (색인 · 파일 읽기를 거친다) */
async function untilPosted(w: () => FakeWorker | undefined, count = 1): Promise<FakeWorker> {
  await vi.waitFor(() => { expect(w()?.posted.length ?? 0).toBeGreaterThanOrEqual(count) })
  return w()!
}

let assets: ReturnType<typeof fakeAssets>

beforeEach(() => {
  workers = []
  assets = fakeAssets()
  setAssetProvider(assets.provider)
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('AudioContext', FakeAudioContext)
})

afterEach(() => {
  setAssetProvider(null)
  vi.unstubAllGlobals()
})

/** 깨어 있는 새 음악 — 시험마다 캐시 · 워커가 따로다 */
function awake(): Music {
  const m = new Music()
  m.wake()
  return m
}

describe('펴는 워커가 죽으면', () => {
  it('기다리던 효과음이 곧바로 끝난 것이 된다 — 15초를 안 기다린다', async () => {
    const m = awake()
    const played = m.playEffect(SONG)
    expect(m.isEffectPlaying(SONG)).toBe(true)
    const w = await untilPosted(() => workers[0])
    w.die()
    await played
    expect(m.isEffectPlaying(SONG)).toBe(false)
    expect(w.terminated).toBe(true)
  })

  it('다음 요청은 새 워커를 만든다', async () => {
    const m = awake()
    const first = m.playEffect(SONG)
    ;(await untilPosted(() => workers[0])).die()
    await first

    const second = m.playEffect(SONG)
    const w2 = await untilPosted(() => workers[1])
    expect(workers).toHaveLength(2)
    w2.answer()
    await second
    // 답이 왔으면 소리가 붙었다 — 길이만큼 울리는 중이다
    expect(m.isEffectPlaying(SONG)).toBe(true)
  })

  it('연달아 세 번 죽으면 더는 안 만들고, 소리 없이 곧바로 돌아온다', async () => {
    const m = awake()
    for (let i = 0; i < 3; i++) {
      const p = m.playEffect(SONG)
      ;(await untilPosted(() => workers[i])).die()
      await p
    }
    expect(workers).toHaveLength(3)
    await m.playEffect(SONG)
    expect(workers).toHaveLength(3)
    expect(m.isEffectPlaying(SONG)).toBe(false)
    expect(await m.play(SONG)).toBe(false)
  })

  it('사이에 답이 하나 오면 셈이 처음부터다', async () => {
    const m = awake()
    for (let i = 0; i < 2; i++) {
      const p = m.playEffect(SONG)
      ;(await untilPosted(() => workers[i])).die()
      await p
    }
    // 세 번째 워커는 살아서 답한다
    const ok = m.playEffect(SONG)
    ;(await untilPosted(() => workers[2])).answer()
    await ok
    // 그 뒤 두 번 더 죽어도 아직 포기하지 않는다. 높이를 바꿔 새 소리로 — 앞의 것은 캐시에 있다
    const p64 = m.playEffect(SONG, 1, { pitch: 64 })
    ;(await untilPosted(() => workers[2], 2)).die()
    await p64
    const p128 = m.playEffect(SONG, 1, { pitch: 128 })
    ;(await untilPosted(() => workers[3])).die()
    await p128
    const again = m.playEffect(SONG, 1, { pitch: 192 })
    const w = await untilPosted(() => workers[4])
    w.answer()
    await again
    expect(workers).toHaveLength(5)
  })
})

describe('파일을 못 읽으면', () => {
  it('play가 거절하지 않고 false를 돌려주고, 다음 호출이 다시 읽는다', async () => {
    const m = awake()
    const seq = `data/sound/seq/${String(SONG)}.bin`
    assets.fail.add(seq)
    expect(await m.play(SONG)).toBe(false)
    expect(assets.reads.get(seq)).toBe(1)
    expect(workers).toHaveLength(0)

    const again = m.play(SONG)
    ;(await untilPosted(() => workers[0])).answer()
    expect(await again).toBe(true)
    expect(assets.reads.get(seq)).toBe(2)
    expect(m.playing).toBe(SONG)
  })

  it('색인을 못 읽어도 다음 호출이 다시 읽는다', async () => {
    const m = awake()
    let texts = 0
    assets.provider.text = () => {
      texts++
      return texts === 1
        ? Promise.reject(new Error('끊겼다'))
        : Promise.resolve(JSON.stringify(INDEX))
    }
    expect(await m.play(SONG)).toBe(false)
    const again = m.play(SONG)
    ;(await untilPosted(() => workers[0])).answer()
    expect(await again).toBe(true)
    expect(texts).toBe(2)
  })

  it('펴는 사이 다른 곡으로 바뀌었으면 실패가 아니다', async () => {
    const m = awake()
    const first = m.play(SONG)
    const w = await untilPosted(() => workers[0])
    m.stop()
    w.die()
    expect(await first).toBe(true)
  })
})

describe('설정의 음량', () => {
  it('깨기 전에 온 값으로 마스터를 세우고, 깬 뒤에 바뀐 것도 건다', async () => {
    // 게임에 하나뿐인 `music`이 읽힐 때 `lazy`에 자리를 건다
    const { music } = await import('./music')
    const { setMasterVolume } = await import('./lazy')
    setMasterVolume(0.3)
    music.wake()
    const master = music.output() as unknown as ReturnType<typeof node>
    expect(master.gain.value).toBe(0.3)
    setMasterVolume(0)
    expect(master.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, 0, expect.any(Number))
  })
})

describe('렌더 요청', () => {
  it('캐시된 버퍼를 그대로 넘긴다 — 두 번째 요청도 비어 있지 않다', async () => {
    const m = awake()
    const a = m.playEffect(SONG)
    const w = await untilPosted(() => workers[0])
    w.answer()
    await a
    // 높이가 다르면 다른 소리라 다시 편다 — 같은 악보 파일을 또 보낸다
    const b = m.playEffect(SONG, 1, { pitch: 64 })
    await untilPosted(() => workers[0], 2)
    w.answer()
    await b
    const [one, two] = w.posted
    expect(two!.seq.byteLength).toBeGreaterThan(0)
    expect(two!.bnk.byteLength).toBeGreaterThan(0)
    expect(two!.wars[0]?.byteLength).toBeGreaterThan(0)
    // 한 번 더 베끼지 않는다 — `postMessage`가 스스로 복제한다
    expect(two!.seq).toBe(one!.seq)
    expect(assets.reads.get(`data/sound/seq/${String(SONG)}.bin`)).toBe(1)
  })
})

describe('날씨 소리 (`setAmbience`)', () => {
  const RAIN = { key: 'rain', gain: 1, song: SONG }
  const SNOW = { key: 'blizzard', gain: 1, wind: 'blizzard' as const }

  it('비가 내리는 동안 같은 효과음을 또 부르면 겹쳐 틀지 않는다', async () => {
    const m = awake()
    const on = m.setAmbience(RAIN)
    ;(await untilPosted(() => workers[0])).answer()
    await on
    expect(m.ambience).toBe('rain')
    await m.playEffect(SONG)
    expect(m.isEffectPlaying(SONG)).toBe(false)
  })

  it('펴는 사이 그치면 늦게 온 비는 버린다', async () => {
    const m = awake()
    const on = m.setAmbience(RAIN)
    const w = await untilPosted(() => workers[0])
    const off = m.setAmbience(null)
    w.answer()
    await Promise.all([on, off])
    expect(m.ambience).toBeNull()
  })

  it('만든 바람은 워커 없이 돈다. 바뀌면 갈아타고 그치면 꺼진다', async () => {
    const m = awake()
    await m.setAmbience(SNOW)
    expect(m.ambience).toBe('blizzard')
    expect(workers).toHaveLength(0)
    await m.setAmbience({ key: 'sand', gain: 1, wind: 'sand' })
    expect(m.ambience).toBe('sand')
    await m.setAmbience(null)
    expect(m.ambience).toBeNull()
  })

  it('깨기 전에 건 날씨는 깰 때 튼다', async () => {
    const m = new Music()
    await m.setAmbience(SNOW)
    expect(m.ambience).toBeNull()
    m.wake()
    await vi.waitFor(() => { expect(m.ambience).toBe('blizzard') })
  })
})
