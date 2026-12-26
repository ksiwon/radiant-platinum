// 게임패드 — 패드의 단추를 **같은 일을 하는 키**로 바꿔 보낸다.
//
// 필드 · 메뉴 · 배틀 · 타이틀 · 포켓치가 저마다 `keydown`을 듣는다. 패드를 따로 읽게 하면 그 자리마다 한 벌씩 더 생기므로,
// 여기서 키 사건을 만들어 창에 흘린다. 무엇이 무슨 키인지는 `BINDINGS`에서 읽는다.
//
// ⚠️ **패드가 꽂힌 뒤에만 돈다.** 브라우저는 패드의 단추를 사건으로 안 주고 물어봐야 준다. 안 꽂은 사람에게는 매 프레임 묻는 값도 안 든다.
//
// ⚠️ 이 모듈은 `worldState`를 안 잡는다(`keys.ts`와 같은 까닭 — 첫 화면 예산). 오른쪽 막대의 시선은 `setPadLook`으로 받는다
import { keyLabel } from './keyNames'
import { BINDINGS } from './keys'

/** 단추 자리(표준 배치) → 키. 이름은 엑스박스 패드의 것이다 */
const BUTTONS: Readonly<Record<number, string>> = {
  0: BINDINGS.interact[0]!,
  1: BINDINGS.cancel[0]!,
  2: BINDINGS.register[0]!,
  3: BINDINGS.menu[0]!,
  4: BINDINGS.poketchPrev[0]!,
  5: BINDINGS.poketchNext[0]!,
  6: BINDINGS.gear[0]!,
  7: BINDINGS.run[0]!,
  8: BINDINGS.poketch[0]!,
  9: BINDINGS.menu[0]!,
  11: BINDINGS.view[0]!,
  12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight',
}

/** 조작 쪽지의 줄 차례(`controlLegend`)대로 부르는 패드 단추 이름. 언어와 상관없다. L은 왼쪽 막대, R3은 오른쪽 막대를 누르는 것이다 */
export const PAD_NAMES: readonly string[] = ['L', 'RT', 'A', 'B', 'Y', 'X', 'LT', 'Back', 'LB RB', 'R3']

/** 단추 자리 → 단추에 적힌 글자. 방향은 화살표 그대로 둔다 */
const FACES: Readonly<Record<number, string>> = {
  0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'Back', 11: 'R3',
}
const FACE_OF: ReadonlyMap<string, string> = new Map([
  ...Object.entries(FACES).map(([at, face]): [string, string] => [keyLabel(BUTTONS[Number(at)] ?? ''), face]),
  // 결정과 취소는 자판에 키가 여럿이다. 안내는 그 가운데 Z · X를 적는다
  ...BINDINGS.interact.map((code): [string, string] => [keyLabel(code), 'A']),
  ...BINDINGS.cancel.map((code): [string, string] => [keyLabel(code), 'B']),
])
/** 화면에 적힌 키 이름(「Z」)을 패드 단추 이름(「A」)으로. 패드에 없는 키면 그대로 준다 */
export const padFace = (label: string): string => FACE_OF.get(label) ?? label

/** 왼쪽 막대를 이만큼 밀어야 방향으로 친다 */
const TILT = 0.5
/** 오른쪽 막대의 헐거움 */
const SLACK = 0.18
/** 누르고 있을 때 되풀이하기 시작하는 때와 간격(ms) — 자판의 자동 반복과 비슷하게 */
const REPEAT_AFTER = 380
const REPEAT_EVERY = 70
const REPEATS: ReadonlySet<string> = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'])

/** 읽는 데 쓰는 것만 추린 패드 */
interface PadLike {
  readonly buttons: readonly { readonly pressed: boolean }[]
  readonly axes: readonly number[]
}

/** 지금 눌린 것들을 키로. 막대는 네 방향 가운데 센 쪽 하나, 비스듬하면 둘이다 */
export function padCodes(pad: PadLike): Set<string> {
  const out = new Set<string>()
  pad.buttons.forEach((b, i) => { const code = BUTTONS[i]; if (b.pressed && code !== undefined) out.add(code) })
  const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0
  if (x > TILT) out.add('ArrowRight')
  if (x < -TILT) out.add('ArrowLeft')
  if (y > TILT) out.add('ArrowDown')
  if (y < -TILT) out.add('ArrowUp')
  return out
}

