// 음악 재생 (DATA.md §2.18)
//
// 곡 번호를 받아 소리를 낸다. 번호는 지어낸 것이 아니라 **맵 헤더가 들고 있는
// 것**이다 — `maps.json`의 `bgmDay`·`bgmNight` 1186개가 전부 SDAT의 곡을
// 가리키고 없는 번호가 하나도 없다.
//
// 브라우저는 사용자가 건드리기 전에는 소리를 못 낸다. 그래서 `resume()`을
// 먼저 부르는 것이 아니라 **첫 입력 때 깨운다**.
import { getAudioContext, onAudioUnlock } from './unlock'
import { onMasterVolume } from './lazy'
import { RingCounter, type Ring } from './ringing'
import { renderWind, WIND_SECONDS, type Ambience } from './weatherSound'
import { assets, readJson } from '../../data/providers/assetProvider'
import type { RenderReply, RenderRequest } from './renderWorker'
import {
  CHATOT_CRY_RATE, chatotCrySpeed, SPECIES_CHATOT, upsampleChatotCry,
} from '../pokemon/chatotCry'

/** 곡 하나를 얼마나 길게 펴 볼 것인가 (초). 도돌이표를 만나면 거기서 멈춘다 */
const MAX_SECONDS = 240
/** 만들어 내는 바람 소리의 표본 빠르기 */
const WIND_RATE = 22_050
/** 효과음·울음소리는 짧다. 도돌이표가 없으니 표본이 떨어지면 거기서 끝난다 */
const SHORT_SECONDS = 8

/**
 * 울음소리는 곡 하나를 **파형 창고만 갈아 끼워** 낸다.
 *
 * `Sound_PlayPokemonCry`가 `NNS_SndArcPlayerStartSeqEx(…, waveID, …, SEQ_PV)`를
 * 부른다 — 악보는 늘 `SEQ_PV`(곡 2)이고 창고 번호에 **종족 번호를 그대로** 넣는다.
 * 실제로 SDAT의 `WAVE_ARC_PV001`이 색인 1이고, 창고 1~494가 전부 표본 하나짜리다.
 *
 * 악보는 음 하나뿐이다: 템포 100 · 악기 0 · 볼륨 127 · 팬 64 · **음 60, 길이 0**.
 * 길이 0은 "표본이 끝날 때까지"라는 뜻이라 게이트로 끊지 않는다
 */
const CRY_SEQ = 2
const CRY_BANK = 1
/** 종족 번호가 이 위로 가면 창고가 없다 */
export const MAX_CRY_SPECIES = 494
/**
 * 기절할 때 낮추는 반음 수.
 *
 * `sound_playback.c`의 `POKECRY_FAINT`가 `SOUND_SEMITONES(-3.5)`를 건다
 */
export const FAINT_SEMITONES = -3.5

/**
 * 도감 울음소리 쪽의 조절값 (`crysub.c`).
 *
 *   pitch   1/64반음 (`Sound_SetPitchForHandle`). 원작은 0과 −1536(= 두 옥타브 아래) 둘뿐이다
 *   pan     −127~127 (`UpdatePan`)
 *   echo    0~127 — 코러스 목소리의 음량 (`UpdateEchoVolume` · `SetEchoVolume`). 0이면 코러스가 안 들린다
 */
export interface CryTune { pitch: number, pan: number, echo: number }
export const NO_TUNE: CryTune = { pitch: 0, pan: 0, echo: 0 }
/** 코러스 목소리는 본 목소리보다 20/64반음 높다 (`crysub.c`의 `SetPitch`: `20 + pitch`) */
export const ECHO_PITCH = 20
/** 1/64반음 → 재생 빠르기. 반음 열둘이 한 옥타브(2배)다 */
export function pitchRate(pitch: number): number {
  return 2 ** (pitch / 64 / 12)
}
/** 원작 좌우 −127~127 → 웹오디오 −1~1 */
export function panValue(pan: number): number {
  return Math.max(-1, Math.min(1, pan / 127))
}

/** 도감이 쥐는 울음소리 한 번 — 울리는 동안 값을 바꾸고, 파형을 읽고, 끊을 수 있다 */
export interface CryVoice {
  /** 지금 나는 소리의 실제 파형. 문맥이 없으면 null */
  readonly analyser: AnalyserNode | null
  set(tune: Partial<CryTune>): void
  stop(): void
  /** 끝났거나 끊겼을 때 (한 번) */
  readonly ended: Promise<void>
}
/** 곡을 바꿀 때 겹치는 시간 (초) */
const FADE = 0.6
/** 날씨 소리가 들고 나는 시간 (초). 원작은 끊지만(`Sound_StopEffect(…, 0)`) 이어진 잡음을 뚝 자르면 딸깍거린다 */
const WEATHER_FADE = 0.8
/**
 * 소리 하나를 "아직 울리는 중"으로 셀 수 있는 최대 시간 (ms).
 *
 * 펴는 데 걸리는 시간 + 소리 길이(`SHORT_SECONDS`)를 넉넉히 덮는다. 소리
 * 길이를 알게 되면 곧바로 그 값으로 줄인다 (`ring`의 `by`) — 이 값은 **길이를
 * 알기 전에 죽는 경우**만을 위한 것이다
 */
