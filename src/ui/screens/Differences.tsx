// 「원작과 다른 점」 — 타이틀의 「더보기」가 여는 창.
//
// 일부러 바꾼 것과 넣지 않은 것을 사실만 적는다. 근거는 문서에 있다: 걸음(`actor/player`의 `WALK_SPEED`) · 상대의 판단(PARITY §2.3) ·
// 야생 여덟 종(`battle/wildAdditions`) · 교환 진화(PARITY §12) · 고친 버그(BUGS.md) · 배포(SIWON.md) · 범위 밖(PARITY §9).
//
// ⚠️ **여기는 앱의 말이다.** 글은 `front/words/differences`에 있다. 바꾸는 것이 생기면 세 언어를 같이 고친다
import { Fragment, useRef } from 'react'
import { KeyHints } from '../common/KeyHints'
import { useMenuKeys } from '../menu/useMenuKeys'
import { useFrontWords } from '../../front/frontLocale'
import { differencesKo } from '../../front/words/differences'
import { frontShell } from '../theme/frontShell.css'
import * as win from './appWindow.css'
import * as css from './differences.css'

const SCROLL_STEP = 56

export function Differences({ onClose }: { onClose: () => void }) {
  const t = useFrontWords('differences', differencesKo)
  const list = useRef<HTMLDivElement>(null)
  useMenuKeys({
    cancel: onClose,
    confirm: onClose,
    up: () => { list.current?.scrollBy({ top: -SCROLL_STEP }) },
    down: () => { list.current?.scrollBy({ top: SCROLL_STEP }) },
  })
  return (
    <div className={`${win.over} ${frontShell}`} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className={win.window_}
        style={{ ['--w' as string]: `${String(css.WIDTH)}px`, ['--h' as string]: `${String(css.HEIGHT)}px` }}
      >
        <div className={win.head}><h2 className={win.title}>{t.title}</h2></div>
        <div ref={list} className={css.body}>
          {Object.values(t.groups).map(({ name, items }) => (
            <Fragment key={name}>
              <h3 className={css.group}>{name}</h3>
              <ul className={css.list}>{Object.values(items).map((it) => <li key={it} className={css.item}>{it}</li>)}</ul>
            </Fragment>
          ))}
        </div>
        <div className={win.foot}>
          <span className={win.hint}><KeyHints text={t.keys} /></span>
          <button type="button" className={win.plain} onClick={onClose}>{t.back}</button>
        </div>
      </div>
    </div>
  )
}
