// 오디오 언락 게이트 골격 (PLAN §11.1) — 첫 제스처에서 resume
let ctx: AudioContext | null = null

export function getAudioContext(): AudioContext {
  if (!ctx) ctx = new AudioContext()
  return ctx
}

/**
 * 첫 제스처가 들어오면 부를 것들.
 *
 * 음악이 여기를 직접 부르면 서로를 import 하게 된다 — 등록만 받는다
 */
const woken: (() => void)[] = []
let already = false

export function onAudioUnlock(fn: () => void): void {
  if (already) { fn(); return }
  woken.push(fn)
}

export function installAudioUnlock() {
  const resume = () => {
    const c = getAudioContext()
    // 거부(닫힌 문맥 등)가 잡히지 않은 거절로 떠돌지 않게 받는다 — 소리는 필수가 아니다
    if (c.state !== 'running') c.resume().catch(() => undefined)
    already = true
    for (const fn of woken.splice(0)) fn()
  }
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) {
    window.addEventListener(ev, resume, { once: true, passive: true })
  }
  /**
   * 탭을 숨기면 소리를 멈추고, 돌아오면 다시 튼다.
   *
   * ⚠️ **게임 루프는 숨으면 멎는데 BGM은 계속 났다** (`scene/EngineDriver`) — 다른 탭을
   * 보는 동안 곡이 혼자 흘렀다. 문맥째 `suspend`하면 곡 · 효과음이 그 자리에 선다.
   *
   * 돌아올 때의 `resume`은 iOS의 `interrupted`(전화 · 다른 앱 소리에 문맥이 뺏긴 것)도
   * 되살린다. **첫 제스처 전에는 아무것도 안 한다** — 그때는 음악이 아직 안 깨어나
   * 멈출 소리가 없고, 여기서 멈춘 문맥을 돌아올 때 되살릴 근거도 없다
   */
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !already) return
    if (document.hidden) {
      if (ctx.state === 'running') ctx.suspend().catch(() => undefined)
    } else if (ctx.state !== 'running') {
      ctx.resume().catch(() => undefined)
    }
  })
}
