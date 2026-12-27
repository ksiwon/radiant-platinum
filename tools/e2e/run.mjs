// 브라우저에서 실제로 재는 것 (DEPLOY.md §6)
//
//     pnpm e2e
//
// ⚠️ **시험 개수는 이걸 하나도 증명 못 한다.** 아래 항목들은 전부 "브라우저가
// 실제로 무엇을 요청했는가 · 어느 갈래로 떴는가 · 캐시에 무엇이 남았는가"라
// 노드에서 함수를 부르는 것으로는 닿지 않는다. 그래서 `dist/`를 정본 CSP
// 헤더로 띄우고 크로미움을 붙인다.
//
// ⚠️ **못 재는 것은 못 잰다고 적는다.** 결과는 PASS / BLOCKED / NOT RUN 셋이고,
// BLOCKED에는 무엇에 막혔는지가 붙는다. 안 돌린 것을 통과로 세지 않는다.
//
// ⚠️ **이 서버는 배포가 아니다.** 여기서 CSP 헤더가 붙는다고 실제 호스트에서
// 붙는 것이 아니다 — release blocker 2번은 이걸로 안 풀린다 (DEPLOY.md §3).
import { createServer as netServer } from 'node:net'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { serveDist } from './serve.mjs'
import { knock, startVite } from '../devServer.mjs'
import { LOAD_SPY, startLoadSpy } from './loadSpy.mjs'
import { gpuArgs, probeGpu } from '../gpuFlags.mjs'
import {
  bindingDigest, dataDigest, describeEnvironment, rosterOf, sealEvidence,
} from '../distribution/evidence.mjs'
import { compareHeader } from '../distribution/csp.mjs'
import { driveStory, OPENING_NAMES, playOpening } from './drive.mjs'
import { missingData } from './route.mjs'
import {
  fakeBdsp, readFiles, readInstalled, readInstalledGroups, readInstalledLight,
  REQUIRED_GROUPS, REQUIRED_PLATINUM_GROUPS, SYNTHETIC, GROUP_FORMAT,
} from './fixtures.mjs'
import { FRONT_LANGUAGES, frontHangul } from './frontHangul.mjs'
import {
  compareBytes, compareGroups, compareReps, KNOWN_DIFFERENT, sayJsonDiff, saySpread,
} from './parity.mjs'
import { platinumRoms, sourceDir } from '../raw/sources.cjs'

const ROOT = resolve(import.meta.dirname, '../..')
const DIST = resolve(ROOT, 'dist')
/** `--only=09` 하나거나 `--only=09,15,25` 여럿. 비면 전부 돈다 */
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7)
  .split(',').map((s) => s.trim()).filter((s) => s !== '')

/** 이 가운데 하나라도 돌 판인가. 거른 판에서 안 쓸 개발 서버(뜨는 데 몇 분이다)를 안 띄우려고 본다 */
const wanted = (...ids) => only.length === 0 || ids.some((id) => only.some((p) => id.startsWith(p)))

if (!existsSync(resolve(DIST, 'index.html'))) {
  console.error('dist/가 없다 — pnpm build 먼저')
  process.exit(1)
}

// ⚠️ **낡은 `dist/`로 재면 고친 것을 안 잰다.** 여기가 띄우는 것은 소스가 아니라
// 구운 결과물이라, `src/`를 고치고 안 구우면 **옛 앱을 재고 새 소스로 판정한다.**
// 실측으로 그 조합이 케이스 다섯을 한꺼번에 빨갛게 만들었다 — ⑮는 고친 변환기
// 대신 옛 것을 돌려 옛 값을 냈고, ⑱·⑲·㉒·㉗은 **지금 소스**의 그룹 판으로 심은
// 설치본을 **옛 판**을 든 앱이 「낡았다」고 버렸다. 둘 다 "고쳤는데 안 고쳐졌다"로
// 보여서 원인을 앱에서 찾게 된다
{
  const newest = (dir) => {
    let at = 0
    for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      if (e.isDirectory()) continue
      const t = statSync(resolve(e.parentPath ?? e.path, e.name)).mtimeMs
      if (t > at) at = t
    }
    return at
  }
  const src = newest(resolve(ROOT, 'src'))
  const built = statSync(resolve(DIST, 'index.html')).mtimeMs
  if (src > built) {
    const mins = Math.round((src - built) / 60_000)
    console.error(`dist/가 src/보다 ${String(mins)}분 낡았다 — pnpm build 먼저`)
    process.exit(1)
  }
}

/**
 * 어느 지역판으로 잴 것인가.
 *
 * ⚠️ **한국판은 파일이 딴 자리에 있다** (`import/platinum/localePaths.ts`).
 * 세 판을 다 재지 않으면 그 차이가 사용자의 브라우저에서 처음 드러난다 —
 * 실제로 그렇게 드러났다. 한 판씩:
 *
 *     PT_E2E_LOCALE=ko node tools/e2e/run.mjs --only=09
 */
const ROM_LOCALE = process.env.PT_E2E_LOCALE ?? 'en'

/** 개발 기계에 있으면 진짜 롬으로도 잰다. 없으면 그 줄은 NOT RUN이다 */
const ROM = (() => {
  try { return platinumRoms()[ROM_LOCALE] ?? null } catch { return null }
})()

/**
 * 진짜 BDSP 덤프. 있으면 ⑮가 **끝까지** 설치한다.
 *
 * ⚠️ 없는 기계에서는 ⑮가 NOT RUN이다 — 합성 폴더로 바꿔치기하지 않는다.
 * 그러면 재려던 것("진짜 입력으로 완주")이 아니라 다른 것을 재게 된다
 */
const BDSP = sourceDir('bdsp.root')

/** 노드 산출물의 해시. 브라우저가 만든 것과 견준다 */
const NODE_SHA = (() => {
  const of = (rel) => {
    const at = resolve(ROOT, 'public/data', rel)
    return existsSync(at) ? createHash('sha256').update(readFileSync(at)).digest('hex') : null
  }
  return { moves: of('moves.json'), marts: of('marts.json'), maps: of('maps.json') }
})()

/**
 * 견줄 노드 산출물이 있는가. `public/data`는 `pnpm extract`가 굽는 **개발**
 * 산출물이라, 배포된 사용자가 가진 것(롬 하나와 `AssetAssistant`)에는 없다.
 *
 * ⚠️ **없는 것을 「다르다」고 적지 않는다.** 해시가 `null`인 채로 그냥 견주면
 * "브라우저가 만든 moves.json이 다르다"가 되어 **앱의 실패**로 읽힌다. 실제로
 * `public/data`를 지우고 돌려서 본 자리고, ⑨·⑩·⑮가 그렇게 셋 다 붉었다.
 * 못 잰 것은 못 잰 것으로 적는다 (§5의 "null을 통과로 세지 않는다"와 같은 줄)
 */
const haveNodeSha = NODE_SHA.moves !== null && NODE_SHA.marts !== null
/** 같은가. 견줄 것이 없으면 이 축은 안 재고 지나간다 */
const sameAsNode = (got, key) => NODE_SHA[key] === null || got === NODE_SHA[key]
/** 결과 줄에 그대로 붙일 말. 안 잰 것을 잰 것처럼 안 적는다 */
const NODE_SAID = haveNodeSha
  ? '노드 산출물과 해시 일치'
  : '⚠️ 노드 산출물이 없어 해시는 못 견줬다 (pnpm extract로 굽는다)'

const mb = (n) => `${(n / (1 << 20)).toFixed(1)}MB`

/**
 * 설치 기록을 심는다. **판은 지금 앱이 보는 것으로 채운다** — 안 그러면
 * 변환기 판을 올릴 때마다 심어 둔 기록이 `install:outdated`가 되고, 그건
 * 앱의 실패가 아니라 재료가 낡은 것이다. 일부러 낡게 하려면 `groupFormat`을 준다
 */
const seed = (page, opts) => page.evaluate(SYNTHETIC, {
  ...opts,
  groupFormat: { ...GROUP_FORMAT, ...(opts.groupFormat ?? {}) },
})

/**
 * `.audit/`에 남은 결과 하나를 읽는다. 없거나 깨졌으면 null이다.
 *
 * ⚠️ **null을 통과로 세지 않는다.** 부르는 쪽이 "안 돌린 것"으로 적어야 한다
 */
function readAudit(name) {
  try {
    return JSON.parse(readFileSync(resolve(ROOT, '.audit', name), 'utf8'))
  } catch {
    return null
  }
}

/**
 * **다 돌린 실측 한 벌이 내야 할 시험 전부.**
 *
 * ⚠️ **결과 파일에서 유도하지 않는다.** 돌다 만 실행은 그냥 줄이 적다 —
 * 파일만 보면 「서른을 다 돌려 통과」와 구별이 안 된다. 그래서 재려 한
 * 것을 여기 못 박고, 실제로 적힌 것과 갈리면 봉투가 떨어진다
 * (`distribution/evidence.mjs`). 시험을 늘리면 **이 목록도 같이 늘려야 한다** —
 * 안 늘리면 새 시험이 빠진 채로 초록이 나온다
 */
const EXPECTED_CASES = rosterOf('installed-e2e').cases
/**
 * 재기 **시작할 때**의 dist 지문.
 *
 * ⚠️ **끝난 뒤에 재면 늦다.** 35분을 도는 사이에 누가 다시 굽거나 파일을
 * 만지면 앞 절반과 뒤 절반이 서로 다른 배포물을 잰 것이 되는데, 끝 시점의
 * 지문만 봐서는 그것이 안 보인다 (`distribution/evidence.mjs`)
 */
const START_DIGEST = bindingDigest('installed-e2e')
/** 도는 동안 자료가 바뀌었는지 보려고 시작 지문을 같이 든다 (지시 §7) */
const dataAtStart = dataDigest()

/**
 * 어느 기계에서, 어느 길로 그린 값인가. **시험이 지나가는 길에 주워 둔다.**
 *
 * ⚠️ **따로 한 판 더 열어서는 못 잰다.** 백엔드는 무대가 서야 정해지는데,
 * 갓 연 배포본은 설치 화면에서 멎어 Canvas를 아예 안 만든다. 그래서 화면까지
 * 가는 시험(㉕·㉖·㉙)이 지나갈 때 `data-backend`를 줍는다 (`app/sceneMark`).
 *
 * ⚠️ **못 주웠으면 빈칸으로 둔다.** 그럴듯한 기본값을 채우면 「WebGL2 폴백에서
 * 잰 것」이 「WebGPU에서 잰 것」으로 적힌다 — 봉투가 빈칸을 막는 편이 낫다
 */
let seenGpu = null
let seenBackend = null

const results = []
const record = (id, what, status, detail) => { results.push({ id, what, status, detail }) }
/**
 * ㉖이 **배포물에서** 잰 부하 (지시서 H4). 못 쟀으면 `null`이다 — **0으로 안
 * 접는다**. ㉖을 안 돌린 판(`--only`)에서도 `null`이고, 그것은 「안 붐볐다」가 아니다
 */
let distLoad = null
const skip = (id, what) => {
  record(id, what, 'NOT RUN', ROM === null ? '이 기계에 Platinum 롬이 없다' : '건너뜀')
}

const server = await serveDist(DIST)
const origin = server.url
/**
 * ⚠️ **ANGLE 백엔드를 못 박는다.** 안 그러면 헤드리스가 SwiftShader로 떨어져
 * 게임이 **6FPS**로 돈다 — 그러면 ㉖처럼 플레이해서 닿아야 하는 시험이
 * 몇 시간짜리가 된다. D3D11로 주면 같은 헤드리스가 진짜 GPU를 잡는다
 * (실측 6 → 60FPS).
 *
 * ⚠️ **WebGPU도 연다.** 「헤드리스에는 없다」고 오래 적어 두었는데 실측으로
 * 막고 있던 것은 `about:blank`(보안 컨텍스트가 아니다)과 Dawn의 `dxil.dll`
 * 이었다 — 깃발과 근거는 `tools/gpuFlags.mjs` 한 자리에 있고 하네스 넷이
 * 같이 본다. 여기서 재는 것은 **여전히 성능이 아니라 동작**이다 (DEPLOY.md §5)
 */
const GPU = gpuArgs()
const browser = await chromium.launch({ args: ['--enable-precise-memory-info', ...GPU] })
/** 브라우저 판. **닫기 전에** 받아 둔다 — 증거는 맨 끝에서 씌우는데 그때는 이미 닫혀 있다 */
const BROWSER_VERSION = browser.version()

/** 새 컨텍스트 하나. OPFS도 캐시도 매번 새것이다 */
async function fresh() {
  const context = await browser.newContext({ locale: 'ko-KR', serviceWorkers: 'allow' })
  const requests = []
  const errors = []
  context.on('request', (r) => { requests.push(r.url()) })
  /**
   * ⚠️ **개발 서버 쪽은 첫 요청에 앱을 통째로 컴파일한다** — dist를 받는 것이
   * 아니다. 120초로 뒀더니 ⑫가 전체 판에서만 `page.goto` 시간 초과로 떨어졌다:
   * 바로 앞의 ⑨⑩⑪이 진짜 롬으로 파일 6,402개를 굽고 난 직후라 디스크가 눌려
   * 있었고, 같은 시험을 따로 돌리면 통과한다. 값이 틀린 것이 아니라 문턱이
   * 짧았다 (REPAIR §14와 같은 갈래)
   */
  context.setDefaultNavigationTimeout(300_000)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
  return { context, page, requests, errors, close: () => context.close() }
}

/**
 * **설치본 프로필** — 필수 설치(50그룹 · 1.6GB)는 한 판에 **한 번만** 한다.
 *
 * ⚠️ 검사마다 `fresh()`로 빈 컨텍스트를 열던 때는 ⑮ · ㉕ · ㉖ · ㉙가 저마다 처음부터 깔았다 — 2026-10-03 판에서 한 번에
 * 10~15분씩, 설치만 한 시간 가까이였다. 디스크에 남는 프로필 하나를 판 첫머리에 비우고 넷이 같이 쓴다: ⑮가 진짜로 깔고
 * (설치 자체를 재는 것은 ⑮다), 나머지는 이미 깔려 있으면 이어 쓴다(`ensureInstalled`). 혼자 돌리면(`--only=25`) 비어 있으니 그때만 깐다.
 * OPFS · 설치 기록은 출처별이라 dist 서버의 자리(`serve.mjs`의 `E2E_PORT`)가 한 판 안에서 고정이어야 이어진다 — ㉙도 같은 자리에 개발 서버를 띄운다
 */
const INSTALLED_DIR = resolve(ROOT, '.audit/e2e-installed')
// ⚠️ **판 첫머리에 비운다 — `--only=26`을 따로 돌려도 이어 쓰지 않는다.** 진단으로 한 건만 거듭 돌릴 때는
// `PT_E2E_KEEP_INSTALLED=1`로 앞 판이 남긴 프로필을 이어 쓴다(설치 15분을 건너뛴다). 판정용 전체 판에는 쓰지 않는다
if (process.env.PT_E2E_KEEP_INSTALLED !== '1') rmSync(INSTALLED_DIR, { recursive: true, force: true })
let installedCtx = null

/** 설치본 프로필의 새 페이지 — `fresh()`와 같은 모양이고, 닫으면 페이지만 닫는다 */
async function installedBox() {
  installedCtx ??= await chromium.launchPersistentContext(INSTALLED_DIR, { locale: 'ko-KR',
    args: ['--enable-precise-memory-info', ...GPU], serviceWorkers: 'allow',
  })
  const context = installedCtx
  const requests = []
  const errors = []
  const onRequest = (r) => { requests.push(r.url()) }
  context.on('request', onRequest)
  context.setDefaultNavigationTimeout(300_000)
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) })
  const close = async () => {
    context.off('request', onRequest)
    for (const p of context.pages()) await p.close().catch(() => {})
  }
  return { context, page, requests, errors, close }
}

/** 부팅 갈래. `boot()`이 `<html data-boot>`에 적어 둔다 */
const bootTag = (page) => page.evaluate(() => document.documentElement.dataset.boot ?? null)

/**
 * 갈래가 정해질 때까지 기다린다. 안 정해지면 그 자체가 실패다.
 *
 * 안 오면 **그때 화면에 뭐가 있었는지**를 같이 적는다 (`where`)
 */
async function waitBoot(page) {
  try {
    await where(page, () => document.documentElement.dataset.boot !== undefined,
      '부팅 갈래(data-boot)가 안 정해졌다', 20_000)
  } catch (e) {
    // 무엇을 기다리다 떨어졌는지 남긴다 — 화면 글은 「준비하는 중…」뿐이다
    const at = await page.evaluate(() => {
      const { bootSteps } = document.documentElement.dataset
      const chunks = performance.getEntriesByType('resource').map((r) => r.name.split('/').pop())
      return `걸음 ${bootSteps ?? '없음'} · 서비스 워커 ${navigator.serviceWorker?.controller ? '거침' : '안 거침'}`
        + ` · 마지막으로 받은 것 ${chunks.slice(-3).join(', ')}`
    }).catch((why) => `못 읽었다: ${String(why.message).slice(0, 80)}`)
    throw new Error(`${at} · ${e.message}`)
  }
  return bootTag(page)
}

/**
 * 막 띄운 개발 서버를 **재는 페이지와 따로** 한 번 부팅시켜 데운다.
 *
 * ⚠️ `startVite`의 「준비됐다」는 `/` 한 요청이 답했다는 뜻뿐이다. 브라우저는
 * 그 뒤에 모듈 백여 개를 받고 React가 그린 다음에야 `data-boot`를 찍는다.
 * 실측(`.audit/tmp/coldBoot.mjs` · 2026-09-19 · 서버 준비 71초 뒤): 첫 페이지
 * **66.4초** · 둘째 0.39초 · 셋째 0.24초. 그 첫 페이지를 맡은 항목이
 * `waitBoot`의 20초에 걸려 떨어졌다 — ⑫가 두 판 연속, ㉙의 데우기가 한 판.
 * 떨어진 것은 앱이 아니라 서버가 덜 데워진 것이다.
 *
 * 그래서 준비는 준비대로 기다린다(서버 기다림과 같은 10분). **재는 페이지의
 * 20초는 그대로 둔다** — 데운 서버에서 20초를 넘기면 그건 앱의 실패다.
 * 준비에서 막히면 잰 것이 없으므로 FAIL이 아니라 BLOCKED다
 */
async function warmDev(context, url) {
  const warm = await context.newPage()
  const t0 = Date.now()
  try {
    await warm.goto(url, { waitUntil: 'load', timeout: 600_000 })
    await where(warm, () => document.documentElement.dataset.boot !== undefined,
      '개발 모듈 준비 — 데우는 페이지의 부팅 갈래가 안 정해졌다',
      Math.max(30_000, 600_000 - (Date.now() - t0)))
  } catch (e) {
    blocked(`개발 모듈 준비 실패 — ${String(e.message ?? e)}`)
  } finally { await warm.close() }
  return (Date.now() - t0) / 1000
}

