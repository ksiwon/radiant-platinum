// 타이틀의 껍데기 — 무대 전의 브라우저 기본 동작 · 지연 화면의 청크 경계 · 포커스 링.
//
// 재는 것 넷이다.
//   ① 무대(`attachKeyboard`)가 서기 전에도 Tab · 오른쪽 클릭 · 그림 끌기가 브라우저로 안 새는가
//   ② 타이틀·부팅이 지연으로 받는 화면이 **하나하나** 청크 경계 안에 있는가 — 안 그러면
//      하나를 못 받아도 맨 바깥 경계가 앱을 통째로 내린다
//   ③ 타이틀 위의 창(「더보기」)이 브라우저 포커스 링을 안 돌리는가 · 「이런 게임은 어떠세요?」가 새 탭 링크인가
//   ④ 세이브 확인 도구(`tools/saves/check.mjs`)가 찾는 글이 화면에 정말 있는가
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

/**
 * 스타일 규칙을 이름으로 다시 찾는다. 시험용 대역(`tools/test/vanillaExtractStub.ts`)은
 * 규칙을 버리고 매번 다른 이름만 주므로, 그 이름에 규칙을 붙여 둔다
 */
const rules = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@vanilla-extract/css', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vanilla-extract/css')>()
  return {
    ...actual,
    style: (rule?: unknown, debugId?: string): string => {
      const name = (actual.style as (r?: unknown, d?: string) => string)(rule, debugId)
      rules.set(name, rule)
      return name
    },
  }
})

// 테마는 이름 하나만 있으면 된다. 진짜 모듈은 글꼴 선언(`globalFontFace`)을 끌고
// 오는데 대역에 그 함수가 없다 (`chunkBoundary.test`와 같다 — 경계가 테마를 잡는다)
vi.mock('../theme/day.css', () => ({ dayTheme: 'dayTheme' }))

const { titleKo } = await import('../../front/words/title')
const { moreKo } = await import('../../front/words/more')
const { guardTitleShell } = await import('./TitleScreen')
const moreMenu = await import('./moreMenu.css')

// 노드에는 DOM 생성자가 없다. `typingInto`·그림 판정이 이름만 보므로 세워 준다
// (`engine/input/keys.test`와 같다)
const g = globalThis as Record<string, unknown>
g.HTMLElement ??= class {}
const Base = g.HTMLElement as new () => object
g.HTMLInputElement ??= class extends Base {}
g.HTMLTextAreaElement ??= class extends Base {}
g.HTMLImageElement ??= class extends Base {}
const Input = g.HTMLInputElement as new () => object
const Image = g.HTMLImageElement as new () => object

/** 진짜 창 대신 사건만 나르는 것. 뗀 것은 다시 안 부른다 */
function fakeWindow() {
  const listeners = new Map<string, Set<(e: unknown) => void>>()
  return {
    addEventListener(type: string, fn: (e: unknown) => void) {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(fn))
    },
    removeEventListener(type: string, fn: (e: unknown) => void) {
      listeners.get(type)?.delete(fn)
    },
    /** 사건 하나를 쏘고 막혔는지를 돌려준다 */
    fire(type: string, code = '', target: unknown = null): boolean {
      const e = { code, target, prevented: false, preventDefault: () => { e.prevented = true } }
      for (const fn of listeners.get(type) ?? []) fn(e)
      return e.prevented
    },
    count(): number {
      let n = 0
      for (const set of listeners.values()) n += set.size
      return n
    },
  }
}

