// 교체 화면이 파티를 제대로 읽는가 (PLAN §2.5)
//
// 여기서 지키는 것 셋: **벤치에 있는 애의 속사정이 요청에서 다 나온다**는 것,
// **프로토콜의 특성 아이디를 롬 번호로 되돌릴 수 있다**는 것, 그리고 기술 줄의
// 상성 귀띔이 **기술 메뉴와 같은 규칙·같은 말**이라는 것.
import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { partySummary } from '../../engine/battle/choice'
import type { BattleRequest } from '../../engine/battle/events'
import { romAbility } from '../../engine/battle/sim/bridge'
import { TYPE } from '../../engine/battle/ai/typeChart'
import { MATCH_WORDS, sharedMatch } from '../../engine/battle/movePreview'
import type { Move, Stats } from '../../data/schema'
import * as css from './switchScreen.css'
import { bestMatch, firstPickable, matchText, matchView, whyLine, type Foe } from './switchLogic'
import { PARTY } from './romText'

const mon = (over: Partial<BattleRequest['side']['pokemon'][0]>) => ({
  ident: 'p1: turtwig',
  details: 'Turtwig, L13, F',
  condition: '38/38',
  active: false,
  stats: { atk: 20, def: 22, spa: 18, spd: 18, spe: 15 },
  moves: ['tackle', 'withdraw'],
  baseAbility: 'overgrow',
  item: '',
  ...over,
})

const request = (pokemon: BattleRequest['side']['pokemon']): BattleRequest => ({
  side: { name: '나', id: 'p1', pokemon },
})

describe('교체 화면이 읽는 파티', () => {
  it('벤치에 있는 애의 체력·기술·특성까지 나온다', () => {
    // ⚠️ 이게 이 화면의 근거 전부다. `roster`에는 종족·이름·레벨만 있어서
    // 체력도 기술도 없다 — 요청에는 나와 있지 않은 애들 것까지 실려 온다
    const got = partySummary(request([
      mon({ active: true }),
      mon({ ident: 'p1: starly', condition: '12/30 brn', moves: ['quickattack'] }),
      mon({ ident: 'p1: shinx', condition: '0 fnt' }),
    ]))
    expect(got).toHaveLength(3)
    expect(got[0]).toMatchObject({ index: 1, key: 'turtwig', hp: 38, maxHp: 38, active: true })
    expect(got[1]).toMatchObject({ key: 'starly', hp: 12, maxHp: 30, status: 'brn', fainted: false })
    expect(got[2]).toMatchObject({ key: 'shinx', hp: 0, fainted: true, status: null })
    expect(got[1]!.moves.map((m) => m.id)).toEqual(['quickattack'])
    expect(got[0]!.ability).toBe('overgrow')
  })

  it('쓰러진 마리도 최대 체력을 보인다 — 줄에는 「0 fnt」뿐이라 따로 묻는다', () => {
    const got = partySummary(
      request([mon({ condition: '0 fnt' }), mon({ ident: 'p1: shinx', condition: '12/30' })]),
      { maxHpOf: (key) => (key === 'turtwig' ? 113 : 999) },
    )
    expect(got.map((s) => [s.hp, s.maxHp, s.fainted])).toEqual([[0, 113, true], [12, 30, false]])
  })

  it('빈 턴 칸은 파티에 안 뜬다', () => {
    // 볼·도망이 턴을 쓰려고 끼워 넣은 기술(`IDLE_MOVE`)이다. 다섯 번째 기술로
    // 뜨면 안 되고, **나와 있는 한 마리에게만** 붙는다
    const rows = partySummary(
      request([
        mon({ active: true, moves: ['tackle', 'withdraw', 'absorb', 'razorleaf', 'splash'] }),
        mon({ ident: 'p1: starly', moves: ['tackle', 'growl', 'quickattack', 'splash'] }),
      ]),
      { hiddenSlot: 5 },
    )
    expect(rows[0]!.moves.map((m) => m.id)).toEqual(['tackle', 'withdraw', 'absorb', 'razorleaf'])
    // 벤치에 있는 애의 다섯 번째는 진짜 그 애의 기술이라 안 자른다
    expect(rows[1]!.moves).toHaveLength(4)
  })

  it('기술 번호는 풀어 주는 쪽이 준다', () => {
    const rows = partySummary(request([mon({})]), {
      moveId: (id) => (id === 'tackle' ? 33 : null),
    })
    expect(rows[0]!.moves).toEqual([
      { id: 'tackle', move: 33 }, { id: 'withdraw', move: null },
    ])
  })

  it('능력치 · 도구 · 성별도 요청에서 나온다 (신상 창이 읽는다)', () => {
    const got = partySummary(request([
      mon({ details: 'Luxray, L26, M', item: 'leftovers' }),
      mon({ ident: 'p1: roselia', details: 'Roselia, L25, F', item: '' }),
      mon({ ident: 'p1: mesprit', details: 'Mesprit, L50' }),
    ]))
    expect(got[0]).toMatchObject({ stats: { atk: 20, def: 22, spa: 18, spd: 18, spe: 15 }, item: 'leftovers', gender: 'male' })
    expect(got[1]).toMatchObject({ item: '', gender: 'female' })
    expect(got[2]!.gender).toBeNull()
  })

  it('요청이 없으면 빈 목록', () => {
    expect(partySummary(null)).toEqual([])
  })
})