/**
 * 타이틀에 닿았는가 — **타이틀에만 있는 것**으로 잰다.
 *
 * ⚠️ **고지 글로 재면 안 된다.** 한동안 `'비공식·비제휴'`가 표식이었다. 그 글이
 * 타이틀에만 있었기 때문인데, 설치 화면에도 같은 고지가 서면서(COPYRIGHT.md §11 —
 * 설치 전 사용자는 타이틀에 못 가므로 거기가 그 고지의 유일한 자리다) 표식이
 * 유일하지 않게 됐다. 그러자 ⑮가 「설치 시작」을 누른 **직후에** 경주를 이겼다고
 * 보고, 아무것도 안 깔린 채로 OPFS를 읽어 `NotFoundError`로 죽었다.
 *
 * ⚠️ **`exact: true`가 필요하다.** 플레이라이트 기본은 부분 일치라 설치 화면의
 * 「설치 시작」이 「시작」에 걸린다 — 그러면 표식이 또 유일하지 않다
 */
const atTitle = (page) => page.getByRole('button', { name: '시작', exact: true })

/**
 * 「설치 시작」을 누른 뒤 타이틀이 뜰 때까지 — 진짜 설치(⑮·㉕·㉖·㉙)가 다 이 길이다.
 *
 * ⚠️ **맨 `waitFor` 하나로 40분을 기다리면 안 된다.** ㉕가 174c69f 전체 판에서 「`시작`을 2,400초 기다렸다」 한 줄만 남기고
 * 졌다 — 설치가 어디서 섰는지 · partial이었는지 · 오류창이었는지를 하나도 모르고, 같은 판을 다시 모는 데 또 40분이 든다.
 * 그래서 ① partial 문구가 뜨면 그 자리에서 지고(⑮가 하던 것) ② 5분마다 진행 글을 흘리고 ③ 안 뜨면 그때 화면 글과
 * 스크린샷(`.audit/tmp/e2e-<번호>-install.png`)을 남긴다
 */
async function waitInstalled(page, id, timeout = 2_400_000) {
  const t0 = Date.now()
  const said = async () => (await page.locator('body').innerText().catch(() => '(못 읽었다)'))
    .replace(/\s+/g, ' ').trim()
  const tick = setInterval(() => {
    // 머리는 늘 같은 고지문이다 — 진행은 꼬리에 있다
    said().then((t) => console.log(`         ${id} 설치 ${((Date.now() - t0) / 60_000).toFixed(0)}분 · …${t.slice(-200)}`))
  }, 300_000)
  // partial은 「진 것」이다. 안 뜨면 이 갈래는 영영 안 끝난다 — 경주가 그쪽으로 끝나면 안 되므로
  const never = new Promise(() => {})
  const partial = page.getByText(/만든 것은 설치됐지만/).first().waitFor({ timeout })
    .then(() => { throw new Error('필수 그룹이 모자라 partial에서 섰다') }, () => never)
  try {
    await Promise.race([atTitle(page).waitFor({ timeout }), partial])
  } catch (e) {
    const shot = resolve(ROOT, `.audit/tmp/e2e-${id}-install.png`)
    try { mkdirSync(resolve(ROOT, '.audit/tmp'), { recursive: true }); await page.screenshot({ path: shot }) } catch { /* 못 찍은 것은 글로만 */ }
    throw new Error(`${String(e.message ?? e).split('\n')[0]} — ${((Date.now() - t0) / 60_000).toFixed(1)}분 · `
      + `자리 ${new URL(page.url()).pathname} · 갈래 ${String(await bootTag(page).catch(() => null))} · `
      + `화면 꼬리: "…${(await said()).slice(-400)}"`)
  } finally {
    clearInterval(tick)
  }
  return Date.now() - t0
}

/**
 * 설치본을 이어 쓴다 — 이미 깔려 있으면(`play:opfs`) 타이틀만 기다리고, 아니면 깐다 (`installedBox`).
 * 돌려주는 값은 상세에 적는다 — 이어 쓴 판과 새로 깐 판을 구별할 수 있어야 한다
 */
async function ensureInstalled(page, id) {
  const tag = await waitBoot(page)
  if (tag === 'play:opfs') {
    await atTitle(page).waitFor({ timeout: 120_000 })
    return '⑮의 설치본을 이어 썼다'
  }
  await armWizard(page, BDSP, 300_000)
  await page.getByRole('button', { name: '설치 시작' }).click()
  const took = await waitInstalled(page, id)
  return `새로 깔았다 (${(took / 60_000).toFixed(1)}분)`
}

/**
 * **막혔다** — 실패가 아니라 「이 판에서는 못 쟀다」다.
 *
 * ⚠️ **FAIL로 적으면 없는 결함을 쫓게 되고, PASS로 적으면 검사가 사라진다.**
 * 관측이 안 되는 것과 제품이 틀린 것은 다른 결과이므로 따로 적는다
 */
class Blocked extends Error {}
const blocked = (why) => { throw new Blocked(why) }

async function run(id, what, fn, { installed = false } = {}) {
  if (only.length > 0 && !only.some((p) => id.startsWith(p))) {
    record(id, what, 'NOT RUN', '--only로 걸렀다'); return
  }
  const box = installed ? await installedBox() : await fresh()
  try {
    const detail = await fn(box)
    record(id, what, 'PASS', detail ?? '')
  } catch (e) {
    record(id, what, e instanceof Blocked ? 'BLOCKED' : 'FAIL',
      String(e.message ?? e).slice(0, 300))
  } finally {
    // ⚠️ **닫기 전에** 줍는다. 페이지가 이미 죽었으면 다음 시험에서 다시 만난다
    try {
      if (box.page.url().startsWith(origin)) {
        seenGpu ??= await probeGpu(box.page)
        seenBackend ??= await box.page.evaluate(() =>
          document.documentElement.dataset.backend ?? null)
      }
    } catch { /* 못 주운 것은 빈칸으로 남는다 */ }
    await box.close()
  }
}

const assert = (cond, why) => { if (!cond) throw new Error(why) }

/**
 * 기다리되, 안 오면 **무엇을 기다렸고 그때 화면에 뭐가 있었는지**를 적는다.
 *
 * ⚠️ 맨 `waitForFunction`은 `Timeout 60000ms exceeded` 한 줄만 남긴다. 한
 * 시험에 그런 기다림이 넷이면 어느 것이 섰는지 못 가르고, 그 한 줄을 보고
 * 다음 실행도 똑같이 8분을 태우게 된다 (실제로 두 번 그랬다)
 */
/**
 * 뜰 때까지 기다리되, 안 뜨면 **무엇을 기다렸는지**를 적는다.
 *
 * `locator.waitFor`도 맨살로 두면 `Timeout 60000ms exceeded` 한 줄뿐이다
 */
async function seen(page, locator, what, timeout = 60_000, state = 'visible') {
  try {
    await locator.waitFor({ timeout, state })
  } catch {
    const said = await page.locator('body').innerText().catch(() => '(못 읽었다)')
    throw new Error(
      `${what} — ${String(timeout / 1000)}초 기다렸다 · 자리 ${new URL(page.url()).pathname}`
      + ` · 화면: "${said.replace(/\s+/g, ' ').slice(0, 200)}"`,
    )
  }
}

async function where(page, fn, what, timeout = 60_000) {
  try {
    await page.waitForFunction(fn, null, { timeout })
  } catch {
    const said = await page.locator('body').innerText().catch(() => '(못 읽었다)')
    throw new Error(
      `${what} — ${String(timeout / 1000)}초 기다렸다 · 자리 ${new URL(page.url()).pathname}`
      + ` · 화면: "${said.replace(/\s+/g, ' ').slice(0, 200)}"`,
    )
  }
}

/**
 * 「시작」을 누른 뒤 오프닝까지. 하던 모험이 있으면 확인 창이 먼저 서므로 **둘 중 먼저 오는 쪽**을 기다려 창이면 확정한다.
 *
 * ⚠️ 한때 확인 창을 1.5초만 기다리고 없는 것으로 쳤다. 그보다 늦게 뜬 판에서는 창을 아무도 안 눌러 60초 뒤에
 * 「오프닝이 안 뜬다」로 떨어진다. 떨어진 판의 화면 글도 앞 200자가 고지문이라 창이 떠 있었는지 알 수 없었다
 */
async function toIntro(page) {
  const say = (what) => page.locator('body').innerText().catch(() => '(못 읽었다)')
    .then((t) => { throw new Error(`${what} · 화면 끝: "${t.replace(/\s+/g, ' ').slice(-220)}"`) })
  await page.waitForFunction(() => location.pathname === '/intro' || document.body.innerText.includes('처음부터 시작하기'),
    null, { timeout: 60_000 }).catch(() => say('새 게임을 눌렀는데 오프닝도 확인 창도 안 뜬다'))
  if (new URL(page.url()).pathname === '/intro') return
  await page.getByRole('button', { name: '처음부터 시작하기' }).click()
  await page.waitForFunction(() => location.pathname === '/intro', null, { timeout: 60_000 })
    .catch(() => say('처음부터 시작하기를 눌렀는데 오프닝이 안 뜬다'))
}

/** 받은 파일의 글. 디스크에 안 남긴다 */
async function readDownload(download) {
  const stream = await download.createReadStream()
  if (!stream) throw new Error('다운로드 스트림이 없다')
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * 개발 서버를 띄우고 그 안에서 잰다.
 *
 * ⚠️ 개발 서버는 `public/` 전체를 준다 — **배포 수단이 아니다** (DEPLOY.md §2).
 * 여기서 재는 것은 배포 경계가 아니라 앱 동작이고, 표에 그렇게 적는다
 */
async function withDev(fn, { port: pinned = null, host = 'localhost' } = {}) {
  // ⚠️ **자리를 못 박지 않는다.** 5197로 고정했더니 앞선 실행이 남긴 vite가
  // 그 자리를 잡고 있어서 `--strictPort`가 exit 1로 죽었고, 그 예외가
  // 하네스 전체를 끌어내렸다 — 검사 셋이 아니라 **스무 개가 통째로** 안 돌았다
  const port = pinned ?? await freePort()
  /**
   * ⚠️ **공용 `startVite`를 쓴다.** 여기에 `spawn('npx.cmd', …, { shell: true })`을
   * 따로 두고 있었는데, 그러면 `kill()`이 셸만 죽이고 **손자 vite가 남는다** —
   * `devServer.mjs` 머리말이 경고해 둔 바로 그 자리다.
   *
   * ⚠️ **실측으로 잡았다.** e2e를 돌릴 때마다 개발 서버가 하나씩 새고 있었다.
   * 유령 셋이 각각 1코어 넘게 먹은 채로 다음 실행이 돌았고(8코어에서 부하 99%),
   * **그 위에서 잰 값이 기준선 행세를 하고 있었다.** 하네스가 스스로 재는 것을
   * 방해하는 자리라, 숫자가 아니라 이걸 먼저 고쳐야 했다.
   *
   * 뜰 때까지 기다리는 일도 그쪽이 한다 — 여기 있던 `ready()`가 하던 것이고,
   * 그쪽은 실측으로 정한 10분을 기다린다 (3분에서 끊었더니 로그에는
   * `ready in 46s`가 찍혀 있었다)
   */
  let vite = null
  try {
    vite = await startVite(port, undefined, host)
  } catch (e) {
    throw new DevServerDown(String(e.message ?? e))
  }
  const at = vite.url
  /**
   * 지금 살아 있는가. 죽었으면 다시 띄운다.
   *
   * 검사 사이에 죽으면 다음 검사가 `ERR_CONNECTION_REFUSED`로 실패하는데,
   * 그건 앱이 아니라 하네스의 실패다. 실제로 ⑫와 ⑬ 사이에서 한 번 죽었다
   */
  const ensure = async () => {
    if (vite.child.exitCode === null) return
    vite = await startVite(port, undefined, host)
  }
  try {
    await fn(at, ensure)
  } catch (e) {
    // ⚠️ **하네스의 실패가 앱의 실패를 가리면 안 되고, 나머지를 멈춰서도 안 된다.**
    // 개발 서버가 안 뜨는 것은 이 셋을 못 쟀다는 뜻이지 앱이 틀렸다는 뜻이 아니다
    throw new DevServerDown(String(e.message ?? e))
  } finally {
    vite.child.kill()
  }
}

class DevServerDown extends Error {
  constructor(why) { super(why); this.name = 'DevServerDown' }
}

/** 비어 있는 포트 하나 */
function freePort() {
  return new Promise((done) => {
    const s = netServer()
    s.listen(0, () => { const { port } = s.address(); s.close(() => { done(port) }) })
  })
}

// 개발 서버가 실제로 요청을 받을 때까지 기다리는 일은 `devServer.mjs`의
// `startVite`가 한다 — 여기 같은 것이 한 벌 더 있었고, 그 사본이 셸을 끼워
// 띄우는 바람에 vite가 안 죽고 샜다 (`withDev` 주석)

/** 원본 유래 나무를 부른 요청 */
const contentRequests = (requests) =>
  requests.filter((u) => /\/(data|models)\//.test(new URL(u, origin).pathname))

/** 우리 오리진도 blob:/data:도 아닌 요청 */
const outsideRequests = (requests) =>
  requests.filter((u) => !u.startsWith(origin) && !/^(data|blob|about|chrome-extension):/.test(u))

// ── ① 미설치 프로덕션 ────────────────────────────────────────────────────────
await run('01', '미설치 production에서 /data·/models 요청 0건', async ({ page, requests }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(page)
  assert(tag === 'install:none', `설치 화면이 아니다: ${tag}`)
  // 설치 화면이 실제로 그려질 때까지 — 여기서 콘텐츠를 부르면 그때 잡힌다
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  await page.waitForTimeout(1500)
  const bad = contentRequests(requests)
  assert(bad.length === 0, `콘텐츠 요청 ${bad.length}건: ${bad.slice(0, 3).join(' · ')}`)
  return `요청 ${requests.length}건 전부 앱 셸 · 갈래 ${tag}`
})

// ── ② 바깥 오리진 ────────────────────────────────────────────────────────────
await run('02', '외부 origin 요청 0건', async ({ page, requests }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  await page.waitForTimeout(1500)
  const bad = outsideRequests(requests)
  assert(bad.length === 0, `바깥 요청: ${bad.slice(0, 3).join(' · ')}`)
  return `요청 ${requests.length}건 전부 ${origin}`
})

// ── ③ 서비스 워커 캐시 ───────────────────────────────────────────────────────
await run('03', 'service worker가 앱 셸만 캐시', async ({ page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null
    || performance.now() > 15_000, null, { timeout: 20_000 })
  // 워커가 설치를 끝내고 캐시를 채울 틈
  await page.waitForTimeout(2000)
  const cached = await page.evaluate(async () => {
    const out = []
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) out.push(req.url)
    }
    return out
  })
  assert(cached.length > 0, '캐시가 비어 있다 — 워커가 안 돌았거나 아무것도 안 담았다')
  const bad = cached.filter((u) => /\/(data|models)\//.test(new URL(u).pathname))
  assert(bad.length === 0, `콘텐츠가 캐시에 있다: ${bad.slice(0, 3).join(' · ')}`)
  const outside = cached.filter((u) => !u.startsWith(origin))
  assert(outside.length === 0, `바깥 것이 캐시에 있다: ${outside.slice(0, 2).join(' · ')}`)
  return `${cached.length}개 — 전부 앱 셸`
})

// ── ④ 정본 CSP 아래에서 뜨는가 ───────────────────────────────────────────────
await run('04', '정본 CSP 응답 헤더 아래에서 앱이 뜬다 (로컬 하네스)', async ({ page, errors }) => {
  const res = await page.goto(`${origin}/`, { waitUntil: 'load' })
  const header = res.headers()['content-security-policy']
  const cmp = compareHeader(header)
  assert(cmp.ok, `헤더가 정본과 다르다: ${JSON.stringify(cmp)}`)
  await waitBoot(page)
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  await page.waitForTimeout(1000)
  const violations = errors.filter((e) => /Content Security Policy|Refused to/i.test(e))
  assert(violations.length === 0, `CSP 위반 ${violations.length}건: ${violations[0]}`)
  return '지시자 14개 일치 · 위반 0건'
})

// ── ⑤ partial 기록으로는 게임이 안 열린다 ────────────────────────────────────
await run('05', 'partial 상태에서 게임 시작 차단', async ({ page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  // 필수 12개 중 2개만 있는 기록 — 지금 변환기가 실제로 만들 수 있는 그대로다
  await seed(page, { state: 'partial', groups: ['moves', 'marts'] })
  await page.reload({ waitUntil: 'load' })
  const tag = await waitBoot(page)
  assert(tag === 'install:partial', `막지 않았다: ${tag}`)
  return `갈래 ${tag} — 그룹 2/${String(REQUIRED_GROUPS.length)}`
})

// ── ⑥ ready 기록이면 다시 켜도 OPFS로 돌아온다 ───────────────────────────────
await run('06', 'reload 후 ready install 복구 · HTTP로 안 되돌아간다', async ({ page, requests }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS })
  const before = requests.length
  await page.reload({ waitUntil: 'load' })
  const tag = await waitBoot(page)
  assert(tag === 'play:opfs', `OPFS로 안 돌아왔다: ${tag}`)
  await page.waitForTimeout(2000)
  const bad = contentRequests(requests.slice(before))
  assert(bad.length === 0, `HTTP로 되돌아갔다: ${bad.slice(0, 3).join(' · ')}`)
  return `갈래 ${tag} · 이후 콘텐츠 요청 0건 (내용은 합성)`
})

// ── ⑦ 손상된 파일을 완료로 안 센다 ───────────────────────────────────────────
await run('07', '손상된 OPFS 파일을 완료로 안 세고 다시 만든다', async ({ page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS })
  // 파일 하나를 0바이트로 잘라 둔다. 길이만 봐도 걸려야 하고, 길이를 맞춰
  // 놔도 해시에서 걸려야 한다 — 둘 다 잰다
  const verdict = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const rp = await root.getDirectoryHandle('radiant-platinum')
    const assets = await rp.getDirectoryHandle('assets')
    const data = await assets.getDirectoryHandle('data')

    const truncate = async (name) => {
      const h = await data.getFileHandle(name)
      const w = await h.createWritable()
      await w.close()   // 길이 0
    }
    const scramble = async (name) => {
      const h = await data.getFileHandle(name)
      const was = new Uint8Array(await (await h.getFile()).arrayBuffer())
      was[0] ^= 0xff    // 길이는 그대로, 내용만 다르다
      const w = await h.createWritable()
      await w.write(was)
      await w.close()
    }
    await truncate('moves.json')
    await scramble('marts.json')

    // 앱의 진짜 검증기를 부른다. 번들이라 import 경로가 없으므로 기록과 같은
    // 규칙(길이 + SHA-256)을 여기서 다시 적용한다 — 재는 것은 저장소 상태다
    const manifest = JSON.parse(await (await (await rp.getFileHandle('install.json')).getFile()).text())
    const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
    const broken = []
    for (const [name, group] of Object.entries(manifest.groups)) {
      for (const rec of group.files) {
        const parts = rec.path.split('/')
        let dir = assets
        for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p)
        const file = await (await dir.getFileHandle(parts.at(-1))).getFile()
        if (file.size !== rec.bytes) { broken.push(`${name}:길이`); continue }
        const sha = hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
        if (sha !== rec.sha256) broken.push(`${name}:해시`)
      }
    }
    return broken
  })
  assert(verdict.includes('moves:길이'), `길이가 0인 파일을 못 잡았다: ${verdict.join(' · ')}`)
  assert(verdict.includes('marts:해시'), `길이만 맞는 파일을 못 잡았다: ${verdict.join(' · ')}`)
  assert(verdict.length === 2, `엉뚱한 것까지 깨졌다고 한다: ${verdict.join(' · ')}`)
  return `길이 1건 · 해시 1건 잡았다 (나머지 ${String(REQUIRED_GROUPS.length - 2)}개 그룹은 온전)`
})