const RING_CAP_MS = 15_000
/**
 * 받아 둔 것을 몇 개까지 들고 있나.
 *
 * BGM과 짧은 소리를 따로 세는 이유: BGM 하나가 2분이면 20MB인데 효과음·울음소리는
 * 한 개에 수십~수백 KB다. 한 통에 넣고 4개로 끊으면 **메뉴 소리가 곡 하나에
 * 밀려 나가서** 누를 때마다 452KB짜리 창고를 다시 받는다
 */
const CACHE = 3
const SHORT_CACHE = 32
/**
 * 펴는 워커가 연달아 몇 번 죽으면 더는 안 만드나.
 *
 * 배포 직후 옛 탭이 부르는 워커 청크는 해시가 바뀌어 SPA 대체 HTML로 온다 — 그러면
 * 몇 번을 다시 만들어도 같은 자리에서 죽는다. 세 번이면 일시적인 실패는 넘기고,
 * 그 뒤로는 소리 없이 게임만 돈다
 */
const WORKER_RETRIES = 3

interface SoundIndex {
  songs: ({ name: string | null; bank: number; volume: number } | null)[]
  banks: ({ wars: (number | null)[] } | null)[]
}

interface Playing {
  song: number
  source: AudioBufferSourceNode
  gain: GainNode
}

export class Music {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  /** 곡들이 붙는 자리. 여기서 스테레오·모노가 갈린다 */
  private bus: GainNode | null = null
  private mono = false
  private worker: Worker | null = null
  /** 워커가 답 하나 없이 연달아 죽은 횟수. 답이 하나 오면 0으로 돌아간다 */
  private workerFails = 0
  /** `WORKER_RETRIES`번 연달아 죽었다 — 이 문서에서는 더 안 편다 */
  private workerDead = false
  private index: Promise<SoundIndex> | null = null
  private files = new Map<string, Promise<ArrayBuffer>>()
  private buffers = new Map<string, AudioBuffer & { loop?: [number, number] }>()
  private order: string[] = []
  private pending = new Map<number, (r: RenderReply) => void>()
  private seq = 0
  private now: Playing | null = null
  /** 마지막으로 요청된 곡. 렌더가 늦게 끝나도 이 곡이 아니면 버린다 */
  private want: number | null = null
  /** 깨어나기 전에 들어온 미리 펴기 요청 */
  private warmQueue = new Set<number>()
  private volume = 0.7
  /**
   * 지금 울리고 있는 한 번짜리 소리들.
   *
   * 스크립트가 `WaitSE`로 **소리가 끝날 때까지 선다**(`Sound_IsEffectPlaying`).
   * 그 물음에 답하려면 무엇이 울리는 중인지 알아야 한다. 같은 번호가 겹쳐 날 수
   * 있으므로 수를 센다 — 두 번 낸 소리 하나가 끝났다고 "끝났다"고 하면 안 된다.
   *
   * ⚠️ 시간 상한이 왜 붙어 있는지는 `ringing.ts` 머리말에 있다 — 없으면
   * 소리 하나가 안 끝나는 것으로 **게임이 멈춘다**
   */
  private readonly ringing = new RingCounter(RING_CAP_MS)
  /** 울음소리도 같은 함정이 있다 (`WaitCry`). 번호가 없으므로 한 칸만 쓴다 */
  private readonly cries = new RingCounter(RING_CAP_MS)
  /**
   * 페라페가 배운 말 (`SOUND_SYSTEM_PARAM_CHATOT_CRY` — 세이브의 것을 가리킨다). null이면 배운 말이 없다.
   * `MusicDirector`가 세이브에서 넣어 준다
   */
  private chatot: Uint8Array | null = null
  /** 지금 이어서 도는 날씨 소리와, 마지막으로 바란 것 (`setAmbience`) */
  private weather: { key: string, song: number | null, source: AudioBufferSourceNode, gain: GainNode } | null = null
  private weatherWant: Ambience | null = null

