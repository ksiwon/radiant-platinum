// 날씨가 계속 내는 소리 (PARITY 8.17)
//
// **비는 원작이 정한다.** `overlay005/ov5_021D5EB8.c`의 날씨 표(`Unk_ov5_02201D78`)에서 비(2)의 태스크가 1593(`T_AME`)을,
// 장대비(3)와 뇌우(4)가 1595(`T_OOAME`)를 튼다(`ov5_021DB4B8`). 그치면 `Sound_StopEffect`로 끊는다. 둘 다 악보에 도돌이표가 있어
// 그대로 이어 돌린다.
//
// ⚠️ **눈보라 · 모래바람 · 우박은 원작이 조용하다.** 그 태스크들은 소리를 하나도 안 부르고 SDAT에도 바람 소리가 없다. 3D로 눈과 모래가
// 옆으로 날리는데 아무 소리가 없으면 소리가 빠진 것으로 들려서 여기서 만들어 낸다 — 잡음을 띠로 걸러 센 바람과 약한 바람이
// 번갈아 지나가게 한다. 그냥 내리는 눈(5)과 재 · 혼령 · 안개는 원작대로 조용하다.
import { SFX } from './sfx'

/** 우리가 만들어 내는 소리 */
export type WindKind = 'blizzard' | 'sand' | 'hail'

export interface Ambience {
  /** 같은 이름이면 이어서 돈다 — 비 오는 맵에서 비 오는 맵으로 넘어가도 안 끊긴다 */
  key: string
  gain: number
  /** 롬의 효과음 번호. 없으면 `wind`를 만든다 */
  song?: number
  wind?: WindKind
}

/** 날씨 번호(`constants/overworld_weather.h`) → 소리. 없으면 조용하다 */
export function weatherAmbience(weather: number): Ambience | null {
  switch (weather) {
    case 2: return { key: 'rain', gain: 1, song: SFX.WEATHER_RAIN }
    case 3: case 4: return { key: 'heavyRain', gain: 1, song: SFX.WEATHER_HEAVY_RAIN }
    // 큰눈은 눈보라의 바람을 절반 아래로
    case 6: return { key: 'heavySnow', gain: 0.45, wind: 'blizzard' }
    case 7: return { key: 'blizzard', gain: 1, wind: 'blizzard' }
    case 10: return { key: 'sand', gain: 1, wind: 'sand' }
    case 11: return { key: 'hail', gain: 1, wind: 'hail' }
    default: return null
  }
}

/** 한 바퀴 길이(초). 바람이 세졌다 약해지는 물결이 이 안에서 딱 떨어져야 이음새가 안 들린다 */
export const WIND_SECONDS = 9
/** 끝을 머리에 겹쳐 잇는 길이(초) */
const SEAM = 0.75
/**
 * 만든 소리의 세기(RMS). 롬의 비가 같은 자로 0.028~0.034라(32kHz로 펴서 50ms씩 잰 값) 그보다 조금 여리게 둔다 —
 * 원작에 없는 소리가 곡을 밀어내지 않게
 */
export const WIND_RMS: Readonly<Record<WindKind, number>> = { blizzard: 0.026, sand: 0.022, hail: 0.018 }

interface Band {
  /** 가운데 주파수(Hz)와 바람이 셀 때 올라가는 폭 */
  hz: number
  swing: number
  /** 띠의 좁기. 클수록 휘파람에 가깝다 */
  q: number
  level: number
}

const BANDS: Readonly<Record<WindKind, readonly Band[]>> = {
  blizzard: [
    { hz: 190, swing: 90, q: 0.7, level: 1 },
    { hz: 520, swing: 420, q: 2.6, level: 0.8 },
    { hz: 1700, swing: 900, q: 1.1, level: 0.22 },
  ],
  sand: [
    { hz: 260, swing: 120, q: 0.7, level: 0.7 },
    { hz: 2600, swing: 1100, q: 0.9, level: 0.75 },
    { hz: 5200, swing: 900, q: 0.8, level: 0.3 },
  ],
  hail: [
    { hz: 240, swing: 80, q: 0.7, level: 0.55 },
    { hz: 900, swing: 200, q: 0.8, level: 0.25 },
  ],
}
/** 우박 알이 1초에 떨어지는 수(한쪽 귀) */
const HAIL_PER_SECOND = 34