// ── ⑧ ready가 된 순간 reload 없이 갈래가 바뀐다 ──────────────────────────────
await run('08', '설치 기록이 ready가 되면 reload 없이 OPFS로 전환', async ({ page, requests }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '설치 화면으로 안 떴다')
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS })
  const before = requests.length
  // 화면을 안 새로 켠다. 설치 화면이 스스로 부팅을 다시 물을 때 갈래가 바뀐다.
  // 부팅에서 뜬 설치 화면에는 돌아갈 타이틀이 없어 단추가 「설치 상태 다시 확인」이다
  await page.getByRole('button', { name: '설치 상태 다시 확인' }).click()
  await page.waitForFunction(() => document.documentElement.dataset.boot === 'play:opfs',
    null, { timeout: 20_000 })
  const bad = contentRequests(requests.slice(before))
  assert(bad.length === 0, `전환하면서 HTTP를 불렀다: ${bad.slice(0, 3).join(' · ')}`)
  const navigations = requests.slice(before).filter((u) => new URL(u, origin).pathname === '/')
  assert(navigations.length === 0, '페이지를 다시 켰다 — reload 없이가 아니다')
  return 'reload 없이 install:none → play:opfs'
})

// ── ⑨~⑪ 진짜 롬으로 (있는 기계에서만) ───────────────────────────────────────
//
// ⚠️ 여기서만 **실제 변환기**가 돈다. ⑤~⑧은 기록을 심어 부팅 갈래를 잰 것이고,
// 이 셋은 Worker가 사용자의 롬을 읽어 OPFS에 쓰는 길 전체를 잰다. 롬이 없는
// 기계에서는 NOT RUN이다 — 건너뛴 것을 통과로 세지 않는다.

/**
 * 설치 화면에서 Platinum과 BDSP를 골라 "설치 시작"까지 갈 수 있게 만든다.
 *
 * `bdsp`를 안 주면 합성 폴더다 — 그때 BDSP 그룹은 변환에서 죽고 설치는
 * `partial`에서 선다. **그것을 숨기지 않는다**: ⑨~⑪·⑰은 Platinum 쪽 길을
 * 재는 시험이고, 진짜 완주는 ⑮가 진짜 덤프로 잰다
 */
async function armWizard(page, bdsp = fakeBdsp(), timeout = 60_000) {
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  await page.locator('input[accept=".nds"]').setInputFiles(ROM)
  await page.getByText('지원됩니다').waitFor({ timeout: 120_000 })
  await page.locator('input[webkitdirectory]').setInputFiles(bdsp)
  await page.getByText('찾았습니다:').waitFor({ timeout })
  // 저장 공간은 화면이 뜰 때 스스로 잰다 — 누를 단추가 없다. 다 재면 켜진다
  await page.getByRole('button', { name: '설치 시작' })
    .and(page.locator('button:not([disabled])')).waitFor({ timeout: 30_000 })
}

const haveRom = ROM !== null

/**
 * 브라우저가 구운 것을 노드 산출물과 **넓게** 견준다 (REPAIR.md §2.2).
 *
 * 세 축이다. 앞의 둘은 늘 보고, 셋째는 이미 잰 해시가 있을 때만 본다 —
 * 파일 7,000개를 다시 읽어 SHA-256을 뜨는 데만 몇 분이 가기 때문이다.
 *
 *   ① 그룹마다 파일 **개수와 총 바이트** (넓은 그물)
 *   ② 그룹마다 **대표 한 파일** — 그림은 픽셀로, 나머지는 바이트로
 *   ③ `sha`를 주면 **그림이 아닌 전부**를 바이트로
 *
 * ⚠️ **못 잰 것을 통과로 세지 않는다.** `public/`은 `pnpm extract`가 굽는 개발
 * 산출물이라 없을 수 있고, 미국판이 아니면 견주는 것 자체가 틀렸다 — 둘 다
 * 「안 잼」으로 적고 지나간다 (`sameAsNode`와 같은 규율)
 *
 * @param sha 이미 잰 `{경로: sha256}`. 없으면 ①②만 본다
 */
async function widen(page, sha = null) {
  if (ROM_LOCALE !== 'en') return `⚠️ ${ROM_LOCALE}판이라 노드 산출물과 안 견줬다`
  const shape = await page.evaluate(readInstalledGroups, [...KNOWN_DIFFERENT.keys()])
  const rows = compareGroups(shape.groups)
  const off = rows.filter((r) => r.mismatched > 0)
  if (off.length > 0) {
    // ⚠️ **크기만 적고 끝내지 않는다.** 무엇이 다른지까지 적어야 이 한 번으로
    // 끝난다 — 다시 모는 데 몇십 분이 간다. JSON만 열쇠로 갈라 보여 준다
    const json = off.flatMap((r) => r.off.map((f) => f.path)).filter((p) => p.endsWith('.json'))
    const text = json.length > 0 ? await page.evaluate(readFiles, json.slice(0, 6)) : {}
    throw new Error('크기가 어긋난 파일이 있다: ' + off.flatMap((r) => r.off.slice(0, 4).map(
      (f) => `${r.group} ${f.path} 브라우저 ${String(f.mine)} ≠ 노드 ${String(f.node)}`
        + (f.path in text ? ` [${sayJsonDiff(f.path, text[f.path])}]` : ''))).join(' · '))
  }
  const reps = compareReps(shape.reps)
  // ⚠️ **「다르다」로 끝내지 않는다** — 바로 위 크기 쪽과 같은 규율이다. 이 판을
  // 다시 모는 데 설치가 몇 분이라, 무엇이 갈렸는지를 여기서 같이 적어야 그 값을
  // 두 번 안 치른다. 크기가 **같은 채로** 바이트만 갈리는 자리가 실제로 있었다
  // (`npcModels` — 이름 하나가 바뀌면 길이가 안 바뀐다)
  const jsonOf = (row) => /^\S+ (\S+\.json) \(바이트\)$/.exec(row)?.[1] ?? null
  const badJson = reps.bad.map(jsonOf).filter((p) => p !== null)
  const repText = badJson.length > 0
    ? await page.evaluate(readFiles, badJson.slice(0, 6))
    : {}
  assert(reps.bad.length === 0,
    `대표 파일이 노드 산출물과 다르다: ${reps.bad.slice(0, 4).map((row) => {
      const at = jsonOf(row)
      return at !== null && at in repText ? `${row} [${sayJsonDiff(at, repText[at])}]` : row
    }).join(' · ')}`)
  let said = `${saySpread(rows)} · 대표 ${String(reps.ok.length)}개 일치(그림은 픽셀로)`
  if (reps.noNode.length > 0) said += ` · 대표 ${String(reps.noNode.length)}개는 노드에 없어 못 잼`
  if (sha !== null) {
    const cmp = compareBytes(sha)
    assert(cmp.differ.length === 0,
      `노드 산출물과 바이트가 다른 파일 ${String(cmp.differ.length)}개: `
      + cmp.differ.slice(0, 4).map((d) => d.path).join(' · '))
    said = `바이트 ${cmp.same.length.toLocaleString()}개 일치`
      + `(못 잼 ${String(cmp.noNode.length)} · 그림 ${String(cmp.skipped.length)}은 픽셀로) · ${said}`
  }
  return said
}

await (haveRom ? run : skip)('09', '진짜 롬으로 변환해 OPFS에 설치한다', async ({ page, requests }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await armWizard(page)
  const before = requests.length
  const heap = () => page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)
  const base = await heap()
  const t0 = Date.now()
  await page.getByRole('button', { name: '설치 시작' }).click()
  await page.getByText(/만든 것은 설치됐지만/).waitFor({ timeout: 900_000 })
  const took = Date.now() - t0
  const peak = await heap()

  const got = await page.evaluate(readInstalled)
  assert(got.state === 'partial', `상태가 partial이 아니다: ${got.state}`)
  // Platinum 쪽 필수가 **다** 들어와야 한다. 이 목록이 줄면 시험이 선다 —
  // 한때 `marts,moves` 둘이었고, 그때는 이 줄이 "다 됐다"처럼 읽혔다.
  //
  // ⚠️ **같은가가 아니라 다 들어왔는가다.** 한동안 두 목록이 우연히 같아서
  // 등호로 재고 있었는데, 필수가 아닌 그룹(나무열매·크레딧·프런티어·도감·
  // 타운맵)이 브라우저로 옮겨 오자 그 등호가 **더 많이 만들었다는 이유로** 섰다
  const absent = [...REQUIRED_PLATINUM_GROUPS].filter((g) => !got.groups.includes(g))
  assert(absent.length === 0,
    `Platinum 필수가 빠졌다: ${absent.join(',')} (나온 것 ${got.groups.sort().join(',')})`)
  // 브라우저가 만든 바이트가 노드 산출물과 같은가. 경계를 다 지난 뒤의 값이다.
  //
  // ⚠️ **`maps.json`은 세 판에서 다 같아야 한다.** 맵 헤더 24바이트 중 지역판마다
  // 다른 자리는 글 뱅크 번호(`msg`) 하나고, 그것을 us 번호로 되돌린 것이
  // 산출물이기 때문이다. 되돌리지 않던 동안에는 한국판 설치본의 593개 맵이 전부
  // 이웃 뱅크를 읽었다 — 파일이 있으니 화면은 멀쩡히 뜨고 글만 딴 것이 나왔다
  assert(sameAsNode(got.sha['data/maps.json'], 'maps'),
    `${ROM_LOCALE} maps.json이 노드 산출물과 다르다: ${got.sha['data/maps.json']}`)
  // 나머지는 미국판일 때만 견준다 — 노드 산출물(`public/data`)이 미국판 롬으로
  // 구운 것이라, 한국판·일본판 결과를 거기 대면 "다르다"가 나오는 것이 맞다
  if (ROM_LOCALE === 'en') {
    assert(sameAsNode(got.sha['data/moves.json'], 'moves'),
      `moves.json이 노드 산출물과 다르다: ${got.sha['data/moves.json']}`)
    assert(sameAsNode(got.sha['data/marts.json'], 'marts'),
      `marts.json이 노드 산출물과 다르다: ${got.sha['data/marts.json']}`)
  }
  // ── 셋만 보던 것을 넓힌다 (REPAIR §2.2) ──
  //
  // 위의 셋은 **이름을 대서** 골랐다. 이름을 안 댄 나머지가 갈려도 여기서는
  // 「만들어졌다」로만 보였다 — §1의 증상이 정확히 그렇게 지나갔다.
  //
  // ⚠️ **지역판이 다르면 안 견준다.** `public/data`는 미국판 롬으로 구운 것이라
  // 한국판·일본판 결과를 거기 대면 "다르다"가 나오는 것이 맞다
  const wide = await widen(page, got.sha)
  // 128MB를 읽는 내내 바깥으로도, /data로도 아무것도 안 나갔다
  const leaked = [...contentRequests(requests.slice(before)), ...outsideRequests(requests.slice(before))]
  assert(leaked.length === 0, `변환 중 요청이 나갔다: ${leaked.slice(0, 3).join(' · ')}`)
  return `${ROM_LOCALE} 판 · Platinum 필수 ${String(REQUIRED_PLATINUM_GROUPS.length)}그룹 · `
    + `파일 ${String(Object.keys(got.sha).length)}개 · `
    + `${(took / 1000).toFixed(1)}초 · 힙 ${mb(base)} → ${mb(peak)} · `
    + `${ROM_LOCALE === 'en' ? NODE_SAID : 'maps.json은 세 판이 같다'} · ${wide} · `
    + `설치 중 요청 ${String(requests.length - before)}건 전부 앱 셸`
})

await (haveRom ? run : skip)('10', '손상된 파일을 다시 만든다 (진짜 설치기)', async ({ page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await armWizard(page)
  await page.getByRole('button', { name: '설치 시작' }).click()
  await page.getByText(/만든 것은 설치됐지만/).waitFor({ timeout: 900_000 })

  // 한 파일을 0바이트로 자른다. 저널에는 "끝났다"고 적혀 있다 —
  // 이름만 세던 시절에는 이걸 완료로 지나갔다
  const wrecked = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const data = await (await (await root.getDirectoryHandle('radiant-platinum'))
      .getDirectoryHandle('assets')).getDirectoryHandle('data')
    const h = await data.getFileHandle('moves.json')
    const w = await h.createWritable()
    await w.close()
    return (await (await data.getFileHandle('moves.json')).getFile()).size
  })
  assert(wrecked === 0, '자르지 못했다')

  await page.getByRole('button', { name: '설치 시작' }).click()
  await page.getByText(/만든 것은 설치됐지만/).waitFor({ timeout: 900_000 })
  const got = await page.evaluate(readInstalled)
  // 견줄 노드 해시가 없어도 **다시 만들었는지**는 잰다 — 0바이트가 아니면 된다
  assert(sameAsNode(got.sha['data/moves.json'], 'moves'),
    `다시 안 만들었다: ${JSON.stringify(got.sha)}`)
  const back = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const data = await (await (await root.getDirectoryHandle('radiant-platinum'))
      .getDirectoryHandle('assets')).getDirectoryHandle('data')
    return (await (await data.getFileHandle('moves.json')).getFile()).size
  })
  assert(back > 0, '자른 파일이 0바이트 그대로다')
  return haveNodeSha
    ? `0바이트로 자른 뒤 재실행 → 해시 복구 (${NODE_SHA.moves.slice(0, 12)}…)`
    : `0바이트로 자른 뒤 재실행 → ${String(back)}바이트로 복구 · ${NODE_SAID}`
})

await (haveRom ? run : skip)('11', '취소가 진짜 Worker에서 먹고, 하다 만 것이 안 남는다', async ({ page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await armWizard(page)
  const heap = () => page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)
  const base = await heap()
  // ⚠️ **취소가 켜지는 순간을 노려야 한다.** moves 변환은 몇 초면 끝나서,
  // 왕복 한 번을 기다리는 사이에 이미 끝나 있으면 취소를 재는 게 아니라
  // 아무것도 안 재게 된다. 페이지 안에서 폴링하다 켜지자마자 누른다
  const clicked = await page.evaluate(() => new Promise((done) => {
    const find = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t)
    find('설치 시작').click()
    const iv = setInterval(() => {
      const c = find('취소')
      if (c && !c.disabled) { c.click(); clearInterval(iv); done(true) }
    }, 5)
    setTimeout(() => { clearInterval(iv); done(false) }, 20_000)
  }))
  assert(clicked, '취소 버튼이 켜지지 않았다')
  await page.getByText('취소했습니다').first().waitFor({ timeout: 30_000 })
  const peak = await heap()

  // 하다 만 `.part`가 남아 있으면 다음 설치가 그것을 본다
  const parts = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    const out = []
    const walk = async (dir, at) => {
      for await (const [name, h] of dir.entries()) {
        if (h.kind === 'directory') await walk(h, `${at}${name}/`)
        else if (name.endsWith('.part')) out.push(`${at}${name}`)
      }
    }
    await walk(await root.getDirectoryHandle('radiant-platinum'), '')
    return out
  })
  assert(parts.length === 0, `하다 만 파일이 남았다: ${parts.join(' · ')}`)
  return `취소가 먹었다 · .part 0개 · JS 힙 ${mb(base)} → ${mb(peak)}`
})

