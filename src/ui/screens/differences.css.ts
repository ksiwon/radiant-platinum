// 「원작과 다른 점」 창의 몸. 틀(머리 · 바닥 · 단추)은 `appWindow.css`에서 온다.
import { style } from '@vanilla-extract/css'
import { vars } from '../theme/contract.css'
import { GAP, TEXT } from '../theme/scale'

export const WIDTH = 640
export const HEIGHT = 500

export const body = style({
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  scrollbarWidth: 'thin',
  padding: `${String(GAP.wide)}px ${String(GAP.loose)}px`,
})

export const group = style({
  margin: `${String(GAP.wide)}px 0 ${String(GAP.tight)}px`,
  fontSize: TEXT.small,
  fontWeight: 700,
  color: vars.ink.dim,
  selectors: { '&:first-child': { marginTop: 0 } },
})

export const list = style({ margin: 0, padding: 0, listStyle: 'none' })

export const item = style({
  padding: `${String(GAP.tight)}px 0`,
  fontSize: TEXT.base,
  lineHeight: 1.6,
  color: vars.ink.normal,
  wordBreak: 'keep-all',
})
