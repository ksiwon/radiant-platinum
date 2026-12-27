// 앞 화면의 언어를 고르는 작은 자리 (`FrontLanguage`)
import { style } from '@vanilla-extract/css'
import { vars } from '../theme/contract.css'
import { EDGE, GAP, RADIUS, TEXT } from '../theme/scale'

export const root = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: GAP.tight,
  fontFamily: vars.font.ui,
  fontSize: TEXT.tiny,
})

export const pick = style({
  appearance: 'none',
  padding: `${String(GAP.tight - 1)}px ${String(GAP.small)}px`,
  border: `${String(EDGE.rule)}px solid transparent`,
  borderRadius: RADIUS.cell,
  background: 'none',
  color: vars.ink.dim,
  font: 'inherit',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  selectors: { '&:hover': { color: vars.ink.strong } },
})

/** 지금 언어 */
export const on = style({
  background: vars.pick.face,
  borderColor: vars.pick.edge,
  color: vars.pick.text,
  fontWeight: 700,
})

export const failed = style({ color: vars.state.bad, whiteSpace: 'normal', maxWidth: 260 })