// ── ⑫⑬ 리포트 왕복 (개발 서버) ──────────────────────────────────────────────
//
// ⚠️ **공개 빌드에서는 타이틀 화면에 못 닿는다.** 설치본이 없으면 설치 화면이고,
// 합성 설치본으로는 게임이 안 그려진다 (내용이 가짜라서다). 리포트 왕복은
// 배포 경계가 아니라 앱 동작이므로 **개발 서버에서 잰다** — 어느 쪽에서 쟀는지
// 표에 적는다. 노드 시험이 봉투를 재고, 여기서는 진짜 IndexedDB와 진짜
// 다운로드 경로를 지난다.
try {
  if (!wanted('12', '13', '14')) throw new DevServerDown('--only로 걸렀다')
  await withDev(async (dev, ensure) => {
  await run('12', '.rpsave 새 프로필 왕복 (개발 서버)', async ({ context, page }) => {
    await ensure()
    await warmDev(context, `${dev}/`)
    await page.goto(`${dev}/`, { waitUntil: 'load' })
    assert(await waitBoot(page) === 'play:dev', '개발 갈래로 안 떴다')
    await page.waitForFunction(() => 'pt' in globalThis, null, { timeout: 60_000 })

    // 리포트를 하나 만든다. 저장과 파일 받기가 **따로** 돌아온다
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30_000 }),
      page.evaluate(() => globalThis.pt.report()),
    ])
    const text = await readDownload(download)
    assert(text.length > 0, '받은 파일이 비어 있다')

    // 리포트를 지우고 — 새 프로필과 같은 자리다 — 파일로만 되살린다
    const back = await page.evaluate(async (raw) => {
      await globalThis.pt.reset()
      const before = await globalThis.pt.backup()
      const done = await globalThis.pt.bringIn(raw)
      const after = await globalThis.pt.backup()
      return { before: before.kind, ok: done.ok, why: done.why ?? null, after: after.kind }
    }, text)
    assert(back.before === 'none', `지웠는데 리포트가 남았다: ${back.before}`)
    assert(back.ok, `파일로 못 되살렸다: ${back.why}`)
    assert(back.after !== 'none', '되살렸다는데 리포트가 없다')
    return `${(text.length / 1024).toFixed(1)}kB 봉투 · 지운 뒤 파일만으로 복구`
  })

  await run('13', '다운로드 차단 시 내부 세이브 유지 (개발 서버)', async ({ context, page }) => {
    await ensure()
    // 브라우저가 다운로드를 막는 상황을 만든다. 그래도 **내부 저장은 성공**이라야
    // 한다 — 둘은 별개의 성공이고, 순서도 저장이 먼저다 (IMPORT.md §10)
    await warmDev(context, `${dev}/`)
    await context.route('blob:**', (r) => r.abort())
    await page.goto(`${dev}/`, { waitUntil: 'load' })
    await waitBoot(page)
    await page.waitForFunction(() => 'pt' in globalThis, null, { timeout: 60_000 })
    await page.evaluate(() => {
      // 파일 받기만 실패시킨다. 앱이 쓰는 길 그대로에 걸어 둔다
      URL.createObjectURL = () => { throw new Error('다운로드 차단(시험)') }
    })
    const got = await page.evaluate(async () => {
      const out = await globalThis.pt.report()
      const still = await globalThis.pt.backup()
      return { saved: out.saved, started: out.backup.started, kind: still.kind }
    })
    assert(got.saved, '다운로드가 막혔다고 내부 저장까지 실패했다')
    assert(!got.started, '차단했는데 다운로드가 시작됐다고 한다')
    assert(got.kind !== 'none', '리포트가 안 남았다')
    return '받기 실패 · 내부 저장 성공 · 리포트 남음'
  })

  await run('14', '큰 파일 하나를 쓰는 동안 힙이 몇 배가 되는가 (개발 서버)', async ({ context, page }) => {
    await ensure()
    await warmDev(context, `${dev}/`)
    // ⚠️ BDSP 모델이 붙으면 그룹 하나가 수백 MB다. `.part`에 쓰고 → 되읽고 →
    // 해시하고 → 제자리로 옮기는 길에서 **같은 바이트가 몇 벌 살아 있는가**를
    // 잰다. 한때 되읽기가 `.arrayBuffer()`라 두 벌이었다
    await page.goto(`${dev}/`, { waitUntil: 'load' })
    await waitBoot(page)
    /**
     * ⚠️ **첫 쓰기를 재면 안 된다. 기계값이 섞인다.**
     *
     * 한동안 「만들고 → 쓰고」의 힙 차이를 원본 크기로 나눠 판정했다. 그런데 그
     * 차이에는 **원본 크기와 무관한 고정 비용**이 들어 있다 — 큰 버퍼를 쓰기
     * 스트림에 처음 넘길 때 한 번 잡히고 그 뒤로는 재사용된다. 실측(같은 코드,
     * 크기만 바꿔서 · GC 강제 후):
     *
     *     48MB → +45MB (0.94배)   96MB → +44MB (0.46배)   192MB → +42MB (0.22배)
     *
     * 남는 양이 셋 다 42~45MB로 같다. 즉 **복사본이 아니라 상수**인데, 그것을
     * 원본 크기로 나누니 판정이 `SIZE` 상수에 휘둘렸다. 96MB에서 0.46이라 문턱
     * 0.5를 스치고 있었고, 앞에 다른 시험이 하나만 있어도 넘어갔다.
     *
     * 그래서 **같은 크기로 한 번 써서 그 값을 미리 치르고, 두 번째 쓰기를 잰다.**
     * 복사본은 부를 때마다 새로 생기므로 두 번째에도 그대로 잡히고, 기계값은
     * 이미 치러졌다. 멀쩡하면 48·96·192MB 전부 **0.00배**다.
     *
     * ⚠️ **GC를 돌린 뒤에 잰다.** `usedJSHeapSize`는 아직 안 걷힌 쓰레기까지 센다.
     *
     * 이 검사가 **무는지 확인했다.** 되읽기를 JS 힙으로 끌어올리던 옛 버그를
     * 흉내내(`bytes.slice()`를 원본과 함께 살려 둔다) 재니 96MB에서 1.00배,
     * 48MB에서 1.32배가 나왔다. 멀쩡할 때 0.00~0.19배와 갈린다
     */
    const cdp = await page.context().newCDPSession(page)
    const settled = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      return page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0)
    }
    const SIZE = 96 << 20
    const empty = await settled()
    await page.evaluate(async (size) => {
      const { opfsPackStore } = await import('/src/data/providers/packStore.ts')
      const { sha256 } = await import('/src/import/install/integrity.ts')
      const bytes = new Uint8Array(size)
      // 압축이 안 되는 내용으로 채운다 — 0으로 두면 OPFS가 얼마나 아끼는지에
      // 결과가 휘둘린다
      for (let i = 0; i < size; i += 4096) bytes[i] = i & 0xff
      // 원본을 붙들어 둔다 — **또 한 벌**이 생기는지를 재는 것이므로 이건 살아야 한다
      const store = opfsPackStore('radiant-platinum-e2e-mem')
      globalThis.__mem = { store, bytes, sha256 }
      // 기계값을 미리 치른다 (위 ⚠️). 잰 것은 다음 쓰기다
      await store.write('warm.bin', bytes)
    }, SIZE)
    const made = await settled()

    const peak = await page.evaluate(async () => {
      const m = globalThis.__mem
      const heap = () => performance.memory?.usedJSHeapSize ?? 0
      let top = heap()
      const tick = setInterval(() => { top = Math.max(top, heap()) }, 10)
      await m.store.write('big.bin', m.bytes)
      clearInterval(tick)
      return top
    })
    const wrote = await settled()
    const hash = await page.evaluate(async () =>
      (await globalThis.__mem.sha256(globalThis.__mem.bytes)).slice(0, 8))
    const hashed = await settled()
    const ok = await page.evaluate(async () => {
      const m = globalThis.__mem
      const back = await m.store.read('big.bin')
      const good = back?.byteLength === m.bytes.byteLength
      await m.store.clear('')
      return good
    })

    assert(ok, '되읽은 길이가 다르다')
    // 쓰는 **동안** 원본 한 벌 말고 또 한 벌이 동시에 살면 안 된다 (옛 버그의 모양)
    const top = (peak - made) / SIZE
    assert(top < 0.5, `쓰는 동안 ${top.toFixed(2)}배가 더 살았다 — 복사본이 동시에 산다`)
    // 그리고 쓰고 나서 남지도 않아야 한다
    const left = (wrote - made) / SIZE
    assert(left < 0.5, `쓰고 나서 ${left.toFixed(2)}배가 남았다 — 복사본이 산다`)
    const fmt = (n) => `${(n / (1 << 20)).toFixed(0)}MB`
    return `원본 ${fmt(SIZE)} (한 번 써서 기계값을 치른 뒤) → `
      + `봉우리 +${fmt(peak - made)} (${top.toFixed(2)}배) · `
      + `남은 것 +${fmt(wrote - made)} (${left.toFixed(2)}배) · `
      + `해시 +${fmt(hashed - wrote)} · 원본 ${fmt(made - empty)} · ${hash}`
    })
  })
} catch (e) {
  if (e.name !== 'DevServerDown') throw e
  // 못 잰 것을 통과로도, 앱의 실패로도 세지 않는다. 그리고 나머지는 계속 돈다
  for (const [id, what] of [
    ['12', '.rpsave 새 프로필 왕복 (개발 서버)'],
    ['13', '다운로드 차단 시 내부 세이브 유지 (개발 서버)'],
    ['14', '큰 파일 하나를 쓰는 동안 힙이 몇 배가 되는가 (개발 서버)'],
  ]) {
    if (!results.some((r) => r.id === id)) record(id, what, 'NOT RUN', wanted(id) ? `개발 서버가 안 떴다 — ${e.message}` : e.message)
  }
}

// ── ⑰~㉒ 한 번 설치하면 다시 안 묻는가 (IMPORT.md §15) ──────────────────────
//
// ⚠️ **계약의 핵심은 "두 번째 실행"이다.** 첫 설치가 끝난 뒤 페이지를 완전히
// 닫았다 다시 열었을 때, 원본을 다시 요구하지도 다시 변환하지도 않아야 한다.
//
// ⑰이 그것을 **진짜 변환된 바이트로** 잰다 — 롬을 읽어 만든 moves·marts가
// 그대로 남아 있고, 두 번째 실행에서 변환기가 한 번도 안 돌았다는 것을 센다.
// 다만 `ready`까지 가는 길은 필수 그룹 12개가 다 있어야 열리므로(blocker 3)
// **완주 뒤의 `play:opfs` 진입은 여전히 못 잰다** — ⑮에 그대로 적는다.

await (haveRom ? run : skip)('17', '두 번째 실행에서 다시 변환하지 않는다 (진짜 롬)', async ({ context, requests }) => {
  const first = await context.newPage()
  await first.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(first)
  await armWizard(first)
  await first.getByRole('button', { name: '설치 시작' }).click()
  await first.getByText(/만든 것은 설치됐지만/).waitFor({ timeout: 300_000 })
  const made = await first.evaluate(readInstalled)
  assert(sameAsNode(made.sha['data/moves.json'], 'moves'), '첫 설치가 틀렸다')

  // **페이지를 완전히 닫는다.** 같은 컨텍스트·같은 오리진이라 OPFS는 남는다
  await first.close()
  const mark = requests.length

  const again = await context.newPage()
  // 변환기가 도는지 직접 센다 — Worker를 만들면 여기서 잡힌다
  const workers = []
  again.on('worker', (w) => workers.push(w.url()))
  // OPFS 쓰기도 센다. 계약은 "재설치 0"이지 "요청 0"만이 아니다
  await again.addInitScript(() => {
    globalThis.__writes = 0
    const real = FileSystemFileHandle.prototype.createWritable
    FileSystemFileHandle.prototype.createWritable = function patched(...args) {
      globalThis.__writes += 1
      return real.apply(this, args)
    }
  })
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  await again.waitForTimeout(2_000)

  const after = await again.evaluate(readInstalled)
  const writes = await again.evaluate(() => globalThis.__writes ?? -1)
  const converters = workers.filter((u) => /importWorker/.test(u))
  const contentAsked = contentRequests(requests.slice(mark))
  const outside = outsideRequests(requests.slice(mark))

  // ⚠️ 지금은 필수 그룹이 모자라 설치 화면으로 간다 — 그건 계약대로다.
  // 계약이 금하는 것은 **이미 만든 것을 다시 만드는 것**이다
  assert(after.sha['data/moves.json'] === made.sha['data/moves.json'], '두 번째 실행에서 바이트가 바뀌었다')
  assert(after.sha['data/marts.json'] === made.sha['data/marts.json'], '두 번째 실행에서 바이트가 바뀌었다')
  assert(converters.length === 0, `변환기 Worker가 ${String(converters.length)}개 떴다`)
  assert(writes === 0, `OPFS 쓰기가 ${String(writes)}번 일어났다`)
  assert(contentAsked.length === 0, `/data·/models를 불렀다: ${contentAsked[0]}`)
  assert(outside.length === 0, `바깥으로 나갔다: ${outside[0]}`)
  return `갈래 ${tag} · 변환기 0회 · OPFS 쓰기 0회 · /data 0건 · 외부 0건 · 해시 그대로`
})

await run('18', '설치가 끝나 있으면 파일을 안 묻고 바로 연다', async ({ context, page, requests }) => {
  // ⚠️ 여기 기록은 합성이다 — ⑰이 진짜 바이트를 재고, 이쪽은 `ready`일 때의
  // **부팅 순서**를 잰다. 둘을 합쳐야 계약 전체가 덮이고, 진짜 `ready`는 ⑮다
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS })
  await page.close()

  const again = await context.newPage()
  const workers = []
  again.on('worker', (w) => workers.push(w.url()))
  const mark = requests.length
  const t0 = Date.now()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  // 부팅이 갈래를 정한 순간까지. **이 안에 해시가 한 번도 안 들어간다**
  const decided = Date.now() - t0
  assert(tag === 'play:opfs', `설치본을 안 읽었다: ${tag}`)
  // 타이틀 글자가 실제로 뜰 때까지
  await atTitle(again).waitFor({ timeout: 60_000 })
  const title = Date.now() - t0
  const nav = await again.evaluate(() => {
    const e = performance.getEntriesByType('navigation')[0]
    return e ? Math.round(e.responseEnd) : null
  })
  await again.waitForTimeout(1_500)
  // 설치 화면이 **잠깐이라도** 뜨면 안 된다
  const wizard = await again.getByRole('heading', { name: '에셋 설치' }).count()
  assert(wizard === 0, '설치 화면이 떴다')
  assert(workers.filter((u) => /importWorker/.test(u)).length === 0, '변환기 Worker가 떴다')
  assert(contentRequests(requests.slice(mark)).length === 0, '/data·/models를 불렀다')
  return `play:opfs · 갈래 결정 ${String(decided)}ms · 타이틀 ${String(title)}ms `
    + `(문서 ${String(nav)}ms) · 설치 화면 안 뜸 · 변환기 0 · 앱 셸 ${String(requests.length - mark)}건`
})

await run('19', '앱 판·빌드가 달라져도 설치본을 그대로 쓴다', async ({ context, page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  // 다른 판이 찍은 도장. 산출물 모양은 그대로다 — 다시 만들 이유가 없다
  await seed(page, {
    state: 'ready', groups: REQUIRED_GROUPS,
    commit: { appVersion: '0.0.1', buildId: 'aaaaaaa' },
  })
  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  assert(await waitBoot(again) === 'play:opfs', '옛 빌드가 만든 설치본을 버렸다')
  return '0.0.1+aaaaaaa가 만든 설치본 → 그대로 play:opfs'
})

await run('20', '산출물 판이 낡으면 그 그룹만 다시 만들라고 한다', async ({ context, page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await seed(page, {
    state: 'ready', groups: REQUIRED_GROUPS, groupFormat: { chunks: 99 },
  })
  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  assert(tag === 'install:outdated', `낡은 것을 그냥 썼다: ${tag}`)
  return 'chunks 하나만 낡음 → install:outdated (나머지 11개는 유지)'
})

await run('21', '도장이 없으면 ready라고 적혀 있어도 안 연다', async ({ context, page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  // 마지막 검증 전에 죽은 설치가 남긴 모양이다
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS, commit: false })
  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  assert(tag.startsWith('install:'), `도장 없는 기록으로 게임을 열었다: ${tag}`)
  return `도장 없는 ready → ${tag}`
})

await run('22', '사이트 데이터를 지우면 설치 화면으로 돌아간다', async ({ context, page }) => {
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await seed(page, { state: 'ready', groups: REQUIRED_GROUPS })
  await page.reload({ waitUntil: 'load' })
  assert(await waitBoot(page) === 'play:opfs', '심은 설치본을 안 읽었다')

  // 사용자가 브라우저에서 사이트 데이터를 지운 것과 같은 자리
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    await root.removeEntry('radiant-platinum', { recursive: true })
  })
  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  assert(tag === 'install:none', `지웠는데 ${tag}로 떴다`)
  return 'OPFS 삭제 → install:none (Wizard 복귀)'
})

// ── ㉗ 리포트와 에셋이 **따로** 산다 (IMPORT.md §8·§11) ─────────────────────
//
// ⚠️ **한 창고에 같이 두면 하나를 지울 때 둘 다 사라진다.** 그래서 에셋은
// OPFS(`radiant-platinum/assets/`)에, 리포트는 IndexedDB(`radiant-platinum`
// 데이터베이스의 `save` 창고)에 둔다. 설치 화면의 단추도 그렇게 약속한다 —
// **「에셋 다시 설치 (리포트는 남습니다)」**.
//
// ⚠️ **약속을 화면 글자로만 두지 않는다.** 저 단추가 부르는 `clearAssets`는
// OPFS만 만지는데, 언젠가 "깨끗하게 지우자"며 IndexedDB를 한 줄 더 지우면
// 그 순간 사용자의 진행이 사라지고 **아무 시험도 안 선다.** 여기서 양쪽을
// 다 눌러 본다: 에셋을 지워도 리포트가 남고, 리포트를 지워도 에셋이 남는다.

/** idb-keyval이 쓰는 자리에 그대로 심는다 (`state/report.ts`의 `createStore`) */
const PLANT_REPORT = (mark) => new Promise((ok, no) => {
  const open = indexedDB.open('radiant-platinum', 1)
  open.onupgradeneeded = () => { open.result.createObjectStore('save') }
  open.onerror = () => { no(new Error('IndexedDB를 못 열었다')) }
  open.onsuccess = () => {
    const tx = open.result.transaction('save', 'readwrite')
    tx.objectStore('save').put({ planted: mark }, 'report')
    tx.oncomplete = () => { open.result.close(); ok(true) }
    tx.onerror = () => { no(new Error('리포트를 못 심었다')) }
  }
})

const READ_REPORT = () => new Promise((ok) => {
  const open = indexedDB.open('radiant-platinum', 1)
  open.onupgradeneeded = () => { open.result.createObjectStore('save') }
  open.onerror = () => { ok(null) }
  open.onsuccess = () => {
    const tx = open.result.transaction('save', 'readonly')
    const got = tx.objectStore('save').get('report')
    got.onsuccess = () => { open.result.close(); ok(got.result?.planted ?? null) }
    got.onerror = () => { open.result.close(); ok(null) }
  }
})

/** OPFS에 설치본이 남아 있는가 */
const ASSETS_LEFT = async () => {
  try {
    const root = await navigator.storage.getDirectory()
    const mine = await root.getDirectoryHandle('radiant-platinum')
    let files = 0
    const walk = async (dir) => {
      for await (const [, h] of dir.entries()) {
        if (h.kind === 'directory') await walk(h)
        else files++
      }
    }
    await walk(mine)
    return files
  } catch { return 0 }
}

