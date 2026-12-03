// 「3D 다시 세우기」가 끝나지 않을 때의 시간 초과 — **화면이 보이는 동안만** 센다 (REPAIR §184)
//
// 다시 세우기는 첫 프레임이 실제로 나가야 끝난다(`state/rendererStore`의 `markPresented` — 부르는 자리는
// `scene/EngineDriver`의 프레임 콜백 하나다). 숨은 탭에서는 브라우저가 프레임 콜백을 안 돌리므로 그 첫 프레임이 못 나간다.
// 그런데 시간 초과는 벽시계로만 세고 있어서, 탭이 숨은 채 장치를 잃으면(절전에서 깨어남 · 다른 탭을 보는 중) 자동 복구가
// 늘 「시간 초과로 실패」가 되고, 돌아온 사람은 멀쩡히 다시 설 수 있었던 판에서 오류 창을 본다.
//
// ⚠️ 위는 **코드를 읽어 따진 것이다.** 브라우저에서 숨은 탭으로 장치 손실을 일으켜 재 보지는 않았다. 숨은 동안 세지 않는
// 것은 그 짐작이 틀려도 해가 없다 — 보이는 동안의 상한은 그대로다.
//
// 이 모듈은 가볍게 둔다 — `app/App`이 정적으로 잡아 타이틀 첫 청크에 얹힌다.

/** 타이머가 보는 문서의 면 — 시험이 가짜를 세운다 */
type VisibilityDoc = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>

/**
 * 시간 초과를 건다. 끄는 함수를 돌려준다 — 타이머와 리스너를 다 뗀다.
 *
 * - 보이는 동안만 `ms`를 센다
 * - 숨으면 세던 것을 버린다
 * - 다시 보이면 **처음부터 `ms`를 다시** 센다 — 숨기 전에 흐른 만큼을 이어 세지 않는다. 숨은 사이에 장치 사정이
 *   달라졌을 수 있고, 돌아온 사람에게 줄 것은 온전한 한 번의 기다림이다
 * - 한 번 울리면 끝이다. 다시 걸려면 다시 부른다
 */
export function armRecoveryTimeout(doc: VisibilityDoc, ms: number, onTimeout: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let done = false

  const stop = (): void => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const off = (): void => {
    done = true
    stop()
    doc.removeEventListener('visibilitychange', sync)
  }
  function sync(): void {
    stop()
    if (done || doc.hidden) return
    timer = setTimeout(() => {
      off()
      onTimeout()
    }, ms)
  }

  doc.addEventListener('visibilitychange', sync)
  sync()
  return off
}
