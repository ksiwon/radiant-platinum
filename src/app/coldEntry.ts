// `/play`의 문지기 — 필드를 세우기 전에 「이 탭이 든 판으로 들어가도 되는가」를 가른다 (REPAIR §180)
//
// `/play`에 닿는 길은 둘이다. 타이틀 · 오프닝이 판을 스토어에 부어 놓고 넘어오는 길(따뜻한 진입)과, 문서가 `/play`에서
// 새로 뜨는 길(찬 진입 — F5 · 탭 크래시 뒤 새로고침 · 북마크 · 오류 창의 다시 켜기)이다. 찬 진입에는 부어 둔 판이 없다.
//
// ⚠️ **한때 찬 진입은 리포트 칸만 읽고 곧바로 필드를 세웠다.** 리포트가 없으면 빈 판(이름 '' · 파티 [])으로 주인공 방에
// 섰고, 그 뒤 첫 자동 저장이 하던 모험의 자동 저장을 덮었다. 리포트가 있어도 옛 리포트 상태가 더 최근 자동 저장을 덮었다.
// 필드가 판을 읽는 자리(`scene/MapStreamer`의 복원)도 리포트를 기다리지 않아서, 리포트가 부어지기 전의 자리를 읽을 수 있었다.
//
// 그래서 **판이 정해지기 전에는 무대도 자동 저장도 안 선다** (`app/PlayRoute`가 이 판정을 지난 뒤에만 필드를 그린다).
//
// ⚠️ **자동 저장을 스스로 붓지 않는다.** 「이어하기는 리포트한 자리」가 원칙이고 자동 저장은 사람이 골라야 열린다
// (`state/report` 머리말). 자동 저장이 더 최근이면 타이틀로 보내 거기서 고르게 한다 — 타이틀의 「이어하기」가 한 번 묻는다.
import { isBlankGame } from '../state/saveStore'

/** 찬 진입이 갈 곳 — 리포트를 부어 필드로, 아니면 타이틀로 */
type ColdEntry = 'report' | 'title'

/**
 * 두 칸의 시각만 보고 정한다 (`state/report`의 `readSaveTimes` — 칸이 없으면 null, 시각 기록 전의 옛 리포트는 0).
 *
 * - 리포트가 없다 → 타이틀. 자동 저장만 있어도 스스로 붓지 않고, 아무것도 없으면 들어갈 판이 없다
 * - 자동 저장이 리포트보다 최근이다 → 타이틀. 리포트로 들어가면 다음 자동 저장이 그 더 최근 칸을 덮는다
 * - 그 밖(리포트가 같거나 더 최근) → 리포트. 「리포트 쓰고 새로고침」(`ui/hud/PlayNotice`)이 이 길이다
 *
 * 부등호는 타이틀과 같다 (`ui/screens/TitleScreen` · `state/saveStore`의 `newerAutosave` — `report >= auto`면 리포트)
 */
export function decideColdEntry(times: { report: number | null, auto: number | null }): ColdEntry {
  if (times.report === null) return 'title'
  if (times.auto !== null && times.auto > times.report) return 'title'
  return 'report'
}

/**
 * 이 탭이 이미 **들어갈 판**을 들고 있는가 — 그러면 문지기가 저장소를 안 묻는다.
 *
 * ⚠️ **`hydrated`만으로 안 정한다.** 그 칸은 「리포트를 한 번 찾아봤다」는 뜻이라 못 찾았을 때도 참이 된다
 * (`saveStore`의 `loadReport`) — 그 스토어는 빈 판이다. 저장에서 부었거나 오프닝이 연 판일 때만 따뜻한 진입이다
 */
export function holdsGame(s: Parameters<typeof isBlankGame>[0] & { hydrated: boolean }): boolean {
  return s.hydrated && !isBlankGame(s)
}

/**
 * 찬 진입 한 번 — 시각을 읽고, 리포트로 갈 판이면 붓는다. 필드를 세워도 되면 'play'.
 *
 * ⚠️ **모르면 타이틀이다.** 저장소가 거부하거나 리포트를 못 부으면(그 사이에 지워졌다 · 이 버전이 못 읽는다) 빈 판으로
 * 필드를 세우지 않는다. 타이틀은 못 읽는 리포트와 남은 백업을 제 말로 알린다
 */
export async function resolveColdEntry(io: {
  readTimes: () => Promise<{ report: number | null, auto: number | null }>
  loadReport: () => Promise<boolean>
}): Promise<'play' | 'title'> {
  try {
    if (decideColdEntry(await io.readTimes()) === 'title') return 'title'
    return await io.loadReport() ? 'play' : 'title'
  } catch {
    return 'title'
  }
}
