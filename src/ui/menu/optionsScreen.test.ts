// 설정 화면의 글 (`OptionsScreen.tsx`의 `resetText` · `verifyNote` · `optionsFoot`)
//
// 「처음부터」는 지우기 전에 세이브 파일을 받고 백업 슬롯에 한 벌을 남긴다
// (`saveStore`의 `resetSave` → `backupBeforeOverwrite`). 설명이 '되돌릴 수 없다'고
// 하면 타이틀의 「백업에서 되찾기」와 말이 엇갈린다. 「에셋 확인」은 내부 그룹 키를
// 그대로 보이고 할 일을 안 적었었다.
import { describe, expect, it, vi } from 'vitest'

// 표시 이름은 `groupLabels`가 정한다. 여기서는 그 표를 거쳤는지만 본다
vi.mock('../../import/install/groupLabels', () => ({
  groupLabel: (id: string, lang = 'ko') => `<${lang}:${id}>`,
}))

const { titleKo } = await import('../../front/words/title')
const { en } = await import('../../front/words/en')
const { ja } = await import('../../front/words/ja')
const { optionsFoot, resetText, verifyNote } = await import('./OptionsScreen')

const LANGS = [0, 1, 2] as const

describe('「처음부터」의 설명', () => {
  it('세 언어 모두 타이틀에 실제로 보이는 단추 이름을 글자 그대로 가리킨다', () => {
    // 타이틀의 언어는 게임 글의 언어와 따로다 — 아홉 짝이 다 있을 수 있다
    for (const lang of LANGS) {
      for (const { restore } of [titleKo, en.title, ja.title]) {
        const { help, prompt } = resetText(lang, restore)
        const named = lang === 1 ? `“${restore}”` : `「${restore}」`
        expect(help).toContain(named)
        expect(prompt).toContain(named)
      }
    }
  })

  it('되돌릴 수 없다고도, 늘 되돌린다고도 말하지 않는다', () => {
    for (const lang of LANGS) {
      const { help, prompt } = resetText(lang)
      for (const s of [help, prompt]) {
        expect(s).not.toMatch(/되돌릴 수 없|cannot be brought back|元に戻せません/)
        expect(s).not.toMatch(/언제든|any time|いつでも/)
      }
    }
  })

  it('지우기 전에 파일로 받는다는 것을 말한다', () => {
    expect(resetText(0).help).toContain('세이브 파일로 받고')
    // 「한 / 벌을」로 갈리지 않는다
    expect(resetText(0).prompt).toContain('한\u00a0벌을')
    expect(resetText(1).help).toContain('saved as a file')
    expect(resetText(2).help).toContain('セーブファイルとして保存')
  })
})

describe('「에셋 확인」의 결과', () => {
  const broken = (n: number, groups: string[]) => ({
    ok: 10, broken: Array.from({ length: n }, () => ({}) as never), groups,
  })

  it('내부 키를 표시 이름으로 그리고, 그 언어의 이름을 고른다', () => {
    expect(verifyNote(broken(2, ['rooms', 'fields']), 0).text).toContain('다시 만들 부분: <ko:rooms> · <ko:fields>')
    expect(verifyNote(broken(2, ['rooms']), 1).text).toContain('parts to rebuild: <en:rooms>')
    expect(verifyNote(broken(2, ['rooms']), 2).text).toContain('作り直す部分: <ja:rooms>')
  })

  it('그룹이 많으면 몇 곳인지만 말한다', () => {
    const many = broken(9, ['a', 'b', 'c', 'd'])
    expect(verifyNote(many, 0).text).toContain('다시 만들 부분 4곳')
    expect(verifyNote(many, 0).text).not.toContain('<ko:a>')
    expect(verifyNote(many, 1).text).toContain('4 parts to rebuild')
    expect(verifyNote(many, 2).text).toContain('作り直す部分 4か所')
  })

  it('그룹이 안 잡혔으면 \'0곳\'이라고 하지 않는다', () => {
    expect(verifyNote(broken(1, []), 0).text).not.toContain('0곳')
    expect(verifyNote(broken(1, []), 1).text).toMatch(/^1 file is wrong\n/)
  })

  it('깨진 것이 있으면 타이틀의 고칠 단추를 글자 그대로 가리킨다', () => {
    for (const lang of LANGS) {
      for (const { repair } of [titleKo, en.title, ja.title]) {
        const got = verifyNote(broken(1, ['rooms']), lang, repair)
        expect(got.warn).toBe(true)
        expect(got.text).toContain(lang === 1 ? `“${repair}”` : `「${repair}」`)
      }
    }
  })

  it('경고는 이모지가 아니라 warn 표로 낸다 — 글에 ⚠️가 없다', () => {
    for (const lang of LANGS) {
      for (const got of [verifyNote(broken(1, ['rooms']), lang), verifyNote('failed', lang)]) {
        expect(got.warn).toBe(true)
        expect(got.text).not.toContain('⚠')
      }
    }
  })

  it('실패하면 원문 대신 다시 해 보라고만 한다', () => {
    expect(verifyNote('failed', 0).text).toBe('확인하지 못했습니다. 다시 시도하세요')
    expect(verifyNote('failed', 1).text).not.toMatch(/Error|undefined/)
  })

  it('온전하거나 개발판이면 경고가 아니다', () => {
    expect(verifyNote({ ok: 5, broken: [], groups: [] }, 0)).toEqual({ text: '파일 5개가 전부 온전합니다', warn: false })
    expect(verifyNote(null, 0).warn).toBe(false)
  })
})