describe('특성 아이디 → 롬 번호', () => {
  // ⚠️ **영어 이름표에 안 묻는다.** 한때 `names/labels.en.json`의 차례와 맞췄는데
  // 그 파일은 **영어 롬 설치본에만 있다** — 한국·일본 롬으로 깔면 그 한 파일이
  // 없어서 배틀 이름표가 통째로 안 왔다 (REPAIR §29). sim 덱스가 같은 값을 준다.
  //
  // 번호가 곧 롬 이름표의 자리라는 것은 실측이다: `labels.ko.json`의 특성
  // 124개 중 2·3·4번이 잔비·가속·전투무장이고, 그것이 Drizzle·Speed Boost·
  // Battle Armor의 번호다
  it('사이의 빈칸과 대소문자를 무시하고 맞춘다', () => {
    expect(romAbility('speedboost')).toBe(3)
    expect(romAbility('battlearmor')).toBe(4)
    expect(romAbility('drizzle')).toBe(2)
  })

  it('4세대에 없는 특성은 null', () => {
    expect(romAbility('justified')).toBeNull()
  })
})

describe('교체 화면의 상성 귀띔', () => {
  const thunder = (over: Partial<Move> = {}): Move => ({
    id: 85, effect: 0, category: 'special', power: 95, type: TYPE.ELECTRIC,
    accuracy: 100, alwaysHits: false, pp: 15, effectChance: 10, target: 0,
    priority: 0, flags: 0, contact: false, protectable: true,
    ...over,
  })
  const water = { types: [TYPE.WATER], known: true }
  const flying = { types: [TYPE.FLYING], known: true }
  const ground = { types: [TYPE.GROUND], known: true }
  const grass = { types: [TYPE.GRASS], known: true }

  it('싱글이면 그 상대 하나에 대고 잰다', () => {
    expect(sharedMatch(thunder(), [water], null)).toBe('super')
    expect(sharedMatch(thunder(), [grass], null)).toBe('resisted')
    expect(sharedMatch(thunder(), [ground], null)).toBe('immune')
  })

  /**
   * ⚠️ 한때 교체 화면은 처음 보는 상대에게도 약점을 띄웠다. 기술 메뉴는
   * **상대해 본 종**에게만 띄운다 (§2.22) — 같은 배틀에서 규칙이 둘이었다
   */
  it('상대해 본 적 없는 종에게는 안 띄운다', () => {
    expect(sharedMatch(thunder(), [{ types: [TYPE.WATER], known: false }], null)).toBeNull()
  })

  /** ⚠️ 한때 p2a 하나로만 쟀다. 왼쪽 상대에게는 거짓 귀띔이었다 */
  it('더블에서 상대 둘의 결과가 같을 때만 띄운다', () => {
    expect(sharedMatch(thunder(), [water, flying], null)).toBe('super')
    expect(sharedMatch(thunder(), [water, ground], null)).toBeNull()
    // 한쪽만 처음 보는 종이어도 비운다 — 같은 줄에 그쪽 약점이 묻어 나간다
    expect(sharedMatch(thunder(), [water, { types: [TYPE.WATER], known: false }], null)).toBeNull()
  })

  it('잠재파워는 쓰는 쪽의 개체값으로, 발버둥은 아무 말 없이', () => {
    const hp = thunder({ id: 237, type: TYPE.NORMAL, power: 0 })
    const ivs: Stats = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 } // 악
    const ghost = { types: [TYPE.GHOST], known: true }
    expect(sharedMatch(hp, [ghost], null)).toBe('immune')
    expect(sharedMatch(hp, [ghost], ivs)).toBe('super')
    expect(sharedMatch(thunder({ id: 165, type: TYPE.NORMAL }), [ghost], null)).toBeNull()
  })

  it('상대가 없으면 비운다', () => {
    expect(sharedMatch(thunder(), [], null)).toBeNull()
  })

  /** 말은 기술 메뉴의 표 하나에서 온다. 색 칸도 그 키를 그대로 쓴다 */
  it('색 칸의 키가 기술 메뉴의 말과 같다', () => {
    expect(Object.keys(css.hint).sort()).toEqual(Object.keys(MATCH_WORDS.ko).sort())
    expect(MATCH_WORDS.ko).toEqual({
      super: '효과가 굉장함', resisted: '효과가 별로임', immune: '효과가 없음',
    })
  })
})

