// 만든 사람 화면의 글 (`CreditsScreen.tsx`의 `MAKER`)
//
// 다른 게임 둘이 한때 타이틀의 「이런 게임은 어떠세요?」 목록과 다르게 적혀 있었다 —
// 같은 게임이 「Pokerhythm」·「PokeRhythm」으로, 소개도 딴말로. 그 목록(`gameLinks`)은
// 타이틀이 게임 모음 링크(siwon.it.kr/games)로 바뀌면서 지웠고, 이제 이 화면의 목록이
// 이 저장소에 남은 하나다. 감사 줄은
// 저장소 경로(`pret/pokeplatinum`) 그대로였고, 고지에는 줄임말 「BYOR」가 찍혔다.
import { en } from '../../front/words/en'
import { ja } from '../../front/words/ja'
import { titleKo } from '../../front/words/title'
import { describe, expect, it } from 'vitest'
import { MAKER, MAKER_TEXT } from './CreditsScreen'

const host = (url: string): string => new URL(url).host

describe('다른 게임', () => {
  it('만든 사람의 다른 게임이다 — 이 게임 자신은 없고 다 siwon.it.kr 아래다', () => {
    expect(MAKER.games.map((g) => g.title)).toEqual(['Pokemon Aegis', 'PokeRhythm', 'Cosmic Gold'])
    for (const g of MAKER.games) {
      expect(g.title).not.toBe(MAKER.title)
      expect(host(g.href)).toMatch(/\.siwon\.it\.kr$/)
    }
  })

  it('딱지는 그 주소의 호스트다', () => {
    for (const g of MAKER.games) expect(g.label).toBe(host(g.href))
  })
})

describe('감사 줄', () => {
  it('저장소 경로가 아니라 사람 말이다', () => {
    expect(MAKER.thanks).not.toContain('/')
    expect(MAKER.thanks).toContain('pret')
    expect(MAKER.thanks).toContain('pokeplatinum')
  })
})

describe('고지', () => {
  it('줄임말 BYOR를 안 쓴다', () => {
    for (const n of MAKER.notice) expect(n).not.toMatch(/BYOR/i)
  })

  it('타이틀 화면의 고지와 같은 문장이다 (COPYRIGHT §11)', () => {
    const said = (t: { disclaimer: string, disclaimerData: string }): string => `${t.disclaimer} ${t.disclaimerData}`
    for (const [lang, t] of [['ko', titleKo], ['en', en.title], ['ja', ja.title]] as const) {
      for (const n of MAKER_TEXT[lang].notice) expect(said(t), lang).toContain(n.replace(/[,、]$/, ''))
    }
  })
})

describe('만든 사람 글 세 언어', () => {
  it('한국어는 MAKER 그대로다', () => {
    expect(MAKER_TEXT.ko.tagline).toBe(MAKER.tagline)
    expect(MAKER_TEXT.ko.notice).toEqual(MAKER.notice)
  })

  it('en · ja에는 한글이 없다', () => {
    for (const lang of ['en', 'ja'] as const) {
      const t = MAKER_TEXT[lang]
      const all = [t.tagline, t.about, t.labelMaker, t.labelGames, t.labelThanks, t.thanks, ...t.gameAbouts, ...t.notice]
      for (const text of all) expect(text, lang).not.toMatch(/[가-힣]/)
    }
  })

  it('감사 줄은 어느 언어에서도 pret · pokeplatinum이다', () => {
    for (const t of Object.values(MAKER_TEXT)) {
      expect(t.thanks).toContain('pret')
      expect(t.thanks).toContain('pokeplatinum')
    }
  })
})
