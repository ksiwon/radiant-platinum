// 앞 화면(타이틀 · 설치 · 오류 창)의 상태마다 화면을 세우고 남은 한글을 센다 (`run.mjs` ㉚)
//
// ⚠️ **0자만 보면 빈 화면도 통과한다.** 그래서 상태마다 ① 그 상태에만 있는 글이 떴는지 먼저 보고 ② 같은 화면을 한국어로도
// 열어 한글이 넉넉히 세어지는지 본다. 자가 고장 나면 여기서 떨어진다.
//
// 설치 스레드는 가짜다(`FAKE_WORKER`) — 롬 없이 「설치 중」과 「실패」를 세우려는 것이고, 재는 것은 변환이 아니라 글이다.
// 가짜가 주는 원문은 영어다: 접힌 「자세히」의 원문은 만든 사람에게 보내는 글이라 진짜 변환기는 한국어로 적는다
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import ts from 'typescript'

export const FRONT_LANGUAGES = ['en', 'ja']
const LANGUAGE_KEY = 'radiant-platinum.front-language'
const MARK_KEY = 'radiant-platinum.installed'

/** 글 표를 소스에서 읽는다. 타입만 걷으면 되는 파일들이다 */
async function readWords(file) {
  const text = readFileSync(resolve(import.meta.dirname, '../../src/front/words', file), 'utf8')
  const { outputText } = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}

async function wordsOf(language) {
  if (language !== 'ko') return (await readWords(`${language}.ts`))[language]
  const [install, title, trouble, boot] = await Promise.all(
    ['install', 'title', 'trouble', 'boot'].map((f) => readWords(`${f}.ts`)))
  return { install: install.installKo, title: title.titleKo, trouble: trouble.troubleKo, boot: boot.bootKo }
}

/** 설치 스레드 흉내 (`import/worker/protocol`). `mode`가 변환의 끝을 정한다 */
const FAKE_WORKER = (mode) => {
  globalThis.Worker = class extends EventTarget {
    postMessage(msg) {
      const say = (body) => setTimeout(() => {
        this.dispatchEvent(new MessageEvent('message', { data: { job: msg.job, ...body } }))
      }, 5)
      if (msg.kind === 'validate') {
        for (const step of ['size', 'header', 'release', 'files', 'samples']) say({ kind: 'step', step })
        say(mode === 'badRom'
          ? { kind: 'validated', report: { ok: false, step: 'header', why: 'x', detail: 'x', fault: { kind: 'otherGame', title: 'POKEMON D' } } }
          : { kind: 'validated', report: { ok: true, release: { marts: { common: { arm9RelativeOffset: '0x0' } } }, locales: ['en'], measured: { files: 1, overlays: 1, samples: {} } } })
      } else if (msg.kind === 'scanBdsp') {
        say(mode === 'badRom'
          ? { kind: 'scanned', scan: { ok: false, reason: 'no-root', why: 'x' } }
          : { kind: 'scanned', scan: { ok: true, root: 'AssetAssistant', groups: [], samples: {}, files: 12691, bytes: 9e9 } })
      } else if (msg.kind === 'convert') {
        if (mode === 'hang') say({ kind: 'progress', done: 1, total: 4 })
        else if (mode === 'full') say({ kind: 'failed', name: 'QuotaExceededError', message: 'quota' })
        else say({ kind: 'failed', name: 'Error', message: 'broken' })
      } else if (msg.kind === 'cancel') say({ kind: 'cancelled' })
    }
    terminate() {}
  }
}

const ROOMY = () => {
  Object.defineProperty(navigator.storage, 'estimate', { value: async () => ({ quota: 9e11, usage: 0 }) })
}
const CRAMPED = () => {
  Object.defineProperty(navigator.storage, 'estimate', { value: async () => ({ quota: 5e8, usage: 1e8 }) })
}
const NO_GPU = () => {
  Object.defineProperty(navigator, 'gpu', { value: undefined })
  const was = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
    return /webgl|webgpu/.test(kind) ? null : was.call(this, kind, ...rest)
  }
}
const NO_BROWSER = () => {
  delete globalThis.Worker
  delete globalThis.showDirectoryPicker
  Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined })
}

/** 보이는 글 · 이름표에 남은 한글. 제 언어로 적는 언어 이름(고르는 단추 · 「한국어 · English · 日本語」)은 뺀다 */
const COUNT = () => {
  for (const d of document.querySelectorAll('details')) d.open = true
  const hangul = /[ㄱ-ㅎㅏ-ㅣ가-힣]/g
  const found = []
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n !== null; n = walk.nextNode()) {
    const el = n.parentElement
    if (el.closest('script, style, noscript, button[lang="ko"]') || !el.checkVisibility()) continue
    if (n.data.trim() === '한국어 · English · 日本語') continue
    if (hangul.test(n.data)) found.push(n.data.trim())
    hangul.lastIndex = 0
  }
  for (const el of document.body.querySelectorAll('[title], [aria-label], [alt], [placeholder]')) {
    if (!el.checkVisibility()) continue
    for (const a of ['title', 'aria-label', 'alt', 'placeholder']) {
      const v = el.getAttribute(a)
      if (v !== null && hangul.test(v)) found.push(`${a}=${v}`)
      hangul.lastIndex = 0
    }
  }
  return { count: found.join('').match(hangul)?.length ?? 0, found: found.map((s) => s.slice(0, 40)).slice(0, 4) }
}