/**
 * 파티 카드의 모양. 실제 픽셀은 브라우저로 봐야 한다 — 여기서는 그 모양이
 * 소스에서 다시 빠지지 않는지만 잡는다 (`hpDrain.test`와 같은 방식)
 */
describe('파티 카드', () => {
  const CSS_SOURCE = new URL('./switchScreen.css.ts', import.meta.url)
  const BAG_SOURCE = new URL('./BattleBag.tsx', import.meta.url)
  /** `export const <name> = style({ ... })`의 몸만 */
  const rule = (src: string, name: string): string => {
    const from = src.slice(src.indexOf(`export const ${name} = style(`))
    return from.slice(0, from.indexOf('})'))
  }

  /**
   * ⚠️ 홈도 채움도 `<span>`이다. display가 없으면 인라인이라 너비·높이가 안 먹어
   * 홈이 테두리 2px씩만 남은 세로 막대기가 되고, 채움 폭은 통째로 사라졌다
   */
  it('HP 막대의 홈과 채움이 블록이다', () => {
    const src = readFileSync(CSS_SOURCE, 'utf8')
    for (const name of ['bar', 'fill']) {
      expect(rule(src, name)).toContain("display: 'block'")
    }
    // 높이는 홈이 정하고 채움은 그 100%를 탄다 (`BAR_FILL`)
    expect(rule(src, 'bar')).toMatch(/height: \d+/)
  })

  /** 한때 가방의 대상 고르기 카드만 `mon`을 안 넘겨 아이콘 자리가 빈 40px였다 */
  it('가방 대상 카드도 아이콘을 받고, 알 표시는 키와 종으로 찾은 세이브에서 온다', () => {
    const bag = readFileSync(BAG_SOURCE, 'utf8')
    const cards = bag.slice(bag.indexOf('const cards = party.map('))
    const body = cards.slice(0, cards.indexOf('\n    })'))
    expect(body).toMatch(/mon: it \? \{/)
    expect(body).toContain('species: it.species')
    expect(body).toContain('form: it.form')
    // 요청의 차례(`i`·`one.index`)가 아니라 키로 찾는다
    expect(body).toContain('one.key.slice(3)')
    expect(body).toContain('saved.species === it.species')
  })
})


describe('교체 화면의 판단 (`switchLogic`)', () => {
  const thunder = (over: Partial<Move> = {}): Move => ({
    id: 85, effect: 0, category: 'special', power: 95, type: TYPE.ELECTRIC,
    accuracy: 100, alwaysHits: false, pp: 15, effectChance: 10, target: 0,
    priority: 0, flags: 0, contact: false, protectable: true,
    ...over,
  })
  const foe = (name: string, type: number, known = true): Foe => ({ name, types: [type], known })

  it('처음 커서는 첫 번째로 고를 수 있는 칸이다 — 기절한 뒤에 쓰러진 마리에 서지 않는다', () => {
    expect(firstPickable([false, true, true])).toBe(1)
    expect(firstPickable([true, true])).toBe(0)
    // 고를 칸이 하나도 없으면 0이다
    expect(firstPickable([false, false])).toBe(0)
    expect(firstPickable([])).toBe(0)
  })

  it('못 고르는 까닭의 롬 줄 — 기절 77 · 나와 있음 76 · 앞 자리가 고름 93 · 고를 수 있으면 6', () => {
    expect(PARTY.cantSwitchWithAlreadySelectedPokemon).toBe(93)
    expect(whyLine({ fainted: true, active: false }, false)).toBe(77)
    expect(whyLine({ fainted: false, active: true }, false)).toBe(76)
    expect(whyLine({ fainted: false, active: false }, false)).toBe(93)
    expect(whyLine({ fainted: false, active: false }, true)).toBe(6)
    expect(whyLine(null, false)).toBeNull()
  })

  it('더블에서 상대 둘의 결과가 갈리면 이름을 붙여 둘 다 적는다', () => {
    const view = matchView(thunder(), [foe('무우마직', TYPE.WATER), foe('팽태자', TYPE.GROUND)], null)
    expect(view).toEqual({ kind: 'split', parts: [{ name: '무우마직', match: 'super' }, { name: '팽태자', match: 'immune' }] })
    expect(matchText(view!, 'ko')).toBe('무우마직 효과가 굉장함 · 팽태자 효과가 없음')
    // 같으면 한 마디다
    expect(matchView(thunder(), [foe('a', TYPE.WATER), foe('b', TYPE.FLYING)], null)).toEqual({ kind: 'one', match: 'super' })
  })

  it('띠 모서리 표시 — 약점이 하나라도 있으면 그것, 보통으로 치는 기술이 있으면 막힌 것은 안 적는다', () => {
    const ghost = [foe('고스트', TYPE.GHOST)]
    const bite = thunder({ id: 44, type: TYPE.DARK, power: 60 })
    const tackle = thunder({ id: 33, type: TYPE.NORMAL, power: 40 })
    const growl = thunder({ id: 45, type: TYPE.NORMAL, power: 0, category: 'status' })
    expect(bestMatch([bite, tackle, growl], ghost, null)).toBe('super')
    expect(bestMatch([tackle, growl], ghost, null)).toBe('immune')
    expect(bestMatch([tackle, thunder({ type: TYPE.GHOST })], ghost, null)).toBe('super')
    // 변화 기술만 있으면 적을 것이 없다
    expect(bestMatch([growl], ghost, null)).toBeNull()
    // 보통으로 맞는 기술이 섞이면 「효과가 없음」을 안 띄운다
    expect(bestMatch([tackle, thunder({ type: TYPE.PSYCHIC })], ghost, null)).toBeNull()
    expect(bestMatch([bite], [], null)).toBeNull()
  })
})

describe('교체 화면의 배치 (소스에서 다시 빠지지 않게)', () => {
  const css_src = readFileSync(new URL('./switchScreen.css.ts', import.meta.url), 'utf8')
  const screen = readFileSync(new URL('./SwitchScreen.tsx', import.meta.url), 'utf8')

  it('SYSTEM 4.17 — 덮개 y200 · 띠 204~352 · 신상 360~556 · 글 564~628', () => {
    expect(css_src).toContain('const RAIL_TOP = 204')
    expect(css_src).toContain('const RAIL_H = 148')
    expect(css_src).toContain('const SHEET_TOP = 360')
    expect(css_src).toContain('const SHEET_H = 196')
    expect(css_src).toContain('const LINE_TOP = 564')
    expect(css_src).toContain('const LINE_H = 64')
    expect(css_src).toContain('fromTop(260)')
  })

  it('칸은 button이고 클릭 한 번이 교체다 — 두 단으로 안 나눈다', () => {
    const cards = readFileSync(new URL('./PartyCards.tsx', import.meta.url), 'utf8')
    expect(cards).toContain('<button')
    expect(cards).toContain('disabled={!can}')
    expect(cards).toContain('if (can) onPick(i)')
    // 이 화면에 「그만둔다」 글을 가진 button이 없다
    expect(screen).not.toContain('그만둔다')
  })

  it('상태 딱지는 카드 안에, 타입 칩은 앞모습 옆 기둥에 선다', () => {
    const cards = readFileSync(new URL('./PartyCards.tsx', import.meta.url), 'utf8')
    // 글줄 밑에 한 줄을 더 두면 띠 창(148) 밖으로 나간다
    expect(cards).not.toContain('cornerHint')
    expect(css_src).toMatch(/cornerTag = style\(\{ position: 'absolute'/)
    // 칩 기둥(-6 ~ 26)과 앞모습(26 ~ 186)이 안 겹친다
    expect(css_src).toMatch(/gridTemplateColumns: '192px /)
    expect(css_src).toMatch(/chips = style\(\{[^}]*left: -6,/)
    expect(css_src).toMatch(/colA = style\(\{[^}]*alignItems: 'flex-end',[^}]*padding: '0 6px 0 0',/)
    expect(readFileSync(new URL('./MonSheet.tsx', import.meta.url), 'utf8')).toMatch(/types\.map\(.*scale=\{PIXEL\.x1\}/)
  })

  it('처음 커서와 롬 93을 쓴다', () => {
    expect(screen).toContain('firstPickable(')
    expect(screen).toContain('whyLine(')
  })
})
