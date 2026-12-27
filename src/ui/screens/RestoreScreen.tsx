// 저장한 자리를 세우는 동안, 그리고 못 세웠을 때 (야간 실행서 N1)
//
// ⚠️ **이 화면이 없으면 두 가지가 똑같이 보인다.** 격자를 기다리는 것과
// 못 받은 것 — 둘 다 화면이 안 움직인다. 앞은 기다리면 끝나고 뒤는 사람이
// 골라야 끝난다.
//
// ⚠️ **아직 아무것도 안 열린 동안(`idle`)에도 덮는다.** 무대 조각과 원작 자료가 오기 전이라 복원이 시작도 안 했는데, 그 몇 초를
// 비워 두어 파란 배경과 모델 자리를 채우던 알약이 다 보였다. 「이어하기」를 누른 순간부터 땅이 다 서서 밝아지기 직전까지
// (`resumeCoverUp`) 같은 덮개 한 장이 이어진다 — 그 앞은 `app/App` · `app/PlayRoute`가 같은 `WorldCover`를 그린다.
//
// ⚠️ **여기서 게임을 저장하지 않는다.** 실패한 자리는 「저장한 곳이 아닌
// 데」이므로 그것을 리포트로 구우면 진행을 덮는다. 저장해 둔 리포트는 그대로
// 있고, 「다시 해 보기」는 그것을 다시 읽는 일이다.
//
// ⚠️ **원인을 단정하지 않는다.** 우리가 아는 것은 던져진 오류의 글 한 줄뿐이다
// (`RendererTrouble`과 같은 잣대).
import { useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { resumeCoverUp, subscribeCoverUp, warpCoverSlow } from '../../scene/resumeCover'
import { restoreRetry, useRestoreStore } from '../../state/restoreStore'
import { useFrontWords } from '../../front/frontLocale'
import { fieldKo } from '../../front/words/field'
import { frontShell } from '../theme/frontShell.css'
import * as css from './restoreScreen.css'
import { WorldCover } from './WorldCover'

export function RestoreScreen() {
  const t = useFrontWords('field', fieldKo)
  const navigate = useNavigate()
  const phase = useRestoreStore((s) => s.phase)
  const reason = useRestoreStore((s) => s.reason)

  const building = useSyncExternalStore(subscribeCoverUp, () => resumeCoverUp() || warpCoverSlow())

  // 땅이 다 설 때까지는 검은 막(`FadeOverlay`)도 쥐고 있다. 글이 그 밑에 깔려 사라지지 않게 그 위에 선다 — 걷히면 막이 이어받아 밝힌다
  if (phase === 'ready') return building ? <WorldCover above /> : null
  // 창을 안 띄운다 — 아직 아무 일도 안 일어났고, 고를 것도 없다.
  // 덮개만으로 「저장한 곳이 아닌 세계」를 가리는 것이 이 상태의 전부다
  if (phase === 'idle' || phase === 'loading') return <WorldCover />

  return (
    <div className={`${css.over} ${frontShell}`} role="alertdialog" aria-modal="true" aria-labelledby="rp-restore-title">
      <div className={css.panel}>
        <h2 id="rp-restore-title" className={css.title}>{t.restoreTitle}</h2>
        <p className={css.body}>
          {t.restoreBody}
        </p>
        {reason !== null && reason !== '' && (
          // 던져진 말을 그대로 옮긴다. 다듬으면 제보가 쓸모없어진다
          <pre className={css.detail}>{reason}</pre>
        )}
        <div className={css.row}>
          <button
            type="button"
            className={css.primary}
            onClick={() => { restoreRetry.run?.() }}
          >
            {t.restoreRetry}
          </button>
          {/*
            ⚠️ **나갈 길이 있어야 한다.** 같은 자료가 계속 안 오면 「다시 해
            보기」만으로는 사람이 할 수 있는 일이 없다
          */}
          <button
            type="button"
            className={css.button}
            onClick={() => { void navigate('/') }}
          >
            {t.toTitle}
          </button>
        </div>
      </div>
    </div>
  )
}
