// 대사창 (DATA.md §2.11) — 원작 배치 그대로 아래쪽 두 줄.
//
// 상태는 전부 엔진(`fieldScripts.world`)에 있다. 여기는 그것을 그리기만 한다.
// zustand를 안 쓰는 이유: 글자가 프레임 단위로 늘어나는데 그걸 스토어에 밀어
// 넣으면 매 프레임 리렌더가 트리 전체로 번진다. 대신 rAF로 들여다보고 **글이
// 실제로 바뀐 프레임에만** setState 한다 — 보통 속도면 초당 12번쯤이다.
import { Fragment, useEffect, useState, type CSSProperties } from 'react'
import { markTalk } from '../../app/sceneMark'
import { dsButtonHint } from '../../engine/input/dsButtonHint'
import { keyLocale } from '../../engine/input/controlLegend'
import { useGameLocale } from '../../state/optionsStore'
import { fieldScripts } from '../../engine/script/field'
import type { Line } from '../../engine/script/printer'
import { LIST_MENU_MAX_DISPLAY, type MenuEntry } from '../../engine/script/world'
import { loadSignpostAtlas, signpostAtlas, signpostImage } from './signpost'
import { loadUnownGlyphs, unownGlyph, unownReady } from './unownFont'
import * as css from './messageBox.css'
import { vars } from '../theme/contract.css'

interface MenuView {
  kind: 'yesno' | 'list'
  entries: readonly MenuEntry[]
  /** 커서가 선 항목 번호 (목록 전체에서) */
  cursor: number
  columns: number
  /**
   * 보이는 창 — 첫 항목 번호와 줄 수. 목록 메뉴(`ListMenu`)는 여덟 줄 창이 커서를 따라 굴러가고
   * (`world.menuTop`), 나머지는 전부 보인다
   */
  top: number
  shown: number
}

interface View {
  /** 대사창이 떠 있을 때만 있다. 목록 메뉴는 창 없이 뜨기도 한다 */
  text: { lines: Line[], waiting: boolean } | null
  menu: MenuView | null
  /**
   * 조각 값 창 (PARITY §10). 기술 교사가 값을 물을 때만 있다.
   *
   * ⚠️ **글이 아니라 수다** — 도구 번호와 개수라, 이름은 화면이 붙인다
   */
  shardCost: readonly { name: string, need: number, have: number }[] | null
  /**
   * 간판 판이면 그 종류와 그림 번호 (`generated/signpost_types.txt`).
   *
   * ⚠️ 종류 0(지도)·1(화살표)만 나무 판이다. 2(명패)·3(흘림)은 원작도 **보통
   * 대사창 테두리**를 쓴다 (`Window_DrawSignpost`)
   */
  signpost: { type: number, picture: number } | null
  /** 안농 글꼴로 찍는 글인가 (`ScrCmd_MessageUnown`) */
  unown: boolean
}

/** 나무 판으로 그리는 종류. `generated/signpost_types.txt`의 0과 1 */
const BOARD_TYPES = new Set([0, 1])

/** 지금 화면을 이 문자열로 요약해 바뀐 프레임만 고른다 */
function digest(view: View | null): string {
  if (view === null) return ''
  const lines = view.text?.lines
    .map((l) => `${l.indent}:${l.runs.map((r) => `${r.color}/${r.size}/${r.text}`).join('')}`)
    .join('|') ?? ''
  const menu = view.menu === null
    ? ''
    : `${view.menu.kind}/${String(view.menu.cursor)}/${String(view.menu.top)}/${view.menu.entries.map((e) => e.text).join(',')}`
  const sign = view.signpost === null
    ? ''
    : `${String(view.signpost.type)}/${String(view.signpost.picture)}`
  const shard = view.shardCost?.map((c) => `${c.name}:${String(c.need)}/${String(c.have)}`).join(',') ?? ''
  return `${lines}#${String(view.text?.waiting)}#${menu}#${sign}#${shard}#${String(view.unown)}`
}

function snapshot(): View | null {
  const world = fieldScripts.world
  if (!world) return null
  const printing = world.boxOpen && world.printer !== null
  const menu = world.menu
  if (!printing && menu === null) return null
  return {
    text: printing && world.printer
      ? { lines: world.printer.lines, waiting: world.printer.waiting !== null }
      : null,
    menu: menu === null
      ? null
      : {
        kind: menu.kind,
        entries: menu.entries,
        cursor: world.menuCursor,
        columns: menu.columns,
        top: menu.widget === 'listMenu' ? world.menuTop : 0,
        shown: menu.widget === 'listMenu' ? LIST_MENU_MAX_DISPLAY : menu.entries.length,
      },
    signpost: world.signpost,
    shardCost: world.shardCost,
    unown: world.font === 'unown' && unownReady(),
  }
}

