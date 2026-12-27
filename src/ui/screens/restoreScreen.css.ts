// 세이브가 가리키는 세계를 세우는 동안 덮는 화면 (야간 실행서 N1).
//
// ⚠️ **스크립트 페이드가 아니다.** 맵을 갈아 끼우는 `enterMap`이 `resetFade`로
// 덮개를 지우므로(`engine/script/fade`), 그 위에 얹은 로딩 화면은 제 손으로
// 사라지지 않는 별개의 것이어야 한다. 그래서 DOM이고, 걷는 것은
// `state/restoreStore`의 상태뿐이다.
//
// ⚠️ **새 창 문법을 들이지 않는다** — 실패 창의 몸은 `rendererTrouble.css.ts`와
// 같다 (DESIGN.md §3).
import { keyframes, style } from '@vanilla-extract/css'
import { vars } from '../theme/contract.css'
import { GAP, RADIUS, TEXT } from '../theme/scale'
import { PICKED, WINDOW, WINDOW_SMALL, scrim } from '../theme/window.css'

/**
 * 덮개.
 *
 * ⚠️ **비쳐 보이면 안 된다.** 아래에 서 있는 것은 아직 저장한 자리가 **아닌**
 * 세계고, 그것이 반쯤 비치면 사람은 거기 서 있는 줄 안다. `scrim`은 반투명이라
 * 배경만 불투명으로 갈아 끼운다.
 *
 * ⚠️ **`RendererTrouble`(100)보다 아래다.** 장치를 잃은 것이 더 큰 일이고,
 * 그때는 이 화면이 무엇을 적든 읽을 수 없다
 */
export const over = style([scrim, { zIndex: 90, background: vars.scrim.black }])

/**
 * 기다리는 동안의 덮개. **밝아지며 나타나지 않는다** — `scrim`의 0.2초 나타나기 동안 뒤의 빈 무대가 비쳤다.
 * `coverAbove`는 땅이 다 서기를 기다리는 동안 스크립트 막(`fadeOverlay` 300) 위에 선다
 */
export const cover = style([over, { animation: 'none' }])
export const coverAbove = style([cover, { zIndex: 301 }])

export const panel = style({
  ...WINDOW,
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.base,
  width: 'min(440px, calc(100vw - 32px))',
  boxSizing: 'border-box',
  padding: `${GAP.wide}px ${GAP.wide}px ${GAP.base}px`,
  fontFamily: vars.font.ui,
})

export const title = style({
  margin: 0,
  fontSize: TEXT.title,
  fontWeight: 700,
  color: vars.ink.strong,
})

export const body = style({
  margin: 0,
  fontSize: TEXT.base,
  lineHeight: 1.6,
  color: vars.ink.normal,
})

/** 기다리는 동안의 글과 막대. 창은 안 띄운다 — 아직 아무 일도 안 일어났다 */
export const waiting = style({
  display: 'grid',
  justifyItems: 'center',
  gap: GAP.base,
  fontFamily: vars.font.ui,
  color: vars.ink.onDark,
})

/** ⚠️ 검은 바탕이라 `ink.dim`으로 적으면 거의 안 읽힌다 — 화면이 멈춘 것으로 보인다 */
export const waitingText = style({ margin: 0, fontSize: TEXT.base, lineHeight: 1.6 })

/** 4초를 넘기면 보이는 진행 (`coverProgress`의 `SLOW_MS`) */
export const progress = style({ display: 'grid', justifyItems: 'center', gap: GAP.tight })
export const progressHidden = style([progress, { visibility: 'hidden' }])
export const track = style({
  position: 'relative',
  overflow: 'hidden',
  width: 'min(220px, 60vw)',
  height: 4,
  borderRadius: RADIUS.cell,
  background: `color-mix(in srgb, ${vars.ink.onDark} 24%, transparent)`,
})
// ⚠️ 너비를 미끄러뜨리지 않는다 — 지형을 푸는 동안 주 스레드가 바빠 반쯤 가다 선다 (11/23인데 4분의 1만 찼다)
export const fill = style({ height: '100%', borderRadius: RADIUS.cell, background: vars.ink.onDark })
const roaming = keyframes({ from: { transform: 'translateX(-100%)' }, to: { transform: 'translateX(400%)' } })
/** 셀 것이 아직 없는 동안 — 오가는 토막 */
export const roam = style({
  width: '25%',
  height: '100%',
  borderRadius: RADIUS.cell,
  background: vars.ink.onDark,
  animation: `${roaming} 1.4s linear infinite`,
})
export const count = style({ minHeight: '1.4em', fontSize: TEXT.small, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' })

/**
 * 브라우저·자료가 준 말 그대로. 번역하거나 다듬지 않는다.
 *
 * ⚠️ **끌어서 고를 수 있어야 한다.** `body`(index.html)와 밑의 `scrim`이 둘 다
 * `user-select: none`이라, 여기서 되살리지 않으면 제보할 글을 못 고른다
 */
export const detail = style({
  userSelect: 'text',
  cursor: 'text',
  margin: 0,
  padding: GAP.tight,
  borderRadius: RADIUS.cell,
  background: vars.window.faceBottom,
  fontFamily: vars.font.mono,
  fontSize: TEXT.small,
  lineHeight: 1.5,
  color: vars.ink.dim,
  wordBreak: 'break-word',
  whiteSpace: 'pre-wrap',
})

export const row = style({
  display: 'flex',
  gap: GAP.tight,
  justifyContent: 'flex-end',
  flexWrap: 'wrap',
  marginTop: GAP.tight,
})

export const button = style({
  ...WINDOW_SMALL,
  appearance: 'none',
  padding: `7px ${GAP.base}px`,
  fontFamily: vars.font.ui,
  fontSize: TEXT.tiny,
  borderRadius: RADIUS.cell,
  cursor: 'pointer',
  selectors: { '&:hover': { borderColor: vars.pick.edge } },
})

/** 눌러야 할 쪽 하나. 원작대로 **색이 아니라 테두리**로 가리킨다 */
export const primary = style([button, { ...PICKED }])