/** 씨앗이 정해진 난수 — 같은 날씨는 늘 같은 소리다 */
function noise(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1
  }
}

/** 0~1. 한 바퀴에 정수 번 물결치는 셋을 겹친다 — 끝과 처음이 같은 값이다 */
export function gust(phase: number, shift = 0): number {
  const a = (phase + shift) * Math.PI * 2
  const v = Math.sin(a) * 0.5 + Math.sin(a * 2 + 1.3) * 0.3 + Math.sin(a * 5 + 4.1) * 0.2
  return Math.min(1, Math.max(0, 0.5 + v * 0.55))
}

/** 한쪽 귀. 끝을 머리에 겹쳐 이음새를 지운 `WIND_SECONDS`초 */
function channel(kind: WindKind, rate: number, seed: number, shift: number): Float32Array {
  const n = Math.round(WIND_SECONDS * rate)
  const seam = Math.round(SEAM * rate)
  const raw = new Float32Array(n + seam)
  const rnd = noise(seed)
  const bands = BANDS[kind].map((b) => ({ ...b, low: 0, band: 0 }))
  let drop = 0, ring = 0, tone = 0
  for (let i = 0; i < raw.length; i++) {
    const g = gust((i % n) / n, shift)
    const x = rnd()
    let y = 0
    for (const b of bands) {
      // 상태 변수 거르개(TPT가 아닌 챔벌린 꼴) — 가운데 주파수를 표본마다 옮겨도 안 튄다. 안전한 폭은 rate/6까지다
      const f = 2 * Math.sin(Math.PI * Math.min(b.hz + b.swing * g, rate / 6.5) / rate)
      b.low += f * b.band
      b.band += f * (x - b.low - b.band / b.q)
      y += b.band * b.level / Math.sqrt(b.q)
    }
    y *= 0.3 + 0.7 * g
    if (kind === 'hail') {
      // 알 하나는 3~6kHz로 짧게 떤다
      if (Math.abs(rnd()) < HAIL_PER_SECOND / rate) {
        drop = 0.5 + Math.abs(rnd()) * 1.5
        tone = 2 * Math.PI * (3000 + Math.abs(rnd()) * 3000) / rate
        ring = 0
      }
      ring += tone
      y += Math.sin(ring) * drop * 0.6
      drop *= Math.exp(-1 / (rate * 0.004))
    }
    raw[i] = y
  }
  const out = raw.slice(0, n)
  for (let i = 0; i < seam; i++) {
    // 서로 무관한 잡음이라 세기가 고르려면 제곱합이 1이어야 한다
    const t = (i / seam) * Math.PI / 2
    out[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t)
  }
  return out
}

/** 바람 소리 한 바퀴를 좌우로 만든다. 처음과 끝이 이어진다 */
export function renderWind(kind: WindKind, rate: number): { left: Float32Array, right: Float32Array } {
  const left = channel(kind, rate, 0x51f3, 0)
  // 오른쪽은 다른 잡음에 물결을 조금 늦춘다 — 바람이 왼쪽에서 오른쪽으로 지나간다
  const right = channel(kind, rate, 0xa7c1, -0.035)
  let sum = 0
  for (let i = 0; i < left.length; i++) sum += left[i]! * left[i]! + right[i]! * right[i]!
  const k = WIND_RMS[kind] / Math.sqrt(sum / (left.length * 2))
  for (let i = 0; i < left.length; i++) { left[i]! *= k; right[i]! *= k }
  return { left, right }
}