/** 보낼 키 사건 */
interface PadEvent { type: 'keydown' | 'keyup', code: string, repeat: boolean }

/** 지난번과 견주어 무엇이 눌리고 떼였는가. 방향은 누르고 있으면 되풀이한다 */
export class PadKeys {
  private readonly down = new Map<string, number>()

  step(now: Set<string>, ms: number): PadEvent[] {
    const out: PadEvent[] = []
    for (const code of [...this.down.keys()]) {
      if (now.has(code)) continue
      this.down.delete(code)
      out.push({ type: 'keyup', code, repeat: false })
    }
    for (const code of now) {
      const next = this.down.get(code)
      if (next === undefined) {
        this.down.set(code, ms + REPEAT_AFTER)
        out.push({ type: 'keydown', code, repeat: false })
      } else if (REPEATS.has(code) && ms >= next) {
        this.down.set(code, ms + REPEAT_EVERY)
        out.push({ type: 'keydown', code, repeat: true })
      }
    }
    return out
  }
}

/** 여기서 만든 사건. 사람 키를 잠그는 자리(`useMenuKeys`의 `pilotOnly`)가 이것도 사람 손으로 친다 */
const made = new WeakSet<Event>()
export const isPadEvent = (e: Event): boolean => made.has(e)

let look: ((x: number, y: number) => void) | null = null
/** 오른쪽 막대를 받을 곳(−1~1을 초로 곱한 값). 1인칭 시선이다 */
export function setPadLook(fn: ((x: number, y: number) => void) | null): void {
  look = fn
}

let connected = false
export const padConnected = (): boolean => connected

const watchers = new Set<() => void>()
/** 패드가 꽂히거나 빠질 때 부른다. 떠 있는 안내가 그 자리에서 이름을 바꾼다 */
export function subscribePad(fn: () => void): () => void {
  watchers.add(fn)
  return () => { watchers.delete(fn) }
}
function setConnected(on: boolean): void {
  if (connected === on) return
  connected = on
  for (const fn of watchers) fn()
}

const curve = (v: number): number => Math.abs(v) < SLACK ? 0 : Math.sign(v) * ((Math.abs(v) - SLACK) / (1 - SLACK)) ** 2

/** 앱이 뜰 때 한 번 */
export function attachGamepad(target: Window = window): void {
  if (typeof target.navigator.getGamepads !== 'function') return
  const keys = new PadKeys()
  let raf = 0
  let last = 0
  const send = (events: readonly PadEvent[]): void => {
    for (const { type, code, repeat } of events) {
      const e = new KeyboardEvent(type, { code, repeat, bubbles: true, cancelable: true })
      made.add(e)
      target.dispatchEvent(e)
    }
  }
  const tick = (ms: number): void => {
    // 표준 배치가 아닌 장치(핸들 · 조이스틱)는 단추 번호의 뜻이 달라 안 읽는다
    const pads = target.navigator.getGamepads().filter((p) => p !== null && p.connected && p.mapping === 'standard')
    setConnected(pads.length > 0)
    if (!connected) { send(keys.step(new Set(), ms)); raf = 0; return }
    raf = target.requestAnimationFrame(tick)
    const dt = Math.min(0.1, (ms - last) / 1000)
    last = ms
    // 다른 창을 보는 동안 누른 것은 이 게임의 것이 아니다
    if (!target.document.hasFocus()) { send(keys.step(new Set(), ms)); return }
    const now = new Set<string>()
    for (const pad of pads) {
      if (pad === null) continue
      for (const code of padCodes(pad)) now.add(code)
      const x = curve(pad.axes[2] ?? 0), y = curve(pad.axes[3] ?? 0)
      if (look !== null && (x !== 0 || y !== 0)) look(x * dt, y * dt)
    }
    send(keys.step(now, ms))
  }
  target.addEventListener('gamepadconnected', () => {
    if (raf === 0) { last = performance.now(); raf = target.requestAnimationFrame(tick) }
  })
}
