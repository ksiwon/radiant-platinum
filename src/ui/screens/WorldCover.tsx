// 세계가 서기를 기다리는 검은 덮개 한 장과 글 한 줄 (`RestoreScreen` · `app/PlayRoute` · `app/App` · `TitleScreen`)
//
// ⚠️ **스토어도 엔진도 안 부른다.** `/play` 조각을 받는 동안에도 그려야 해서 타이틀의 첫 묶음에 든다 — `restoreStore`를 부르면
// three가 딸려 온다 (`app/initialChunk.test`). 넷이 같은 것을 그려야 갈아 끼울 때 한 프레임도 안 끊긴다
import { useEffect, useState, useSyncExternalStore } from 'react'
import { coverEntered, coverLeft, coverProgress, SLOW_MS, subscribeCoverProgress } from '../../scene/coverProgress'
import { useFrontWords } from '../../front/frontLocale'
import { bootKo } from '../../front/words/boot'
import { frontShell } from '../theme/frontShell.css'
import * as css from './restoreScreen.css'

export function WorldCover({ above = false }: { /** 스크립트 막 위에 서는가 */ above?: boolean }) {
  const t = useFrontWords('boot', bootKo)
  const progress = useSyncExternalStore(subscribeCoverProgress, coverProgress, coverProgress)
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const been = coverEntered(performance.now())
    const timer = setTimeout(() => { setSlow(true) }, Math.max(0, SLOW_MS - been))
    return () => { clearTimeout(timer); coverLeft(performance.now()) }
  }, [])
  return (
    <div className={`${above ? css.coverAbove : css.cover} ${frontShell}`} role="status" aria-live="polite" data-world-cover>
      <div className={css.waiting}>
        <p className={css.waitingText}>{t.building}</p>
        {/* 자리를 늘 잡아 둔다 — 4초 뒤에 막대가 나올 때 글이 밀리지 않는다 */}
        <div className={slow ? css.progress : css.progressHidden} aria-live="off">
          <div className={css.track}>
            {progress === null
              ? <div className={css.roam} />
              : <div className={css.fill} style={{ width: `${String(Math.round((progress.done / progress.total) * 100))}%` }} />}
          </div>
          <span className={css.count}>{progress === null ? '' : `${String(progress.done)} / ${String(progress.total)}`}</span>
        </div>
      </div>
    </div>
  )
}
