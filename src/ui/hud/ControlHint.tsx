// 화면 구석의 조작 쪽지.
//
// 원작은 **아래 화면에 쓸 수 있는 버튼이 늘 떠 있다** — 그래서 조작을 외울
// 필요가 없었다(`rowan_intro` 4번이 그것을 설명한다). 우리에게는 그 화면이
// 없으니 그 자리를 이 쪽지가 맡는다.
//
// ⚠️ **판을 늘어놓지 않는다.** 접혀 있을 때는 알약 하나고, 펴야 목록이 뜬다.
// 키는 `BINDINGS`에서 온다 (`engine/input/controlLegend`) — 손으로 적으면 키를
// 바꾼 날부터 거짓말이 된다.
import { useEffect, useMemo, useState } from 'react'
import { controlRows, LEGEND_TOGGLE } from '../../engine/input/controlLegend'
import { PAD_NAMES } from '../../engine/input/gamepad'
import { keyLabel } from '../../engine/input/keyNames'
import { typingInto } from '../../engine/input/keys'
import { useBattleStore } from '../../state/battleStore'
import { useMenuStore } from '../../state/menuStore'
import { useGameLocale } from '../../state/optionsStore'
import { useRestoreStore } from '../../state/restoreStore'
import { usePad } from '../common/usePad'
import * as css from './controlHint.css'

/** 접힌 알약에 적는 말 */
const TITLE: Readonly<Record<string, string>> = {
  ko: '조작', en: 'Controls', ja: 'そうさ',
}

/**
 * 접힌 알약의 글자 — 「조작 [G]」.
 *
 * ⚠️ **여는 키를 같이 적는다** (I-p01-14). 한때 「조작 ?」뿐이라 어느 키로 펴는지
 * 화면만 보고는 몰랐다. 키 이름은 쪽지의 줄들과 같은 `keyLabel`에서 오고,
 * `LEGEND_TOGGLE`의 **첫 키**만 적는다 — 둘째(`F1`)는 자판을 모르는 손을 위한
 * 덤이라 글자 몇 자짜리 알약에 「또는」을 늘어놓지 않는다
 */
export function chipLabel(locale: string): string {
  const title = TITLE[locale] ?? TITLE.ko ?? ''
  const key = LEGEND_TOGGLE[0]
  return key === undefined ? title : `${title} [${keyLabel(key)}]`
}

export function ControlHint() {
  const [open, setOpen] = useState(false)
  const locale = useGameLocale()
  const pad = usePad()
  const rows = useMemo(() => controlRows(locale), [locale])
  // 메뉴·배틀은 저마다 제 안내를 들고 있고 화면도 빽빽하다 — 그때는 비켜 준다
  const busy = useMenuStore((s) => s.stack.length > 0)
  const battling = useBattleStore((s) => s.phase !== 'off')

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (typingInto(e.target) || e.ctrlKey || e.metaKey || e.altKey || !LEGEND_TOGGLE.includes(e.code)) return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])

  if (busy || battling) return null
  return (
    <div className={css.wrap}>
      <button
        type="button"
        className={open ? css.chipOpen : css.chip}
        aria-expanded={open}
        aria-keyshortcuts={LEGEND_TOGGLE.map(keyLabel).join(' ')}
        // ⚠️ **마우스로 누른 뒤 포커스를 놓는다** (카탈로그 B2). 남아 있으면 필드에서 대사를 넘기는 Enter가 이 단추도 눌러 —
        // Enter는 `GAME_KEYS`가 아니라 기본 동작이 안 막힌다 — 말을 걸 때마다 조작 안내가 열렸다 닫혔다 한다. 키보드로 누른 것
        // (`detail === 0`)은 그대로 둔다
        onClick={(e) => { if (e.detail > 0) e.currentTarget.blur(); setOpen((v) => !v) }}
      >
        {chipLabel(locale)}
      </button>
      {open && (
        <div className={css.panel} role="table" aria-label={TITLE[locale] ?? TITLE.ko}>
          {rows.map((row, i) => (
            <div key={row.what} style={{ display: 'contents' }} role="row">
              <span className={css.keys} role="cell">{pad ? `${row.keys} · ${PAD_NAMES[i] ?? ''}` : row.keys}</span>
              <span className={css.what} role="cell">{row.what}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** 저장한 자리를 세우는 덮개(`RestoreScreen`)보다 앞에 서므로 그동안은 안 그린다 */
export function ControlHintWhenOpen() {
  const covered = useRestoreStore((s) => s.phase === 'idle' || s.phase === 'loading')
  return covered ? null : <ControlHint />
}
