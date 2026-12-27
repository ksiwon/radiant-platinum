// 앞 화면의 언어 — 무엇으로 띄우는가, 세 벌이 짝이 맞는가, 표를 거치지 않은 글이 남았는가
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FRONT_LOCALE_KEY } from '../state/storageNames'
import {
  chooseFrontLocale, frontLocale, frontWords, pickFrontLocale, savedFrontLocale, startFront,
} from './frontLocale'
import type { FrontWords } from './words'
import { bootKo } from './words/boot'
import { bugKo } from './words/bug'
import { differencesKo } from './words/differences'
import { en } from './words/en'
import { fieldKo } from './words/field'
import { installKo } from './words/install'
import { ja } from './words/ja'
import { moreKo } from './words/more'
import { saveKo } from './words/save'
import { titleKo } from './words/title'
import { troubleKo } from './words/trouble'

const ko: FrontWords = {
  boot: bootKo, title: titleKo, more: moreKo, differences: differencesKo, bug: bugKo, save: saveKo,
  trouble: troubleKo, field: fieldKo, install: installKo,
}

describe('무슨 언어로 띄우는가', () => {
  it('고른 적이 없으면 브라우저의 언어를 본다 — 한국어, 일본어, 나머지는 영어', () => {
    expect(pickFrontLocale(null, 'ko-KR')).toBe('ko')
    expect(pickFrontLocale(null, 'ko')).toBe('ko')
    expect(pickFrontLocale(null, 'ja-JP')).toBe('ja')
    expect(pickFrontLocale(null, 'en-US')).toBe('en')
    expect(pickFrontLocale(null, 'fr')).toBe('en')
    // 앞 두 글자만 같은 다른 언어 (콘칸어)
    expect(pickFrontLocale(null, 'kok-IN')).toBe('en')
    expect(pickFrontLocale(null, undefined)).toBe('en')
  })

  it('고른 것이 브라우저보다 먼저다. 모르는 값은 고른 적이 없는 것이다', () => {
    expect(pickFrontLocale('ja', 'ko-KR')).toBe('ja')
    expect(pickFrontLocale('de', 'ko-KR')).toBe('ko')
  })

  describe('띄우고 바꾸기', () => {
    let kept: Map<string, string>
    const root = { lang: 'ko' }
    beforeEach(() => {
      kept = new Map()
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v) },
      })
      vi.stubGlobal('document', { documentElement: root })
    })
    afterEach(async () => {
      await chooseFrontLocale('ko')
      vi.unstubAllGlobals()
    })

    it('브라우저가 일본어면 일본어 표로 뜨고 문서의 언어도 맞는다', async () => {
      vi.stubGlobal('navigator', { language: 'ja-JP' })
      await startFront()
      expect(frontLocale()).toBe('ja')
      expect(root.lang).toBe('ja')
      expect(frontWords('title', titleKo)).toBe(ja.title)
      // 띄우는 것만으로는 고른 것으로 치지 않는다
      expect(kept.size).toBe(0)
    })

    it('고르면 남고, 다음에 그 언어로 뜬다', async () => {
      vi.stubGlobal('navigator', { language: 'ko-KR' })
      expect(await chooseFrontLocale('en')).toBe(true)
      expect(kept.get(FRONT_LOCALE_KEY)).toBe('en')
      await startFront()
      expect(frontLocale()).toBe('en')
    })

    it('⚠️ 저장소가 막혀 있어도 뜨고, 이 탭에서는 바뀐다', async () => {
      const blocked = () => { throw new DOMException('denied', 'SecurityError') }
      vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
      vi.stubGlobal('navigator', { language: 'fr-FR' })
      expect(savedFrontLocale()).toBeNull()
      await startFront()
      expect(frontLocale()).toBe('en')
      expect(await chooseFrontLocale('ja')).toBe(true)
      expect(frontLocale()).toBe('ja')
    })

    describe('표가 늦거나 안 올 때', () => {
      let arrive: (words: object) => void
      let front: typeof import('./frontLocale')
      const load = async (): Promise<object> => new Promise((done) => { arrive = done })
      beforeEach(async () => {
        vi.stubGlobal('navigator', { language: 'en-US' })
        vi.resetModules()
        vi.doMock('./words/en', load)
        front = await import('./frontLocale')
        vi.useFakeTimers()
      })
      afterEach(() => { vi.useRealTimers(); vi.doUnmock('./words/en'); vi.resetModules() })

      it('⚠️ 답이 안 와도 한국어로 뜬다 — 빈 화면으로 묶이지 않는다', async () => {
        const started = front.startFront()
        await vi.advanceTimersByTimeAsync(4000)
        await started
        expect(front.frontLocale()).toBe('ko')
      })

      it('늦게 온 표는 그 언어로 바꾸고, 그사이 사람이 고른 것은 덮지 않는다', async () => {
        const started = front.startFront()
        await vi.advanceTimersByTimeAsync(4000)
        await started
        await front.chooseFrontLocale('ko')
        arrive({ en })
        await vi.advanceTimersByTimeAsync(100)
        expect(front.frontLocale()).toBe('ko')
      })
    })
  })
})