describe('무대 전의 타이틀도 웹 페이지 티를 안 낸다', () => {
  it('Tab · 오른쪽 클릭 · 그림 끌기를 막는다', () => {
    const win = fakeWindow()
    const off = guardTitleShell(win as unknown as Window, false)
    expect(win.fire('keydown', 'Tab')).toBe(true)
    expect(win.fire('contextmenu')).toBe(true)
    expect(win.fire('dragstart', '', new Image())).toBe(true)
    off()
  })

  it('글 칸은 비켜 준다 — 칸 사이를 옮기는 Tab과 붙여넣기 메뉴가 있어야 한다', () => {
    const win = fakeWindow()
    const off = guardTitleShell(win as unknown as Window, false)
    expect(win.fire('keydown', 'Tab', new Input())).toBe(false)
    expect(win.fire('contextmenu', '', new Input())).toBe(false)
    off()
  })

  it('다른 키와 그림 아닌 것은 건드리지 않는다 — 고르는 키는 메뉴 키(`useMenuKeys`)가 받는다', () => {
    const win = fakeWindow()
    const off = guardTitleShell(win as unknown as Window, false)
    for (const code of ['Enter', 'Space', 'ArrowLeft', 'KeyZ', 'Escape']) {
      expect(win.fire('keydown', code), code).toBe(false)
    }
    expect(win.fire('dragstart', '', new Base())).toBe(false)
    off()
  })

  it('⚠️ 설치 화면이 떠 있으면 Tab을 돌려준다 — 그 화면은 포커스로만 다룬다', () => {
    const win = fakeWindow()
    const off = guardTitleShell(win as unknown as Window, true)
    expect(win.fire('keydown', 'Tab')).toBe(false)
    // 오른쪽 클릭은 그대로 막는다
    expect(win.fire('contextmenu')).toBe(true)
    off()
  })

  it('떼면 셋 다 떨어진다 — 설치 화면을 여닫을 때마다 다시 붙는다', () => {
    const win = fakeWindow()
    const off = guardTitleShell(win as unknown as Window, false)
    expect(win.count()).toBe(3)
    off()
    expect(win.count()).toBe(0)
    expect(win.fire('keydown', 'Tab')).toBe(false)
    expect(win.fire('contextmenu')).toBe(false)
  })
})

/**
 * 이 파일에서 `lazy(...)`로 받는 화면의 이름들
 *
 * ⚠️ 0개면 정규식이 죽은 것이다 — 아래 시험이 공짜로 통과한다
 */
