// 버그 제보 창의 Esc (`BugReport.tsx`의 `escClosesForm` · `BUG_HINT`)
//
// 창이 뜨면 첫 칸에 포커스가 가는데, `useMenuKeys`가 글자 칸으로 간 키를 통째로
// 비켜 주어서 안내의 「X·Esc 닫기」가 둘 다 안 먹었다. 폼이 Esc만 따로 받고, 안내는
// 칸 안에서도 맞는 말만 적는다
import { describe, expect, it, vi } from 'vitest'
import { BUG_HINT, describeMachine, emailBad, escClosesForm, machine } from './BugReport'

describe('폼 안의 Esc', () => {
  it('입력칸에 포커스가 있어도 Esc는 닫는다', () => {
    expect(escClosesForm('Escape', false, false, 'idle')).toBe(true)
    expect(escClosesForm('Escape', false, false, 'fail')).toBe(true)
  })

  it('보내는 중에는 안 닫는다 — 갔는지 모르게 된다', () => {
    expect(escClosesForm('Escape', false, false, 'sending')).toBe(false)
  })

  it('한글 조합 중의 Esc는 조합만 끝낸다', () => {
    expect(escClosesForm('Escape', true, false, 'idle')).toBe(false)
  })

  it('누르고 있어 다시 온 Esc는 안 받는다 — 물러나기는 새로 누른 것만', () => {
    expect(escClosesForm('Escape', false, true, 'idle')).toBe(false)
  })

  it('X는 글자다 — 칸 안에서 창을 닫지 않는다', () => {
    expect(escClosesForm('x', false, false, 'idle')).toBe(false)
    expect(escClosesForm('X', false, false, 'idle')).toBe(false)
    expect(escClosesForm('Backspace', false, false, 'idle')).toBe(false)
  })
})

describe('안내', () => {
  it('칸 안에서 안 듣는 X를 적지 않고, 적은 글이 사라진다고 말한다', () => {
    expect(BUG_HINT).toBe('Esc 닫기 (적은 글은 사라집니다)')
    expect(BUG_HINT).not.toMatch(/X/)
  })
})

describe('함께 가는 것', () => {
  it('화면 표와 보내는 값이 같은 소스다 — 판 · 창 크기 · 브라우저 셋뿐이다', () => {
    vi.stubGlobal('window', { innerWidth: 960, innerHeight: 640 })
    vi.stubGlobal('navigator', { userAgent: 'UA/1.0' })
    const rows = describeMachine()
    expect(rows.map((r) => r.key)).toEqual(['version', 'size', 'browser'])
    expect(rows[1]?.value).toBe('960×640')
    expect(rows[2]?.value).toBe('UA/1.0')
    vi.unstubAllGlobals()
  })

  it('롬에서 나온 값을 담지 않는다', () => {
    vi.stubGlobal('window', { innerWidth: 1, innerHeight: 1 })
    vi.stubGlobal('navigator', { userAgent: '' })
    const text = describeMachine().map((r) => `${r.key} ${r.value}`).join(' ')
    expect(text).not.toMatch(/롬|rom|해시|hash|리포트|rpsave/i)
    vi.unstubAllGlobals()
  })
})

describe('답장 받을 메일', () => {
  it('비어 있으면 괜찮다 — 선택 칸이다', () => {
    expect(emailBad('')).toBe(false)
    expect(emailBad('   ')).toBe(false)
  })

  it('메일 모양이면 괜찮고, 앞뒤 공백은 잘라서 본다', () => {
    expect(emailBad('a@b.co')).toBe(false)
    expect(emailBad('  someone@example.com  ')).toBe(false)
  })

  it('메일 모양이 아니면 막는다', () => {
    expect(emailBad('abc')).toBe(true)
    expect(emailBad('a@b')).toBe(true)
    expect(emailBad('a b@c.d')).toBe(true)
    expect(emailBad('@b.co')).toBe(true)
  })

  it('본문 끝 줄들의 맨 앞에 적은 메일, 안 적었으면 「안 적음」이다', () => {
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 })
    vi.stubGlobal('navigator', { userAgent: 'UA/1.0' })
    expect(machine('a@b.co').split('\n')).toEqual(['답장 받을 메일: a@b.co', expect.stringMatching(/^판 v/), '창 1280×720', 'UA/1.0'])
    expect(machine('').split('\n')[0]).toBe('답장 받을 메일: 안 적음')
    vi.unstubAllGlobals()
  })
})
