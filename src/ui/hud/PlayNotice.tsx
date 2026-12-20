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
import * as css from './playNotice.css'

const SAID = {
  recovered: '그래픽 장치가 한 번 끊겼다가 다시 연결됐습니다.',
  slow: '화면이 계속 느려지고 있습니다.',
  saveFailed: '자동 저장을 쓰지 못하고 있습니다.',
} as const

/** 읽어 주는 이름 — 안내마다 다르다. 「오래 한 판」 하나로 두면 자동 저장 실패 · 장치 재연결도 그 이름으로 읽힌다 */
const LABEL = {
  recovered: '그래픽 장치 안내',
  slow: '느려짐 안내',
  saveFailed: '자동 저장 실패 안내',
} as const

/** 할 일 — 자동 저장이 막힌 판은 새로고침이 아니라 리포트 · 파일이 할 일이다 (리포트도 못 쓰면 그 화면이 지금 판을 파일로 내준다) */
const TODO = {
  recovered: '리포트를 쓰고 페이지를 새로고침하면 다시 가벼워집니다.',
  slow: '리포트를 쓰고 페이지를 새로고침하면 다시 가벼워집니다.',
  saveFailed: '리포트를 써 두세요. 리포트도 못 쓰면 그 화면에서 지금 판을 백업 파일로 받을 수 있습니다.',
} as const

export default function PlayNotice() {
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
    <div className={css.box} role="status" aria-label={LABEL[kind]}>
      <span className={css.title}>{SAID[kind]}</span>
      <span>
        {TODO[kind]}
        {ago !== null && ` (자동 저장: ${ago === 0 ? '방금' : `${String(ago)}분 전`})`}
      </span>
      <span className={css.actions}>
        <button
          type="button"
          className={css.button}
          disabled={!canSave}
          onClick={() => { if (whyNotSaveNow() === null) { dismiss(); useMenuStore.getState().open('save') } }}
        >
          리포트 쓰기
        </button>
        <button type="button" className={css.button} onClick={dismiss}>닫기</button>
      </span>
    </div>
  )
}
