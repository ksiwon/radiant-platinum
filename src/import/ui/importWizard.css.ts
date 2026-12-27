// 설치 화면 — **사람이 이 게임에서 제일 먼저 보는 화면이다.**
//
// ⚠️ 한때 이 화면이 SaaS 온보딩 페이지였다. 남색 세로 그러데이션, 모서리 16에
// `0 24px 64px` 그림자를 단 카드, ①②③④ 번호 단계 카드, `●/○` 상태 점,
// 알약 단추, 파랑→초록 그러데이션 진행 막대, 호박색 alert 카드. 「AI가 만든
// 화면」을 알아보는 표식 목록에 있는 것이 여덟 개나 한 화면에 있었다
// (DESIGN.md §0). 포켓몬은 배경 그림 한 장뿐이었다.
//
// 지금은 **창 한 벌을 쓴다** (DESIGN.md §3·§6). 지어내도 되는 것은 무엇을
// 담는가지 무엇으로 그리는가가 아니다.
import { style } from '@vanilla-extract/css'
import { vars } from '../../ui/theme/contract.css'
import { EDGE, GAP, RADIUS, TEXT } from '../../ui/theme/scale'
import { BAR_FILL, BAR_TRACK, RULE, WINDOW } from '../../ui/theme/window.css'
import { scrollList } from '../../ui/common/parts.css'

/**
 * 폰(폭 ≤640px · 높이 ≤500px) — 세로 폰은 두 칸(296px + 나머지)이 폭 360에 안 들어가 오른쪽 칸이 글자 하나 폭으로 눌리고 글이 창 밖으로 잘렸고,
 * 가로 폰(740×360)은 오른쪽 칸의 준비물(파일 고르기)이 몇 px 높이로 눌렸다.
 * 칸을 위아래로 쌓고, 칸마다 따로 스크롤하던 것을 창 하나의 스크롤로 바꾼다 (버그 제보 창 bugReport.css.ts 와 같은 기준)
 */
const PHONE = 'screen and (max-width: 640px), screen and (max-height: 500px)'

/** 넓은 화면 — 자리가 남으므로 창과 글을 키우고 ①~④를 스크롤 없이 다 보인다 */
const ROOMY = 'screen and (min-width: 1600px) and (min-height: 880px)'

/** 글자 크기 한 단. 넓은 화면에서는 `big`이다 */
const text = (base: number, big: number) =>
  ({ fontSize: base, '@media': { [ROOMY]: { fontSize: big } } })

export const wrap = style({
  position: 'fixed',
  inset: 0,
  zIndex: 60,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  boxSizing: 'border-box',
  padding: `${String(GAP.loose)}px ${String(GAP.loose + 8)}px`,
  color: vars.ink.normal,
  fontFamily: vars.font.ui,
  '@media': { [PHONE]: { padding: GAP.base }, [ROOMY]: { padding: `${String(GAP.base)}px ${String(GAP.loose + 8)}px` } },
})

/**
 * 타이틀 그림 — **이 화면이 곧 첫 화면이다.**
 *
 * 설치 전에는 `BootGate`가 `<App/>`을 아예 안 그리므로(그리면 타이틀 음악·UI
 * 글·맵 미리받기가 그 자리에서 요청으로 나간다) 사용자가 처음 만나는 것은
 * 타이틀이 아니라 여기다. 그러니 여기가 타이틀처럼 보여야 한다.
 *
 * ⚠️ **이 그림은 앱 셸이라 설치 전에도 있다** (`tools/distribution/appShell.mjs`).
 * `/data`·`/models`가 아니므로 「미설치에서 콘텐츠 요청 0건」(e2e ①)도 그대로다.
 *
 * ⚠️ **글을 위해 그림을 더 죽이지 않는다.** 읽히게 하는 일은 `sheet`의 창이
 * 맡는다. 여기서 더 어둡게 깔면 창 바깥까지 같이 어두워져 그림을 넣은 뜻이
 * 없어진다 — 창이 덮지 않는 가장자리에서만 보이면 된다
 */
export const sky = style({
  position: 'fixed',
  inset: 0,
  zIndex: -2,
  backgroundColor: vars.scrim.deep,
  backgroundPosition: 'center',
  backgroundRepeat: 'no-repeat',
  backgroundSize: 'cover',
  backgroundImage: [
    `linear-gradient(180deg, ${vars.scrim.over} 0%, ${vars.scrim.deep} 100%)`,
    "url('/assets/radiant-platinum-intro.webp')",
  ].join(', '),
})

/** 화면에 보이는 제목 — 머리 줄. 이름은 왼쪽, 「비공식 팬 프로젝트」는 오른쪽이다 (COPYRIGHT.md §11) */
export const crest = style({
  flex: '0 0 auto',
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: `${String(GAP.tight)}px ${String(GAP.base)}px`,
  paddingBottom: GAP.base,
  borderBottom: RULE,
  '@media': { [ROOMY]: { gridArea: '1 / 1 / 2 / -1' } },
})