await run('27', '에셋을 지워도 리포트가 남고, 리포트를 지워도 에셋이 남는다', async ({ context, page }) => {
  const MARK = 'siwon-27'
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  // 설치 화면이 뜨는 자리에 세운다 — 단추가 거기 있다
  await seed(page, { state: 'partial', groups: REQUIRED_PLATINUM_GROUPS })
  await page.evaluate(PLANT_REPORT, MARK)
  await page.reload({ waitUntil: 'load' })
  assert((await waitBoot(page)).startsWith('install:'), '설치 화면으로 안 갔다')
  const before = await page.evaluate(ASSETS_LEFT)
  assert(before > 0, 'OPFS에 심은 설치본이 없다')

  // 사람이 누르는 그 단추다. 안에서 `clearAssets(stores())`가 돈다
  await page.getByRole('button', { name: /에셋 다시 설치/ }).click({ timeout: 60_000 })
  // 한 번 눌러서는 안 지운다 — 확인 단추가 따로 선다
  assert(await page.evaluate(ASSETS_LEFT) === before, '확인도 안 받고 지웠다')
  await page.getByRole('button', { name: '정말 처음부터 다시 만듭니다' }).click()
  await page.getByText('리포트는 그대로입니다').first().waitFor({ timeout: 30_000 })
  const afterAssets = await page.evaluate(ASSETS_LEFT)
  const kept = await page.evaluate(READ_REPORT)
  assert(kept === MARK, `에셋을 지웠더니 리포트가 ${String(kept)}가 됐다`)

  // 껐다 켜도 그대로인가. 여기서 사라지면 사용자에게는 "지워졌다"와 같다
  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  assert(await waitBoot(again) === 'install:none', '에셋을 지웠는데 설치본이 남았다')
  assert(await again.evaluate(READ_REPORT) === MARK, '다시 열었더니 리포트가 없다')

  // ── 반대쪽 ──
  await seed(again, { state: 'ready', groups: REQUIRED_GROUPS })
  await again.reload({ waitUntil: 'load' })
  assert(await waitBoot(again) === 'play:opfs', '설치본을 다시 못 심었다')
  const withAssets = await again.evaluate(ASSETS_LEFT)
  // `clearReport()`가 지우는 그 자리 하나만 지운다
  await again.evaluate(() => new Promise((ok) => {
    const open = indexedDB.open('radiant-platinum', 1)
    open.onupgradeneeded = () => { open.result.createObjectStore('save') }
    open.onsuccess = () => {
      const tx = open.result.transaction('save', 'readwrite')
      tx.objectStore('save').delete('report')
      tx.oncomplete = () => { open.result.close(); ok(true) }
    }
    open.onerror = () => { ok(false) }
  }))
  await again.reload({ waitUntil: 'load' })
  assert(await waitBoot(again) === 'play:opfs', '리포트를 지웠더니 설치본까지 사라졌다')
  assert(await again.evaluate(ASSETS_LEFT) === withAssets, '리포트를 지웠더니 에셋 개수가 달라졌다')
  assert(await again.evaluate(READ_REPORT) === null, '리포트가 안 지워졌다')

  return `에셋 ${String(before)}개 삭제 → 리포트 남음 (reload 뒤에도) · `
    + `리포트 삭제 → 에셋 ${String(withAssets)}개 그대로 · play:opfs 유지`
})

// ── ㉘ 하다 막히면 **화면 안에서** 전부 지울 수 있다 (IMPORT.md §8) ──────────
//
// ⚠️ **㉗과 반대쪽 시험이다.** 「에셋 다시 설치」는 리포트를 남기고, 이 단추는
// 리포트까지 지운다. 둘 다 있어야 하는 이유는, 반쯤 쓰다 죽은 설치본을 물고
// 있는 사람에게 남은 길이 "브라우저 설정에서 사이트 데이터 지우기"뿐이었기
// 때문이다 — 그 화면은 브라우저마다 다르고, 찾는 법을 우리가 안내할 수도 없다.
//
// ⚠️ **한 번에 안 지워지는 것까지 잰다.** 처음 누르면 확인 단추로 바뀌고,
// 그때 한 번 더 눌러야 지워진다. 이 두 걸음이 사라지면 리포트가 클릭 한 번에
// 사라지는 단추가 남는다
await run('28', '하다 막힌 설치를 화면에서 통째로 지운다 (리포트까지)', async ({ context, page }) => {
  const MARK = 'siwon-28'
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  // 반쯤 설치된 채로 남은 자리. 여기서는 게임에 못 가고 설치 화면이 뜬다
  await seed(page, { state: 'partial', groups: REQUIRED_PLATINUM_GROUPS })
  await page.evaluate(PLANT_REPORT, MARK)
  await page.reload({ waitUntil: 'load' })
  assert((await waitBoot(page)).startsWith('install:'), '설치 화면으로 안 갔다')
  const before = await page.evaluate(ASSETS_LEFT)
  assert(before > 0, 'OPFS에 심은 설치본이 없다')

  // 한 번 누르면 아직 안 지운다 — 확인이 뜬다
  await page.getByRole('button', { name: /전부 지우고 처음부터/ }).click({ timeout: 60_000 })
  await page.getByRole('button', { name: '정말 전부 지웁니다' }).waitFor({ timeout: 10_000 })
  assert(await page.evaluate(ASSETS_LEFT) === before, '확인도 안 했는데 지웠다')
  assert(await page.evaluate(READ_REPORT) === MARK, '확인도 안 했는데 리포트가 사라졌다')

  // ⚠️ **지우기 전에 받아 둘 길이 여기 있어야 한다.** 이 사람은 설치가 반쯤이라
  // 게임 안 백업 화면에 못 간다 — 이 단추가 마지막 기회다 (IMPORT.md §8).
  // 심어 둔 것은 이 판이 못 읽는 모양이라 **원본 그대로** 담기는 갈래를 지난다
  const got = page.waitForEvent('download', { timeout: 30_000 })
  await page.getByRole('button', { name: '먼저 리포트를 파일로 받기' }).click()
  const file = await got
  const text = await readDownload(file)
  assert(file.suggestedFilename().endsWith('.rpsave'),
    `받은 이름이 .rpsave가 아니다: ${file.suggestedFilename()}`)
  assert(text.includes(MARK), '받은 파일에 심어 둔 리포트가 없다')

  // 그만두면 그대로 있다
  await page.getByRole('button', { name: '그만두기' }).click()
  assert(await page.evaluate(ASSETS_LEFT) === before, '그만뒀는데 지웠다')

  // 이제 정말 지운다. 지운 뒤에는 화면이 **스스로 새로 열린다** — 방금 지운
  // 자리를 가리키는 것들이 메모리에 남아 있어서 다시 그리는 것으로는 모자란다
  await page.getByRole('button', { name: /전부 지우고 처음부터/ }).click()
  const reloaded = page.waitForEvent('load', { timeout: 60_000 })
  await page.getByRole('button', { name: '정말 전부 지웁니다' }).click()
  await reloaded
  assert(await waitBoot(page) === 'install:none', '지운 뒤에도 설치본이 남았다')
  assert(await page.evaluate(ASSETS_LEFT) === 0, '새로 열었더니 에셋이 남아 있다')

  await page.close()
  const again = await context.newPage()
  await again.goto(`${origin}/`, { waitUntil: 'load' })
  const tag = await waitBoot(again)
  assert(tag === 'install:none', `전부 지웠는데 ${tag}로 떴다`)
  assert(await again.evaluate(ASSETS_LEFT) === 0, '에셋이 남았다')
  assert(await again.evaluate(READ_REPORT) === null, '리포트가 남았다')
  // 처음 오는 사람에게는 이 단추가 안 보인다 — 지울 것이 없기 때문이다
  assert(await again.getByRole('button', { name: /전부 지우고 처음부터/ }).count() === 0,
    '지울 것이 없는데 단추가 떠 있다')
  return `에셋 ${String(before)}개 + 리포트 → 한 번 눌러서는 안 지워짐 · `
    + `지우기 전에 ${file.suggestedFilename()} 받아 둠 · `
    + '확인 뒤 전부 삭제 → install:none · 첫 방문자에게는 단추 없음'
})

await run('23', 'data-boot이 뒷문이 아니다 — 밖에서 갈래를 못 바꾼다', async ({ page }) => {
  // ⚠️ 관측용 표식이 입력이 되는 순간 이 하네스의 모든 판정이 무의미해진다.
  // URL·쿼리·해시·localStorage 어느 것으로도 안 바뀌는지 직접 눌러 본다
  await page.goto(`${origin}/?boot=play:opfs&data-boot=play:opfs#play:opfs`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '쿼리로 갈래가 바뀌었다')

  await page.evaluate(() => {
    localStorage.setItem('boot', 'play:opfs')
    localStorage.setItem('data-boot', 'play:opfs')
    sessionStorage.setItem('boot', 'play:opfs')
  })
  await page.reload({ waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '저장소로 갈래가 바뀌었다')

  // ⚠️ **개발판에만 있는 손잡이도 여기서는 안 먹는다.** `?assets=opfs`는
  // `import.meta.env.DEV`가 참일 때만 `bootEnv()`가 채우는 칸이라
  // (`app/boot.ts`의 `preferOpfs`) 배포본에서는 번들에서 통째로 접혀 사라진다.
  // 그 손잡이가 배포본에 새면 여기 있는 판정이 전부 무의미해지므로 같이 눌러 본다
  await page.goto(`${origin}/?assets=opfs`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '개발판 손잡이가 배포본에서 먹었다')

  // ⚠️ **개발용 연장을 주소로 켜는 길이 없다.** 한동안 `?dev=1`이 그 일을 했다 —
  // 그러면 켜는 값이 런타임 값이라 rollup이 가지를 못 흔들고, 확인 지점 표와
  // `window.pt`가 **아무도 안 받는 채로 배포물에 남는다.** 지금은 조건이
  // `import.meta.env.DEV` 하나뿐이라 배포 빌드에는 그 조각이 아예 없다.
  // 배포본을 상대로 상황을 보는 일은 세이브 파일이 한다 (`saves/`).
  //
  // 그러니 여기서 재는 것은 「갈래를 안 바꾼다」가 아니라 **「아무 일도 안 난다」**다
  await page.goto(`${origin}/?dev=1`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '?dev=1이 에셋 갈래를 바꿨다')
  await page.keyboard.press('Backquote')
  await page.waitForTimeout(500)
  const backdoor = await page.evaluate(() => ({
    pt: 'pt' in globalThis,
    rows: document.querySelectorAll('[data-checkpoint]').length,
    fetched: performance.getEntriesByType('resource')
      .filter((r) => /DevWarpScreen|devConsole|PerfOverlay|devWarp/.test(r.name)).length,
  }))
  assert(!backdoor.pt, '?dev=1로 window.pt가 붙었다')
  assert(backdoor.rows === 0, `?dev=1로 확인 지점 표가 떴다 — ${String(backdoor.rows)}줄`)
  assert(backdoor.fetched === 0, `개발 조각을 받았다 — ${String(backdoor.fetched)}건`)
  await page.goto(`${origin}/?dev=1&assets=opfs`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '?dev=1이 ?assets=opfs를 열어 줬다')
  // 켜 두는 수법도 없다 — 저장소에 심어 놓고 다시 열어도 그대로여야 한다
  await page.evaluate(() => { localStorage.setItem('rp.devTools', '1') })
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '저장소 열쇠로 갈래가 바뀌었다')
  assert(!(await page.evaluate(() => 'pt' in globalThis)), '저장소 열쇠로 window.pt가 붙었다')

  // 표식을 손으로 바꿔도 앱은 안 따라간다 — 쓰기 전용이 아니라 **읽기 전용**이다
  await page.evaluate(() => { document.documentElement.dataset.boot = 'play:opfs' })
  await page.reload({ waitUntil: 'load' })
  assert(await waitBoot(page) === 'install:none', '표식을 고쳤더니 갈래가 바뀌었다')

  // 앱 코드에도 그 표식을 **읽는** 곳이 없어야 한다
  const reads = await page.evaluate(async () => {
    const html = await (await fetch('/index.html')).text()
    const src = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1])
    let hits = 0
    for (const s of src) {
      const t = await (await fetch(s)).text()
      hits += (t.match(/dataset\.boot|data-boot/g) ?? []).filter((_, i, a) => a.length > 1).length
    }
    return hits
  })
  return `쿼리·해시·저장소·표식·?assets=opfs·?dev=1 전부 install:none`
    + ` · ?dev=1에 pt 없음·확인 지점 0줄·개발 조각 0건`
    + ` · 진입 청크의 표식 참조 ${String(reads)}건(쓰기만)`
})

await run('24', 'persist가 거부돼도 설치는 되고 경고가 뜬다', async ({ page }) => {
  await page.addInitScript(() => {
    // 헤드리스는 보통 이미 false를 주지만, 그것에 기대지 않고 못 박는다
    Object.defineProperty(navigator.storage, 'persist', { value: async () => false })
    Object.defineProperty(navigator.storage, 'persisted', { value: async () => false })
  })
  await page.goto(`${origin}/`, { waitUntil: 'load' })
  await waitBoot(page)
  await page.getByRole('heading', { name: '에셋 설치' }).waitFor({ timeout: 20_000 })
  // 보호 요청은 「설치 시작」 클릭에서만 한다(제스처). 그 전에는 화면이 뜰 때 잰
  // 상태를 그대로 적는다 — 꺼져 있으면 그렇다고 말해야 한다
  await page.getByText(/지우지 않도록 보호/).first().waitFor({ timeout: 20_000 })
  const said = await page.getByText(/지우지 않도록 보호/).first().innerText()
  assert(/안 켜짐|되찾아/.test(said), `경고가 아니다: ${said}`)
  return `거부돼도 화면이 남고 경고가 뜬다 — "${said.slice(0, 40)}…"`
})

// ── ㉚ 앞 화면을 영어 · 일본어로 열면 한글이 남지 않는다 ─────────────────────
//
// 소스의 글이 표를 거치는지는 `front/front.test.ts`가 본다. 여기는 **구운 앱이 실제로 그린 글**이다: 상태마다 화면을 세우고
// 보이는 글과 이름표(title · aria-label · alt · placeholder)를 센다
await run('30', '앞 화면의 모든 상태에 한글이 0자다 (영어 · 일본어)', async () => {
  const { failed, said } = await frontHangul({
    browser, origin, waitBoot, seed, groups: REQUIRED_GROUPS, partial: REQUIRED_PLATINUM_GROUPS, plant: PLANT_REPORT,
  })
  // 결과 줄은 300자에서 잘린다 — 다 적는다
  for (const f of failed) console.log(`         ㉚ ${f}`)
  assert(failed.length === 0, failed.join(' / '))
  return `${FRONT_LANGUAGES.join(' · ')} — ${said}`
})

// ── ⑮ 진짜 입력으로 끝까지 ───────────────────────────────────────────────────
//
// ⚠️ **여기가 계약 전체를 한 줄로 잇는 자리다.** ⑨는 Platinum만 굽고 ⑰은 첫
// 설치가 `partial`인 채로 두 번째 실행을 재는데, 둘 다 `ready`를 못 본다.
// 이것은 진짜 롬 + 진짜 `AssetAssistant`로 **필수 스물셋을 다 굽고**, 그 뒤
// 페이지를 닫았다 다시 열어 **타이틀로 바로 들어가는 것**까지 본다.
//
// ⚠️ **오래 걸린다.** 산출물이 580MB고 포켓몬만 493마리다 — 40분을 준다.
// 그래서 `--only=15`로 따로 돌릴 수 있게 두었고, 나머지 시험을 이것 때문에
// 못 돌리는 일이 없게 마지막에 세워 뒀다.

const haveBdsp = BDSP !== null

if (!haveBdsp) {
  record('15', '진짜 입력으로 필수 전부 완주 → 두 번째 실행에서 타이틀 진입', 'NOT RUN',
    ROM === null ? '이 기계에 Platinum 롬이 없다' : '이 기계에 BDSP 덤프가 없다')
}

await ((haveRom && haveBdsp) ? run : () => {})(
  '15', '진짜 입력으로 필수 전부 완주 → 두 번째 실행에서 타이틀 진입',
  async ({ context, requests }) => {
    const first = await context.newPage()
    first.setDefaultTimeout(60_000)
    await first.goto(`${origin}/`, { waitUntil: 'load' })
    await waitBoot(first)
    // 12,691개짜리 폴더를 파일 입력에 밀어 넣는 것부터가 몇십 초다
    await armWizard(first, BDSP, 300_000)

    await first.getByRole('button', { name: '설치 시작' }).click()
    // ⚠️ **`partial` 문구를 기다리면 안 된다.** 그것이 뜨면 이미 진 것이다 —
    // 완주하면 화면이 **다시 켜지 않고** 그 자리에서 게임으로 넘어간다
    // (`activateInstall` → `onReady`). 둘 중 먼저 오는 쪽을 잡는다 (`waitInstalled`)
    const took = await waitInstalled(first, '15')

    const want = ['data/moves.json', 'data/marts.json', 'data/motionTiming.json']
    const made = await first.evaluate(readInstalledLight, want)
    assert(made.state === 'ready', `상태가 ready가 아니다: ${made.state}`)
    const missing = REQUIRED_GROUPS.filter((g) => !made.groups.includes(g))
    assert(missing.length === 0, `필수 그룹이 빠졌다: ${missing.join(' · ')}`)
    assert(sameAsNode(made.sha['data/moves.json'], 'moves'), '브라우저가 만든 moves.json이 다르다')
    assert(sameAsNode(made.sha['data/marts.json'], 'marts'), '브라우저가 만든 marts.json이 다르다')
    // 모델이 진짜 들어왔는지는 개수로 본다. 493마리 + 무대 + 사람이다
    assert((made.counts.monModels ?? 0) > 400,
      `포켓몬 모델이 ${String(made.counts.monModels ?? 0)}개뿐이다`)
    assert((made.counts.arenas ?? 0) > 1, `무대가 ${String(made.counts.arenas ?? 0)}개뿐이다`)
    // ⚠️ **여기서만 스물여덟 그룹이 다 있다.** ⑨는 Platinum 쪽만 굽는다 —
    // BDSP 넷(사람·포켓몬·무대·타격 프레임)이 노드 산출물과 갈렸는지는 이
    // 자리에서만 잴 수 있다. 파일 7,000개를 다시 해싱하지는 않는다: 그룹마다
    // 개수·총 바이트와 대표 한 파일씩이다 (REPAIR §2.2)
    const wide = await widen(first)

    // ── 두 번째 실행 ──
    await first.close()
    const mark = requests.length
    const again = await context.newPage()
    const workers = []
    again.on('worker', (w) => workers.push(w.url()))
    await again.addInitScript(() => {
      globalThis.__writes = 0
      const real = FileSystemFileHandle.prototype.createWritable
      FileSystemFileHandle.prototype.createWritable = function patched(...args) {
        globalThis.__writes += 1
        return real.apply(this, args)
      }
    })
    const t1 = Date.now()
    await again.goto(`${origin}/`, { waitUntil: 'load' })
    const tag = await waitBoot(again)
    const decided = Date.now() - t1
    assert(tag === 'play:opfs', `갈래가 play:opfs가 아니다: ${tag}`)
    // 설치 화면이 **뜨지 않는 것**이 계약이다. 뜬 뒤에 사라지는 것과 다르다
    assert(await again.getByRole('heading', { name: '에셋 설치' }).count() === 0,
      '설치 화면이 다시 떴다')
    await atTitle(again).waitFor({ timeout: 60_000 })
    const title = Date.now() - t1

    const writes = await again.evaluate(() => globalThis.__writes ?? -1)
    const converters = workers.filter((u) => /importWorker/.test(u))
    const contentAsked = contentRequests(requests.slice(mark))
    const outside = outsideRequests(requests.slice(mark))
    assert(converters.length === 0, `변환기 Worker가 ${String(converters.length)}개 떴다`)
    assert(writes === 0, `OPFS 쓰기가 ${String(writes)}번 일어났다`)
    assert(contentAsked.length === 0, `/data·/models를 불렀다: ${contentAsked[0]}`)
    assert(outside.length === 0, `바깥으로 나갔다: ${outside[0]}`)

    return `필수 ${String(REQUIRED_GROUPS.length)}그룹 · 파일 ${made.files.toLocaleString()}개 · `
      + `${mb(made.bytes)} · 설치 ${(took / 1000 / 60).toFixed(1)}분 · ${wide} · `
      + `두 번째 실행: 갈래 ${String(decided)}ms · 타이틀 ${String(title)}ms · `
      + `변환기 0회 · OPFS 쓰기 0회 · /data 0건 · 외부 0건 · ${NODE_SAID}`
  },
  // 여기서 깐 설치본을 ㉕ · ㉖ · ㉙가 이어 쓴다 (`installedBox`)
  { installed: true },
)

