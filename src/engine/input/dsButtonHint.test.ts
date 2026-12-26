import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { dsButtonHint } from './dsButtonHint'

describe('롬 대사의 DS 버튼 곁에 우리 키를 적는다', () => {
  it('B는 하는 일에 따라 키가 갈린다', () => {
    expect(dsButtonHint('러닝슈즈는\n B 버튼을 누르면 지금보다', 'ko')).toBe('B 버튼 = Shift')
    expect(dsButtonHint(' B 버튼을 누르면 지금보다\n 빨리 달릴 수 있게 해 줍니다!', 'ko')).toBe('B 버튼 = Shift')
    expect(dsButtonHint('“B 버튼을 누를 때마다\n 기어변경을 할 수 있다!”', 'ko')).toBe('B 버튼 = B')
    expect(dsButtonHint('포켓몬이 진화하려 할 때\nB 버튼을 누르면', 'ko')).toBe('B 버튼 = X 또는 Backspace')
  })

  it('X는 메뉴, Y는 등록 도구다', () => {
    expect(dsButtonHint('탐험 수칙 1\nX 버튼으로 메뉴를 연다!', 'ko')).toBe('X 버튼 = C 또는 Esc')
    expect(dsButtonHint('Simply press the Y Button to use the', 'en')).toBe('Y Button = F')
    expect(dsButtonHint('Ｙボタンで　すぐに　つかえます！', 'ja')).toBe('Yボタン = F')
  })

  it('버튼을 안 부르는 글과 기계의 버튼에는 안 붙는다', () => {
    expect(dsButtonHint('이 머신의 버튼을 누르면\n자유롭게 할 수 있다...', 'ko')).toBeNull()
    expect(dsButtonHint('A 혹은 B 버튼을 누르고 나서\n마이크에 말해 주십시오!', 'ko')).toBeNull()
    expect(dsButtonHint('안녕!', 'ko')).toBeNull()
  })

  it.runIf(existsSync('public/data/dialogue/ko/557.json'))('실제 롬의 러닝슈즈 · 자전거 설명이 걸린다', () => {
    const pages = (locale: string, bank: number, line: number): string[] =>
      (JSON.parse(readFileSync(`public/data/dialogue/${locale}/${String(bank)}.json`, 'utf8')) as string[])[line]!.split('\r')
    const first = (all: string[], locale: 'ko' | 'en' | 'ja') => all.map((p) => dsButtonHint(p, locale)).find((h) => h !== null)
    for (const locale of ['ko', 'en', 'ja'] as const) {
      expect(first(pages(locale, 557, 9), locale), locale).toContain('Shift')
      expect(first(pages(locale, 91, 1), locale), locale).toMatch(/= B$/)
      expect(first(pages(locale, 480, 20), locale), locale).toMatch(/= F$/)
      expect(first(pages(locale, 468, 5), locale), locale).toContain('= X')
    }
  })
})
