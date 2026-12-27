// 앞 화면(타이틀 · 설치 · 오류 안내)의 껍데기 — 일본어일 때만 하는 일이 있다.
//
// ⚠️ **우리 일본어 글꼴에는 한자가 없다** (`theme/fonts.css`의 `JP_RANGE` · `tools/fonts/jpSubset.py`). 게임 글은 한자를
// 안 써서 그것으로 되지만 앞 화면의 일본어는 한자를 쓴다. 그대로 두면 가나는 Noto Sans JP, 한자는 맑은 고딕(한국
// 자형)으로 갈려 한 낱말 안에서 글꼴이 섞인다. 그래서 이 껍데기 안에서만, 문서가 일본어일 때만 기기의 일본어
// 글꼴을 앞에 세운다. 한국어 · 영어 화면과 게임 안은 달라지지 않는다.
//
// ⚠️ **`keep-all`을 푼다.** 한국어 줄바꿈을 위한 값이라 띄어쓰기가 없는 일본어 문장에 걸리면 줄이 안 꺾여 창 밖으로 넘친다
import { globalStyle, style } from '@vanilla-extract/css'
import { vars } from './contract.css'

const JA = "'Yu Gothic UI', 'Hiragino Sans', 'Noto Sans JP', 'Meiryo', 'Pretendard', 'Malgun Gothic', sans-serif"

/** 앞 화면의 창마다 바깥 칸에 붙인다 */
export const frontShell = style({
  selectors: {
    '&:lang(ja)': { vars: { [vars.font.ui]: JA }, fontFamily: vars.font.ui, wordBreak: 'normal', lineBreak: 'strict' },
  },
})

// 안쪽 칸이 제 `keep-all`을 든 자리까지 푼다. 한국어 한 벌인 패치노트 본문(`lang="ko"`)은 빠진다
globalStyle(`${frontShell} :lang(ja)`, { wordBreak: 'normal', lineBreak: 'strict' })