function lazyNames(source: string): string[] {
  return [...source.matchAll(/^const (\w+) = lazy\(/gm)].map((m) => m[1]!)
}

/** `<Name`이 쓰인 자리마다, 그 앞에서 열린 채 안 닫힌 `<ChunkBoundary`가 있는가 */
function wrapped(source: string, name: string): boolean[] {
  const out: boolean[] = []
  for (const m of source.matchAll(new RegExp(`<${name}[\\s/>]`, 'g'))) {
    const before = source.slice(0, m.index)
    out.push(before.lastIndexOf('<ChunkBoundary') > before.lastIndexOf('</ChunkBoundary>'))
  }
  return out
}

describe('지연 화면마다 청크 경계가 따로 있다', () => {
  it.each([
    ['src/ui/screens/TitleScreen.tsx', 6],
    ['src/app/BootGate.tsx', 1],
  ])('%s', (file, expected) => {
    const source = readFileSync(resolve(file), 'utf8')
    const names = lazyNames(source)
    expect(names).toHaveLength(expected)
    for (const name of names) {
      const seen = wrapped(source, name)
      expect(seen.length, `${name}을(를) 그리는 자리`).toBeGreaterThan(0)
      expect(seen.every(Boolean), `${name}이(가) 경계 밖에 있다`).toBe(true)
    }
  })
})

/** 그 규칙의 `:focus-visible` 칸 */
function focusRule(name: string): Record<string, unknown> | undefined {
  const rule = rules.get(name) as { selectors?: Record<string, Record<string, unknown>> } | undefined
  return rule?.selectors?.['&:focus-visible']
}

describe('타이틀 위의 창도 포커스 링을 안 돌린다', () => {
  it.each([
    ['더보기 · 고를 것', moreMenu.item],
  ])('%s', (_where, name) => {
    expect(focusRule(name)).toMatchObject({ outline: 'none' })
  })
})

describe('「이런 게임은 어떠세요?」는 창이 아니라 새 탭 링크다', () => {
  const more = readFileSync(resolve('src/ui/screens/MoreMenu.tsx'), 'utf8')

  it('만든 사람의 게임 모음을 새 탭으로 연다', () => {
    expect(more).toContain("const GAMES_URL = 'https://siwon.it.kr/games'")
    expect(more).toContain('label: t.games, sub: t.gamesSub, href: GAMES_URL')
    expect([moreKo.games, moreKo.gamesSub]).toEqual(['이런 게임은 어떠세요?', '만든 사람의 게임 모음 · siwon.it.kr/games'])
    expect(more).toContain('target="_blank"')
    expect(more).toContain('rel="noopener noreferrer"')
  })

  it('Z·Enter도 같은 링크를 누른다 — 확인 키가 줄을 click()한다', () => {
    expect(more).toMatch(/confirm: \(\) => \{ items\.current\[cursor\]\?\.click\(\) \}/)
  })

  it('타이틀에 게임 목록 창이 남아 있지 않다', () => {
    expect(titleSource).not.toMatch(/OtherGames|showOther/)
  })

  it('링크 줄은 밑줄 없이 단추와 같은 몸이다', () => {
    expect(rules.get(moreMenu.item)).toMatchObject({ textDecoration: 'none' })
  })
})

describe('세이브 확인 도구가 찾는 글', () => {
  it('리포트 불러오기의 계약 경고를 화면의 말 그대로 찾는다', () => {
    const tool = readFileSync(resolve('tools/saves/check.mjs'), 'utf8')
    const sought = [...tool.matchAll(/getByText\('([^']+)'\)/g)].map((m) => m[1]!)
    expect(sought.length).toBeGreaterThanOrEqual(2)
    const title = Object.values(titleKo).filter((v) => typeof v === 'string').join('\n')
    for (const said of sought) expect(title, said).toContain(said)
  })
})

// ─────────────────────────────────────────────────────────────────
// 타이틀 한 창 · 줄 2 · 뜨는 창 (app-screens)
// ─────────────────────────────────────────────────────────────────

const titleSource = readFileSync(resolve('src/ui/screens/TitleScreen.tsx'), 'utf8')

describe('타이틀 접근 이름 — 하네스가 이름으로 찾는다', () => {
  it('「시작」 · 「이어하기」는 글 그대로가 이름이다 (aria-label로 덮지 않는다)', () => {
    // `getByRole('button', { name: '시작', exact: true })` — 요약 · 점 · 커서 글이 이름에 섞이면 깨진다
    expect(titleSource).toMatch(/label: t\.newGame,\r?\n\s+group: 'main',/)
    expect(titleSource).toMatch(/label: t\.continue_,\r?\n\s+group: 'main',/)
    expect(titleSource).not.toMatch(/label: t\.(newGame|continue_),[^}]*name:/)
    expect([titleKo.newGame, titleKo.continue_]).toEqual(['시작', '이어하기'])
  })

  it('세이브 파일 둘은 눈에는 짧고 접근 이름은 옛 이름 그대로다', () => {
    expect(titleSource).toContain('shown: t.exportShort, name: t.export_')
    expect(titleSource).toContain('shown: t.importShort, name: t.import_')
    expect([titleKo.exportShort, titleKo.export_]).toEqual(['내보내기', '세이브 파일 내보내기'])
    expect([titleKo.importShort, titleKo.import_]).toEqual(['불러오기', '세이브 파일 불러오기'])
    // 묶음 이름표는 읽지 않는다
    expect(titleSource).toMatch(/<span className=\{css\.groupLabel\} aria-hidden>\{t\.saveFile\}<\/span>/)
  })

  it('줄 묶음은 toolbar이고 radiogroup이 아니다 — 첫 radiogroup은 시작 메뉴다', () => {
    expect(titleSource).toContain('role="toolbar"')
    expect(titleSource).not.toMatch(/role=["{]['"]?radiogroup/)
  })

  it('커서 글자 ▶가 칸 이름에 안 섞인다', () => {
    expect(titleSource).not.toMatch(/>▶</)
    expect(titleSource).not.toMatch(/\{'▶'\}/)
  })

  it('확인 창 단추 이름 셋이 그대로 있다', () => {
    for (const key of ['importConfirm', 'newConfirm', 'cancel'] as const) {
      expect(titleSource).toContain(`label: t.${key}`)
    }
    expect([titleKo.importConfirm, titleKo.newConfirm, titleKo.cancel])
      .toEqual(['이 리포트로 이어하기', '처음부터 시작하기', '그만두기'])
  })

  it('고지 문단은 화면 안(고지 창)에 있고 5가지를 담는다', () => {
    expect(titleKo.disclaimer).toContain('비공식·비제휴 팬 프로젝트입니다.')
    expect(titleSource).toContain('{t.disclaimer}')
    expect(titleSource).toContain('{t.disclaimerData}')
    expect(titleSource).toContain('<p className={css.disclaimer}>')
  })
})

describe('줄 2 요약', () => {
  it('도감 수는 본 수이고, 도감을 받기 전에는 쌍이 없다', async () => {
    const { titleSeen, countBadges, hasPokedex } = await import('./TitleScreen')
    const seen = new Uint8Array(62)
    seen[0] = 0b101 // 1번 · 3번
    const lists = { sinnoh: [3, 4], national: [1, 2, 3, 4] }
    const pokedex = { seen, caught: new Uint8Array(62), battled: new Uint8Array(62), unownForms: [] }
    // 전국도감 전에는 신오 목록 안의 것만 센다 — 게임 안(`dexCounts`)과 같은 수여야 한다
    expect(titleSeen(lists, { pokedex, nationalDex: false })).toBe(1)
    expect(titleSeen(lists, { pokedex, nationalDex: true })).toBe(2)
    expect(titleSeen(null, { pokedex, nationalDex: false })).toBe(null)
    expect(countBadges(0b1010_0001)).toBe(3)
    const flags = new Uint8Array(512)
    expect(hasPokedex(flags)).toBe(false)
    flags[144 >> 3] = 1 << (144 & 7)
    expect(hasPokedex(flags)).toBe(true)
  })

  it('요약은 본 수를 읽는다 — 잡은 수가 아니다', () => {
    expect(titleSource).toContain('dexCounts(lists, save.nationalDex, save.pokedex).seen')
  })

  it('요약 이름표는 롬 뱅크 550이고 지어낸 이름은 폴백뿐이다', () => {
    for (const key of ['player', 'playtime', 'dex', 'badges']) expect(titleSource).toContain(`MAIN_MENU.${key}`)
  })
})

describe('뜨는 창 자리', () => {
  it('원인 칸의 가운데에 앉고 화면 가장자리를 안 넘는다', async () => {
    const { placeAbove } = await import('./PopAbove')
    const mid = placeAbove({ left: 400, width: 100 }, 300, 1000)
    expect(mid.left).toBe(300)
    expect(mid.nibAt).toBeCloseTo(150)
    // 왼쪽 끝 칸 — 창이 화면 안으로 당겨지고 꼭지는 그래도 칸을 가리킨다
    const edge = placeAbove({ left: 20, width: 60 }, 470, 960)
    expect(edge.left).toBe(16)
    expect(edge.nibAt).toBe(34)
    // 오른쪽 끝
    const right = placeAbove({ left: 880, width: 60 }, 470, 960)
    expect(right.left).toBe(960 - 16 - 470)
    expect(right.nibAt).toBeGreaterThan(400)
  })
})

describe('리포트를 읽기 전의 「시작」', () => {
  it('하던 것이 있는지 모르는 동안에는 지우는 갈래로 안 간다 — 뜨자마자 누른 Enter가 리포트를 지웠다', () => {
    // 두 칸(리포트 · 자동 저장)을 다 읽기 전에는 아무 일도 안 하고, 읽은 뒤에야 확인 창(`askNew`) 또는 새 모험(`go(true)`)
    expect(titleSource).toContain("go: () => { if (!slotsRead) return; if (needsNewConfirm(hasSave, unreadable !== null, newerAuto)) askNew(); else go(true) },")
    // 「읽었다」는 리포트와 자동 저장 둘 다다 — 리포트만 보면 자동 저장을 아직 모르는 틈에 지우는 갈래로 간다
    expect(titleSource).toContain("const slotsRead = report !== undefined && autoState !== 'reading'")
  })

  it('못 읽는 리포트가 있어도 확인 없이 지우지 않는다 · 큰 파일은 읽기 전에 거절한다', async () => {
    const { needsNewConfirm } = await import('./TitleScreen')
    expect(needsNewConfirm(false, true, 'none')).toBe(true)
    expect(titleSource).toContain('file.size > MAX_PORTABLE_BYTES')
    expect(titleSource.indexOf('file.size > MAX_PORTABLE_BYTES')).toBeLessThan(titleSource.indexOf('file.text()'))
  })
})

// ─────────────────────────────────────────────────────────────────
// 자동 저장도 「하던 것」이다 (REPAIR §181)
// ─────────────────────────────────────────────────────────────────

describe('「시작」은 지워질 것이 하나라도 있으면 묻는다', () => {
  it('⚠️ 리포트 없이 자동 저장만 있어도 묻는다 — 한때 Enter 한 번에 그 자동 저장이 지워졌다', async () => {
    const { needsNewConfirm } = await import('./TitleScreen')
    expect(needsNewConfirm(false, false, 'ok')).toBe(true)
    // 이 버전이 못 읽는 자동 저장도 지워지는 것은 같다
    expect(needsNewConfirm(false, false, 'unreadable')).toBe(true)
  })

  it('리포트가 있으면 지금처럼 묻고, 아무것도 없을 때만 곧바로 새 모험이다', async () => {
    const { needsNewConfirm } = await import('./TitleScreen')
    expect(needsNewConfirm(true, false, 'none')).toBe(true)
    expect(needsNewConfirm(true, false, 'ok')).toBe(true)
    expect(needsNewConfirm(false, false, 'none')).toBe(false)
  })

  it('확인 글은 지워지는 것을 그 이름으로 부른다 — 없는 리포트를 지운다고 하지 않는다', async () => {
    const { newConfirmText } = await import('./TitleScreen')
    const none = { report: null, unreadable: false, auto: null, autoStuck: false }
    const game = { name: '빛나', playtimeMs: 40 * 60_000 }

    const autoOnly = newConfirmText({ ...none, auto: game })
    expect(autoOnly).toContain('하던 모험의 자동 저장이 있습니다: 빛나 · 0:40')
    expect(autoOnly).toContain('그 자동 저장이 지워집니다')
    expect(autoOnly).not.toContain('리포트가 지워집니다')

    const both = newConfirmText({ ...none, report: { name: '빛나', playtimeMs: 10 * 60_000 }, auto: game })
    expect(both).toContain('하던 모험이 있습니다: 빛나 · 0:10')
    expect(both).toContain('지금 리포트가 지워집니다')
    expect(both).toContain('리포트보다 최근인 자동 저장(0:40)도 같이 지워집니다')

    const reportOnly = newConfirmText({ ...none, report: game })
    expect(reportOnly).toContain('지금 리포트가 지워집니다')
    expect(reportOnly).not.toContain('자동 저장')

    // 못 읽는 것만 남은 때 — 조사까지 맞는다
    expect(newConfirmText({ ...none, unreadable: true })).toContain('이 버전이 못 읽는 리포트가 있습니다')
    expect(newConfirmText({ ...none, autoStuck: true })).toContain('이 버전이 못 읽는 자동 저장이 있습니다')
    expect(newConfirmText({ ...none, unreadable: true, autoStuck: true })).toContain('리포트와 자동 저장이 지워집니다')
    // 이름을 안 지은 판
    expect(newConfirmText({ ...none, auto: { name: '', playtimeMs: 0 } })).toContain('이름 없음 · 0:00')
  })

  it('확인 창은 「그만두기」에서 시작한다 — 창을 연 Enter의 반복이 곧바로 지우지 않게', () => {
    const at = titleSource.indexOf('{confirmNew && (')
    expect(at).toBeGreaterThan(0)
    const block = titleSource.slice(at, titleSource.indexOf("label: '처음부터 시작하기'", at))
    expect(block).toContain('initial="cancel"')
  })
})

describe('「이어하기」는 더 최근인 자동 저장이 있으면 한 번 묻는다', () => {
  it('리포트만 있으면 리포트에서 잇는다 — 원칙 그대로다', async () => {
    const { continueChoice } = await import('./TitleScreen')
    expect(continueChoice(true, 'none')).toBe('report')
  })

  it('⚠️ 리포트도 있고 더 최근인 자동 저장도 있으면 묻는다 — 리포트에서 이으면 다음 자동 저장이 그 칸을 덮는다', async () => {
    const { continueChoice } = await import('./TitleScreen')
    expect(continueChoice(true, 'ok')).toBe('ask')
    // 못 읽는 자동 저장도 덮이는 것은 같다
    expect(continueChoice(true, 'unreadable')).toBe('ask')
  })

  it('리포트가 없고 읽히는 자동 저장만 있으면 그것을 연다 · 이을 것이 없으면 안 눌린다', async () => {
    const { continueChoice } = await import('./TitleScreen')
    expect(continueChoice(false, 'ok')).toBe('auto')
    expect(continueChoice(false, 'none')).toBe('none')
    expect(continueChoice(false, 'unreadable')).toBe('none')
  })

  it('두 칸을 다 읽기 전에는 아무 데로도 안 간다 · 못 누르는 조건은 「이을 것이 없다」 하나다', () => {
    expect(titleSource).toContain("off: continueTo === 'none',")
    const at = titleSource.indexOf("off: continueTo === 'none',")
    const body = titleSource.slice(at, titleSource.indexOf('askContinue()', at))
    expect(body).toContain('if (!slotsRead) return')
    expect(body.indexOf('if (!slotsRead) return')).toBeLessThan(body.indexOf('go(false)'))
  })

  it('묻는 창의 고를 것 — 자동 저장 · 리포트 · 그만두기, 커서는 자동 저장에서 시작한다', () => {
    const at = titleSource.indexOf('{confirmContinue && (')
    expect(at).toBeGreaterThan(0)
    const block = titleSource.slice(at, titleSource.indexOf('{notice !== null && (', at))
    const order = ['label: t.continueAuto', 'label: t.continueReport', 'label: t.cancel'].map((s) => block.indexOf(s))
    expect(order.every((n) => n > 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(block).toContain("initial={auto !== null ? 'auto' : 'cancel'}")
    expect([titleKo.continueAuto, titleKo.continueReport]).toEqual(['자동 저장에서 이어하기', '리포트에서 이어하기'])
    // 리포트 갈래는 `go(false)`, 자동 저장 갈래는 `goAuto()` — 서로 안 바뀌었다
    expect(block).toMatch(/label: t\.continueAuto, go: \(\) => \{ setConfirmContinue\(false\); goAuto\(\) \}/)
    expect(block).toMatch(/label: t\.continueReport, go: \(\) => \{ setConfirmContinue\(false\); go\(false\) \}/)
  })

  it('확인 창은 한 번에 하나만 선다 — 여는 쪽마다 이 창도 닫는다', () => {
    for (const opener of ['const askNew = ', 'const askRestore = ']) {
      const at = titleSource.indexOf(opener)
      expect(titleSource.slice(at, at + 200), opener).toContain('setConfirmContinue(false)')
    }
    expect(titleSource).toContain('const asking = confirmNew || confirmContinue || pending !== null || askingRestore')
  })
})

describe('타이틀은 부은 것을 확인한 뒤에만 필드로 간다', () => {
  it('리포트 · 자동 저장을 못 부었으면 `/play`로 안 가고 알린다', () => {
    expect(titleSource).not.toMatch(/loadReport\(\)\.then\(\(\) =>/)
    expect(titleSource).toMatch(/save\.loadReport\(\)\.then\(\(ok\) => \{\r?\n\s+if \(ok\) \{ void navigate\('\/play'\); return \}/)
    expect(titleSource).toMatch(/loadReport\('auto'\)\.then\(\(ok\) => \{\r?\n\s+if \(ok\) \{ void navigate\('\/play'\); return \}/)
  })

  it('저장소가 거부해도 단추가 말없이 안 먹는 것으로 끝나지 않는다', () => {
    // 지우기 · 붓기 · 내보내기 · 들이기 · 되찾기 — 약속마다 받는 자리가 있다
    expect([...titleSource.matchAll(/\.catch\(storageDead\)/g)].length).toBeGreaterThanOrEqual(7)
  })
})

describe('덮기 전 리포트 받기가 막히면 타이틀에 남아 다시 읽는다 (REPAIR §199 ②)', () => {
  it.each([['bringIn'], ['bringBack']])('%s', (name) => {
    const at = titleSource.indexOf(`const ${name} = (): void => {`)
    expect(at).toBeGreaterThan(-1)
    const body = titleSource.slice(at, titleSource.indexOf('.catch(storageDead)', at))
    const blocked = body.indexOf('if (blockedBackup(done.backedUp)) {')
    expect(blocked).toBeGreaterThan(-1)
    const branch = body.slice(blocked, body.indexOf('return', blocked))
    // 방금 쓴 리포트로 이어하기 · 자동 저장 묻기 · 백업 미리보기를 다시 읽는다
    expect(branch).toContain('setReread((n) => n + 1)')
    expect(blocked).toBeLessThan(body.indexOf("navigate('/play')"))
  })

  it('가져오기는 덮기 전 리포트가 백업에 옮겨졌을 때만 「백업에서 되찾기」를 가리킨다', () => {
    const bodyOf = (name: string): string => {
      const at = titleSource.indexOf(`const ${name} = (): void => {`)
      return titleSource.slice(at, titleSource.indexOf('.catch(storageDead)', at))
    }
    const bringIn = bodyOf('bringIn')
    const blocked = bringIn.slice(bringIn.indexOf('if (blockedBackup(done.backedUp)) {'))
    const notice = blocked.slice(0, blocked.indexOf('moved.current = true'))
    // 갈 곳 한 줄은 `slotted`가 참일 때만 붙는다 — 안 옮겼으면 그 칸에 이 리포트가 없다
    expect(notice).toContain("setNotice(t.importedNoFile + (done.slotted ? t.importedSlotted : '') + t.startWithContinue)")
    expect(titleKo.importedSlotted).toContain(`「${titleKo.restore}」에 남겨 두었습니다`)
    for (const other of [titleKo.importedNoFile, titleKo.startWithContinue]) expect(other).not.toContain(titleKo.restore)
    // 알림은 세 줄을 넘기지 않는다
    const said = titleKo.importedNoFile + titleKo.importedSlotted + titleKo.startWithContinue
    expect(said.split('\n').length).toBeLessThanOrEqual(3)
    // 되찾기는 백업 칸을 안 건드리므로(`restoreBackup`) 그 길을 가리키지 않는다
    expect(bodyOf('bringBack')).not.toContain('importedSlotted')
    expect(titleKo.restoredNoFile).not.toContain(titleKo.restore)
  })
})