/** 키보드 안내 — 머리 줄 바로 밑. 본문보다 한 단 크다 */
export const keyboard = style({
  flex: '0 0 auto',
  fontSize: TEXT.base,
  fontWeight: 700,
  lineHeight: 1.6,
  '@media': { [ROOMY]: { fontSize: TEXT.title - 2, gridArea: '2 / 1 / 3 / -1', marginTop: GAP.base } },
})

export const crestName = style({
  margin: 0,
  ...text(TEXT.title, TEXT.big - 4),
  fontWeight: 700,
  color: vars.ink.strong,
})

/** 언어 고르는 자리가 오른쪽 끝에 선다 */
export const crestNote = style({
  marginRight: 'auto',
  ...text(TEXT.tiny, TEXT.small),
  color: vars.ink.dim,
})

/** 준비물 표시 원 — 속이 빈 원(아직) → 속이 찬 `state.good` 원(됨) */
export const needDot = style({
  display: 'inline-block',
  width: 10,
  height: 10,
  flex: '0 0 auto',
  alignSelf: 'center',
  boxSizing: 'border-box',
  borderRadius: RADIUS.round,
  border: `${String(EDGE.bar)}px solid ${vars.ink.dim}`,
  verticalAlign: 'baseline',
})

export const needDotOn = style({ background: vars.state.good, borderColor: vars.state.good })

/**
 * 비공식 고지 — 설치 전 사용자는 타이틀을 못 보므로 **여기가 유일한 자리다**.
 *
 * ⚠️ 제목 바로 아래다. 아래쪽 끝에 두었더니 세 화면쯤 스크롤해야 나왔다 —
 * 문서에 있는 것과 눈에 띄는 것은 다르다 (COPYRIGHT.md §11)
 */
export const disclaimer = style({
  flex: '0 0 auto',
  margin: 0,
  paddingTop: GAP.base,
  borderTop: RULE,
  fontSize: TEXT.tiny,
  '@media': {
    [ROOMY]: { fontSize: TEXT.small, gridArea: '4 / 1', marginTop: GAP.base, paddingRight: GAP.base, borderRight: RULE },
  },
  lineHeight: 1.7,
  // 흐리게 두지 않는다 — 이건 **보여야 하는** 고지다 (COPYRIGHT.md §11)
  color: vars.ink.normal,
})

/**
 * 글이 얹히는 창.
 *
 * ⚠️ **창이 없으면 못 읽는다.** 한동안 배경 그림 위에 글을 그대로 올렸는데,
 * 상자를 두른 것(준비물·배너)만 읽히고 상자 없는 긴 문단과 맨 위 고지가
 * 워드마크의 밝은 금속 부분과 겹쳐 사라졌다 — 실제 배포에서 눈으로 확인했다.
 * 그림을 더 어둡게 덮는 길도 있지만 그러면 그림이 없는 것과 같아진다.
 * **글에는 창을 주고 그림은 창 바깥에서 보이게** 한다
 */
export const sheet = style({
  ...WINDOW,
  position: 'relative',
  boxSizing: 'border-box',
  width: 'min(896px, 100%)',
  // 1280×720에서 ①과 ②의 단추가 스크롤 없이 다 보이는 높이다
  height: 'min(664px, 100%)',
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.base,
  padding: `${String(GAP.wide)}px ${String(GAP.loose)}px`,
  // 낱말 가운데에서 줄이 안 꺾이고, 한 줄보다 긴 것(파일 이름 · 원문)만 끊는다. 일본어는 `frontShell`이 푼다
  wordBreak: 'keep-all',
  overflowWrap: 'anywhere',
  '@media': {
    [PHONE]: { height: '100%', overflowY: 'auto', padding: `${String(GAP.wide)}px ${String(GAP.wide)}px` },
    // 고지는 왼쪽 칸의 빈 아래로 옮긴다 — 오른쪽 ①~④가 폭 1600 · 높이 880에서도 스크롤 없이 다 선다
    [ROOMY]: {
      width: 1360, height: 'min(960px, 100%)', padding: `${String(GAP.loose - 4)}px ${String(GAP.loose + 8)}px`,
      display: 'grid', gridTemplateColumns: '360px minmax(0, 1fr)', gridTemplateRows: 'auto auto minmax(0, 1fr) auto',
      columnGap: GAP.loose + 8, rowGap: 0,
    },
  },
})

