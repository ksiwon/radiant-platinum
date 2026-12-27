import { createRoot } from 'react-dom/client'
import { BootGate } from './app/BootGate'
import { registerOffline } from './app/offline'
import { attachGamepad } from './engine/input/gamepad'
import { startFront } from './front/frontLocale'
import { startWriterLock } from './state/writerLock'
import { ChunkBoundary } from './ui/screens/ChunkBoundary'

// ⚠️ `<App />`을 곧바로 그리지 않는다. 공개판은 설치본이 있어야 콘텐츠를 부를
// 수 있고, 없으면 앱 셸만으로 된 설치 화면이 떠야 한다 (`app/boot.ts`)
//
// ⚠️ **맨 바깥에도 경계를 둔다** (`ChunkBoundary`). 설치 화면·타이틀의 설정창처럼
// 안쪽 경계가 없는 지연 화면이 청크를 못 받으면 여기서 받는다 — 없으면 루트가
// 통째로 내려가 빈 화면만 남는다. `vite:preloadError`는 듣지 않는다: 거기서
// 새로 고치면 필드의 진행이 말없이 사라진다 (PLAN §4.6)
// 같은 저장소를 쓰는 탭이 둘이면 먼저 뜬 쪽만 쓴다 — 락이 없는 환경에서는 아무 일도 안 한다 (`state/writerLock`)
startWriterLock()
// 패드는 타이틀에서부터 쓴다 — 꽂힌 뒤에만 돈다
attachGamepad()

// ⚠️ **앞 화면의 언어를 정한 뒤에 그린다** (`front/frontLocale`). 한국어면 받을 것이 없어 곧바로 그리고, 영어 · 일본어면
// 그 표를 먼저 받는다 — 한국어로 한 번 떴다가 바뀌지 않게. 표를 못 받아도 한국어로 뜬다
void startFront().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <ChunkBoundary where="app" outermost>
      <BootGate />
    </ChunkBoundary>,
  )
})

// 껐다 켜도, 인터넷이 없어도 열리게 한다. 실패해도 게임은 그대로 돈다
registerOffline()
