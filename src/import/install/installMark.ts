// 「이 브라우저에 설치한 적이 있다」는 표시 (IMPORT.md §8)
//
// ⚠️ **설치본이 통째로 사라지면 처음 온 사람과 구별이 안 됐다.** 설치 기록(`install.json`)은 설치본과 같은 OPFS에 있어서
// 브라우저가 공간을 비우며 그것을 지우면 기록도 같이 없어진다. 그러면 「아직 설치하지 않았습니다」가 떴고, 사람은 왜
// 또 설치하라는지 알 길이 없었다. 그래서 설치본 밖(localStorage)에 날짜 하나를 따로 남긴다.
//
// 날짜만 남긴다 — 고른 파일의 이름도 롬의 언어도 적지 않는다. 사이트 데이터를 통째로 지우면 이 표시도 없어진다:
// 그때는 확실히 알 수 없으므로 설치 화면이 물어 온 사람에게만 까닭을 보여 준다
import { INSTALL_MARK_KEY, PERSIST_ASKED_KEY } from '../../state/storageNames'
import { requestPersist } from './storage'

/** 설치했던 날(`2026-12-27`). 표시가 없거나 저장소가 막혔으면 null */
export function installMark(): string | null {
  try {
    const at = localStorage.getItem(INSTALL_MARK_KEY)
    return at !== null && /^\d{4}-\d\d-\d\d$/.test(at) ? at : null
  } catch { return null }
}

/** 처음 한 번만 적는다. 저장소가 막혀 있으면 아무 일도 없다 */
export function markInstalled(now: Date = new Date()): void {
  if (installMark() !== null) return
  const two = (n: number): string => String(n).padStart(2, '0')
  const at = `${String(now.getFullYear())}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  try { localStorage.setItem(INSTALL_MARK_KEY, at) } catch { /* 표시가 없어도 게임은 열린다 */ }
}

/** 저장 보호를 청하면 허락 창을 띄우는 브라우저인가. 크로미움 · 사파리는 묻지 않고 스스로 정한다 */
const promptsForPersist = (): boolean => typeof navigator !== 'undefined' && /firefox\//i.test(navigator.userAgent)

/**
 * 설치본을 브라우저가 지우지 않게 청한다 (`navigator.storage.persist`) — 게임을 열 때와 타이틀의 단추에서 부른다.
 *
 * 설치할 때 한 번 청하는 것으로는 모자랐다. 그때 거절된 사람과 이 청이 생기기 전에 설치한 사람은 내내 보호가 없었다.
 *
 * ⚠️ **허락 창을 띄우는 브라우저(파이어폭스)에서는 단추를 누른 때에만, 한 번만 청한다.** 화면이 뜨자마자 창이 뜨면 무엇을
 * 묻는지 모르고, 거절한 사람에게 켤 때마다 또 묻게 된다
 */
export async function protectInstall(pressed: boolean): Promise<void> {
  const api = typeof navigator === 'undefined' ? undefined : navigator.storage
  // 개발판은 설치본이 없어 표시도 없다 — 지킬 것이 없으면 청하지 않는다
  if (typeof api?.persisted !== 'function' || installMark() === null || promptsForPersist() !== pressed) return
  if (pressed) {
    // ⚠️ 허락 창은 누른 그 자리에서 청해야 뜬다 — 이미 보호됐는지 먼저 기다리지 않는다 (보호됐으면 청해도 안 묻는다)
    try {
      if (localStorage.getItem(PERSIST_ASKED_KEY) !== null) return
      localStorage.setItem(PERSIST_ASKED_KEY, '1')
    } catch { return }
    await requestPersist()
    return
  }
  if (!await api.persisted().catch(() => true)) await requestPersist()
}