describe('바닥 안내', () => {
  // X는 설정을 닫는다. 한국어만 「닫기」고 영어·일본어가 'Back'·'もどる'면 다른 일로 읽힌다
  it('세 언어 모두 X를 「닫기」로 말한다', () => {
    expect(optionsFoot(0)).toMatch(/X 닫기$/)
    expect(optionsFoot(1)).toMatch(/X Close$/)
    expect(optionsFoot(2)).toMatch(/X 閉じる$/)
    for (const lang of LANGS) expect(optionsFoot(lang)).not.toMatch(/Back|もどる/)
  })
})

// ─────────────────────────────────────────────────────────────────
// 줄의 묶음 · 값 감기 · 바꾼 줄 세기 (`optionsRows.ts`)
// ─────────────────────────────────────────────────────────────────
const rows = await import('./optionsRows')
const { readFileSync } = await import('node:fs')
const { resolve } = await import('node:path')

describe('줄의 묶음', () => {
  it('배틀 → 화면과 소리 → 데이터 차례고 「닫는다」가 맨 끝이다', () => {
    expect(rows.ROW_GROUPS.map((g) => g.id)).toEqual(['battle', 'display', 'data'])
    expect(rows.ROW_ORDER).toEqual([
      'battleScene', 'battleRule', 'battlePace', 'flash', 'view', 'language', 'sound', 'volume',
      'verify', 'reset', 'close',
    ])
  })

  it('음량은 화면과 소리 묶음의 사운드 바로 뒤다', () => {
    const display = rows.ROW_GROUPS.find((g) => g.id === 'display')!.keys
    expect(display.indexOf('volume')).toBe(display.indexOf('sound') + 1)
    expect(rows.isValueRow('volume')).toBe(true)
    expect(rows.ROW_ORDER.at(-1)).toBe('close')
  })

  it('위험한 「처음부터」는 맨 아래 묶음에 있다', () => {
    expect(rows.ROW_GROUPS.at(-1)?.keys).toContain('reset')
  })

  it('값이 있는 줄만 ←→로 바뀐다 — 행동 줄 셋은 아니다', () => {
    const actions = rows.ROW_ORDER.filter((k) => !rows.isValueRow(k))
    expect(actions).toEqual(['verify', 'reset', 'close'])
  })

  it('묶음 이름은 세 언어가 다 있다', () => {
    for (const g of rows.ROW_GROUPS) {
      for (const lang of LANGS) expect(rows.groupTitle(g.id, lang)).not.toBe('')
    }
  })
})

describe('값 감기', () => {
  it('끝에서 감긴다', () => {
    expect(rows.stepValue(0, 1, 3)).toBe(1)
    expect(rows.stepValue(2, 1, 3)).toBe(0)
    expect(rows.stepValue(0, -1, 3)).toBe(2)
  })

  it('값이 하나뿐이면 null — 안 움직인 키는 소리를 안 낸다', () => {
    expect(rows.stepValue(0, 1, 1)).toBeNull()
    expect(rows.stepValue(0, -1, 1)).toBeNull()
    expect(rows.stepValue(0, 1, 0)).toBeNull()
  })

  it('음량은 끝에서 안 감긴다 — 10에서 →, 0에서 ←는 안 움직이고 소리도 안 낸다', () => {
    // 10에서 0으로 감기면 가장 큰 소리가 한 번에 꺼지고, 0에서 10이면 소리가 터진다
    expect(rows.stepRow('volume', 10, 1, 11)).toBeNull()
    expect(rows.stepRow('volume', 0, -1, 11)).toBeNull()
    expect(rows.stepRow('volume', 7, 1, 11)).toBe(8)
    expect(rows.stepRow('volume', 7, -1, 11)).toBe(6)
    expect(rows.stepRow('volume', 9, 1, 11)).toBe(10)
    // 다른 줄은 원작대로 감긴다
    expect(rows.stepRow('battlePace', 2, 1, 3)).toBe(0)
    expect(rows.stepRow('sound', 0, -1, 2)).toBe(1)
  })
})

