// 필드 구석 안내 — 느려짐 · 그래픽 장치 재연결은 「리포트를 쓰고 새로고침하세요」, 자동 저장 실패는 「리포트를 써 두세요」 (`scene/autosave`)
//
// ⚠️ **장치는 여전히 끊길 수 있다.** 맵을 오가며 쌓이던 GPU 메모리는 놓게 됐지만(REPAIR §149) 브라우저 · 드라이버가 장치를 잃는 길은
// 남는다. 탭이 죽기 전에 사람에게 알린다.
// 원인을 단정하지 않는다 — 보이는 것(느려짐 · 그래픽이 끊겼다 돌아옴 · 오래 함)과 할 일만 적는다.
//
// ⚠️ **「리포트 쓰기」는 리포트를 쓸 수 있는 순간에만 눌린다** (`whyNotSaveNow`). 배틀 · 스크립트 중에 리포트 화면을
// 열면 원작에 없는 저장 시점이 생긴다
import { useEffect, useState } from 'react'
import { usePlayNotice, whyNotSaveNow } from '../../scene/autosave'
import { useMenuStore } from '../../state/menuStore'
import { useFrontWords } from '../../front/frontLocale'
import { fieldKo } from '../../front/words/field'
import { frontShell } from '../theme/frontShell.css'
import * as css from './playNotice.css'

export default function PlayNotice() {
  const t = useFrontWords('field', fieldKo)
  const kind = usePlayNotice((s) => s.kind)
  const savedAt = usePlayNotice((s) => s.savedAt)
  const dismiss = usePlayNotice((s) => s.dismiss)
  const [canSave, setCanSave] = useState(false)

  useEffect(() => {
    if (kind === null) return
    const tick = (): void => { setCanSave(whyNotSaveNow() === null) }
    tick()
    const id = setInterval(tick, 500)
    return () => { clearInterval(id) }
  }, [kind])

  if (kind === null) return null
  const ago = savedAt === null ? null : Math.max(0, Math.round((Date.now() - savedAt) / 60_000))
  return (
    <div className={`${css.box} ${frontShell}`} role="status" aria-label={{ recovered: t.recoveredLabel, slow: t.slowLabel, saveFailed: t.saveFailedLabel }[kind]}>
      <span className={css.title}>{t[kind]}</span>
      <span>
        {/* 자동 저장이 막힌 판은 새로고침이 아니라 리포트 · 파일이 할 일이다 — 리포트도 못 쓰면 그 화면이 지금 판을 파일로 내준다 */}
        {kind === 'saveFailed' ? t.saveNow : t.refresh}
        {ago !== null && (ago === 0 ? t.autoJustNow : t.autoAgo(ago))}
      </span>
      <span className={css.actions}>
        <button
          type="button"
          className={css.button}
          disabled={!canSave}
          onClick={() => { if (whyNotSaveNow() === null) { dismiss(); useMenuStore.getState().open('save') } }}
        >
          {t.save}
        </button>
        <button type="button" className={css.button} onClick={dismiss}>{t.close}</button>
      </span>
    </div>
  )
}