export async function frontHangul({ browser, origin, waitBoot, seed, groups, partial, plant }) {
  const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
  const text = (page, s) => page.getByText(s.split('\n')[0], { exact: false }).first()
  const pick = async (page) => {
    await page.locator('input[accept=".nds"]').setInputFiles({ name: 'a.nds', mimeType: 'application/octet-stream', buffer: Buffer.alloc(64) })
    // 폴더 입력은 플레이라이트가 진짜 폴더만 받는다. 표식을 떼면 같은 처리로 파일 하나가 들어간다
    const dir = page.locator('input[webkitdirectory]')
    await dir.evaluate((e) => { e.removeAttribute('webkitdirectory') })
    await page.locator('input[type=file]').nth(1).setInputFiles({ name: 'a.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(64) })
  }
  const start = async (page, t) => { await pick(page); await button(page, t.install.start).click() }

  /** 이름 · 여는 앞의 손질 · 부팅 뒤 심을 것 · 할 일 · 그 상태에만 있는 글 */
  const states = [
    { name: '처음', mark: (t) => t.install.beforeHead },
    { name: '지워짐', plant: (p) => p.evaluate((k) => { localStorage.setItem(k, '2026-12-10') }, MARK_KEY),
      mark: (t) => t.install.reason.gone },
    { name: '옛 판', plant: (p) => seed(p, { state: 'ready', groups, groupFormat: { chunks: 99 } }),
      act: async (p, t) => { await button(p, t.install.reinstall).click(); await button(p, t.install.wipe).click() },
      mark: (t) => t.install.reason.outdated },
    { name: '하다 만 설치', plant: (p) => seed(p, { state: 'partial', groups: partial }), mark: (t) => t.install.reason.partial },
    { name: '못 받는 파일', init: [[ROOMY], [FAKE_WORKER, 'badRom']], act: pick, mark: (t) => t.install.rom.otherGame },
    { name: '설치 중', init: [[ROOMY], [FAKE_WORKER, 'hang']], act: start, mark: (t) => t.install.running },
    { name: '취소', init: [[ROOMY], [FAKE_WORKER, 'hang']],
      act: async (p, t) => { await start(p, t); await button(p, t.install.stop).click() }, mark: (t) => t.install.cancelled },
    { name: '실패(공간)', init: [[ROOMY], [FAKE_WORKER, 'full']], act: start, mark: (t) => t.install.error.quota },
    { name: '실패(일부)', init: [[ROOMY], [FAKE_WORKER, 'fail']], act: start, mark: (t) => t.install.log.partly },
    { name: '미지원', init: [[NO_BROWSER], [NO_GPU]], mark: (t) => t.install.envBad },
    { name: '휴대폰', context: { hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } }, mark: (t) => t.install.keyboard },
    { name: '공간 부족', init: [[CRAMPED], [FAKE_WORKER, 'hang']], act: pick, mark: (t) => t.install.needSpace },
    { name: '타이틀', plant: (p) => seed(p, { state: 'ready', groups }), title: true,
      act: async (p) => { await p.locator('[role=toolbar] button').last().click() }, mark: (t) => t.title.unofficial },
    { name: '못 읽는 리포트', plant: async (p) => { await seed(p, { state: 'ready', groups }); await p.evaluate(plant, 'x') }, title: true,
      act: async (p, t) => { await button(p, t.title.newGame).click() }, mark: (t) => t.title.newConfirm },
    { name: '그래픽 오류', init: [[NO_GPU]], plant: (p) => seed(p, { state: 'ready', groups }), title: true,
      act: async (p, t) => { await button(p, t.title.newGame).click() }, mark: (t) => t.trouble.init.title },
  ]

  const failed = []
  const ruler = []
  for (const s of states) {
    for (const language of ['ko', ...FRONT_LANGUAGES]) {
      const t = await wordsOf(language)
      const context = await browser.newContext({ locale: 'ko-KR', serviceWorkers: 'block', ...s.context })
      try {
        await context.addInitScript(([k, v]) => { localStorage.setItem(k, v) }, [LANGUAGE_KEY, language])
        for (const [fn, arg] of s.init ?? []) await context.addInitScript(fn, arg)
        const page = await context.newPage()
        page.setDefaultTimeout(60_000)
        await page.goto(`${origin}/`, { waitUntil: 'load' })
        await waitBoot(page)
        if (s.plant) { await s.plant(page); await page.reload({ waitUntil: 'load' }); await waitBoot(page) }
        await page.waitForFunction((l) => document.documentElement.lang === l, language)
        await (s.title ? page.locator('[role=toolbar] button').first() : page.locator('h2').first()).waitFor()
        await s.act?.(page, t)
        await text(page, s.mark(t)).waitFor({ state: 'attached' })
        await page.waitForTimeout(400)
        const { count, found } = await page.evaluate(COUNT)
        if (language === 'ko') {
          ruler.push(count)
          if (count < 40) failed.push(`${s.name}: 한국어 화면인데 한글이 ${String(count)}자뿐이다 — 자가 못 센다`)
        } else if (count > 0) failed.push(`${s.name} ${language}: 한글 ${String(count)}자 「${found.join('」 「')}」`)
      } catch (e) {
        failed.push(`${s.name} ${language}: 화면을 못 세웠다 — ${String(e.message ?? e).split('\n').slice(0, 2).join(' ').slice(0, 140)}`)
      } finally { await context.close() }
    }
  }
  return {
    failed,
    said: `상태 ${String(states.length)}가지(${states.map((s) => s.name).join(' · ')}) × ${String(FRONT_LANGUAGES.length)} = 한글 0자`
      + ` · 같은 화면의 한국어 ${String(Math.min(...ruler))}~${String(Math.max(...ruler))}자`,
  }
}
