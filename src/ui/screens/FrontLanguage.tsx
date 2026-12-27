// 앞 화면의 언어를 고르는 자리 — 타이틀과 설치 첫 화면에 선다 (`front/frontLocale`)
//
// 언어 이름은 늘 그 언어로 적는다 — 못 읽는 화면에서 제 언어를 찾는 자리다.
// 게임 글의 언어(설정의 「언어」)는 여기서 안 바뀐다: 그쪽은 설치한 롬이 정한다
import { useState } from 'react'
import {
  chooseFrontLocale, FRONT_LOCALE_NAMES, FRONT_LOCALES, useFrontLocale, useFrontWords, type FrontLocale,
} from '../../front/frontLocale'
import { bootKo } from '../../front/words/boot'
import * as css from './frontLanguage.css'

export function FrontLanguage({ tabbable = true }: {
  /** 타이틀은 제 키 커서가 있어 브라우저 포커스를 안 돌린다 */
  tabbable?: boolean
}) {
  const t = useFrontWords('boot', bootKo)
  const locale = useFrontLocale()
  const [failed, setFailed] = useState(false)
  const choose = (next: FrontLocale): void => {
    setFailed(false)
    void chooseFrontLocale(next).then((ok) => { setFailed(!ok) })
  }
  return (
    <span className={css.root} role="group" aria-label={t.language}>
      {failed && <span className={css.failed} role="status">{t.languageFailed}</span>}
      {FRONT_LOCALES.map((it) => (
        <button
          key={it}
          type="button"
          lang={it}
          tabIndex={tabbable ? undefined : -1}
          aria-pressed={it === locale}
          className={it === locale ? `${css.pick} ${css.on}` : css.pick}
          onClick={() => { choose(it) }}
        >
          {FRONT_LOCALE_NAMES[it]}
        </button>
      ))}
    </span>
  )
}