  /**
   * 소리를 낼 수 있게 만든다.
   *
   * 브라우저는 사용자가 건드리기 전에는 `AudioContext`를 안 돌려 준다.
   * `unlock`이 첫 제스처를 잡고 있으므로 여기 얹기만 한다 — 그 전에 `play()`가
   * 불려도 곡 번호는 기억해 뒀다가 깨어날 때 튼다
   */
  wake(): void {
    if (this.ctx) { this.ctx.resume().catch(() => undefined); return }
    this.ctx = getAudioContext()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.volume
    this.master.connect(this.ctx.destination)
    this.bus = this.ctx.createGain()
    this.route()
    if (this.warmQueue.size > 0) {
      const queued = [...this.warmQueue]
      this.warmQueue.clear()
      void this.prewarm(queued)
    }
    if (this.want !== null) void this.play(this.want)
    if (this.weatherWant !== null) void this.setAmbience(this.weatherWant)
  }

  /**
   * 날씨 소리를 건다. `null`이면 그친다. 같은 이름이면 아무것도 안 한다 — 비 오는 맵끼리는 이어진다.
   *
   * 곡과 따로 돈다. 아직 안 깨어났으면 적어 두었다가 깰 때 튼다
   */
  async setAmbience(want: Ambience | null): Promise<void> {
    this.weatherWant = want
    const ctx = this.ctx, bus = this.bus
    if (!ctx || !bus) return
    if ((want?.key ?? null) === (this.weather?.key ?? null)) return
    const buf = want === null ? null : await this.weatherBuffer(want, ctx)
    // 펴는 사이 날씨가 또 바뀌었으면 버린다
    if (this.weatherWant?.key !== want?.key || (want !== null && this.weather?.key === want.key)) return
    const old = this.weather
    this.weather = null
    if (old !== null) {
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, WEATHER_FADE / 3)
      old.source.stop(ctx.currentTime + WEATHER_FADE)
      old.source.onended = () => { old.gain.disconnect() }
    }
    if (want === null || buf === null) return
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(bus)
    const source = ctx.createBufferSource()
    source.buffer = buf
    source.loop = true
    if (buf.loop) { source.loopStart = buf.loop[0]; source.loopEnd = buf.loop[1] }
    source.connect(gain)
    source.start()
    gain.gain.setTargetAtTime(want.gain, ctx.currentTime, WEATHER_FADE / 3)
    this.weather = { key: want.key, song: want.song ?? null, source, gain }
  }

  /** 날씨 소리 한 바퀴 — 롬의 것은 악보를 펴고, 없는 것은 만든다 (`audio/weatherSound`) */
  private async weatherBuffer(
    want: Ambience, ctx: AudioContext,
  ): Promise<(AudioBuffer & { loop?: [number, number] }) | null> {
    if (want.song !== undefined) {
      try {
        return await this.render(`se:${String(want.song)}`, want.song, { maxSeconds: SHORT_SECONDS })
      } catch { return null /* 소리는 필수가 아니다 */ }
    }
    if (want.wind === undefined) return null
    const key = `wind:${want.wind}`
    const cached = this.buffers.get(key)
    if (cached) return cached
    // 바람에는 높은 소리가 없어 빠르기를 낮춰 만든다 — 웹오디오가 문맥의 빠르기로 옮겨 준다
    const { left, right } = renderWind(want.wind, WIND_RATE)
    const buf: AudioBuffer & { loop?: [number, number] } = ctx.createBuffer(2, left.length, WIND_RATE)
    buf.copyToChannel(left as Float32Array<ArrayBuffer>, 0)
    buf.copyToChannel(right as Float32Array<ArrayBuffer>, 1)
    buf.loop = [0, WIND_SECONDS]
    this.buffers.set(key, buf)
    return buf
  }

  /** 지금 도는 날씨 소리의 이름. 없으면 null */
  get ambience(): string | null {
    return this.weather?.key ?? null
  }

  /**
   * 설정의 **스테레오 · 모노**를 실제로 건다 (원작 옵션 17·18번).
   *
   * 좌우를 반씩 섞어 양쪽에 같은 것을 보낸다. 버퍼를 다시 굽지 않고 그래프만
   * 바꾸는 것은 곡 도중에 설정을 바꿔도 끊기지 않게 하려는 것이다
   */
  setMono(mono: boolean): void {
    if (this.mono === mono) return
    this.mono = mono
    this.route()
  }

  private route(): void {
    const ctx = this.ctx, bus = this.bus, master = this.master
    if (!ctx || !bus || !master) return
    bus.disconnect()
    if (!this.mono) { bus.connect(master); return }
    const split = ctx.createChannelSplitter(2)
    const sum = ctx.createGain()
    sum.gain.value = 0.5
    const merge = ctx.createChannelMerger(2)
    bus.connect(split)
    split.connect(sum, 0)
    split.connect(sum, 1)
    sum.connect(merge, 0, 0)
    sum.connect(merge, 0, 1)
    merge.connect(master)
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v))
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05)
    }
  }

  get awake(): boolean { return this.ctx !== null }

  /** 페라페가 배운 말을 갈아 끼운다 (`SoundSystem_Init`이 세이브의 것을 넘긴다) */
  setChatotCry(raw: Uint8Array | null): void {
    this.chatot = raw
  }

  /**
   * 지금 **스피커로 나가는 소리** 전부가 지나는 자리 — 마이크가 없을 때 페라페가 이것을 듣는다
   * (`audio/chatotRecord`). 아직 안 깨어났으면 null
   */
  output(): AudioNode | null {
    return this.master
  }

  /**
   * ⚠️ **거절된 약속은 캐시에 남기지 않는다.** 남기면 한 번 못 읽은 색인·파일을
   * 문서가 닫힐 때까지 다시 안 읽는다 — 잠깐 끊긴 읽기 하나로 그 곡이 영영 안 난다
   */
  private getIndex(): Promise<SoundIndex> {
    if (!this.index) {
      const got = readJson(assets(), 'data/sound/index.json') as Promise<SoundIndex>
      this.index = got
      got.catch(() => { if (this.index === got) this.index = null })
    }
    return this.index
  }

  private file(rel: string): Promise<ArrayBuffer> {
    let got = this.files.get(rel)
    if (!got) {
      const reading = assets().bytes(`data/sound/${rel}`)
      reading.catch(() => { if (this.files.get(rel) === reading) this.files.delete(rel) })
      this.files.set(rel, reading)
      got = reading
    }
    return got
  }

  /**
   * 펴는 워커. 연달아 죽어서 포기했으면 null이다.
   *
   * ⚠️ **워커가 죽으면 기다리던 약속을 전부 풀어 줘야 한다.** 답이 영영 안 오면
   * BGM이 조용히 없고, `playEffect`가 잡은 `ringing`이 상한(15초)까지 남아
   * `WaitSE`를 기다리는 스크립트가 소리 하나마다 15초씩 선다
   */
  private getWorker(): Worker | null {
    if (this.workerDead) return null
    this.worker ??= (() => {
      const w = new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<RenderReply>) => {
        // 답이 왔으면 워커는 살아 있다. 곡 하나를 못 편 것(`error`)은 워커 탓이 아니다
        this.workerFails = 0
        const done = this.pending.get(e.data.id)
        this.pending.delete(e.data.id)
        done?.(e.data)
      }
      w.onerror = (e: ErrorEvent) => {
        // 콘솔에 「잡히지 않은 오류」로 한 번 더 찍히지 않게 — 여기서 처리한다
        e.preventDefault()
        this.dropWorker(w, e.message || 'render worker error')
      }
      w.onmessageerror = () => { this.dropWorker(w, 'render worker messageerror') }
      return w
    })()
    return this.worker
  }

  /** 죽은 워커를 버리고, 그 워커를 기다리던 렌더를 전부 「못 폈다」로 풀어 준다 */
  private dropWorker(w: Worker, error: string): void {
    // 이미 버린 워커가 늦게 보낸 오류다 — 새 워커를 기다리는 것을 건드리면 안 된다
    if (this.worker !== w) return
    this.worker = null
    try { w.terminate() } catch { /* 이미 죽었다 */ }
    this.workerFails += 1
    if (this.workerFails >= WORKER_RETRIES) this.workerDead = true
    const waiting = [...this.pending]
    this.pending.clear()
    for (const [id, done] of waiting) done(failedReply(id, error))
  }

  /**
   * 곡 하나를 펴서 재생 버퍼로.
   *
   * `warOverride`가 있으면 악기표가 가리키는 창고 대신 그것을 쓴다 —
   * 울음소리가 이 길로 간다
   */
  private async render(
    key: string, song: number,
    extra?: { warOverride?: number; maxSeconds?: number; transpose?: number },
  ): Promise<(AudioBuffer & { loop?: [number, number] }) | null> {
    const cached = this.buffers.get(key)
    if (cached) return cached
    const ctx = this.ctx
    if (!ctx) return null
    // 워커를 포기했으면 읽을 필요도 없다 — 소리 없이 게임은 돈다
    if (this.workerDead) return null

    const index = await this.getIndex()
    const meta = index.songs[song]
    if (!meta) return null
    const bank = index.banks[meta.bank]
    if (!bank) return null
    const wars = extra?.warOverride === undefined
      ? bank.wars
      : [extra.warOverride, null, null, null]

    const [seq, bnk, ...war] = await Promise.all([
      this.file(`seq/${String(song)}.bin`),
      this.file(`bnk/${String(meta.bank)}.bin`),
      ...wars.map((w) => (w === null ? Promise.resolve(null) : this.file(`war/${String(w)}.bin`))),
    ])

    const worker = this.getWorker()
    if (!worker) return null
    const id = ++this.seq
    const reply = await new Promise<RenderReply>((resolve) => {
      this.pending.set(id, resolve)
      // ⚠️ **캐시된 버퍼를 그대로 넘기고, 전송 목록은 달지 않는다.** `postMessage`는
      // 전송 목록이 없으면 스스로 복제하므로 여기서 `slice(0)`로 한 번 더 베끼는 것은
      // 같은 바이트(효과음 하나에 파형 묶음 수 MB)를 두 번 복사할 뿐이었다. 전송
      // 목록을 달면 `files` 캐시의 버퍼가 떨어져 나가 다음 렌더가 빈 버퍼를 읽는다
      const req: RenderRequest = {
        id, seq, bnk, wars: war,
        opts: {
          sampleRate: ctx.sampleRate,
          maxSeconds: extra?.maxSeconds ?? MAX_SECONDS,
          volume: meta.volume,
          transpose: extra?.transpose,
        },
      }
      try {
        worker.postMessage(req)
      } catch (e) {
        // 못 보냈으면 답이 올 리 없다 — 기다리지 않는다
        this.pending.delete(id)
        resolve(failedReply(id, e instanceof Error ? e.message : String(e)))
      }
    })
    if (reply.error || reply.left.length === 0) return null

    const buf = ctx.createBuffer(2, reply.left.length, reply.sampleRate) as
      AudioBuffer & { loop?: [number, number] }
    // 워커에서 온 배열은 `ArrayBufferLike`로 잡힌다. 공유 버퍼가 아닌 것을 안다
    buf.copyToChannel(reply.left as Float32Array<ArrayBuffer>, 0)
    buf.copyToChannel(reply.right as Float32Array<ArrayBuffer>, 1)
    if (reply.loopStart !== null && reply.loopEnd !== null && reply.loopEnd > reply.loopStart) {
      buf.loop = [reply.loopStart / reply.sampleRate, reply.loopEnd / reply.sampleRate]
    }

    this.buffers.set(key, buf)
    this.order.push(key)
    this.evict(key)
    return buf
  }

  /** 종류별로 따로 센다 */
  private evict(keep: string): void {
    for (const [prefix, limit] of [['bgm:', CACHE], ['se:', SHORT_CACHE], ['cry:', SHORT_CACHE]] as const) {
      const mine = this.order.filter((k) => k.startsWith(prefix))
      for (let i = 0; i < mine.length - limit; i++) {
        const drop = mine[i]!
        if (drop === keep) continue
        this.buffers.delete(drop)
        this.order.splice(this.order.indexOf(drop), 1)
      }
    }
  }

  /**
   * 곡을 튼다. 이미 그 곡이면 아무것도 안 한다.
   *
   * 못 틀었으면 `false`다 — 파일을 못 읽었거나 워커가 죽었다. **던지지 않는다**:
   * 부르는 쪽이 거의 다 `void`라 던지면 잡히지 않은 거절로 떠돈다. 부르는 쪽이
   * 다시 틀지 말지를 이 값으로 정한다(`MusicDirector`). 아직 안 깨어나 적어만 둔
   * 것, 펴는 사이 다른 곡으로 바뀌어 그만둔 것은 실패가 아니라 `true`다
   */
  async play(song: number): Promise<boolean> {
    this.want = song
    if (!this.ctx || !this.bus) return true
    if (this.now?.song === song) return true

    let buf: (AudioBuffer & { loop?: [number, number] }) | null = null
    try {
      buf = await this.render(`bgm:${String(song)}`, song)
    } catch { /* 아래에서 실패로 센다 — 소리는 필수가 아니다 */ }
    // 펴는 동안 다른 곡을 요청받았으면 버린다
    if (this.want !== song || !this.ctx || !this.bus) return true
    if (this.now?.song === song) return true
    if (!buf) return false

    const ctx = this.ctx
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.connect(this.bus)
    const source = ctx.createBufferSource()
    source.buffer = buf
    if (buf.loop) {
      source.loop = true
      source.loopStart = buf.loop[0]
      source.loopEnd = buf.loop[1]
    }
    source.connect(gain)
    source.start()
    gain.gain.setTargetAtTime(1, ctx.currentTime, FADE / 3)

    this.stopNow(FADE)
    this.now = { song, source, gain }
    return true
  }

  /** 지금 곡을 서서히 끈다 */
  private stopNow(fade: number): void {
    const old = this.now
    const ctx = this.ctx
    if (!old || !ctx) return
    this.now = null
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 3)
    old.source.stop(ctx.currentTime + fade)
    old.source.onended = () => { old.gain.disconnect() }
  }

  stop(): void {
    this.want = null
    this.stopNow(FADE)
  }

  /**
   * 한 번 울리고 마는 소리. BGM 위에 겹쳐 난다.
   *
   * 여러 개가 동시에 나도 되므로 붙였다 끝나면 떼기만 한다 — BGM처럼 하나만
   * 살아 있을 이유가 없다
   */
  private oneShot(buf: AudioBuffer, gain: number, tag?: Ring, pan = 0): void {
    const ctx = this.ctx, bus = this.bus
    if (!ctx || !bus) { tag?.release(); return }
    const g = ctx.createGain()
    g.gain.value = gain
    // 좌우 (`Sound_PlayPannedEffect` · `Sound_PlayPokemonCryEx`의 −128~127) — 가운데면 끼우지 않는다
    const panner = pan !== 0 && typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, pan / 127))
      g.connect(panner)
      panner.connect(bus)
    } else g.connect(bus)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(g)
    src.onended = () => { g.disconnect(); panner?.disconnect(); tag?.release() }
    src.start()
    // ⚠️ **`onended`만 믿으면 안 된다.** 문맥이 멈춰 있으면(`suspended`) 소스가
    // 영영 안 끝나고, 그러면 아래 `isEffectPlaying`이 영영 참이다. 소리 길이는
    // 이미 알고 있으므로 그만큼 지나면 끝난 것으로 센다
    tag?.by((buf.duration + 0.5) * 1000)
  }

  /** 이 소리가 아직 울리는가 (`Sound_IsEffectPlaying`) */
  isEffectPlaying(song: number): boolean {
    return this.ringing.has(song)
  }

  /** 울음소리가 아직 울리는가 (`Sound_IsPokemonCryPlaying`) */
  isCryPlaying(): boolean {
    return this.cries.has(CRY_SEQ)
  }

  /** 지금 트는 곡. 없으면 null */
  get playing(): number | null {
    return this.now?.song ?? null
  }

  /**
   * 지금 곡의 소리만 줄였다 키운다 (`Sound_FadeOutBGM` · `Sound_FadeInBGM`).
   *
   * 곡을 갈지 않는다 — 컷신이 "곡이 잦아들었다가 되살아난다"를 만드는 자리라
   * 도중에 다시 시작하면 안 된다. 원작 음량은 0~127이다
   *
   * @param volume 0~127
   * @param frames 60분의 1초 단위
   */
  fadeVolume(volume: number, frames: number): void {
    const ctx = this.ctx
    if (!ctx || !this.now) return
    const seconds = Math.max(1, frames) / 60
    // `setTargetAtTime`은 지수라 시상수의 세 배쯤에서 거의 다 간다
    this.now.gain.gain.setTargetAtTime(
      Math.max(0, Math.min(1, volume / 127)), ctx.currentTime, seconds / 3,
    )
  }

  /**
   * 나중에 쓸 소리를 미리 펴 둔다.
   *
   * 메뉴 소리가 뱅크 700을 쓰는데 그 창고가 452KB다 — 처음 커서를 움직일 때
   * 받기 시작하면 **첫 소리를 놓친다.** 나머지 여덟은 창고를 나눠 써서 4KB씩이다
   */
  async prewarm(songs: readonly number[]): Promise<void> {
    // 아직 안 깨어났으면 적어 뒀다가 깨울 때 한다 — 타이틀에서 미리 부를 수 있다
    if (!this.ctx) { for (const s of songs) this.warmQueue.add(s); return }
    for (const song of songs) {
      // 미리 펴기는 못 해도 그만이다 — 낼 때 다시 읽는다. 던지면 `void`로 부른 쪽에서 떠돈다
      try {
        await this.render(`se:${String(song)}`, song, { maxSeconds: SHORT_SECONDS })
      } catch { /* 위와 같다 */ }
    }
  }

  /**
   * 효과음 하나. `pan`은 원작 좌우(−128~127), `pitch`는 원작 높낮이(1/64반음 · `Sound_SetPitchForSequence`)다
   */
  async playEffect(song: number, gain = 1, opts?: { pan?: number, pitch?: number }): Promise<void> {
    if (!this.ctx) return
    // 비가 이미 내리고 있으면 겹쳐 틀지 않는다 — 213번도로의 핸섬 스크립트가 곡을 되돌리며 비 소리를 다시 부른다. 원작은 한 채널을 나눠 써서 안 겹친다
    if (this.weather?.song === song) return
    const done = this.ringing.start(song)
    const pitch = opts?.pitch ?? 0
    // ⚠️ **터져도 놓아 준다.** 여기서 던지면 `void`로 부른 쪽은 아무것도 못
    // 하고, 센 것이 안 돌아와 `WaitSE`가 영영 선다
    let buf = null
    try {
      buf = await this.render(`se:${String(song)}${pitch !== 0 ? `:${String(pitch)}` : ''}`, song, {
        maxSeconds: SHORT_SECONDS, ...(pitch !== 0 ? { transpose: pitch / 64 } : {}),
      })
    } catch { /* 소리만 빠진다 — 게임은 계속 돈다 */ }
    if (!buf) { done.release(); return }
    this.oneShot(buf, gain, done, opts?.pan ?? 0)
  }

  /** 나는 중인 소리를 끊는다 (`Sound_StopEffect`) */
  stopEffect(song: number): void {
    // 이미 붙은 소스를 되찾을 길이 없다. 끝난 것으로만 표시해 `WaitSE`가 안 멎게 한다
    this.ringing.clear(song)
  }

  /**
   * 울음소리를 미리 편다 — 처음 우는 소리가 합성을 기다리느라 1.4초까지 늦었다(2026-10-06 실측 · 등장 울음)
   */
  async prewarmCries(species: readonly number[]): Promise<void> {
    if (!this.ctx) return
    for (const s of species) {
      if (s < 1 || s > MAX_CRY_SPECIES) continue
      try {
        await this.render(`cry:${String(s)}`, CRY_SEQ, { warOverride: s, maxSeconds: SHORT_SECONDS })
      } catch { /* 미리 펴기는 못 해도 그만이다 (`prewarm`) */ }
    }
  }

  /**
   * 울음소리 하나.
   *
   * `SEQ_PV`에 창고만 종족 것으로 갈아 끼운다. 기절할 때는 원작대로 3.5반음
   * 내린다
   */
  async playCry(
    species: number, opts?: { faint?: boolean, defaultChatot?: boolean, pan?: number, volume?: number },
  ): Promise<void> {
    if (!this.ctx) return
    if (species < 1 || species > MAX_CRY_SPECIES) return
    // 페라페는 배운 말이 있으면 그것으로 운다 (`Sound_PlayPokemonCry`의 `SPECIES_CHATOT` 갈래).
    // 기절도 그렇다 — `Sound_CanPlayChatotCry`가 `POKECRY_FAINT`를 받는다(3.5반음을 안 내린다)
    if (species === SPECIES_CHATOT && this.chatot !== null && opts?.defaultChatot !== true) {
      this.playChatot(this.chatot)
      return
    }
    const faint = opts?.faint === true
    const cry = this.cries.start(CRY_SEQ)
    let buf = null
    try {
      buf = await this.render(
        `cry:${String(species)}${faint ? ':faint' : ''}`, CRY_SEQ,
        {
          warOverride: species,
          maxSeconds: SHORT_SECONDS,
          transpose: faint ? FAINT_SEMITONES : undefined,
        },
      )
    } catch { /* 울음소리만 빠진다 */ }
    if (!buf) { cry.release(); return }
    // 음량 0~127 (`Sound_PlayPokemonCryEx`) — 안 주면 가득
    this.oneShot(buf, (opts?.volume ?? 127) / 127, cry, opts?.pan ?? 0)
  }

  /**
   * 도감 울음소리 쪽의 울음 (`POKECRY_POKEDEX_CHORUS`) — 본 목소리에 **코러스 목소리**가 겹치고, 울리는 동안
   * 높낮이 · 좌우 · 코러스 음량을 바꿀 수 있다 (`CryVoice.set`). 합성은 `playCry`와 같은 캐시(`cry:n`)를 쓴다.
   *
   * 페라페도 기본 울음으로 낸다 — 도감은 배운 말이 아니라 종족의 울음을 보여 준다
   */
  async playCryVoice(species: number, tune: CryTune = NO_TUNE): Promise<CryVoice | null> {
    const ctx = this.ctx, bus = this.bus
    if (!ctx || !bus) return null
    if (species < 1 || species > MAX_CRY_SPECIES) return null
    const ring = this.cries.start(CRY_SEQ)
    let buf = null
    try {
      buf = await this.render(`cry:${String(species)}`, CRY_SEQ, { warOverride: species, maxSeconds: SHORT_SECONDS })
    } catch { /* 울음소리만 빠진다 */ }
    if (!buf) { ring.release(); return null }

    const analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null
    const mix = ctx.createGain()
    const mainGain = ctx.createGain()
    const echoGain = ctx.createGain()
    const main = ctx.createBufferSource()
    const echo = ctx.createBufferSource()
    main.buffer = buf
    echo.buffer = buf
    mainGain.connect(mix)
    echoGain.connect(mix)
    if (panner) { mix.connect(panner); panner.connect(analyser) } else mix.connect(analyser)
    analyser.connect(bus)
    main.connect(mainGain)
    echo.connect(echoGain)

    const apply = (t: CryTune): void => {
      main.playbackRate.value = pitchRate(t.pitch)
      echo.playbackRate.value = pitchRate(ECHO_PITCH + t.pitch)
      echoGain.gain.value = Math.max(0, Math.min(127, t.echo)) / 127
      if (panner) panner.pan.value = panValue(t.pan)
    }
    let now: CryTune = { ...tune }
    apply(now)

    let finish: () => void = () => undefined
    const ended = new Promise<void>((resolve) => { finish = resolve })
    let over = false
    const done = (): void => {
      if (over) return
      over = true
      for (const node of [main, echo, mainGain, echoGain, mix, panner, analyser]) node?.disconnect()
      ring.release()
      finish()
    }
    main.onended = done
    main.start()
    echo.start()
    // 문맥이 멈춰 있으면 `onended`가 안 온다 — 소리 길이만큼 지나면 끝난 것으로 센다 (`oneShot`과 같은 이유)
    ring.by((buf.duration / pitchRate(Math.min(0, now.pitch)) + 0.5) * 1000)
    return {
      analyser,
      set: (t) => { now = { ...now, ...t }; if (!over) apply(now) },
      stop: () => {
        if (over) return
        try { main.stop(); echo.stop() } catch { /* 이미 끝났다 */ }
        done()
      },
      ended,
    }
  }

  /**
   * 배운 말을 튼다 (`Sound_Impl_PlayChatotCry`) — 2kHz · 빠르기 1.0~1.25배(`chatotCrySpeed`).
   *
   * 울음소리 칸(`WaitCry`)으로 센다 — 녹음 뒤 스크립트의 `PlayCry SPECIES_CHATOT` · `WaitCry`가
   * 새로 배운 말이 끝날 때까지 선다
   */
  private playChatot(raw: Uint8Array): void {
    const ctx = this.ctx
    if (!ctx) return
    const cry = this.cries.start(CRY_SEQ)
    const samples = chatotBufferSamples(raw)
    const buf = ctx.createBuffer(1, samples.length, CHATOT_BUFFER_RATE)
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
    const bus = this.bus
    if (!bus) { cry.release(); return }
    const g = ctx.createGain()
    g.connect(bus)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = chatotCrySpeed(Math.random())
    src.connect(g)
    src.onended = () => { g.disconnect(); cry.release() }
    src.start()
    cry.by((buf.duration / src.playbackRate.value + 0.5) * 1000)
  }
}