/** 표의 잎마다 [자리, 글]. 함수는 자리표를 넣어 부른다 */
function leaves(node: unknown, at = ''): [string, string][] {
  if (typeof node === 'string') return [[at, node]]
  if (typeof node === 'function') {
    const args = Array.from({ length: node.length }, (_, i) => `<${String(i)}>`)
    return [[at, String((node as (...a: string[]) => unknown)(...args))]]
  }
  return Object.entries(node as object).flatMap(([k, v]) => leaves(v, at === '' ? k : `${at}.${k}`))
}

describe('세 벌의 짝', () => {
  const [koAll, enAll, jaAll] = [ko, en, ja].map((w) => new Map(leaves(w)))

  it('같은 자리에 같은 수의 글이 있고 빈 글이 없다', () => {
    for (const other of [enAll!, jaAll!]) expect([...other.keys()].sort()).toEqual([...koAll!.keys()].sort())
    for (const all of [koAll!, enAll!, jaAll!]) {
      for (const [at, text] of all) expect(text.trim(), at).not.toBe('')
    }
  })

  it('영어 · 일본어 표에 한글이 안 남았다', () => {
    for (const all of [enAll!, jaAll!]) {
      for (const [at, text] of all) expect(text, at).not.toMatch(/[ㄱ-ㅎ가-힣]/)
    }
  })

  it('끼워 넣는 값을 한 언어에서 빠뜨리지 않는다', () => {
    // 값에 따라 글이 갈리는 자리(단수 · 복수)도 자리표는 그대로 나온다
    const holes = (s: string): string[] => [...new Set(s.match(/<\d>/g) ?? [])].sort()
    for (const [at, text] of koAll!) {
      expect(holes(enAll!.get(at)!), at).toEqual(holes(text))
      expect(holes(jaAll!.get(at)!), at).toEqual(holes(text))
    }
  })

  it('글이 가리키는 단추 이름이 그 언어의 단추에 있는 글자 그대로다', () => {
    const missing: string[] = []
    const named: Record<string, RegExp> = { ko: /「([^」]+)」/g, en: /“([^”]+)”/g, ja: /「([^」]+)」/g }
    for (const [lang, all] of [['ko', koAll!], ['en', enAll!], ['ja', jaAll!]] as const) {
      const texts = [...all.values()]
      for (const [at, text] of all) {
        for (const [, name] of text.matchAll(named[lang]!)) {
          // 브라우저 설정의 칸 이름이라 우리 단추가 아니다
          if (at === 'trouble.init.next.setting') continue
          // 「전부 지우고 처음부터」와 「지난번 그대로」는 단추에서 뒤에 괄호가 더 붙는다
          const hit = texts.some((s) => s === name || s.startsWith(name!))
          if (!hit) missing.push(`${lang} ${at}: ${name!}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})

/** 앞 화면의 파일 — 여기서 사람에게 보이는 글은 전부 표를 거친다 */
const FRONT_FILES = [
  'src/app/BootGate.tsx', 'src/app/boot.ts', 'src/main.tsx',
  'src/import/bdsp/scan.ts', 'src/import/install/wipe.ts', 'src/import/platinum/validate.ts',
  'src/import/ui/ImportWizard.tsx', 'src/import/ui/ScrollPane.tsx', 'src/import/ui/installErrors.ts',
  'src/state/report.ts', 'src/state/save/portable.ts', 'src/state/writerLock.ts',
  'src/ui/common/Hint.tsx', 'src/ui/hud/PlayNotice.tsx', 'src/ui/hud/WriterTabNotice.tsx',
  'src/ui/screens/BugReport.tsx', 'src/ui/screens/ChunkBoundary.tsx', 'src/ui/screens/Differences.tsx',
  'src/ui/screens/FrontLanguage.tsx', 'src/ui/screens/MoreMenu.tsx', 'src/ui/screens/PatchNotes.tsx',
  'src/ui/screens/RendererTrouble.tsx', 'src/ui/screens/RestoreScreen.tsx', 'src/ui/screens/SceneBoundary.tsx',
  'src/ui/screens/TitleScreen.tsx', 'src/ui/screens/WorldCover.tsx',
]

/**
 * 화면에 안 나오거나 한국어로 두는 글. 조각이 이 말로 시작하면 넘어간다
 */
const LEFT_KOREAN: Readonly<Record<string, readonly string[]>> = {
  // 만든 사람에게 가는 메일의 본문이다
  'src/ui/screens/BugReport.tsx': ['답장 받을 메일: ', '안 적음', '판 ', '창 ', 'Radiant Platinum 플레이어', '[레디언트] '],
  // 표의 자리를 고치는 사람만 보는 예외 (`supported.json`)
  'src/import/platinum/validate.ts': [
    ': romOffset이', ': 표의 차', '가 ', '이 롬의', '와 다르다', ' 자리가 이상하다',
  ],
  // Provider가 드는 까닭 — 요청이 새면 콘솔에 뜬다
  'src/app/boot.ts': ['이 브라우저는 OPFS를', '이 창에서는 브라우저 저장소(OPFS)를'],
  // `DirSource`의 이름. 화면은 `t.dirChosen`을 쓴다
  'src/import/bdsp/scan.ts': [
    '선택한 폴더', '맵·게임', '배틀 표와', '주인공·NPC', '배틀 무대와', '포켓몬 배틀 프리팹',
  ],
  // 접힌 「진단 정보」의 꼬리표와 개발판에만 그리는 표
  'src/import/ui/ImportWizard.tsx': [
    'Platinum 확인: ', '폴더 확인: ', ' 실패: ', '설치 실패: ', '에셋 지우기: ',
    '보안 컨텍스트', '폴더 선택 API', 'webkitdirectory 폴백', '재는 중', '안 잼',
    '\n파일 ', '개 · 오버레이 ', '개', '\n상점 표', '줄', '번들 ', '목록 파일 없음', '됨', '안 됨',
  ],
}

describe('표를 거치지 않은 글', () => {
  it.each(FRONT_FILES)('%s', (file) => {
    const source = ts.createSourceFile(file, readFileSync(resolve(file), 'utf8'), ts.ScriptTarget.Latest, true)
    const allowed = LEFT_KOREAN[file] ?? []
    const left: string[] = []
    const visit = (node: ts.Node): void => {
      // 콘솔에만 찍는 글은 사람 화면이 아니다
      if (ts.isCallExpression(node) && node.expression.getText(source).startsWith('console.')) return
      const text = ts.isStringLiteralLike(node) || ts.isJsxText(node) || ts.isTemplateHead(node)
        || ts.isTemplateMiddleOrTemplateTail(node) ? node.text : ''
      if (/[가-힣]/.test(text) && !allowed.some((a) => text.startsWith(a))) left.push(text.trim())
      ts.forEachChild(node, visit)
    }
    visit(source)
    expect(left).toEqual([])
  })
})