/** 가운데 — 왼쪽 사실 · 오른쪽 준비물과 설치 */
export const split = style({
  flex: '1 1 auto',
  minHeight: 0,
  display: 'grid',
  gridTemplateColumns: '296px minmax(0, 1fr)',
  columnGap: GAP.loose,
  '@media': {
    [PHONE]: { flex: '0 0 auto', gridTemplateColumns: 'minmax(0, 1fr)', rowGap: GAP.wide },
    [ROOMY]: { display: 'contents' },
  },
})

/** 왼쪽 — 「이 기기 안에서만」의 사실 넷. 접지 않는다 (IMPORT.md §4). 모자라면 이 칸만 스크롤한다 */
export const facts = style({
  minHeight: 0,
  borderRight: RULE,
  '@media': {
    [PHONE]: { borderRight: 'none', borderBottom: RULE, paddingBottom: GAP.wide },
    [ROOMY]: { gridArea: '3 / 1', marginTop: GAP.base },
  },
})
export const factsScroll = style([scrollList, {
  flex: '1 1 auto',
  minHeight: 0,
  paddingRight: GAP.base + 6,
  '@media': { [PHONE]: { overflowY: 'visible', maskImage: 'none', paddingRight: 0 } },
}])

/** 사실 넷 — 한 줄에 하나씩 */
export const factList = style({
  margin: `0 0 ${String(GAP.base)}px`,
  padding: 0,
  listStyle: 'none',
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.base,
  ...text(TEXT.small, TEXT.base),
  lineHeight: 1.7,
})

/** `ScrollPane`의 바깥 — 칸 자리를 잡고 손잡이 홈(오른쪽 6px)을 그 안에 세운다 */
export const scrollPane = style({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
})

/** 오른쪽 — 위는 스크롤하는 준비물, 아래는 늘 보이는 설치 줄 */
export const main = style({
  minHeight: 0,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.base,
  '@media': { [ROOMY]: { gridArea: '3 / 2 / 5 / 3', marginTop: GAP.base } },
})

export const scroll = style({
  flex: '1 1 auto',
  minHeight: 0,
})
export const scrollInner = style([scrollList, {
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  // 1280×720에서 ②의 단추까지 스크롤 없이 보이는 간격이다
  gap: GAP.base,
  paddingRight: GAP.base + 6,
  '@media': {
    [PHONE]: { overflowY: 'visible', maskImage: 'none', paddingRight: 0 },
    [ROOMY]: { gap: GAP.base - 2 },
  },
}])

/** 설치 줄 — 준비물과 같은 구획 안이라 눈이 안 움직인다. 길어지면 이 줄만 스크롤한다 */
export const actions = style({
  flex: '0 0 auto',
  maxHeight: '55%',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.small + 2,
  paddingTop: GAP.base,
  borderTop: RULE,
  scrollbarWidth: 'thin',
  '@media': { [PHONE]: { maxHeight: 'none', overflowY: 'visible' } },
})

export const title = style({
  margin: 0,
  ...text(TEXT.title, TEXT.big - 4),
  color: vars.ink.strong,
})

/** 지금 판이 어디까지인지. **첫 화면에서 감추지 않는다** */
export const banner = style({
  padding: `${String(GAP.small)}px 0`,
  ...text(TEXT.small, TEXT.base),
  lineHeight: 1.7,
  whiteSpace: 'pre-line',
  color: vars.ink.normal,
  // 아래 선은 안 긋는다 — 뒤에 오는 단계나 안내가 제 위 선을 긋는다
  borderTop: RULE,
})

/**
 * 한 단계.
 *
 * ⚠️ **판 안에 판을 쌓지 않는다.** 창 안에서 갈래를 나누는 것은 선 하나면
 * 된다 — 단계마다 카드를 깔면 그 순간 「번호 매긴 단계 카드」가 된다.
 */
export const step = style({
  paddingTop: GAP.base,
  borderTop: RULE,
  display: 'flex',
  flexDirection: 'column',
  gap: GAP.small + 2,
})

/** 위에 이미 선이 있는 자리의 단계 — 선을 두 겹 긋지 않는다 */
export const stepFirst = style({ paddingTop: 0, borderTop: 'none' })

export const stepHead = style({
  // 물음표 설명(`ui/common/hint.css`의 `bubble`)이 이 줄의 폭에 맞춰 선다
  position: 'relative',
  display: 'flex',
  alignItems: 'baseline',
  // 덧붙인 말이 길면 이름을 꺾지 않고 다음 줄로 내려간다
  flexWrap: 'wrap',
  gap: `${String(GAP.tight)}px ${String(GAP.small + 2)}px`,
  ...text(TEXT.base, TEXT.title - 2),
  fontWeight: 700,
  color: vars.ink.strong,
})

export const stepNote = style({
  ...text(TEXT.tiny, TEXT.small),
  color: vars.ink.dim,
  fontWeight: 400,
})

