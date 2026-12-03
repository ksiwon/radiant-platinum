// 읽기 전용 탭 안내 — 다른 탭이 이미 저장소를 쥐고 있을 때 한 줄 (`state/writerLock`)
//
// ⚠️ **메뉴 · 대사 · 배틀 위에서도 안 숨긴다.** 저장 화면이 떠 있을 때 가장 필요한 말이다. 쥔 탭이 닫히면 이 탭이
// 이어받아 띠가 스스로 사라진다.
//
// ⚠️ **이어받지 못하는 탭이 있다 — 옛 판 탭이다** (`isStaleTab` · REPAIR §185). 기다리는 동안 쥔 탭이 진행을 저장했으면
// 이 탭의 판은 그보다 옛것이라, 쥔 탭이 닫혀도 쓰는 탭이 되지 않는다. 그때는 띠가 안 사라지고 할 일이 바뀐다 — 새로고침이다.
// 이 탭에서 걸어온 만큼은 저장소에 못 쓰지만 버리지는 않는다: 리포트 화면이 못 쓴 판을 파일로 내준다 (`ui/menu/SaveScreen`)
import { useSyncExternalStore } from 'react'
import { isReadOnlyTab, isStaleTab, subscribeWriter } from '../../state/writerLock'
import * as css from './writerTabNotice.css'

export default function WriterTabNotice() {
  const readOnly = useSyncExternalStore(subscribeWriter, isReadOnlyTab)
  const stale = useSyncExternalStore(subscribeWriter, isStaleTab)
  if (!readOnly) return null
  if (stale) {
    return (
      <div className={css.box} role="status" aria-label="다른 탭 안내">
        <span className={css.title}>다른 탭에서 더 최근 진행을 저장했습니다.</span>
        <span>
          이 탭은 옛 판이라 저장하지 않습니다. 새로고침하면 최신 판으로 이어집니다.
          이 탭에서 한 진행을 남기려면 먼저 메뉴의 리포트에서 백업 파일로 받아 두세요.
        </span>
        {/* 새로 뜬 문서는 `/play`의 문지기(`app/coldEntry`)가 받는다 — 리포트가 더 최근이면 거기서 잇고, 자동 저장이
            더 최근이면 타이틀이 묻는다 */}
        <span className={css.actions}>
          <button type="button" className={css.button} onClick={() => { globalThis.location.reload() }}>
            새로고침
          </button>
        </span>
      </div>
    )
  }
  return (
    <div className={css.box} role="status" aria-label="다른 탭 안내">
      <span className={css.title}>다른 탭에서 이미 게임이 열려 있습니다.</span>
      <span>이 탭에서는 저장하지 않습니다. 그 탭을 닫으면 이 탭이 이어받습니다.</span>
    </div>
  )
}