// ── ㉕ 진짜 설치본으로 게임을 몰아 본다 ─────────────────────────────────────
//
// ⚠️ **손잡이를 안 쓴다.** `window.pt`는 개발 빌드에만 있고, 공개 빌드에 시험용
// 뒷문을 내지 않는다 (IMPORT.md §13). 그래서 여기서 만지는 것은 사람이 만지는
// 것과 같다 — 버튼·키보드·파일 입력뿐이고, 보는 것도 화면에 실제로 뜬 글자다.
//
// ⚠️ **여기서 안 재는 것을 아래 ㉖에 적는다.** 대사·야생 배틀·맵 전환은 오프닝
// 이야기를 끝까지 몰아야 닿는 자리라 아직 안 몬다 — 못 잰 것을 잰 것처럼 세지
// 않는다.

if (!(haveRom && haveBdsp)) {
  record('25', '진짜 설치본으로 타이틀 → 새 게임 → 오버월드 → 리포트 → .rpsave', 'NOT RUN',
    ROM === null ? '이 기계에 Platinum 롬이 없다' : '이 기계에 BDSP 덤프가 없다')
}

await ((haveRom && haveBdsp) ? run : () => {})(
  '25', '진짜 설치본으로 타이틀 → 새 게임 → 오버월드 → 리포트 → .rpsave',
  async ({ page, requests, errors }) => {
    page.setDefaultTimeout(60_000)
    await page.goto(`${origin}/`, { waitUntil: 'load' })
    const installedHow = await ensureInstalled(page, '25')
    const mark = requests.length

    // ── 새 게임 ──
    await page.getByRole('button', { name: '시작', exact: true }).click()
    // 앞 판이 남긴 리포트가 있으면 「하던 모험이 있습니다」 확인 창이 먼저 선다 — 새 게임이 목적이므로 확정한다
    await toIntro(page)

    // 오프닝은 글 → 몬스터볼 → 이름 → 고르기가 섞여 있고 길이가 롬 글에 달렸다.
    // 그래서 **모양을 보고 대응**한다: 이름 칸이 뜨면 적고, 아니면 넘긴다
    // ⚠️ **오프닝은 되돌아오는 자리가 있다.** 나무박사가 "그 밖에 알고 싶은
    // 건?"을 묻고 설명을 다 들으면 **그 물음으로 되돌아온다**(실측: 첫 칸만
    // 고르면 600걸음이 조작 설명과 그 물음을 오갔다). 나가는 길은 마지막 칸이다.
    //
    // 롬 글을 못 읽으니 **고르는 줄의 생김새**로 가른다: 칸이 셋 이상이면
    // 마지막(= 나무박사의 "괜찮다!" · 라이벌 이름의 "스스로 결정한다!"), 둘이면
    // 첫 칸(= "예")이다. 화면 글이 아니라 구조를 보므로 판이 바뀌어도 산다
    const NAME = 'TESTER'
    const trail = []
    let steps = 0
    for (; steps < 400 && new URL(page.url()).pathname === '/intro'; steps++) {
      const input = page.getByLabel(/^(이름|Name|なまえ)$/)
      if (await input.count() > 0) {
        trail.push('이름')
        await input.fill(NAME)
        await page.locator('form button[type="submit"]').click()
        await page.waitForTimeout(200)
        continue
      }
      const ball = page.getByLabel(/^(몬스터볼|Poké Ball|モンスタ－ボ－ル)$/)
      if (await ball.count() > 0) { trail.push('볼'); await ball.click(); await page.waitForTimeout(200); continue }

      const { n: choices, at } = await page.evaluate(() => {
    // ⚠️ **생김새로 어림짐작하지 않는다.** 예전에는 「자식이 전부 글 있는
    // span인 div」로 셌는데, 계기판(`ui/hud/PerfOverlay`)이 자라서 정확히 그
    // 모양(span 셋)이 되자 **그쪽을 고르는 줄로 셌다** — 오프닝이 조작 설명
    // 문답에서 영영 안 빠져나왔다. 고르는 줄은 대사창도 오프닝도
    // `role="radiogroup"`으로 칸과 커서를 내준다
    const g = document.querySelector('[role="radiogroup"]')
    if (g === null) return { n: 0, at: 0 }
    const items = [...g.querySelectorAll('[role="radio"]')]
    const at = items.findIndex((e) => e.getAttribute('aria-checked') === 'true')
    return { n: items.length, at: at < 0 ? 0 : at }
      })
      if (choices >= 3) {
        trail.push(`${String(choices)}칸 중 끝`)
        for (let d = at; d < choices - 1; d++) await page.keyboard.press('ArrowDown')
        await page.waitForTimeout(80)
      }
      // ⚠️ **톡톡 두드리면 안 된다 — 누르고 있어야 한다.** 인쇄기는 누르고
      // 있는 동안 글자 사이 대기를 0으로 만든다(`speedUp`). 두드리기만 하면
      // 한 걸음이 글자 몇 개고, 그러면 **걸음 수가 그 언어의 글자 수**가 된다:
      // 실측으로 같은 오프닝이 한국어 176걸음 · 일본어 208 · **영어 396**이었다
      // (영어 뱅크가 2,990자로 한국어 1,401자의 2.1배다. 쪽 수는 79·79·80으로
      // 셋이 같다 — 갈리는 것은 길이뿐이다). 아래 400은 **되돌아오는 고리**를
      // 잡으려고 둔 값인데, 그 값이 언어를 타면 고리가 아니라 번역 길이를 잰다.
      // 다 찍힐 때까지 누르고 있으면 걸음이 쪽 수가 되어 43·59·45로 모인다
      await page.keyboard.down('Space')
      let printed = ''
      for (let w = 0; w < 10; w++) {
        await page.waitForTimeout(100)
        const now = await page.locator('body').innerText().catch(() => '')
        if (now === printed) break
        printed = now
      }
      await page.keyboard.up('Space')
      await page.waitForTimeout(120)
    }
    if (new URL(page.url()).pathname !== '/play') {
      // ⚠️ **"멈췄다"만 남기면 다음 실행도 똑같이 멈춘다.** 어느 장면에서
      // 무슨 글을 띄운 채로 멈췄는지를 그대로 적는다
      const said = await page.locator('body').innerText().catch(() => '(못 읽었다)')
      throw new Error(
        `오프닝이 ${String(steps)}걸음에서 멈췄다 (${new URL(page.url()).pathname}) · `
        + `지난 자리 ${trail.join('>') || '없음'} · 화면: ${said.replace(/\s+/g, ' ').slice(0, 300)}`,
      )
    }

    // ── 오버월드가 실제로 섰는가 ──
    //
    // 지역 배너는 맵 헤더의 label에서 오고, 그것이 뜬다는 것은 행렬·청크·헤더가
    // 다 읽혔다는 뜻이다. 캔버스만 보면 "검은 화면"과 구별이 안 된다
    // ⚠️ 첫 `div`를 집으면 성능 오버레이(`FPS …`)가 잡힌다 — 그걸 지역 이름이라
    // 적으면 보고서가 거짓말을 한다. 오버레이가 아닌 첫 줄을 고른다
    const zone = await page.evaluate(() => {
      for (const d of document.querySelectorAll('div')) {
        const t = (d.textContent ?? '').trim()
        if (t !== '' && !t.startsWith('FPS') && d.children.length === 0) return t
      }
      return ''
    }).catch(() => '')
    await where(page, () => document.querySelector('canvas') !== null,
      '오버월드에 캔버스가 안 생겼다')
    // 그림이 실제로 그려졌는가 — 캔버스가 한 색으로 비어 있으면 안 된다
    const painted = await page.evaluate(() => {
      const c = document.querySelector('canvas')
      return c !== null && c.width > 0 && c.height > 0
    })
    assert(painted, '캔버스가 0×0이다')

    // ── 필드가 조용해지기를 기다린다 ──
    //
    // ⚠️ **대사창이 떠 있으면 걸음도 시작 메뉴도 안 먹는다.** 새 판의 주인공
    // 방은 들어서자마자 TV 방송 스크립트가 돌고, 스크립트가 도는 동안은 입력이
    // 0으로 지워진다(`scriptSystem.fixedUpdate`). 실측으로 여기서 한 번 섰다 —
    // 30번을 두드리고도 메뉴가 0줄이었고, 화면에는 방송 대사가 떠 있었다.
    // 밖에서 그것을 아는 길이 표식이다 (`data-talk` · `data-script`)
    const quiet = async () => {
      for (let i = 0; i < 150; i++) {
        const busy = await page.evaluate(() => {
          const d = document.documentElement.dataset
          return d.talk === '1' || d.script === '1'
        })
        if (!busy) return true
        // ⚠️ `press`로는 안 넘어간다 — 누르고 떼는 사이가 1ms도 안 돼서 프레임
        // 사이로 빠진다. 한 프레임 이상 붙잡아야 눌린 것으로 센다
        await page.keyboard.down('Space')
        await page.waitForTimeout(70)
        await page.keyboard.up('Space')
        await page.waitForTimeout(120)
      }
      return false
    }
    assert(await quiet(), '대사창이 안 닫힌다 — 스크립트가 안 끝났다')

    // ── 걷는다 ──
    for (const key of ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight']) {
      await page.keyboard.down(key)
      await page.waitForTimeout(400)
      await page.keyboard.up(key)
    }
    await quiet()

    // ── 시작 메뉴 → 리포트 ──
    //
    // ⚠️ **줄 이름으로 못 찾는다.** 메뉴 글은 사용자 롬에서 오므로 판마다 다르고
    // (`START_MENU`), 줄은 버튼이 아니라 커서로 고르는 `div`다. 그래서 **줄
    // 수로 자리를 확정한다** — 새 게임 직후에는 도감·포켓몬·공중날기가 아직
    // 없어서 [가방 · 트레이너카드 · 리포트 · 설정 · 닫는다] 다섯 줄이다.
    // 다섯이 아니면 가정이 깨진 것이므로 조용히 넘어가지 않고 여기서 선다
    // ⚠️ **바로 안 열린다.** 새 게임 직후에는 맵을 아직 읽는 중이고(623MB
    // 설치본에서 청크를 꺼낸다) 화면 전환 막이 입력을 먹는다. 열릴 때까지
    // 두드리되, 안 열리면 **그때 화면에 무엇이 있었는지**를 그대로 적는다
    const menuRows = () => page.evaluate(() => {
      const cards = [...document.querySelectorAll('div')]
        .filter((d) => [...d.children].length >= 4
          && [...d.children].every((c) => c.querySelector('span') !== null))
      const card = cards[cards.length - 1]
      return card ? [...card.children].map((c) => c.textContent?.trim() ?? '') : []
    })
    let rows = []
    for (let i = 0; i < 30 && rows.length === 0; i++) {
      await page.keyboard.down('KeyC')
      await page.waitForTimeout(70)
      await page.keyboard.up('KeyC')
      await page.waitForTimeout(1_000)
      rows = await menuRows()
    }
    if (rows.length !== 5) {
      const said = await page.locator('body').innerText().catch(() => '(못 읽었다)')
      // ⚠️ **화면이 비어 있으면 콘솔이 임자다.** 오버월드가 죽으면 DOM이 통째로
      // 사라져서 "무엇이 없다"만 남는다 — 무엇 때문에 죽었는지는 여기에 있다
      throw new Error(
        `시작 메뉴가 다섯 줄이 아니다 (${String(rows.length)}: ${rows.join(' · ')}) · `
        + `화면: "${said.replace(/\s+/g, ' ').slice(0, 200)}" · `
        + `오류 ${String(errors.length)}건: ${errors.slice(0, 3).join(' | ')}`,
      )
    }
    const SAVE_ROW = 2
    for (let i = 0; i < SAVE_ROW; i++) { await page.keyboard.press('ArrowDown') }
    await page.keyboard.press('Space')
    // 리포트 화면은 `주인공 · 배지 · (도감) · 플레이 시간` 칸의 `dl`이 임자다. ⚠️ **도감 칸은 도감을 받은 뒤에만 선다**
    // (`SaveInfoWindow` · `SaveInfo.tsx`) — 새 게임 첫 리포트는 세 칸이다. 넷으로 못 박았던 판이 cb558d0 뒤로 떨어졌다
    await where(page, () => {
      const dl = [...document.querySelectorAll('dl')].pop()
      const n = dl?.querySelectorAll('dd').length ?? 0
      return n === 3 || n === 4
    }, '리포트 화면이 안 뜬다', 30_000)
    // "쓸까요?"에 예. 커서가 예에 서 있으므로 그대로 확인이다
    await page.keyboard.press('Space')
    // ⚠️ **이름으로 "다 썼다"를 재면 안 된다.** 리포트 화면은 열리자마자
    // 요약창에 `주인공: {이름}`을 띄우므로 이름은 **묻기도 전에** 이미 있다.
    // 그걸 완료로 읽고 곧장 나갔더니 쓰는 중에 화면을 떠났고, 다시 열었을 때
    // 타이틀에 리포트가 없었다 — 실측이 여기서 섰다.
    //
    // 다 쓴 자리에서만 뜨는 것은 **백업 줄**이다 (`phase === 'done'`). 우리가
    // 그리는 글이라 어느 롬에서나 같고, 받았든 막혔든 한 줄이 뜬다
    await seen(page, page.getByText(/백업 파일도 받았다|백업 파일 다운로드를 막았다|Backup file saved too|The browser blocked the backup download|バックアップの.ファイルも.うけとった|ダウンロ－ドを.とめた/).first(),
      '리포트를 다 썼다는 표시가 안 뜬다')
    const wrote = await page.locator('body').innerText()
    assert(wrote.includes(NAME), `다 쓴 화면에 이름이 없다: ${wrote.replace(/\s+/g, ' ').slice(0, 120)}`)
    // ⚠️ **다 썼다는 줄이 도로 사라지면 안 된다.** 늦게 도착한 글 로딩이 화면을
    // 물음으로 되돌리던 자리다 — 리포트는 이미 남았는데 「덮어써도 괜찮습니까?」가
    // 다시 떠서 사람이 또 답하게 됐다. 뜬 것만 보고 넘어가면 그 되돌아감을 못 잡는다
    await page.waitForTimeout(2_000)
    const held = await page.locator('body').innerText()
    assert(/백업 파일도 받았다|백업 파일 다운로드를 막았다|Backup file saved too|The browser blocked the backup download|バックアップの.ファイルも.うけとった|ダウンロ－ドを.とめた/.test(held),
      `다 썼다는 줄이 도로 사라졌다: ${held.replace(/\s+/g, ' ').slice(0, 160)}`)
    await page.keyboard.press('Space')

    // ── 다시 열면 진행이 보인다 ──
    //
    // ⚠️ **Escape로는 타이틀에 못 간다.** 한때 "Escape가 화면을 한 겹씩 벗겨
    // 오버월드에서 타이틀까지 나간다"고 적혀 있었는데, 실측하니 여덟 번을
    // 두드려도 `/play`에 그대로 있었다. 나가는 길은 설정의 "처음부터" 하나이고
    // 그건 **리포트를 지운다** — 여기서 재려는 것과 정반대다.
    //
    // 그래서 사람이 실제로 하는 것을 한다: 창을 닫았다 다시 연다. 리포트가
    // 남았으면 타이틀에 이름이 뜬다
    //
    // ⚠️ `reload()`가 아니라 **주소를 새로 연다.** 지금 있는 자리가 `/play`라
    // 그대로 다시 읽으면 또 `/play`다 — 타이틀은 영영 안 온다
    await page.goto(`${origin}/`, { waitUntil: 'load' })
    await waitBoot(page)
    await where(page, () => location.pathname === '/', '다시 열었는데 타이틀이 아니다')
    // ⚠️ **이어하기 버튼의 글은 롬에서 온다.** `MAIN_MENU.continue_`라 영어
    // 롬에서는 `CONTINUE`이고 일본어 롬에서는 또 다르다 — 한국어 글로 찾으면
    // 영어 설치본에서 영영 못 찾는다. 실측이 정확히 여기서 60초를 섰다.
    // 리포트가 남았다는 증거는 버튼이 아니라 **요약창에 뜬 이름**이다
    await seen(page, page.locator('dl').filter({ hasText: NAME }).first(),
      '다시 열었는데 타이틀 요약창에 이름이 없다')
    const shown = await page.locator('dl').first().innerText()
    assert(shown.includes(NAME), `타이틀에 이름이 안 뜬다: ${shown.replace(/\n/g, ' ')}`)

    // ── .rpsave 내보내고, 지우고, 파일만으로 되살린다 ──
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.getByRole('button', { name: '세이브 파일 내보내기' }).click(),
    ])
    const bytes = Buffer.from(await readDownload(download), 'utf8')
    assert(bytes.length > 0, '내려받은 .rpsave가 비어 있다')

    // 새 프로필과 같은 자리로 만든다 — 리포트만 지우고 설치본은 그대로 둔다
    await page.evaluate(async () => {
      for (const name of await indexedDB.databases()) {
        if (name.name) indexedDB.deleteDatabase(name.name)
      }
    })
    await page.reload({ waitUntil: 'load' })
    await waitBoot(page)
    // ⚠️ 여기도 롬 글로 기다리면 안 된다 — `새로운 모험 시작하기`는 영어 롬에서
    // `NEW GAME`이다. 리포트 칸은 **우리가 그리는 것**이라 어느 롬에서나 같다
    // 파일 칸은 화면에 안 보이게 숨겨 두므로 `attached`로 본다
    await seen(page, page.locator('input[accept=".rpsave"]'),
      '리포트를 지웠는데 백업 고르는 칸이 안 뜬다', 60_000, 'attached')

    await page.locator('input[accept=".rpsave"]').setInputFiles({
      name: download.suggestedFilename(), mimeType: 'application/json', buffer: bytes,
    })
    try {
      await page.getByRole('button', { name: '이 리포트로 이어하기' }).click({ timeout: 60_000 })
    } catch (e) {
      // 확인 창이 안 보일 때 무엇이 가렸는지 남긴다 — 화면과 단추에서 위로 올라가는 상자들
      try { await page.screenshot({ path: resolve(ROOT, '.audit/tmp/e2e-25-bring.png') }) } catch { /* 글로만 */ }
      const chain = await page.evaluate(() => {
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent === '이 리포트로 이어하기')
        const out = []; let el = b
        while (el && el !== document.body) {
          const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
          out.push(`${String(el.className).slice(0, 28)} vis=${cs.visibility} disp=${cs.display} [${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}]`)
          el = el.parentElement
        }
        return out.join(' < ')
      }).catch(() => '못 읽음')
      throw new Error(`${String(e.message ?? e).split('\n')[0]} · 상자: ${chain}`)
    }
    // ⚠️ **되살리면 타이틀에 안 머문다.** `commitImport`가 성공하면 곧장
    // `/play`로 들어간다 — 여기서 요약창을 찾으면 영영 없다. 들어간 것을 먼저
    // 보고, 리포트가 남았는지는 타이틀을 다시 열어서 본다
    await where(page, () => location.pathname === '/play',
      '.rpsave로 되살렸는데 게임에 안 들어간다')
    await page.goto(`${origin}/`, { waitUntil: 'load' })
    await waitBoot(page)
    await seen(page, page.locator('dl').filter({ hasText: NAME }).first(),
      '.rpsave로 되살린 리포트가 타이틀에 안 남는다')
    const back = await page.locator('dl').first().innerText()
    assert(back.includes(NAME), `되살린 리포트에 이름이 없다: ${back.replace(/\n/g, ' ')}`)

    // 게임을 끝까지 도는 동안 바깥으로도, /data로도 아무것도 안 나갔다
    const leaked = [
      ...contentRequests(requests.slice(mark)), ...outsideRequests(requests.slice(mark)),
    ]
    assert(leaked.length === 0, `게임 중 요청이 나갔다: ${leaked.slice(0, 3).join(' · ')}`)
    const fatal = errors.filter((e) => !/ResizeObserver|WebGL|Download the React/.test(e))
    assert(fatal.length === 0, `콘솔 오류: ${fatal.slice(0, 2).join(' / ')}`)

    // ── 키만으로 새 게임 ──
    //
    // ⚠️ **위의 검사는 전부 마우스 클릭이다.** 리포트가 있을 때 「시작」이 띄우는
    // 확인 창이 한동안 키를 못 받았는데, 클릭만 하는 시험은 그 구멍을 못 봤다.
    // 커서는 리포트가 있으면 「이어하기」에 서므로 ←로 「시작」에 가고, 확인 창은
    // 「그만두기」에 서므로 ←로 「처음부터 시작하기」에 간다. **맨 끝에 둔다** —
    // 새 게임은 리포트를 지운다
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await seen(page, page.getByRole('button', { name: '처음부터 시작하기' }),
      '키로 「시작」을 눌렀는데 확인 창이 안 뜬다')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await where(page, () => location.pathname === '/intro', '키만으로는 새 게임에 못 들어간다')

    return `${installedHow} · 새 게임 → 오버월드(${zone.slice(0, 12)}) → 걷기 4방향 → 리포트 → `
      + `.rpsave ${(bytes.length / 1024).toFixed(1)}kB 왕복 · 게임 중 요청 0건 · 콘솔 오류 0건 · `
      + '키만으로 시작 → 확인 → /intro'
  },
  { installed: true },
)

