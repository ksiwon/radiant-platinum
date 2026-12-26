// 세계가 서기를 기다리는 검은 덮개 한 장과 글 한 줄 (`RestoreScreen` · `app/PlayRoute` · `app/App`)
//
// ⚠️ **스토어도 엔진도 안 부른다.** `/play` 조각을 받는 동안에도 그려야 해서 타이틀의 첫 묶음에 든다 — `restoreStore`를 부르면
// three가 딸려 온다 (`app/initialChunk.test`). 셋이 같은 것을 그려야 갈아 끼울 때 한 프레임도 안 끊긴다
import * as css from './restoreScreen.css'

export function WorldCover({ above = false }: { /** 스크립트 막 위에 서는가 */ above?: boolean }) {
  return (
    <div className={above ? css.coverAbove : css.cover} role="status" aria-live="polite" data-world-cover>
      <p className={css.waiting}>세계를 세우는 중입니다…</p>
    </div>
  )
}