describe('바꾼 줄 세기', () => {
  const base = {
    battleScene: 0, battleRule: 0, sound: 0, view: 0, battlePace: 1, flash: 0, language: 0, volume: 7,
  } as const

  it('안 바꿨으면 비었다', () => {
    expect(rows.changedRows(base, { ...base })).toEqual([])
  })

  it('바뀐 줄만 줄 차례대로 돌려준다', () => {
    const now = { ...base, sound: 1, battlePace: 2, language: 1 } as const
    expect(rows.changedRows(base, now)).toEqual(['battlePace', 'language', 'sound'])
  })

  it('같은 값으로 되돌리면 다시 안 바뀐 것이다', () => {
    const there = { ...base, view: 1 } as const
    expect(rows.changedRows(base, there)).toEqual(['view'])
    expect(rows.changedRows(base, { ...there, view: 0 })).toEqual([])
  })

  it('스냅숏은 설정 여덟만 뽑는다', () => {
    const noisy = { ...base, set: () => undefined, reset: () => undefined }
    expect(Object.keys(rows.snapshotOf(noisy)).sort()).toEqual(Object.keys(base).sort())
    expect(Object.keys(base)).toHaveLength(8)
  })

  it('음량을 바꾼 것도 바꾼 줄로 센다 — 「아니오」면 되돌아간다', () => {
    expect(rows.changedRows(base, { ...base, volume: 3 })).toEqual(['volume'])
    expect(rows.changedRows(base, { ...base, sound: 1, volume: 0 })).toEqual(['sound', 'volume'])
  })
})

describe('닫을 때 묻는다 (결정)', () => {
  const src = readFileSync(resolve(import.meta.dirname, 'OptionsScreen.tsx'), 'utf8')
  const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')

  it('바꾼 것이 있으면 49번 글로 묻고, 없으면 바로 닫는다', () => {
    expect(code).toContain('OPTIONS_TEXT.confirmChanges')
    expect(code).toMatch(/changed\.length > 0\) \{ setAsking\(true\); return \}\s*back\(\)/)
  })

  it('「아니오」는 연 순간의 값으로 되돌린다', () => {
    expect(code).toMatch(/if \(!yes\) \{\s*for \(const key of changed\) \{\s*options\.set\(key, opened\.current\[key\]/)
  })

  it('「처음부터」의 처음 칸은 아니오다 (하네스 계약)', () => {
    const reset = code.slice(code.indexOf('function ResetConfirm'))
    expect(reset).toMatch(/initial=\{1\}/)
  })
})

// 낮은 창(1024×600)에서 줄과 아래 설명 글이 겹쳤다 — 목록이 줄지 않아 띠 위로 넘쳤다
describe('다 안 들어가는 창에서 목록이 따라 밀린다', () => {
  it('보이는 줄이면 그대로 두고, 밖이면 모자란 만큼만 민다', () => {
    expect(rows.scrollFor(0, 280, 28, 60, 6)).toBe(0)
    expect(rows.scrollFor(0, 280, 404, 436, 6)).toBe(162)
    expect(rows.scrollFor(162, 280, 0, 60, 6), '끝에서 감겨 첫 줄로').toBe(0)
    expect(rows.scrollFor(162, 280, 120, 152, 6)).toBe(114)
  })
  it('목록 칸은 줄어들고 넘치면 밀린다', () => {
    const css = readFileSync(new URL('./optionsScreen.css.ts', import.meta.url), 'utf8')
    const list = css.slice(css.indexOf('export const list = style('), css.indexOf('export const LIST_FADE'))
    expect(list).toMatch(/minHeight: 0/)
    expect(list).toMatch(/overflowY: 'auto'/)
    expect(list).not.toMatch(/flex: '0 0/)
  })
})
