// 영어 · 일본어로 놀 때 메뉴에 한국어가 남지 않는가 (`screenWords.ts`)
//
// ⚠️ **화면 파일을 문법 나무로 읽는다.** 정규식으로 한글을 찾으면 주석이 다 걸린다. 화면 파일에 한글 글자열을 바로 적으면 영어로 켠
// 사람에게 그 줄만 한국어로 뜬다 — 트레이너 카드 · 시작 메뉴 · 리포트 창이 그랬다.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { SCREEN_WORDS } from './screenWords'

const HANGUL = /[가-힣]/

/**
 * 그대로 두는 파일.
 *
 * `CreditsScreen`은 우리 크레딧(인명 · 단체 이름)이고, `EvolutionScreen` · `EvolutionLearn` · `itemAction`은 롬 뱅크가 안 왔을 때만
 * 쓰는 대신 글이다 — 뱅크가 오면 그 언어로 나온다
 */
const KEEP = new Set(['CreditsScreen.tsx', 'EvolutionScreen.tsx', 'EvolutionLearn.tsx', 'itemAction.ts'])

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const at = join(dir, name)
    if (statSync(at).isDirectory()) return files(at)
    return /\.tsx?$/.test(name) && !/\.test\.|testkit|\.css\.ts$/.test(name) && !KEEP.has(name) ? [at] : []
  })
}

/** 이미 언어로 가르는 자리인가 — `our(ko, en, ja)` · `pickLang` · `ko:` 칸 · `case 'ko'` · `locale === … ? …` */
function isPerLocale(node: ts.Node): boolean {
  for (let n: ts.Node | undefined = node; n; n = n.parent) {
    if (ts.isCallExpression(n) && /^(our|pickLang|console\.\w+)$/.test(n.expression.getText())) return true
    if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText())) return true
    if (ts.isPropertyAssignment(n) && n.name.getText() === 'ko') return true
    if (ts.isCaseClause(n) && n.expression.getText() === "'ko'") return true
    if (ts.isConditionalExpression(n) && /\b(locale|language)\b/.test(n.condition.getText())) return true
    // 연출 화면의 `title`은 안 그린다 (`MenuScreen`의 `cinematic`)
    if (ts.isJsxOpeningElement(n) && n.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText() === 'cinematic')) return true
  }
  return false
}

function hangulIn(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: string[] = []
  const walk = (node: ts.Node): void => {
    const isText = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || ts.isJsxText(node)
    if (isText && HANGUL.test(node.getText()) && !isPerLocale(node)) {
      const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
      found.push(`${relative(import.meta.dirname, file)}:${String(line)} ${node.getText().trim().slice(0, 60)}`)
      return
    }
    ts.forEachChild(node, walk)
  }
  walk(source)
  return found
}

/** 표 한 벌의 칸 이름 → 글. 함수 칸은 불러 본다 */
function flat(value: unknown, at = ''): [string, string][] {
  if (typeof value === 'string') return [[at, value]]
  if (typeof value === 'function') return [[at, String((value as (x: unknown) => unknown)(3))]]
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => flat(v, `${at}.${k}`))
}

describe('메뉴 화면의 글', () => {
  it('화면 파일에 언어를 안 가르는 한글이 없다', () => {
    expect(files(import.meta.dirname).flatMap(hangulIn)).toEqual([])
  })

  it('영어 · 일본어 칸에 한글이 안 섞였고 빈 칸이 없다', () => {
    const keys = flat(SCREEN_WORDS.ko).map(([k]) => k)
    for (const locale of ['en', 'ja'] as const) {
      const words = flat(SCREEN_WORDS[locale])
      expect(words.map(([k]) => k)).toEqual(keys)
      for (const [k, text] of words) {
        expect(text, `${locale}${k}`).not.toMatch(HANGUL)
        expect(text.trim(), `${locale}${k}`).not.toBe('')
      }
    }
  })
})