/**
 * 담은 녹음을 트는 버퍼의 빠르기. 2kHz를 **네 칸씩 그대로 늘려** 8kHz로 싣는다 — 브라우저의 버퍼는
 * 3kHz 밑을 못 받고, DS 소리 칩은 샘플 사이를 안 이어서(보간 없음) 계단 그대로가 원작 소리다
 */
const CHATOT_BUFFER_RATE = CHATOT_CRY_RATE * 4

/** 녹음 → 8kHz 버퍼 한 채널 (−1~1) */
function chatotBufferSamples(raw: Uint8Array): Float32Array {
  const pcm = upsampleChatotCry(raw)
  const out = new Float32Array(pcm.length * 4)
  for (let i = 0; i < pcm.length; i++) out.fill(pcm[i]! / 128, i * 4, i * 4 + 4)
  return out
}

/** 워커가 답을 못 한 렌더의 답 — 빈 소리다. `render`가 `error`를 보고 null로 돌린다 */
function failedReply(id: number, error: string): RenderReply {
  return {
    id, left: new Float32Array(0), right: new Float32Array(0),
    sampleRate: 0, loopStart: null, loopEnd: null, stolen: 0, error,
  }
}

/** 울음소리가 쓰는 악보와 악기표. 시험이 본다 */
export const CRY_SOURCE = { seq: CRY_SEQ, bank: CRY_BANK }

/** 게임에 하나뿐이다 */
export const music = new Music()

onAudioUnlock(() => { music.wake() })
// 설정의 음량 (`state/optionsStore` → `audio/lazy`). 읽히기 전에 걸린 값도 여기서 받는다
onMasterVolume((v) => { music.setVolume(v) })