export function MessageBox() {
  const [view, setView] = useState<View | null>(null)
  const locale = useGameLocale()

  useEffect(() => {
    // 간판 그림은 판이 처음 뜰 때가 아니라 미리 받아 둔다 — 판이 뜨는 순간에
    // 받으면 첫 간판만 그림 없이 지나간다
    loadSignpostAtlas()
    loadUnownGlyphs()
    let raf = 0
    let last = ''
    const poll = (): void => {
      raf = requestAnimationFrame(poll)
      const next = snapshot()
      const key = digest(next)
      if (key === last) return
      last = key
      // 대사창이 떠 있다는 것을 문서에 적어 둔다 — 읽기 전용이고, 여기서
      // 적는 이유는 **이 폴링이 유일하게 그 순간을 아는 자리**여서다
      // (`sceneMark.ts`). 스토어에 올리면 매 프레임 리렌더가 번진다
      markTalk(next !== null)
      // 줄 배열은 인쇄기가 제자리에서 고치는 것이라 그대로 넘기면 React가
      // 같은 참조로 보고 넘어간다. 얕게 복사해서 새 값으로 만든다
      setView(next === null || next.text === null ? next : {
        ...next,
        text: { ...next.text, lines: next.text.lines.map((l) => ({ ...l, runs: [...l.runs] })) },
      })
    }
    raf = requestAnimationFrame(poll)
    return () => { cancelAnimationFrame(raf); markTalk(false) }
  }, [])

  if (view === null) return null
  const alt = view.menu?.entries[view.menu.cursor]?.alt ?? null
  // 나무 판은 종류 0·1뿐이다. 나머지 둘은 원작도 보통 대사창을 쓴다
  const board = view.signpost !== null && BOARD_TYPES.has(view.signpost.type)
  const atlas = signpostAtlas()
  const picture = board && atlas !== null
    ? signpostImage(atlas, view.signpost!.type, view.signpost!.picture)
    : null
  // 대사가 DS 버튼을 부르는 쪽이면 우리 키를 창 위에 적는다 — 대사 자체는 롬 글 그대로다
  const hint = view.text === null || view.menu !== null
    ? null
    : dsButtonHint(view.text.lines.map((l) => l.runs.map((r) => r.text).join('')).join('\n'), keyLocale(locale))
  const lines = view.text === null ? null : (
    <>
      {view.text.lines.map((line, i) => (
        <div key={i} className={css.line} style={{ paddingLeft: line.indent }}>
          {line.runs.map((run, j) => (
            <span
              key={j}
              className={css.run}
              style={{ color: COLORS[run.color] ?? undefined, fontSize: run.size === 100 ? undefined : `${run.size}%` }}
            >
              {view.unown
                // 안농 글꼴 — 글자마다 롬 글리프를 놓는다. 글 자체는 화면 읽기 도구가 읽게 남긴다
                ? <span aria-label={run.text}>
                  {[...run.text].map((ch, k) => <span key={k} style={unownGlyph(ch) ?? undefined} aria-hidden />)}
                </span>
                : run.text}
            </span>
          ))}
        </div>
      ))}
      {view.text.waiting && view.menu === null && <span className={css.arrow} aria-hidden>▼</span>}
    </>
  )
  return (
    <div className={board ? css.signFrame : css.frame}>
      {hint !== null && <div className={css.keyHint}>{hint}</div>}
      {lines !== null && (
        <div className={board ? css.signBox : css.box}>
          {picture !== null && <div className={css.signPicture} style={picture} aria-hidden />}
          {board ? <div className={css.signText}>{lines}</div> : lines}
        </div>
      )}
      {view.shardCost !== null && (
        <div className={css.shardCost} aria-label="조각 값">
          {view.shardCost.map((c) => (
            <Fragment key={c.name}>
              <span>{c.name}</span>
              <span className={c.have < c.need ? css.shardShort : undefined}>
                {c.need} / {c.have}
              </span>
            </Fragment>
          ))}
        </div>
      )}
      {view.menu !== null && view.menu.entries.length > 0 && (
        <div
          className={view.menu.kind === 'yesno' ? css.menu : css.listMenu}
          role="radiogroup"
          aria-label={view.menu.kind === 'yesno' ? '예 아니오' : '선택'}
          style={view.menu.columns > 1 ? columnFirst(view.menu.entries.length, view.menu.columns) : undefined}
        >
          {/* 목록 메뉴는 창에 든 줄만 그린다 — 번호는 목록 전체의 것이다 */}
          {view.menu.entries.map((entry, i) => ({ entry, i }))
            .slice(view.menu.top, view.menu.top + view.menu.shown)
            .map(({ entry, i }) => (
              <div
                key={`${entry.value}/${i}`}
                role="radio"
                aria-checked={view.menu?.cursor === i}
                className={view.menu?.cursor === i ? css.menuItemOn : css.menuItem}
              >
                {entry.column === undefined
                  ? entry.text
                  : <span className={css.menuRow}><span>{entry.text}</span><span className={css.menuColumn}>{entry.column}</span></span>}
              </div>
            ))}
        </div>
      )}
      {/* 커서를 올린 항목의 설명. 목록 메뉴에만 있고, 없는 항목이 더 많다 */}
      {alt !== null && <div className={css.altText}>{alt}</div>}
    </div>
  )
}

/**
 * 여러 열 메뉴의 칸 차례 — **열부터 채운다** (`menu.c`의 `DrawWholeMenu` · `choices[열 × 줄 수 + 줄]`).
 * 커서도 같은 차례로 움직이므로(`world.moveCursor`) 줄부터 채우는 격자로 그리면 →가 엉뚱한 칸을 가리킨다
 */
function columnFirst(count: number, columns: number): CSSProperties {
  return {
    gridTemplateRows: `repeat(${Math.ceil(count / columns)}, max-content)`,
    gridAutoFlow: 'column',
  }
}

/**
 * `{COLOR n}`의 색.
 *
 * 원작은 글꼴 팔레트 번호라 여기서 그대로 쓸 수 없다. 실제로 쓰이는 것은
 * 1(빨강 계열)과 2(파랑 계열) 둘뿐이고, 도구 이름·사람 이름을 강조할 때 나온다
 */
const COLORS: Record<number, string> = {
  1: vars.emphasis.one,
  2: vars.emphasis.two,
}