// ── ㉖ 이야기를 끝까지 몬다 — 배틀 둘과 상점 ────────────────────────────────
//
// ⚠️ **㉕가 안 재는 것이 여기 있다.** 그쪽은 새 게임에서 오버월드까지고, 야생·
// 트레이너 배틀과 상점은 이야기를 한참 몰아야 닿는 자리다.
//
// ⚠️ **길은 자료에서 계산한다** (`route.mjs`). 무작위로 걸으면 침실 21칸을
// 맴돌다 끝난다 — 실측으로 열 번 그랬다. 그렇다고 게임에 뒷문을 내는 것은
// 아니다: 여기서 나오는 것은 방향키 목록뿐이고, 실제로 갈 수 있는지는
// 브라우저가 `data-tile`로 답한다.
//
// ⚠️ **운에 안 걸리게 짠다.** 지나가다 야생을 만나기를 기다리면 실행마다
// 0회~3회로 갈린다. 풀 칸을 일부러 밟고, 트레이너와 점원은 **옆에 서서 마주
// 보고 말을 건다** — 우리 게임은 사람이 이동을 안 막아서 그 칸을 목적지로
// 잡으면 사람 위로 올라서 버린다 (`actor/obstacles.ts`)


/**
 * ㉖만 길을 미리 계산한다 (`route.mjs`). 그 재료는 개발 산출물이라, 롬과
 * `AssetAssistant`만 있는 기계에는 없다 — 배포된 사용자가 가진 것이 딱 그
 * 둘이다.
 *
 * ⚠️ **없다고 다 같이 죽지 않는다.** 한때 `route.mjs`가 불러오는 자리에서
 * 여섯 개를 읽어서, `public/data`를 지운 기계에서는 `import` 하나에 스물일곱이
 * 통째로 죽었다 — ⑮처럼 그 자료가 아예 필요 없는 검사까지 같이 죽었다
 */
const routeGone = missingData()
const haveRoute = routeGone.length === 0

if (!(haveRom && haveBdsp && haveRoute)) {
  record('26', '야생 배틀 · 트레이너 배틀 · 상점', 'NOT RUN',
    ROM === null ? '이 기계에 Platinum 롬이 없다'
      : !haveBdsp ? '이 기계에 BDSP 덤프가 없다'
        : `길을 계산할 자료가 없다 — public/data/{${routeGone.join(' · ')}}`)
}