export const body = style({
  ...text(TEXT.small, TEXT.base),
  lineHeight: 1.7,
  whiteSpace: 'pre-line',
})

export const ok = style({ color: vars.state.good })

/**
 * 안 된 것. **고를 수 있게 둔다** — `index.html`의 `body`가 `user-select: none`이라
 * 그대로 두면 오류 문장을 복사해 물어볼 길이 없다. 붉은 글은 거의 늘 그 문장이다
 */
export const bad = style({ color: vars.state.bad, userSelect: 'text' })

export const row = style({
  display: 'flex',
  gap: GAP.small + 2,
  flexWrap: 'wrap',
  alignItems: 'center',
})

/**
 * 단추.
 *
 * ⚠️ **알약이 아니다** (DESIGN.md §2 금지 목록). 창 한 벌의 모서리를 쓴다.
 */
export const button = style({
  appearance: 'none',
  padding: `${GAP.small}px ${GAP.base + 2}px`,
  fontFamily: vars.font.ui,
  ...text(TEXT.small, TEXT.base),
  fontWeight: 700,
  color: vars.pick.text,
  background: vars.pick.face,
  border: `${EDGE.bar}px solid ${vars.pick.edge}`,
  borderRadius: RADIUS.cell,
  cursor: 'pointer',
  selectors: {
    '&:disabled': { opacity: 0.4, cursor: 'default' },
    '&:hover:not(:disabled)': { borderColor: vars.bar.edge },
  },
})

export const groups = style({
  display: 'grid',
  gridTemplateColumns: 'auto 1fr auto',
  gap: `${GAP.tight}px ${GAP.base}px`,
  ...text(TEXT.small, TEXT.base),
  alignItems: 'baseline',
})

/**
 * 막대 위 한 줄 — 지금 하는 일 · % · 쓴 용량.
 *
 * ⚠️ **막대만 두지 않는다.** 이어하기는 이미 만든 것을 먼저 다시 읽고 끝에는
 * 전부를 한 번 더 읽는다 — 그 구간에 무엇을 하는지 안 적으면 멈춘 것처럼 읽힌다
 */
export const progressHead = style({
  display: 'flex',
  alignItems: 'baseline',
  gap: GAP.base,
  ...text(TEXT.small, TEXT.base),
  fontVariantNumeric: 'tabular-nums',
})

/**
 * 접힌 덧붙임 (「자세히」·「진단 정보」). 원문·경로·바이트가 들어간다.
 *
 * 펼친 사람은 그것을 복사해 지원 문의에 붙인다 — 그래서 고를 수 있게 둔다
 */
export const fold = style({
  ...text(TEXT.tiny, TEXT.small),
  color: vars.ink.dim,
})

export const foldHead = style({
  cursor: 'pointer',
  width: 'fit-content',
})

export const foldBody = style({
  marginTop: GAP.tight,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
  userSelect: 'text',
  maxHeight: 240,
  overflowY: 'auto',
})

/** 진행 막대. 원작 막대와 같은 구조다 — 짙은 테두리 안에 흰 바탕 */
export const bar = style({
  height: 9,
  ...BAR_TRACK,
})

export const barFill = style({
  ...BAR_FILL,
  vars: { '--lit': vars.bar.expLit, '--body': vars.bar.exp },
  transition: 'width 120ms linear',
})

/**
 * 「아래에 더 있습니다」 — 스크롤 칸의 바닥에 늘 붙어 선다 (`ScrollPane`).
 *
 * 단추지만 준비물의 단추와 다른 꼴이다 — 금 단추로 두면 ③ 앞에 할 일이 하나 더 있는 것처럼 보인다
 */
export const below = style({
  position: 'absolute',
  left: 0,
  right: GAP.base + 6,
  bottom: 0,
  appearance: 'none',
  padding: `${String(GAP.wide)}px 0 ${String(GAP.tight)}px`,
  border: 'none',
  background: `linear-gradient(transparent 0, ${vars.window.faceBottom} 45%)`,
  color: vars.ink.strong,
  fontFamily: vars.font.ui,
  ...text(TEXT.small, TEXT.base),
  fontWeight: 700,
  textAlign: 'center',
  cursor: 'pointer',
})

/** 「전에 설치했는데 이 화면이 나오나요?」 — 제목 바로 아래의 한 줄. 처음 온 사람은 지나치고, 다시 온 사람은 찾는다 */
export const before = style({ ...text(TEXT.small, TEXT.base) })
export const beforeHead = style({
  cursor: 'pointer',
  width: 'fit-content',
  color: vars.ink.strong,
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
})

export const list = style({
  margin: 0,
  paddingLeft: GAP.wide + 2,
  ...text(TEXT.small, TEXT.base),
  lineHeight: 1.8,
  color: vars.ink.normal,
})