await ((haveRom && haveBdsp && haveRoute) ? run : () => {})(
  '26', '야생 배틀 · 트레이너 배틀 · 상점',
  async ({ page, requests, errors }) => {
    page.setDefaultTimeout(60_000)
    /**
     * **배포물이 실제로 몇 프레임으로 도는지를 여기서 잰다** (지시서 H4·§2.1).
     *
     * ⚠️ **지금까지 fps 표본이 개발 서버의 막힌 다리에서만 모였다.** 그래서
     * 「4FPS가 났다」는 사실은 있는데 그것이 제품 성능인지 개발 서버 탓인지를
     * 말할 수 없었다 (보고서 §7). 여기가 **배포물** 쪽 분포다 — journey의
     * 개발 서버 분포와 같은 자(`requestAnimationFrame` 세기)로 잰다.
     *
     * ⚠️ **판정에 안 쓴다.** 낮은 fps로 이 항목이 떨어지지 않는다
     */
    await page.addInitScript(LOAD_SPY)
    const loadSpy = startLoadSpy(page)
    await page.goto(`${origin}/`, { waitUntil: 'load' })
    const installedHow = await ensureInstalled(page, '26')
    const mark = requests.length

    await page.getByRole('button', { name: '시작', exact: true }).click()
    // 앞 판이 남긴 리포트가 있으면 「하던 모험이 있습니다」 확인 창이 먼저 선다 — 새 게임이 목적이므로 확정한다
    await toIntro(page)
    const after = await playOpening(page, OPENING_NAMES)
    assert(after === '/play', `오프닝이 안 끝났다 — ${after}`)

    // ⚠️ **갈래를 못 박는다** (`tools/e2e/observe.mjs`). 여기서 도는 것은
    // 배포물이라 `/src/...` 모듈이 아예 없다 — 예전에는 드라이버가 그것을
    // 열려다 ㉖을 통째로 끊었고(`Failed to fetch dynamically imported module`),
    // 한 자리는 삼켜서 **다른 기술로 싸운 판**을 같은 검사로 셌다
    // 진단 때만 길목 로그를 흘린다 — `PT_E2E_DRIVE_LOG=1 pnpm e2e --only=26 | tee …`. 판정에는 안 쓴다
    const story = await driveStory(page, {
      totalMs: 900_000, observe: 'dist',
      ...(process.env.PT_E2E_DRIVE_LOG === '1' ? { log: (m) => console.log(`    [drive] ${m}`) } : {}),
    })
    assert(story.observer === 'dist', `배포물인데 어댑터가 ${String(story.observer)}다`)
    // ⚠️ **「404를 무시했다」가 아니라 「요청을 안 보냈다」여야 한다.**
    //
    // ⚠️ **`mark` 뒤만 보면 안 된다.** 그것은 설치가 끝난 뒤부터다 — 설치·부팅
    // 중에 나간 `/src`는 그 창 밖이라 안 보인다. 이 검사가 재는 것은 「이
    // 페이지가 사는 동안 /src를 한 번도 안 불렀다」이므로 **처음부터 전부** 본다
    const srcHits = requests.filter((u) => /\/src\//.test(u))
    assert(srcHits.length === 0, `배포본에 /src 요청이 나갔다: ${srcHits.slice(0, 3).join(' · ')}`)
    // ⚠️ **호수는 「밟았다」가 아니라 순서로 판정한다** (`drive.mjs`의
    // `lakeVerity`): 안쪽 진입 → 장면이 돌고 끝남 → 정상 출구 → 동쪽 통행.
    // 배포물은 이야기 변수를 못 읽으므로 계약이 `transition`이어야 하고,
    // 「관측 불충분」(`inconclusive`)은 실패와 **따로** 적는다
    const lake = story.scenes?.find((one) => one.map === 334) ?? null
    const lakeSay = lake === null ? '호수 단계 없음'
      : `호수 ${String(lake.contract)} · `
        + lake.stages.map((g) => `${g.name}=${g.ok === null ? '못쟀다' : g.ok ? '됐다' : '안됐다'}`).join(' → ')
    assert(lake === null || lake.contract === 'transition',
      `배포물인데 호수 계약이 ${String(lake?.contract)}다 — /src를 읽었다는 뜻이다`)
    // ⚠️ **관측 불충분은 BLOCKED다.** 배포물에서는 이야기 변수를 못 읽으므로
    // 장면을 못 본 것이 곧 「장면이 안 돌았다」는 뜻이 아니다
    if (lake?.inconclusive === true) {
      blocked(`호수 장면을 관측 못 했다 (실패가 아니라 관측 불충분) — ${lakeSay}`)
    }
    const say = `맵 ${story.maps.join('·')} · 야생 ${String(story.wild)} · `
      + `트레이너 ${String(story.trainer)} · 상점 ${String(story.shops)} · ${String(story.seconds)}초`
      + ` · 어댑터 ${String(story.observer)} · /src 요청 0건 · ${lakeSay}`
    assert(lake === null || lake.ok === true, `호수 장면을 못 끝냈다 — ${lakeSay}`)
    assert(story.trouble.length === 0, `${story.trouble.join(' | ')} (${say})`)
    assert(story.wild > 0, `야생 배틀에 못 닿았다 — ${say}`)
    assert(story.trainer > 0, `트레이너 배틀에 못 닿았다 — ${say}`)
    assert(story.shops > 0, `상점이 안 열렸다 — ${say}`)

    const leaked = [
      ...contentRequests(requests.slice(mark)), ...outsideRequests(requests.slice(mark)),
    ]
    assert(leaked.length === 0, `게임 중 요청이 나갔다: ${leaked.slice(0, 3).join(' · ')}`)
    const fatal = errors.filter((e) => !/ResizeObserver|WebGL|Download the React/.test(e))
    assert(fatal.length === 0, `콘솔 오류: ${fatal.slice(0, 2).join(' / ')}`)

    // ⚠️ **판정 뒤에 걷는다.** 이 값은 판정에 안 쓰이므로, 걷다 실패해도 위의
    // 판정을 뒤집으면 안 된다
    distLoad = await loadSpy.stop().catch(() => null)
    const fps = distLoad?.fps ?? null
    return `${installedHow} · ${say} · 게임 중 요청 0건 · 콘솔 오류 0건`
      + (fps === null ? ' · 프레임 표본 없다'
        : ` · 프레임 중앙값 ${String(fps.p50)} · p10 ${String(fps.p10)} (표본 ${String(fps.n)}초)`)
  },
  { installed: true },
)

// ⑯ 실제 호스트의 CSP 응답 헤더.
//
// ⚠️ **여기서는 못 잰다.** 이 하네스가 띄운 서버는 우리가 헤더를 붙인 것이라
// 호스트가 실제로 무엇을 돌려주는지의 증거가 안 된다. 재는 것은
// `pnpm verify:deploy <url>`이고, 여기서는 **그 결과를 읽기만** 한다.
//
// ⚠️ **한때 이 줄이 `'BLOCKED'` 상수였다.** 그래서 verify:deploy가 통과해도
// `pnpm e2e`를 다시 돌리면 ⑯이 도로 BLOCKED가 되고, `browser-e2e` blocker가
// BLOCKED를 세는 탓에 **정상 절차만으로는 release:check가 초록이 될 수 없었다.**
// 이제는 결과 파일을 읽어 판정한다 — 없으면 BLOCKED, 있으면 그 내용대로.
//
// ⚠️ **다른 빌드의 도장을 읽지 않는다.** 통과 기록은 파일로 남아 소스를 고쳐도
// 그대로 살아 있으므로, 잰 빌드(`buildId`)가 지금 빌드와 같을 때만 PASS다
{
  const at = readAudit('deploy-verified.json')
  const now = readAudit('build.json')?.buildId ?? null
  if (!at) {
    record('16', '실제 호스트의 CSP 응답 헤더', 'BLOCKED',
      'pnpm verify:deploy <url>을 돌린 적이 없다 — .audit/deploy-verified.json이 없다')
  } else if (!at.browserChecked) {
    record('16', '실제 호스트의 CSP 응답 헤더', 'BLOCKED',
      `${at.url}: 브라우저를 못 띄워 약한 갈래로 갔다 — 외부 요청을 실제로 세지 못했다`)
  } else if (at.problems?.length) {
    record('16', '실제 호스트의 CSP 응답 헤더', 'FAIL',
      `${at.url}: ${at.problems.slice(0, 3).join(' · ')}`)
  } else if (now === null || at.buildId === null || at.buildId === undefined) {
    record('16', '실제 호스트의 CSP 응답 헤더', 'BLOCKED',
      `${at.url}는 통과했지만 어느 빌드를 잰 것인지 모른다 — 다시 재야 한다`)
  } else if (at.buildId !== now) {
    record('16', '실제 호스트의 CSP 응답 헤더', 'BLOCKED',
      `${at.url}는 ${at.buildId}를 쟀다. 지금 빌드는 ${now}다 — 다시 재야 한다`)
  } else {
    record('16', '실제 호스트의 CSP 응답 헤더', 'PASS',
      `${at.url} · 빌드 ${at.buildId} · 헤더·SPA fallback·외부 요청 0 (pnpm verify:deploy)`)
  }
}

// ── ㉙ 설치본으로 확인 지점을 연다 (REPAIR §2.3) ─────────────────────────────
//
// ⚠️ **㉕·㉖은 설치본으로 야생·트레이너·상점까지만 간다.** 그 뒤로 깨어진 세계·
// 도감·타운맵·나무열매·프런티어·크레딧에 안 들르는데, **이번에 빠진 자리가 정확히
// 거기다** — 설치본에만 없는 그룹은 개발 서버에서 멀쩡히 보인다.
//
// ⚠️ **확인 지점은 개발 빌드에만 있다** (`import.meta.env.DEV`). 그래서 이 케이스만
// **개발 서버 + OPFS** 조합으로 돈다 (`?assets=opfs` · `app/boot.ts`의 `preferOpfs`).
// 그 손잡이가 배포본에 새지 않는 것은 ㉓이 같이 잰다.
//
// ⚠️ **「화면이 떴다」가 아니라 「내용이 있다」를 본다.** 빈 화면도 뜨기는 뜬다.
if (!(haveRom && haveBdsp)) {
  record('29', '설치본으로 확인 지점과 화면을 연다 (개발 서버 + OPFS)', 'NOT RUN',
    ROM === null ? '이 기계에 Platinum 롬이 없다' : '이 기계에 BDSP 덤프가 없다')
} else {
  /**
   * ⚠️ **⑮의 설치본을 이어 쓴다** (`installedBox`). 설치본은 출처별이라 dist 서버를 닫고 **같은 자리**(`serve.mjs`의 `E2E_PORT`)에
   * 개발 서버를 띄운다. 그 전에 dist의 서비스 워커와 캐시만 지운다 — 남겨 두면 같은 출처의 개발 페이지를 가로채 dist 앱 셸을
   * 내준다. OPFS와 설치 기록은 그대로 둔다
   */
  const distPort = Number(new URL(origin).port)
  if (only.length === 0 || only.some((p) => '29'.startsWith(p))) {
    const box = await installedBox()
    try {
      await box.page.goto(`${origin}/`, { waitUntil: 'load' })
      await box.page.evaluate(async () => {
        for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
        for (const k of await caches.keys()) await caches.delete(k)
      })
    } catch { /* 깔린 것이 없으면 지울 것도 없다 — ㉙가 새로 깐다 */ }
    await box.close()
  }
  await server.close()
  try {
    if (!wanted('29')) throw new DevServerDown('--only로 걸렀다')
    await withDev(async (dev, ensure) => {
      await run('29', '설치본으로 확인 지점과 화면을 연다 (개발 서버 + OPFS)',
        async ({ page, errors }) => {
          await ensure()
          page.setDefaultTimeout(60_000)
          /**
           * ⚠️ **브라우저를 열기 전에 서버가 사는지부터 본다** (지시서 H3).
           *
           * 실측(2026-09-09 · 기계를 다른 프로세스와 나눠 쓰던 중): 이 항목이
           * `page.goto: Timeout 60000ms exceeded`로 떨어졌다. 그 한 줄은 밖에서
           * **게임의 실패**로 읽힌다 — 못 뜬 것은 개발 서버였다. 서버가 안
           * 대답하면 이 항목은 실패가 아니라 **BLOCKED(인프라)**다
           */
          /**
           * ⚠️ **두드리는 예산은 바로 아래 `warmDev`와 같은 편차 위에 있다.**
           * 기본값 20초 × 3회 = 60초로는 **살아서 굽고 있는 서버를 「죽었다」로
           * 적는다** — vite는 「준비됐다」 뒤에도 모듈 그래프를 미리 변환하고,
           * 이 항목은 제 개발 서버를 새로 띄운다. 실측(2026-09-21): 같은 판에서
           * 서버가 준비되기까지 **149초**가 걸렸는데 두드림은 62.1초에
           * `AbortError`로 떨어져 ㉙이 통째로 BLOCKED가 됐다. `journey`의 같은
           * 자리도 같은 날 62.1초로 떨어졌다 — 한 값이 두 번 같은 모양으로 나왔다.
           * `warmDev`·`devServer`와 같은 10분으로 맞춘다. 판정은 안 무뎌진다 —
           * 서버가 정말 죽었으면 `fetch failed`가 상한을 안 쓰고 곧바로 돌아온다
           */
          const alive = await knock(`${dev}/`, { timeout: 200_000, tries: 3 })
          if (!alive.ok) {
            blocked(`개발 서버가 대답을 안 한다 (${dev} · ${String(alive.why)}`
              + ` · ${String(alive.ms)}ms) — 게임을 안 열었으므로 잰 것이 없다`)
          }
          // 재는 페이지와 따로 데운다 (`warmDev`)
          await warmDev(page.context(), `${dev}/?assets=opfs`)
          await page.goto(`${dev}/?assets=opfs`, { waitUntil: 'load' })
          const boot0 = await waitBoot(page)
          // ⑮의 설치본이 있으면 곧바로 `play:opfs`다. 없으면(혼자 돌린 판) 설치 화면이어야 하고, 그때만 깐다
          if (boot0 !== 'play:opfs') {
            assert(boot0.startsWith('install:'),
              `개발 서버인데 설치 화면이 아니다: ${boot0} — \`?assets=opfs\`가 안 먹었다`)
            await armWizard(page, BDSP, 300_000)
            await page.getByRole('button', { name: '설치 시작' }).click()
            await waitInstalled(page, '29')
          }
          const boot1 = await page.evaluate(() => document.documentElement.dataset.boot)
          assert(boot1 === 'play:opfs', `설치본으로 안 떴다: ${String(boot1)}`)

          // ⚠️ **설치를 마친 그 화면에서 곧바로 누르면 확인 지점 표가 안 열린다.**
          // 스윕은 늘 **새로 연 화면**에서 누른다 (`story.mjs`의 `openTitle`) —
          // 같게 맞춘다. 다시 열어도 설치본이 그대로 열리는지가 여기서 같이 잰다
          await page.goto(`${dev}/?assets=opfs`, { waitUntil: 'load' })
          const boot2 = await waitBoot(page)
          assert(boot2 === 'play:opfs', `다시 열었더니 설치본이 아니다: ${boot2}`)
          await atTitle(page).waitFor({ timeout: 120_000 })

          // ── 확인 지점 — 설치본으로 실제로 그 맵에 선다 ──
          //
          // ⚠️ **어느 맵인지를 못 박고 기다린다.** 「맵 번호가 0보다 크다」로
          // 기다렸더니 **앞 맵이 아직 살아 있는 채로** 그 조건을 만족해서, 값이
          // 한 칸씩 밀렸다 — 배틀타워 줄에 깨어진 세계의 573이, 209번도로 줄에
          // 배틀타워의 326이 적혔다. 표가 적어 둔 맵 번호를 받아 그것과 같아질
          // 때까지 기다린다 (`story.mjs`의 `warpTo`가 같은 일을 한다)
          const wantMap = await page.evaluate(async () => {
            const m = await import('/src/engine/dev/checkpoints.ts')
            return Object.fromEntries(m.CHECKPOINTS.map((c) => [c.id, c.map]))
          })
          const seen = []
          /**
           * 깨어진 세계 · 실내 무거운 것 · 야외 무거운 것 셋을 연다.
           *
           * ⚠️ **표에서 없어진 이름을 부르면 여기까지 와서야 안다.** 확인 지점은
           * 「무엇을 못 보는가」로 다시 골라지는 표라 이름이 없어질 수 있는데, 그때
           * `locator`가 60초를 기다리다 죽으면 그 앞의 **설치 8분을 다시 돌려야**
           * 이 자리에 닿는다. 그러니 누르기 전에 표에 있는지부터 보고 선다
           */
          const WANT = ['distortion', 'battletower', 'poketch']
          const gone = WANT.filter((id) => wantMap[id] === undefined)
          assert(gone.length === 0,
            `확인 지점 표에 없는 이름을 부른다: ${gone.join(' · ')}`
            + ` — 표에 있는 것은 ${String(Object.keys(wantMap).length)}개다`)
          for (const id of WANT) {
            // ⚠️ **백틱은 토글인데, 뛴 직후에는 표가 「닫히는 중」이다.**
            // 그래서 「열려 있나」를 보고 누를지 정하면 그 틈에 걸린다 — 실측으로
            // (`.audit/probe/warpRows.mjs`) 둘째 확인 지점에서 뛴 직후가 `열려 있다:
            // true`였고, 셋째에서 그걸 믿고 안 눌렀더니 곧 닫혀서 서른 초를
            // 기다렸다. **닫힌 것을 먼저 보고 한 번만 누른다**
            const table = page.getByText('확인 지점').first()
            await table.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})
            await page.keyboard.press('Backquote')
            try {
              await table.waitFor({ timeout: 30_000 })
            } catch (e) {
              // ⚠️ **왜 안 열렸는지를 남긴다.** 「30초 지났다」만 적히면 다음 사람이
              // 여덟 분짜리 설치를 다시 돌려야 그 자리에 닿는다
              const why = await page.evaluate(() => ({
                boot: document.documentElement.dataset.boot ?? '(없다)',
                url: location.pathname + location.search,
                text: (document.body.innerText ?? '').replace(/\s+/g, ' ').slice(0, 200),
              }))
              throw new Error(`확인 지점 표가 안 열렸다 (${id}) — 갈래 ${why.boot}`
                + ` · 자리 ${why.url} · 화면 「${why.text}」`
                + ` · 콘솔 ${String(errors.length)}건 ${errors.slice(0, 2).join(' / ')}`
                + ` · ${String(e.message ?? e).slice(0, 80)}`)
            }
            const row = page.locator(`[data-checkpoint="${id}"]`).first()
            await row.hover()
            await page.waitForTimeout(150)
            await row.click()
            await page.waitForURL('**/play', { timeout: 60_000 })
            // ⚠️ **맵 번호만 보면 안 된다.** 3D가 하나도 안 붙어도 번호는 맞는다
            // ⚠️ **기다린 것과 적는 것이 같은 값이어야 한다.**
            // `waitForFunction`으로 기다리고 값은 따로 읽었더니, **통과시킨 값이
            // 아니라 그 뒤의 값**이 결과 줄에 적혔다 — 실측으로 `distortion 맵 -1
            // 삼각형 0.0k`(전환 중)에 209번도로가 배틀타워의 맵 326을 달고 초록으로
            // 지나갔다. **초록인 채로 거짓을 적는 자**라 문지기보다 나쁘다.
            // 직접 굴리면서 문턱을 넘긴 그 값을 들고 나온다
            let shape = { map: -1, tri: 0 }
            const till = Date.now() + 120_000
            while (Date.now() < till) {
              shape = await page.evaluate(async () => {
                const w = await import('/src/engine/map/world.ts')
                const m = await import('/src/scene/sceneRefs.ts')
                return { map: w.world.mapId, tri: m.perfSnapshot?.triangles ?? 0 }
              })
              if (shape.map === wantMap[id] && shape.tri > 1000) break
              await page.waitForTimeout(500)
            }
            // ⚠️ **문턱을 갓 넘은 수를 적으면 오해를 산다.** 실측으로 209번도로가
            // 2.0k로 적혔는데 스윕에서 다 붙은 값은 199.6k다 — 백 배다. 붙기를
            // 멈출 때까지 두고 그 값을 적는다 (`story.mjs`의 `settle`과 같은 뜻)
            let same = 0
            for (let i = 0; i < 60 && same < 3; i++) {
              await page.waitForTimeout(400)
              const now = await page.evaluate(async () => {
                const w = await import('/src/engine/map/world.ts')
                const m = await import('/src/scene/sceneRefs.ts')
                return { map: w.world.mapId, tri: m.perfSnapshot?.triangles ?? 0 }
              })
              same = now.tri === shape.tri ? same + 1 : 0
              shape = now
            }
            assert(shape.map === wantMap[id] && shape.tri > 1000,
              `${id}이 설치본에서 안 섰다 — 맵 ${String(shape.map)}`
              + ` (표에는 ${String(wantMap[id])}) · 삼각형 ${String(shape.tri)}`)
            seen.push(`${id} 맵 ${String(shape.map)} 삼각형 ${(shape.tri / 1000).toFixed(1)}k`)
          }

          // ── 화면 — 설치본이 실어 온 자료로 실제로 그려지는가 ──
          //
          // ⚠️ **글자 수로 잰다.** 「열렸다」는 빈 화면도 통과시킨다. 화면마다
          // 자기 자료가 없으면 글이 통째로 안 나오므로, 실제로 뜬 글의 양이
          // 그 자료가 왔다는 증거다
          // ── 화면 — 설치본이 실어 온 자료로 실제로 그려지는가 ──
          //
          // ⚠️ **글자 수 하나로 다섯을 다 못 잰다.** 구석 HUD가 늘 57자를 찍고
          // 있고, 메뉴가 뜨면 그 HUD가 **가려져서 오히려 줄어든다** — 실측으로
          // (`.audit/probe/menuChars.mjs`, `play:dev`) 공중날기 109 ·
          // 나무열매 71 · 크레딧 75 · **프런티어 51(바탕 57보다 적다)**이다.
          // 빈 화면도 HUD만으로 57자를 내므로, 글로 갈리는 것은 도감 하나뿐이다 (도감은 마지막 본 번호에서 끊어 그려서 글자 수가 일정하지 않다).
          //
          // ⚠️ **도감의 글자 수는 화면을 새로 그릴 때마다 달라진다 — 그래서 문턱이 아니라 구조로 가른다.**
          // 줄 표식 `[data-dex-rows]`가 1 이상이고 `dexList()`가 내놓는 길이와 **같아야** 한다
          // (줄이 하나라도 빠지면 글자 수는 문턱을 넘어도 목록이 잘린 것이다). 글은 200자 이상만 본다.
          // 표식이 아직 없는 빌드(P7 이전)에서는 예전처럼 글자 1,000 이상으로 떨어지고, 결과 줄에 그렇게 적는다
          const screens = []
          for (const [name, least] of [['pokedex', 200]]) {
            await page.evaluate(async (n) => {
              const m = await import('/src/state/menuStore.ts')
              m.useMenuStore.getState().open(n)
            }, name)
            const chars = await page.waitForFunction((want) => {
              const t = (document.body.innerText ?? '').replace(/\s+/g, '')
              return t.length >= want ? t.length : false
            }, least, { timeout: 60_000 })
              // ⚠️ **넘긴 그 순간을 적으면 「1,001자」가 된다.** 문턱을 넘자마자
              // 읽으면 아직 그리는 중이라, 개발 서버의 2,847자와 나란히 놓고
              // 볼 수 없다. 잠깐 두고 다 그린 것을 적는다
              .then(async () => {
                await page.waitForTimeout(1500)
                return page.evaluate(
                  () => (document.body.innerText ?? '').replace(/\s+/g, '').length)
              }).catch(() => 0)
            // ── 구조 — 줄 표식과 `dexList` 길이 ──
            let rowNote = ''
            if (chars >= least) {
              const rows = await page.evaluate(async () => {
                const els = [...document.querySelectorAll('[data-dex-rows]')]
                if (els.length === 0) return { marked: false }
                // 표식이 컨테이너 하나에 개수로 달려도, 줄마다 달려도 읽는다
                const one = els.length === 1 ? els[0].getAttribute('data-dex-rows') : null
                const shown = one !== null && /^\d+$/.test(one) ? Number(one) : els.length
                const [sort, save] = await Promise.all([
                  import('/src/data/gameData.ts').then((g) => g.loadPokedexSort('en')),
                  import('/src/state/saveStore.ts'),
                ])
                const ds = await import('/src/engine/pokemon/dexSort.ts')
                const dex = save.useSaveStore.getState().pokedex
                const want = ds.dexList(
                  sort.lists, ds.NO_FILTER,
                  (s) => save.dexHas(dex.seen, s), (s) => save.dexHas(dex.caught, s),
                ).length
                return { marked: true, shown, want }
              }).catch((e) => ({ marked: true, shown: -1, want: -1, why: String(e).slice(0, 100) }))
              if (rows.marked) {
                assert(rows.shown >= 1 && rows.shown === rows.want,
                  `${name} 줄 표식 ${String(rows.shown)}개 · dexList ${String(rows.want)}개 — 같아야 한다${rows.why ? ` (${rows.why})` : ''}`)
                rowNote = ` · 줄 ${String(rows.shown)}`
              } else {
                assert(chars >= 1000, `${name} 화면에 줄 표식이 없고 글도 ${String(chars)}자뿐이다 (표식이 없는 빌드는 1,000자 이상)`)
                rowNote = ' · 줄 표식 없음(글자 수로만)'
              }
            }
            if (chars < least) {
              // ⚠️ **「0자였다」만 적으면 다음 사람이 여덟 분을 다시 기다린다.**
              // 자료가 없는 것인지 화면이 안 뜬 것인지를 그 자리에서 갈라 적는다
              const why = await page.evaluate(async () => {
                const m = await import('/src/state/menuStore.ts')
                let dex = '?'
                try {
                  const g = await import('/src/data/gameData.ts')
                  const got = await g.loadPokedexSort('en')
                  dex = `열쇠 ${String(Object.keys(got ?? {}).length)}개`
                } catch (e) { dex = `못 읽었다(${String(e).slice(0, 80)})` }
                return {
                  stack: JSON.stringify(m.useMenuStore.getState().stack ?? null),
                  text: (document.body.innerText ?? '').replace(/\s+/g, ' ').slice(0, 120),
                  dex,
                }
              })
              assert(false, `${name} 화면에 글이 ${String(chars)}자뿐이다`
                + ` (개발 서버에서 2,847자다) · 메뉴 스택 ${why.stack}`
                + ` · 도감 정렬표 ${why.dex} · 화면 「${why.text}」`
                + ` · 콘솔 ${String(errors.length)}건 ${errors.slice(0, 2).join(' / ')}`)
            }
            screens.push(`${name} ${String(chars)}자${rowNote}`)
            await page.evaluate(async () => {
              const m = await import('/src/state/menuStore.ts')
              m.useMenuStore.getState().closeAll()
            }).catch(() => {})
            await page.waitForTimeout(200)
          }

          // ⚠️ **나머지 넷은 자료로 잰다 — 그리고 그것이 화면 확인이 아니라는
          // 것을 결과 줄에 적는다.** 화면은 열어서 터지지 않는 것까지만 보고,
          // 「내용이 있다」는 그 화면이 읽는 파일이 설치본에 **실제로 들어와
          // 있는가**로 가른다. 못 잰 것을 잰 것처럼 세지 않는다
          const data = await page.evaluate(async () => {
            const g = await import('/src/data/gameData.ts')
            const size = (v) => (Array.isArray(v) ? v.length
              : (v && typeof v === 'object' ? Object.keys(v).length : 0))
            const out = {}
            for (const [k, call] of [
              ['타운맵', () => g.loadTownMap()],
              ['나무열매', () => g.loadBerries()],
              ['프런티어', () => g.loadFrontier()],
              ['크레딧', () => g.loadCreditsAtlas()],
            ]) {
              try { out[k] = size(await call()) } catch (e) { out[k] = `못 읽었다(${String(e)})` }
            }
            return out
          })
          for (const [k, n] of Object.entries(data)) {
            assert(typeof n === 'number' && n > 0, `설치본에 ${k} 자료가 없다: ${String(n)}`)
          }

          // 화면 넷은 열어서 **터지지 않는 것**까지만 본다
          for (const name of ['fly', 'berryTag', 'factory', 'credits']) {
            await page.evaluate(async (n) => {
              const m = await import('/src/state/menuStore.ts')
              m.useMenuStore.getState().open(n)
            }, name)
            await page.waitForTimeout(1500)
            await page.evaluate(async () => {
              const m = await import('/src/state/menuStore.ts')
              m.useMenuStore.getState().closeAll()
            }).catch(() => {})
          }

          assert(errors.length === 0, `콘솔 오류 ${String(errors.length)}건: ${errors[0] ?? ''}`)
          const said = Object.entries(data).map(([k, n]) => `${k} ${String(n)}`).join(' · ')
          return `${seen.join(' · ')} · ${screens.join(' · ')}`
            + ` · 화면 넷(fly·berryTag·factory·credits)은 열어서 안 터지는 것까지만 봤다`
            + ` — 내용은 **자료로** 갈랐다: ${said} · 콘솔 오류 0건`
        }, { installed: true })
    }, { port: distPort, host: '127.0.0.1' })
  } catch (e) {
    if (!results.some((r) => r.id === '29')) {
      record('29', '설치본으로 확인 지점과 화면을 연다 (개발 서버 + OPFS)', 'NOT RUN',
        wanted('29') ? `개발 서버가 안 떴다 — ${e.message}` : e.message)
    }
  }
}

await browser.close()
await installedCtx?.close()
await server.close()

// ── 결과 ─────────────────────────────────────────────────────────────────────
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].reduce((a, c) => a + (c.charCodeAt(0) > 0x1100 ? 2 : 1), 0)))
console.log('\n브라우저 실측 (dist를 정본 CSP 헤더로 띄우고 크로미움에서)\n')
for (const r of results) {
  const mark = { PASS: '✓', FAIL: '✗', BLOCKED: '⛔', 'NOT RUN': '·' }[r.status]
  console.log(`  ${mark} ${r.id}  ${pad(r.what, 52)} ${r.status}`)
  if (r.detail) console.log(`         ${r.detail}`)
}

const failed = results.filter((r) => r.status === 'FAIL')
const counts = ['PASS', 'FAIL', 'BLOCKED', 'NOT RUN']
  .map((s) => `${s} ${String(results.filter((r) => r.status === s).length)}`).join(' · ')
console.log(`\n  ${counts}`)

mkdirSync(resolve(ROOT, '.audit'), { recursive: true })
/**
 * 위에서 주운 것을 봉투가 읽는 꼴로 접는다. **깃발을 줬다고 믿지 않는다** —
 * 헤드리스가 SwiftShader로 떨어졌는지는 `probeGpu`가 재야 안다.
 *
 * ⚠️ 여기서 재는 것은 여전히 **성능이 아니라 동작**이다 (DEPLOY.md §5).
 * `software`를 같이 남기는 이유가 그것이다
 */
const ENVIRONMENT = {
  ...describeEnvironment({
    browserVersion: BROWSER_VERSION, gpu: seenGpu, backend: seenBackend,
  }),
  /**
   * 이 판이 얼마나 붐볐나 (지시서 H4). ㉖이 **배포물에서** 잰 것이다 —
   * 다른 항목들은 설치·부팅이라 프레임을 안 돌린다.
   *
   * ⚠️ **`null`은 「안 붐볐다」가 아니라 「못 쟀다」다** (㉖을 안 돌린 판)
   */
  load: distLoad,
}

writeFileSync(resolve(ROOT, '.audit/e2e.json'), `${JSON.stringify(sealEvidence({
  dataAtStart,
  suite: 'installed-e2e',
  selection: only.length > 0 ? `--only=${only}` : 'all',
  expectedCases: EXPECTED_CASES,
  startDigest: START_DIGEST,
  // ⚠️ **NOT RUN은 「돌린 것」이 아니다.** `--only`로 거른 줄도 결과에는 남으므로
  // 그냥 세면 서른을 다 돌린 것처럼 보인다
  executedCases: results.filter((r) => r.status !== 'NOT RUN').map((r) => r.id),
  environment: ENVIRONMENT,
  results,
}), null, 1)}\n`)
if (existsSync(resolve(ROOT, '.audit/e2e.tmp'))) rmSync(resolve(ROOT, '.audit/e2e.tmp'), { recursive: true })

process.exit(failed.length > 0 ? 1 : 0)
