// 화면을 열고 확인 지점으로 뛰어들어 **그림을 찍는다.**
//
//     pnpm shot forest                 확인 지점 하나
//     pnpm shot forest --keys=z,z,z    뛰어든 뒤 키를 더 누른다
//     pnpm shot room --visual=candidate   초안 표현 레시피를 켜고 찍는다 (검수 전후 비교)
//     pnpm shot vsseeker --keys=z --keysAfter=120   마지막 키 뒤를 짧게 (짧은 연출)
//     pnpm shot forest --hit=200,300   그림의 그 픽셀에 무엇이 있는지 되묻는다
//     pnpm shot center --blame=480,320 그 픽셀을 **실제로 칠한** 메시를 숨겨 가며 찾는다
//     pnpm shot center --first --look=180,0  1인칭으로 돌려 그 방향을 본다
//     pnpm shot coronet --warp=220 --at=31,53   확인 지점이 없는 맵의 그 칸으로
//     pnpm shot forest --crop=180,260,140,90,5   그 구석만 잘라 다섯 배로 키운다
//     pnpm shot twinleaf --eye=117,6,875 --gaze=117,2,884   건물 뒤로 돌아가 본다
//     pnpm shot spear --eye=0,26,26 --gaze=0,0,-6 --rel   주인공 자리 기준 상대 좌표로 (릴 촬영과 같은 구도)
//     pnpm shot wild --tree            배틀 무대 위에 실제로 무엇이 섰는지 늘어놓는다
//     pnpm shot champion --keys=z,z,z --boxes   배틀 몸 상자가 화면 어디에 서는지 · 둘의 겹침 %를 잰다
//     pnpm shot giratina --eval=probe.js   화면 안에서 그 파일의 `async () => 값`을 돌려 찍는다
//     pnpm shot hearthome --bike       자전거에 태워 놓고 찍는다
//     pnpm shot lake --warp=312 --surf 가장 가까운 물 칸에 파도타기로 세워 놓고 찍는다
//     pnpm shot center --give=479:30:2 --menu=party   파티에 넣고 화면을 연다
//     pnpm shot center --give=... --hof=3 --menu=pcHallOfFame   전당 기록을 열어 본다
//     pnpm shot center --currency=250            소지금·코인 창을 띄워 본다
//     pnpm shot center --item=468:1 --menu=bag   가방에 넣고 목록을 열어 본다
//     pnpm shot center --frontier=1              BP 교환 코너를 열어 본다
//     pnpm shot center --factory=21              배틀팩토리 도전을 열어 본다
//     pnpm shot center --wild=479:30:2                그 폼과 야생전을 연다
//     pnpm shot center --trainer=326                  그 트레이너와의 배틀을 연다
//     pnpm shot forest --cutin=1:24                   조우 컷인을 그 프레임에 세워 찍는다
//     pnpm shot forest --cutins=6:40,9:42             여럿을 한 판에 (shots/cutin-6-40.png …)
//     pnpm shot center --dex=479 --wild=479:30:2      상대해 본 것으로 적고 연다
//     pnpm shot --list                 확인 지점 목록
//
// ⚠️ **이 프로젝트에는 여태 브라우저 자동화가 없었다.** 그래서 "수치는 맞는데
// 화면은 틀린" 것이 여러 번 지나갔다 — 소품 뒷면, 숲 바닥 감는 방향, 고르는
// 장면의 16배. 마지막 것은 시험 1,056개가 전부 초록인 채로 화면이 비어 있었다.
// 그 구멍을 메우는 도구다.
//
// ⚠️ **찍힌 것이 진짜 그린 그림인지 반드시 잰다.** 헤드리스에서 제일 흔한 실패가
// **까만 그림이 성공으로 찍히는 것**이다. 그래서 픽셀 통계를 같이 내고, 거의
// 한 색이면 종료 코드를 1로 준다 — 그림만 보고 "됐다"고 하지 않기 위해서다.
//
// ⚠️ **청크가 6초 안에 다 안 붙는 일이 있어서 삼각형 수가 뚝 떨어진다.**
// 한 번 찍고 판단하지 말고 수치가 이상하면 다시 돌린다.
//
// ⚠️ **기본은 소프트웨어 래스터라이저다** (SwiftShader). 픽셀이 기계마다 같아야
// 하는 검사가 여기 걸려 있어서 그렇게 둔다 — **화면 배치·모델·텍스처는 그대로지만
// 속도는 실제와 전혀 다르다.** 성능은 이 기본값으로 재면 안 된다.
//
// 사용자가 타는 길을 보려면 `--gpu=webgpu`다. **헤드리스에도 WebGPU가 뜬다** —
// http 출처(보안 컨텍스트)와 `--disable-dawn-features=use_dxc`가 있으면 장치가
// 선다(깃발은 `tools/gpuFlags.mjs` 한 자리에 모여 있고, 넷을 재 본 표도 거기
// 있다). 폴백에서는 안 보이던 것이 그 길에서 드러난다 — 빈 드로우콜과
// 인스턴스 0이 그렇게 잡혔다.
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { decodePng, looksFlat, statsOf } from './png.mjs'
import { freePort, startVite } from '../devServer.mjs'
import { gpuArgs, gpuInitScript } from '../gpuFlags.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = resolve(ROOT, 'shots')

/** 찍을 때 크기 */
const VIEWPORT = { width: 960, height: 640 }
/**
 * **몰고 다닐 때** 크기.
 *
 * ⚠️ 소프트웨어 래스터라이저라 픽셀 수가 그대로 속도다. 960×640에서 4~7 FPS인데
 * **스크립트가 프레임에 묶여 있다** — 글 한 줄 찍는 데 몇 초, 컷신 하나에 몇 분이
 * 걸린다. 실제로 201번 도로 컷신을 "멈춘 것"으로 잘못 읽을 뻔했다.
 * 작게 몰고 찍기 직전에만 키운다 (픽셀 9분의 1)
 */
const DRIVE = { width: 320, height: 214 }
/** 뛰어든 뒤 청크가 붙기를 기다리는 시간 */
const SETTLE_MS = 6000

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`))
  return hit === undefined ? fallback : hit.slice(name.length + 3)
}
const targets = args.filter((a) => !a.startsWith('--'))
const listing = args.includes('--list')

/**
 * 확인 지점 목록을 **돌고 있는 페이지에서** 받는다.
 *
 * ⚠️ 노드에서 `checkpoints.ts`를 바로 부를 수 없다 — 타입 스트리핑은 확장자
 * 없는 상대 경로를 못 푼다. 그리고 여기서 목록을 따로 적으면 화면이 고르는
 * 차례와 이 도구가 세는 차례가 조용히 갈린다. vite가 그 모듈을 그대로 내주므로
 * **화면이 쓰는 바로 그것**을 받는다
 */
async function checkpointsOf(page) {
  return page.evaluate(async () => {
    const m = await import('/src/engine/dev/checkpoints.ts')
    return m.CHECKPOINTS.map((c) => ({ id: c.id, title: c.label, map: c.map }))
  })
}




const CRC = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c
  }
  return (buf) => {
    let c = -1
    for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8)
    return (c ^ -1) >>> 0
  }
})()

/** 청크 하나. 길이 · 이름 · 내용 · CRC */
function chunk(name, data) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(data.length, 0)
  head.write(name, 4, 'latin1')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(CRC(Buffer.concat([head.subarray(4), data])), 0)
  return Buffer.concat([head, data, crc])
}

/**
 * 그림의 한 조각을 **정수배로 키워** 다시 PNG로 쓴다.
 *
 * ⚠️ 960×640 한 장만 보고는 구석의 판때기 하나가 무엇인지 못 읽는다. 실제로
 * 영원의 숲의 흰 판을 세 번 다른 데로 짚었고, 그때마다 광선은 엉뚱한 것을
 * 맞혔다 — 눈으로 좌표를 어림한 것이 틀렸던 것이다. 잘라서 키우면 짚을 자리가
 * 눈에 보인다. 늘리는 것은 **최근접**이다: 흐려 놓으면 텍셀 경계가 사라진다
 */
function cropPng(src, x0, y0, w, h, zoom) {
  const out = Buffer.alloc(h * zoom * (w * zoom * 4 + 1))
  let at = 0
  for (let y = 0; y < h * zoom; y++) {
    out[at++] = 0
    const sy = Math.min(src.h - 1, y0 + Math.floor(y / zoom))
    for (let x = 0; x < w * zoom; x++) {
      const sx = Math.min(src.w - 1, x0 + Math.floor(x / zoom))
      const o = (sy * src.w + sx) * src.bpp
      out[at++] = src.pixels[o]
      out[at++] = src.pixels[o + 1]
      out[at++] = src.pixels[o + 2]
      out[at++] = src.bpp === 4 ? src.pixels[o + 3] : 255
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w * zoom, 0)
  ihdr.writeUInt32BE(h * zoom, 4)
  ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(out)), chunk('IEND', Buffer.alloc(0)),
  ])
}


async function main() {
  if (targets.length === 0 && !listing) {
    console.error('확인 지점을 하나 이상 대라. 목록: pnpm shot --list')
    process.exit(2)
  }

  let vite = null
  let url = flag('url')
  if (!url) {
    const port = await freePort()
    vite = await startVite(port)
    url = vite.url
  }

  /**
   * ⚠️ **기본이 소프트웨어 래스터라이저다.** 픽셀이 기계마다 같아야 하는 검사가
   * 여기 걸려 있다 — 진짜 GPU로 바꾸면 그리는 결과가 조금씩 갈린다. 대신 느리다
   * (4~7FPS): 스크립트가 프레임에 묶여 느린 것을 「멈췄다」로 오독하기 쉽다.
   *
   * `--gpu=webgpu`(사용자가 타는 길)나 `--gpu=gl`로 키운다. 몰고 다니며 찍을
   * 때는 그쪽이 열 배 넘게 빠르다 (`tools/gpuFlags.mjs`)
   */
  const browser = await chromium.launch({ args: gpuArgs(flag('gpu', 'software')) })
  const page = await browser.newPage({ locale: 'ko-KR', viewport: DRIVE, deviceScaleFactor: 1 })
  // mac에서는 깃발로 WebGPU가 안 꺼진다 — `gl`이면 페이지 쪽에서 지운다 (journey와 같다 · `gpuFlags`의 `gpuInitScript`)
  const gpuInit = gpuInitScript(flag('gpu', 'software'))
  if (gpuInit) await page.addInitScript(gpuInit)
  // 표현 레시피 모드 — 초안(`draft`)은 `candidate`에서만 돈다 (`visual/recipes.recipeMode`).
  // 검수 전 전후를 같은 화각으로 찍으려고 둔다 (`firstPersonAudit --mode`와 같은 자리)
  const visual = flag('visual', null)
  if (visual === 'candidate' || visual === 'legacy') {
    await page.addInitScript((m) => { sessionStorage.setItem('pt.visualMode', m) }, visual)
  }
  /**
   * ⚠️ **playwright 기본 30초로는 첫 `goto`가 떨어진다.**
   *
   * `startVite`가 「준비됐다」를 찍는 것은 `/` 하나가 답한 시점이고, vite는 그
   * **뒤로도** 모듈 그래프를 계속 미리 변환한다. 그동안 두 번째 `goto`는
   * 붙잡혀 있다 — 실측(2026-09-05)으로 서버가 58초에 뜬 판에서 `goto`가 30초를
   * 넘겨 두 번 연속 떨어졌고, 세 번째에 219초를 기다려서야 찍혔다. 게임 결함이
   * 아니라 **하네스가 제 서버를 못 기다린 것**이라, 여기서 예산을 늘린다.
   * 진짜 고장은 아래 각 `waitFor`의 제 시간이 잡는다
   */
  page.setDefaultNavigationTimeout(240_000)
  const noise = []
  // 경고도 줍는다 — three는 스켈레톤이 깨져도 `console.warn`으로만 말한다
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') noise.push(`${m.type()}: ${m.text()}`)
  })
  page.on('pageerror', (e) => { noise.push(`pageerror: ${e.message}`) })

  await page.goto(url, { waitUntil: 'load' })
  // ⚠️ 타이틀에는 canvas가 없다 — three를 초기 청크에서 빼려고 무대를 늦게
  // 붙인다(PLAN §10.4). 그래서 글이 뜨는 것으로 기다린다
  await page.waitForFunction(() => document.body.innerText.trim().length > 0, null, { timeout: 60_000 })
  const checkpoints = await checkpointsOf(page)
  if (listing) {
    for (const [i, cp] of checkpoints.entries()) {
      console.log(`${String(i).padStart(3)} ${cp.id.padEnd(12)} ${cp.title}`)
    }
    await browser.close()
    vite?.child.kill()
    return
  }
  const unknown = targets.filter((t) => !checkpoints.some((c) => c.id === t))
  if (unknown.length > 0) {
    console.error(`모르는 확인 지점: ${unknown.join(' ')}`)
    await browser.close()
    vite?.child.kill()
    process.exit(2)
  }

  mkdirSync(OUT, { recursive: true })
  let bad = 0
  for (const id of targets) {
    const cp = checkpoints.find((c) => c.id === id)
    await page.setViewportSize(DRIVE)
    await page.goto(url, { waitUntil: 'load' })
    // 타이틀이 뜰 때까지. 여기서 백틱을 눌러야 새 판을 열고 간다
    await page.waitForFunction(() => document.body.innerText.trim().length > 0, null, { timeout: 60_000 })
    await page.keyboard.press('Backquote')
    await page.getByText('확인 지점').first().waitFor({ timeout: 30_000 })
    // ⚠️ **↓를 세어서 고르지 않는다.** 목록이 뜬 직후에는 키가 몇 개 흘러서
    // 엉뚱한 줄에서 뛰어드는데, 그래도 화면은 멀쩡히 나오므로 다른 맵을 찍어
    // 놓고 맞다고 하기 십상이다. 실제로 그렇게 두 번 헛돌았다 — 줄을 직접
    // 누르고, 뛰어든 뒤에 **맵 번호를 확인한다**
    // ⚠️ **이름으로 찾지 않는다.** 배틀 지점의 줄에는 「전투」 표가 뒤에 붙어서
    // 이름이 정확히 안 맞고, 그러면 배틀 지점을 **하나도** 못 찍는다.
    // 화면이 줄마다 붙여 둔 `data-checkpoint`가 곧 id다
    const row = page.locator(`[data-checkpoint="${id}"]`).first()
    await row.hover()
    await page.waitForTimeout(200)
    await row.click()
    await page.waitForURL('**/play', { timeout: 60_000 })
    await page.waitForFunction(async (want) => {
      const m = await import('/src/engine/map/world.ts')
      return m.world.mapId === want
    }, cp.map, { timeout: 60_000 })
    // 여기서부터는 무대가 있어야 한다
    await page.waitForSelector('canvas', { timeout: 120_000 })
    // ⚠️ **시각을 못 박을 수 있어야 한다.** 하늘도 조명도 실제 시계를 따라가서
    // (`worldState.time.gameHour`), 저녁에 찍은 그림과 낮에 찍은 그림은 지형이
    // 같아도 딴판이다 — 그러면 "어제 것보다 어두워졌다"가 고장인지 시각인지
    // 갈리지 않는다. 안 주면 지금 시각 그대로다
    const hour = flag('hour')
    if (hour !== undefined) {
      await page.evaluate(async (h) => {
        const w = await import('/src/state/worldState.ts')
        w.worldState.time.gameHour = h
      }, Number(hour))
    }
    await page.waitForTimeout(Number(flag('after', SETTLE_MS)))
    /**
     * **확인 지점이 없는 맵**으로 건너간다 — `--warp=220`.
     *
     * 확인 지점의 진행 상태 그대로 그 맵의 워프 0번에 선다. 혼잡한 탑·천관산
     * 층처럼 확인 지점이 안 잡힌 자리를 되묻는 데 쓴다 (`firstPersonAudit`의
     * `cp>map` 표기와 같은 길이고, 여기서도 `--hit`·`--blame`을 쓰려고 옮겼다)
     */
    const warp = flag('warp')
    if (warp) {
      const want = Number(warp)
      await page.evaluate(async ([cp, m]) => {
        const { CHECKPOINTS } = await import('/src/engine/dev/checkpoints.ts')
        const { warpTo } = await import('/src/app/devWarp.ts')
        const base = CHECKPOINTS.find((c) => c.id === cp)
        await warpTo({ ...base, id: `${cp}>${String(m)}`, map: m, spot: { kind: 'warp', index: 0 } })
      }, [id, want])
      await page.waitForFunction(async (w) => {
        const m = await import('/src/engine/map/world.ts')
        return m.world.mapId === w
      }, want, { timeout: 120_000 })
      await page.waitForTimeout(Number(flag('warpAfter', 8000)))
    }
    // 확인 지점이 세우는 자리 말고 **그 맵의 다른 칸**을 보고 싶을 때.
    // 컷신에만 나오는 사람들이 대개 확인 지점에서 멀리 서 있다
    const at2 = flag('at')
    if (at2) {
      const [x, z] = at2.split(',').map(Number)
      await page.evaluate(async ([tx, tz]) => {
        const w = await import('/src/state/worldState.ts')
        w.worldState.player.position.x = tx + 0.5
        w.worldState.player.position.z = tz + 0.5
        w.worldState.player.prevPosition.copy(w.worldState.player.position)
      }, [x, z])
      await page.waitForTimeout(Number(flag('atAfter', 6000)))
    }
    /**
     * **1인칭으로 돌려 그 방향을 본다** — `--first --look=180,0`.
     *
     * ⚠️ **`--eye`와 다르다.** 저쪽은 카메라 시스템을 루프에서 빼고 값을 밀어
     * 넣는 것이라 **주인공이 안 숨는다** — 실측으로 센터 문간을 그렇게 겨눴더니
     * 광선이 0.03m 앞의 제 낚싯대를 맞혔다. 문이 무엇인지 되묻는 자리에서는
     * 사람이 실제로 서는 그 시점이어야 한다. 도는 것은 제품의 개발 콘솔 손잡이
     * 하나(`app/devConsole`의 `pt.look`)로, 카메라 시스템은 그대로 돈다
     */
    if (args.includes('--first')) {
      await page.keyboard.press('KeyV')
      for (let i = 0; i < 40; i++) {
        const mode = await page.evaluate(async () => {
          const w = await import('/src/state/worldState.ts')
          return w.worldState.camera.mode
        })
        if (mode === 'first') break
        await page.waitForTimeout(250)
      }
    }
    const look = flag('look')
    if (look) {
      const [yaw, pitch] = look.split(',').map(Number)
      await page.evaluate(([y, p]) => globalThis.pt.look(y, p), [yaw, pitch ?? 0])
      await page.waitForTimeout(Number(flag('lookAfter', 1200)))
    }
    // **아무 데서나 아무 데나 보게 한다** — `--eye=x,y,z --gaze=x,y,z`.
    //
    // ⚠️ 3인칭 카메라는 원작처럼 **남쪽에 고정**이라, 무엇을 찍어도 건물의
    // 남쪽 면과 지붕만 나온다. 옆·뒷면이 어떻게 생겼는지를 화면으로 확인할
    // 길이 아예 없었다 — 1인칭으로 돌려 봐도 눈이 사람 키에 묶여 있어 나무
    // 속이나 벽 안에서 찍히기 일쑤였다.
    //
    // 그래서 **카메라 시스템을 루프에서 뺀다.** 값만 밀어 넣으면 다음 프레임에
    // 추적 카메라가 도로 끌고 간다 — 크리티컬 댐프드라 조용히, 몇 프레임에 걸쳐
    const eye = flag('eye')
    if (eye) {
      await page.evaluate(async ([e, g, rel]) => {
        const loop = (await import('/src/engine/loop/GameLoop.ts')).gameLoop
        const cams = (await import('/src/engine/actor/camera.ts')).cameraSystem
        // `private`은 타입 검사에만 있다. 실행 중에는 그냥 배열이다
        const box = loop
        box.systems = box.systems.filter((s) => s !== cams)
        const w = await import('/src/state/worldState.ts')
        // `--rel`이면 눈 · 시선이 주인공 자리에서의 차이다 (릴 촬영 `rel`과 같다)
        const p = rel ? w.worldState.player.position : { x: 0, y: 0, z: 0 }
        w.worldState.camera.position.set(e[0] + p.x, e[1] + p.y, e[2] + p.z)
        w.worldState.camera.target.set(g[0] + p.x, g[1] + p.y, g[2] + p.z)
      }, [eye.split(',').map(Number), (flag('gaze') ?? '0,0,0').split(',').map(Number), args.includes('--rel')])
      await page.waitForTimeout(Number(flag('lookAfter', 1500)))
    }
    // 자전거에 태운다. 가방에서 꺼내 쓰는 길은 맵마다 탈 수 있느냐가 갈려서
    // 확인 지점을 고를 때마다 걸린다 — 여기서는 상태만 세운다
    if (args.includes('--bike')) {
      await page.evaluate(async () => {
        const w = await import('/src/state/worldState.ts')
        w.worldState.player.cycling = true
      })
      await page.waitForTimeout(600)
    }
    // 가장 가까운 물 칸에서 파도타기 — 몸이 수면 위에 어떻게 서는지 찍는다
    if (args.includes('--surf')) {
      await page.evaluate(async () => {
        const W = await import('/src/engine/map/world.ts')
        const S = await import('/src/state/worldState.ts')
        const Z = await import('/src/engine/map/zone.ts')
        const g = W.world.grid
        const p = S.worldState.player
        let best = null
        for (let dz = -60; dz <= 60; dz++) {
          for (let dx = -60; dx <= 60; dx++) {
            const x = Math.floor(p.position.x) + dx
            const z = Math.floor(p.position.z) + dz
            if (g.isBlocked(x, z) || !Z.isWater(g.behavior(x, z))) continue
            const d = dx * dx + dz * dz
            if (!best || d < best.d) best = { x, z, d }
          }
        }
        if (!best) return
        p.position.x = best.x + 0.5
        p.position.z = best.z + 0.5
        p.prevPosition.copy(p.position)
        p.surfing = true
        // ⚠️ **뛰어 내려야 수면에 앉는다.** 제품의 파도타기는 물 칸으로 뛰고(`field.hopTo`) 그 뜀이 칸마다 높이를 묻는다. 자리만 옮기면
        // 옮기기 전 높이(뭍)에 남아, 몸이 탈것 위로 1칸 넘게 떠서 찍혔다. 제자리 뜀 한 번을 건다
        p.hop = { active: true, t: 0, time: 0.4, rise: 0, fromX: p.position.x, fromZ: p.position.z, fromY: p.position.y, toX: p.position.x, toZ: p.position.z }
      })
      await page.waitForTimeout(6000)
    }
    // 파티에 몇 마리를 넣는다 — `--give=479:30:2,413:30:2`(종족:레벨:폼).
    //
    // ⚠️ **폼을 눈으로 보려면 이 길밖에 없다** (PARITY §3.4). 로토무 가전도
    // 도롱마담 옷감도 이야기 한복판에 있어서, 뛰어들기만 해서는 아이콘 하나
    // 못 본다
    const give = flag('give')
    if (give) {
      await page.evaluate(async (list) => {
        for (const [species, level, form] of list) {
          await globalThis.pt.give(species, level, form)
        }
      }, give.split(',').map((one) => one.split(':').map(Number)))
      await page.waitForTimeout(Number(flag('giveAfter', 1500)))
    }
    // 도감에 「상대해 봤다」로 적어 둔다 — `--dex=19,25`.
    //
    // 기술 칸의 상성 표시는 상대해 본 종에게만 뜬다 (PARITY §2.20). 이걸 안 적고
    // 야생전을 열면 그 줄이 비어 있는 것이 **맞는 화면**이라, 안 뜨는 것을 보고
    // 고장으로 읽게 된다
    const dex = flag('dex')
    if (dex) {
      await page.evaluate((list) => { globalThis.pt.dex(...list) }, dex.split(',').map(Number))
    }
    // 야생전을 연다 — `--wild=479:30:2`(종족:레벨:폼).
    //
    // ⚠️ **배틀 무대에 무엇이 서는지는 이 길로만 본다.** 확인 지점에서 풀숲을
    // 밟아 나오기를 기다리면 무엇이 나올지 못 고른다
    // 배회 포켓몬을 열고 곧바로 만난다 — `--roam=0:60`(자리:남은 체력).
    // 이야기로 여는 자리가 예진호수와 만월도뿐이라 그 앞까지 몰고 갈 수 없다
    const roam = flag('roam')
    if (roam) {
      const [slot, hp] = roam.split(':').map(Number)
      await page.evaluate(async ([s, h]) => {
        await globalThis.pt.roam(s, h)
      }, [slot ?? 0, hp])
      await page.waitForTimeout(Number(flag('wildAfter', 8000)))
    }
    // 전당에 든 것으로 적는다 — `--hof` 또는 `--hof=3`(그만큼 이긴 것으로).
    // 이야기로는 사천왕 넷과 챔피언을 이겨야 PC의 그 화면이 열린다
    const hof = args.find((a) => a === '--hof' || a.startsWith('--hof='))
    if (hof) {
      const times = hof.includes('=') ? Number(hof.split('=')[1]) : 1
      await page.evaluate((n) => { globalThis.pt.hof(n) }, times)
    }
    // 소지금·코인 창을 띄운다 — `--currency` 또는 `--currency=250`(코인 수).
    // 이야기로는 상점·게임코너 앞에서만 뜨는 창이다
    const currency = args.find((a) => a === '--currency' || a.startsWith('--currency='))
    if (currency) {
      const coins = currency.includes('=') ? Number(currency.split('=')[1]) : 1234
      await page.evaluate((c) => { globalThis.pt.currency(c) }, coins)
    }
    // 가방에 도구를 넣는다 — `--item=468:1,233:2`. 개수를 빼면 하나다.
    // 이야기로 얻으려면 한참 걸어야 하는 물건을 목록에서 바로 보려고 쓴다
    const items = flag('item')
    if (items) {
      for (const one of items.split(',').filter(Boolean)) {
        const [id, count] = one.split(':').map(Number)
        await page.evaluate(async ([i, n]) => {
          await globalThis.pt.item(i, n ?? 1)
        }, [id, count])
      }
      await page.waitForTimeout(300)
    }
    // 배틀프런티어 교환 코너를 연다 — `--frontier` 또는 `--frontier=0`(오른쪽 창구).
    // 이야기로는 섬까지 가야 하고 BP를 벌 길이 아직 없다 (PARITY §12.3)
    // 배틀팩토리 도전을 연다 — `--factory` 또는 `--factory=21`(그 연승에서 시작).
    const factory = args.find((a) => a === '--factory' || a.startsWith('--factory='))
    if (factory) {
      const streak = factory.includes('=') ? Number(factory.split('=')[1]) : 0
      await page.evaluate((n) => { globalThis.pt.factory(n) }, streak)
      await page.waitForTimeout(1200)
    }
    const frontier = args.find((a) => a === '--frontier' || a.startsWith('--frontier='))
    if (frontier) {
      const martID = frontier.includes('=') ? Number(frontier.split('=')[1]) : 1
      await page.evaluate((m) => { globalThis.pt.frontier(m) }, martID)
      await page.waitForTimeout(1200)
    }
    // 모험노트를 받고 오늘 쪽을 채운다 — `--note`.
    // 이야기로는 축복시티에서 받고 하루를 돌아다녀야 한 쪽이 찬다
    if (args.includes('--note')) {
      await page.evaluate(() => { globalThis.pt.note() })
    }
    // 포켓치를 켜고 앱을 등록한다 — `--watch` 또는 `--watch=4`(그 앱으로).
    // 이야기로 앱 스물다섯을 다 받으려면 신오를 한 바퀴 돌아야 한다
    const watch = args.find((a) => a === '--watch' || a.startsWith('--watch='))
    if (watch) {
      const app = watch.includes('=') ? Number(watch.split('=')[1]) : null
      await page.evaluate((a) => {
        globalThis.pt.watch()
        if (a !== null) globalThis.pt.app(a)
      }, app)
      await page.waitForTimeout(500)
    }
    // 조우 컷인을 그 프레임에 세워 놓고 찍는다 — `--cutin=1:24`(번호:프레임).
    //
    // ⚠️ **굴러가는 것을 못 잡는다.** 컷인이 서른여덟 프레임(0.63초)에 지나가는데
    // 헤드리스는 초당 네댓 장이다. 그래서 `pt.cutIn`이 그 프레임의 값을 얹어
    // **세워 둔다** — 찍히는 것은 실제 덮개·후처리·카메라가 그린 그 프레임이다
    const cutin = flag('cutin')
    if (cutin) {
      const [effect, frame] = cutin.split(':').map(Number)
      await page.evaluate(([e, f]) => { globalThis.pt.cutIn(e, f) },
        [effect ?? 0, frame ?? 12])
      await page.waitForTimeout(600)
    }
    // 여럿을 한 판에 — `--cutins=6:40,9:42`. 서버와 맵을 한 번만 세우고 `shots/cutin-6-40.png`처럼 따로 찍는다
    const cutins = flag('cutins')
    if (cutins) {
      await page.setViewportSize(VIEWPORT)
      await page.waitForTimeout(3000)
      for (const pair of cutins.split(',')) {
        const [effect, frame] = pair.split(':').map(Number)
        await page.evaluate(([e, f]) => { globalThis.pt.cutIn(e, f) }, [effect ?? 0, frame ?? 12])
        await page.waitForTimeout(1500)
        const file = resolve(OUT, `cutin-${String(effect)}-${String(frame)}.png`)
        writeFileSync(file, await page.screenshot())
        console.log(`   컷인 ${String(effect)}:${String(frame)}  ${file}`)
      }
      await page.evaluate(() => { globalThis.pt.cutIn(0, -1) })
      await page.setViewportSize(DRIVE)
    }
    // 배틀팩토리에서 배틀로 넘어가는 연출 — `--factoryWipes=0:30,1:60`(1이면 수철:틱). `shots/factory-1-60.png`처럼 찍는다
    const factoryWipes = flag('factoryWipes')
    if (factoryWipes) {
      await page.setViewportSize(VIEWPORT)
      await page.waitForTimeout(3000)
      for (const pair of factoryWipes.split(',')) {
        const [brain, at] = pair.split(':').map(Number)
        await page.evaluate(([b, t]) => { globalThis.pt.factoryWipe(b === 1, t) }, [brain ?? 0, at ?? 30])
        await page.waitForTimeout(1500)
        const file = resolve(OUT, `factory-${String(brain)}-${String(at)}.png`)
        writeFileSync(file, await page.screenshot())
        console.log(`   팩토리 ${String(brain)}:${String(at)}  ${file}`)
      }
      await page.evaluate(() => { globalThis.pt.factoryWipe(false, -1) })
      await page.setViewportSize(DRIVE)
    }
    const wild = flag('wild')
    if (wild) {
      const [species, level, form] = wild.split(':').map(Number)
      await page.evaluate(async ([s, l, f]) => {
        await globalThis.pt.wild(s, l, f)
      }, [species, level ?? 10, form ?? 0])
      await page.waitForTimeout(Number(flag('wildAfter', 8000)))
    }
    // 트레이너전을 연다 — `--trainer=326`(트레이너 번호).
    //
    // 야생전과 글이 다르다. 롬은 분류와 이름을 두 칸으로 받아서
    // 「체육관 관장 동관은 / 켄타로스를 내보냈다!」라고 말한다 (PARITY §2.24) —
    // 그 줄은 트레이너전을 실제로 열어야 화면에 뜬다
    const trainer = flag('trainer')
    if (trainer) {
      await page.evaluate(async (id) => { await globalThis.pt.trainer(id) }, Number(trainer))
      await page.waitForTimeout(Number(flag('wildAfter', 8000)))
    }
    // 스크립트를 태우지 않고 메뉴 화면 하나를 바로 연다. 고르는 장면처럼
    // 이야기 도중에만 뜨는 화면을 보려면 이 길이 필요하다
    const menu = flag('menu')
    if (menu) {
      await page.evaluate(async (name) => {
        const m = await import('/src/state/menuStore.ts')
        m.useMenuStore.getState().open(name)
      }, menu)
      await page.waitForTimeout(Number(flag('menuAfter', 4000)))
    }
    // 찍기 **전에** 화면 안에서 파일의 `async () => 값`을 돌린다 — `--pre=파일` (`--preAfter=ms` 기다림). 비전기술 연출처럼 찍는 순간에 서 있어야 하는 것을 시작시킨다
    const preFile = flag('pre')
    if (preFile) {
      const { readFileSync } = await import('node:fs')
      await page.evaluate(`(${readFileSync(preFile, 'utf8')})()`)
      await page.waitForTimeout(Number(flag('preAfter', 600)))
    }
    // ⚠️ **마지막 키 뒤의 기다림을 따로 준다** (`--keysAfter`). 짧은 연출은
    // 기본 600ms 안에 이미 끝난다 — 머리 위 느낌표가 37프레임(0.6초)이라
    // 그대로 두면 화면에 한 번도 안 잡힌다
    const keys = (flag('keys', '') || '').split(',').filter(Boolean)
    for (const [i, k] of keys.entries()) {
      await page.keyboard.press(k.length === 1 ? `Key${k.toUpperCase()}` : k)
      await page.waitForTimeout(i === keys.length - 1 ? Number(flag('keysAfter', 600)) : 600)
    }

    // 무엇이 화면을 막고 있는지 씬에 직접 묻는다.
    //
    // 그림만 보고는 "저 판때기가 무엇이냐"를 못 가른다 — 소품인지 지형인지,
    // 흐려진 것인지 원래 저런 것인지. 카메라에서 가까운 순으로 상자와
    // 불투명도를 찍어 주면 그 자리에서 갈린다
    if (args.includes('--peek')) {
      const near = await page.evaluate(async () => {
        const THREE = await import('/node_modules/three/build/three.webgpu.js')
        const refs = await import('/src/scene/sceneRefs.ts')
        const w = await import('/src/state/worldState.ts')
        const world = (await import('/src/engine/map/world.ts')).world
        let root = refs.sceneRefs.player
        while (root?.parent) root = root.parent
        if (!root) return { err: '무대가 없다' }
        const eye = w.worldState.camera.position
        const box = new THREE.Box3()
        const rows = []
        root.traverse((o) => {
          // 인스턴스 메시(나무·풀)는 상자를 재는 값이 비싸고 궁금한 것도 아니다
          if (!o.isMesh || o.isInstancedMesh || !o.geometry) return
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
          if (!o.geometry.boundingBox) return
          box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)
          const s = box.getSize(new THREE.Vector3())
          const mid = box.getCenter(new THREE.Vector3())
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          rows.push({
            d: +box.distanceToPoint(eye).toFixed(2),
            at: [+mid.x.toFixed(1), +mid.y.toFixed(1), +mid.z.toFixed(1)],
            size: [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1)],
            op: +(mats[0]?.opacity ?? 1).toFixed(2),
            vis: o.visible,
          })
        })
        // 인스턴스로 서는 것(나무·풀·꽃)은 상자가 아니라 **몇 개나 섰는지**가
        // 궁금하다. 0이면 그 계층이 통째로 안 도는 것이다
        const swarm = []
        root.traverse((o) => {
          if (o.isInstancedMesh) swarm.push(o.count)
        })
        rows.sort((a, b) => a.d - b.d)
        const p = w.worldState.player.position
        return {
          eye: [+eye.x.toFixed(1), +eye.y.toFixed(1), +eye.z.toFixed(1)],
          // ⚠️ **어느 맵의 어느 칸인지부터 찍는다.** 찍힌 그림이 내가 생각한
          // 자리인지를 눈으로 가릴 수가 없다 — 확인 지점이 다른 데 세워 놓아도
          // 화면은 멀쩡한 마을이라, 엉뚱한 자리를 두고 "고쳤다"고 하기 십상이다
          map: world.mapId,
          tile: [Math.floor(p.x), Math.floor(p.z)],
          meshes: rows.length, near: rows.slice(0, 12),
          swarm: swarm.filter((n) => n > 0).sort((a, b) => b - a),
        }
      })
      console.log(`  ${id} 맵 ${String(near.map)} 칸 ${String(near.tile)}`
        + ` · 카메라 ${String(near.eye)} · 메시 ${String(near.meshes)}`
        + ` · 인스턴스 ${(near.swarm ?? []).join('/')}`)
      for (const r of near.near ?? []) {
        console.log(`     ${String(r.d).padStart(6)}  ${String(r.at).padEnd(22)}`
          + ` 크기 ${String(r.size).padEnd(18)} 불투명 ${r.op}${r.vis ? '' : ' (안 그림)'}`)
      }
    }

    // 찍기 직전에만 키운다. 세 프레임쯤 줘야 새 크기로 다시 그린다
    await page.setViewportSize(VIEWPORT)
    await page.waitForTimeout(Number(flag("grow", 3000)))

    // 화면이 실제로 몇 삼각형인가 (`--perf`).
    //
    // ⚠️ **fps는 여기서 재면 안 된다.** 헤드리스는 WebGPU가 없어 WebGL2 +
    // SwiftShader(소프트웨어)로 떨어지므로 프레임 시간은 이 기계의 것이 아니다.
    // 삼각형과 드로우콜은 다르다 — 무엇을 GPU에 올렸느냐는 백엔드와 무관하게
    // 우리가 정한 값이라, 나무를 굵게 만들면 여기서 곧바로 보인다.
    //
    // 창 크기를 키운 **뒤에** 잰다. 절두체가 넓어지면 걸러지는 나무가 달라진다
    if (args.includes('--perf')) {
      const perf = await page.evaluate(async () => {
        const refs = await import('/src/scene/sceneRefs.ts')
        return { ...refs.perfSnapshot }
      })
      console.log(`  ${id} 삼각형 ${(perf.triangles / 1000).toFixed(1)}k`
        + ` · 드로우콜 ${String(perf.drawCalls)} · ${perf.backend}`
        + ` (fps ${String(perf.fps)} — 소프트웨어 렌더러라 뜻 없음)`)
    }

    // 그림 위의 **한 점**에 광선을 쏘아 거기 무엇이 있는지 되묻는다.
    //
    // `--peek`은 카메라 둘레의 메시를 늘어놓을 뿐이라, 화면 한구석에 뜬 흰
    // 판때기가 그중 무엇인지는 여전히 못 가른다. 실제로 그 판때기를 영원의 숲과
    // 천관산 두 군데에서 보고도 **무엇인지 몰라 손을 못 댔다.** 좌표를 대면
    // 재질 이름(=원작 그림 이름)까지 나온다.
    //
    // ⚠️ 좌표는 찍힌 그림(960×640) 기준이다. 그래서 **키운 뒤에** 잰다 —
    // 몰고 다니는 크기(320×214)에서 쏘면 종횡비가 달라 다른 데를 맞힌다
    const png = await page.screenshot()
    const hits = flag('hit')
    if (hits) {
      // ⚠️ **광선이 맞힌 것과 화면에 뜬 것은 다를 수 있다.** 광선은 알파 테스트를
      // 안 본다 — 그림이 통째로 잘려 안 그려진 판도 그대로 맞힌다. 그래서 그
      // 픽셀이 실제로 무슨 색인지 같이 찍는다. 둘이 어긋나면 그 자체가 답이다
      const shot = decodePng(png)
      for (const spot of hits.split(';')) {
        const [px, py] = spot.split(',').map(Number)
        const found = await page.evaluate(async ([sx, sy, w, h]) => {
          const THREE = await import('/node_modules/three/build/three.webgpu.js')
          const refs = await import('/src/scene/sceneRefs.ts')
          const ws = await import('/src/state/worldState.ts')
          const stage = await import('/src/scene/battle/stageRefs.ts')
          const camsys = await import('/src/engine/actor/camera.ts')
          let root = refs.sceneRefs.player
          while (root?.parent) root = root.parent
          if (!root) return { err: '무대가 없다' }
          // ⚠️ **배틀 중에는 카메라가 다른 데 있다.** 오버월드 카메라로 쏘면
          // 배틀 화면을 찍어 놓고 신오 한복판의 지형을 되돌려 준다 — 실제로
          // 체육관 배틀 그림에 대고 쏘았더니 문과 길바닥이 나왔다
          // 차례는 `EngineDriver`가 렌더 직전에 고르는 것과 같아야 한다
          const eye = stage.cinematicStage.active ? stage.cinematicStage
            : stage.starterStage.active ? stage.starterStage
              : stage.battleStage.active ? stage.battleStage : ws.worldState.camera
          const look = eye.target
          /**
           * ⚠️ **실제로 그린 카메라가 있으면 그것으로 쏜다** (지시서 R5 1번).
           *
           * 아래 재구성은 자리·겨눈 곳·화각·머리 방향을 **다시 세우는** 것이라,
           * `EngineDriver`가 렌더 직전에 먹인 값과 한 프레임 어긋나거나 화각을
           * 잘못 집으면 엉뚱한 데를 맞힌다. `sceneRefs.stage.camera`는
           * `gl.render(scene, camera)`에 **그대로 들어간** 그 카메라다 — 행렬을
           * 그대로 쓰면 재구성이 아니다
           */
          // 아래는 그 카메라를 못 잡았을 때의 **되돌아갈 길**이다.
          // 카메라를 씬에서 찾을 수 없으므로(R3F는 기본 카메라를 씬에 안 넣는다)
          // 자리·겨눈 곳·화각·머리 방향으로 직접 세운다.
          //
          // ⚠️ **화각을 55로 박아 두면 안 된다.** `EngineDriver`가 렌더 직전에
          // `cameraSystem.fov`를 먹이고, **깨어진 세계는 8.09도**다(PARITY §6.10).
          // 55로 쏘면 화면의 가운데 8도만 빼고 전부 빗나가서, 벽돌이 그려진
          // 픽셀에 대고 「하늘이다」라고 답한다 — 실제로 그렇게 답했다.
          // ⚠️ **머리 방향도 그렇다.** 그 세계는 벽과 천장을 걷느라 `up`이 돈다
          const fov = stage.cinematicStage.active ? stage.cinematicStage.fov
            : stage.starterStage.active ? stage.starterStage.fov
              : stage.battleStage.active ? stage.battleStage.fov : camsys.cameraSystem.fov
          const cam = new THREE.PerspectiveCamera(fov, w / h, 0.1, 400)
          cam.position.copy(eye.position)
          cam.up.copy(stage.cinematicStage.active || stage.starterStage.active
            || stage.battleStage.active
            ? new THREE.Vector3(0, 1, 0) : ws.worldState.camera.up)
          cam.lookAt(look)
          cam.updateMatrixWorld()
          const drawn = refs.sceneRefs.stage.camera
          const shooter = drawn ?? cam
          if (drawn) drawn.updateMatrixWorld()
          const ray = new THREE.Raycaster()
          ray.setFromCamera(
            new THREE.Vector2((sx / w) * 2 - 1, -((sy / h) * 2 - 1)), shooter)
          const list = ray.intersectObject(root, true).slice(0, 4)
          return {
            /** 재구성 카메라를 썼는가. 참이면 그 값은 참고용이다 */
            rebuilt: drawn === null,
            eye: drawn
              ? [+drawn.position.x.toFixed(2), +drawn.position.y.toFixed(2), +drawn.position.z.toFixed(2)]
              : null,
            rows: list.map((it) => {
              const mats = Array.isArray(it.object.material)
                ? it.object.material : [it.object.material]
              const mat = mats[it.face?.materialIndex ?? 0] ?? mats[0]
              return {
                d: +it.distance.toFixed(2),
                mesh: (it.object.name || it.object.type)
                  + (it.object.isInstancedMesh ? `[${String(it.instanceId ?? -1)}/${String(it.object.count)}]` : ''),
                mat: mat?.name || '(이름 없음)',
                map: mat?.map ? '그림' : '정점색',
                // 흰 판때기가 정말 흰지 눈이 아니라 값으로 본다
                rgb: mat?.color ? `#${mat.color.getHexString()}` : '-',
                op: +(mat?.opacity ?? 1).toFixed(2),
                // 그림이 반투명인데 불투명하게 그려지고 있는가. 그림의 알파
                // 최댓값과 재질의 알파 문턱을 나란히 놓으면 그 자리에서 갈린다
                aT: mat?.alphaTest ?? 0,
                tr: mat?.transparent === true,
                maxA: (() => {
                  const d = mat?.map?.image?.data
                  if (!d) return -1
                  let m = 0
                  for (let i = 3; i < d.length; i += 4) if (d[i] > m) m = d[i]
                  return m
                })(),
                at: [+it.point.x.toFixed(1), +it.point.y.toFixed(1), +it.point.z.toFixed(1)],
                /**
                 * 맞은 **삼각형**과 그 자리의 UV.
                 *
                 * ⚠️ **가운데 값으로 때우지 않는다.** UV는 three가 세 꼭짓점을
                 * 무게중심 좌표로 섞어 낸 **그 점의** 값이다 — 「대략 어디쯤」이
                 * 아니라 그 텍셀을 짚어야 어느 그림의 어느 자리가 화면을 채우는지
                 * 말할 수 있다 (지시서 R5 1번)
                 */
                tri: it.face ? [it.face.a, it.face.b, it.face.c] : null,
                face: it.faceIndex ?? null,
                uv: it.uv ? [+it.uv.x.toFixed(4), +it.uv.y.toFixed(4)] : null,
                sub: it.face?.materialIndex ?? null,
                // 이 그림이 어느 크기로 구워졌는가 (`chunkMesh`의 `sliceTexture`)
                tex: mat?.map?.name ?? null,
                wrap: mat?.map ? `${String(mat.map.wrapS)}/${String(mat.map.wrapT)}` : null,
              }
            }),
            // 어떤 렌즈로 쏘았는지 같이 낸다 — 빗나갔을 때 여기부터 본다
            fov: +fov.toFixed(2),
          }
        }, [px, py, VIEWPORT.width, VIEWPORT.height])
        const o = (py * shot.w + px) * shot.bpp
        const pixel = `#${[0, 1, 2].map((k) => shot.pixels[o + k].toString(16).padStart(2, '0')).join('')}`
        console.log(`  ${id} (${String(px)},${String(py)}) 화면 ${pixel}`
          + ` 화각 ${String(found.fov ?? '?')}`
          + ` 카메라 ${found.rebuilt ? '재구성(참고용)' : `실제 ${String(found.eye)}`}`
          + ` ${found.err ?? ''}`)
        for (const r of found.rows ?? []) {
          console.log(`     ${String(r.d).padStart(6)}  ${r.mesh.padEnd(16)}`
            + ` ${r.mat.padEnd(18)} ${r.map} ${r.rgb} 불투명 ${String(r.op)}`
            + ` 문턱 ${String(r.aT)}${r.tr ? '·반투명' : ''} 알파최대 ${String(r.maxA)}`
            + ` @ ${String(r.at)}`)
          console.log(`            서브메시 ${String(r.sub)} 삼각형 ${String(r.face)}`
            + ` ${JSON.stringify(r.tri)} UV ${JSON.stringify(r.uv)}`
            + ` 그림 ${String(r.tex)} 감기 ${String(r.wrap)}`)
        }
        if ((found.rows ?? []).length === 0) console.log('     맞은 것이 없다 — 하늘이다')
      }
    }

    /**
     * **그 픽셀을 실제로 칠한 것을 메시 하나씩 숨겨 가며 찾는다** (지시서 R5 1번).
     *
     * ⚠️ **첫 광선과 화면색이 다를 수 있다.** 광선은 알파 테스트도 후처리도 안
     * 본다 — 통째로 잘려 안 그려진 판도 그대로 맞히고, 윤곽선·색보정이 그 위에
     * 한 겹 더 얹힌다. 그래서 「무엇이 보이는가」의 답은 광선이 아니라 **숨겨
     * 보는 것**이다. 후보를 하나씩 `visible = false`로 두고 다시 찍어, 그 픽셀의
     * 색이 얼마나 달라지는지를 잰다 — 제일 많이 달라진 것이 범인이다.
     *
     * 색을 숨기거나 카메라를 돌려 화면을 가리는 것과는 반대 방향의 도구다.
     * 무엇이 거기 있는지 **알아내려고** 숨긴다
     */
    const blame = flag('blame')
    if (blame) {
      for (const spot of blame.split(';')) {
        const [px, py] = spot.split(',').map(Number)
        const base = decodePng(await page.screenshot())
        const bo = (py * base.w + px) * base.bpp
        const was = [0, 1, 2].map((k) => base.pixels[bo + k])
        // 광선이 집어 주는 후보들. 못 맞히면 씬 전체의 큰 메시로 넓힌다
        const names = await page.evaluate(async ([sx, sy, w, h]) => {
          const THREE = await import('/node_modules/three/build/three.webgpu.js')
          const refs = await import('/src/scene/sceneRefs.ts')
          let root = refs.sceneRefs.player
          while (root?.parent) root = root.parent
          const cam = refs.sceneRefs.stage.camera
          if (!root || !cam) return []
          cam.updateMatrixWorld()
          const ray = new THREE.Raycaster()
          ray.setFromCamera(new THREE.Vector2((sx / w) * 2 - 1, -((sy / h) * 2 - 1)), cam)
          const seen = []
          for (const it of ray.intersectObject(root, true).slice(0, 6)) {
            if (!seen.some((one) => one.uuid === it.object.uuid)) {
              seen.push({ uuid: it.object.uuid, name: it.object.name || it.object.type })
            }
          }
          return seen
        }, [px, py, VIEWPORT.width, VIEWPORT.height])
        console.log(`  ${id} (${String(px)},${String(py)}) 원래 색`
          + ` #${was.map((v) => v.toString(16).padStart(2, '0')).join('')}`)
        for (const one of names) {
          await page.evaluate(async (uuid) => {
            const refs = await import('/src/scene/sceneRefs.ts')
            let root = refs.sceneRefs.player
            while (root?.parent) root = root.parent
            root?.traverse((o) => { if (o.uuid === uuid) o.visible = false })
          }, one.uuid)
          const off = decodePng(await page.screenshot())
          const oo = (py * off.w + px) * off.bpp
          const now = [0, 1, 2].map((k) => off.pixels[oo + k])
          const moved = Math.max(...was.map((v, k) => Math.abs(v - now[k])))
          console.log(`     ${one.name.padEnd(20)} 숨기면`
            + ` #${now.map((v) => v.toString(16).padStart(2, '0')).join('')}`
            + ` (차이 ${String(moved)})${moved > 8 ? '  ← 이것이 칠한다' : ''}`)
          await page.evaluate(async (uuid) => {
            const refs = await import('/src/scene/sceneRefs.ts')
            let root = refs.sceneRefs.player
            while (root?.parent) root = root.parent
            root?.traverse((o) => { if (o.uuid === uuid) o.visible = true })
          }, one.uuid)
        }
        if (names.length === 0) console.log('     후보가 없다 — 실제 카메라를 못 잡았거나 하늘이다')
      }
    }

    /**
     * **그 자리 둘레의 삼각형을 통째로 늘어놓는다** — `--near=x,y,z,r`.
     *
     * ⚠️ **광선으로는 「없는 것」을 못 짚는다.** 틈은 아무것도 안 맞는 자리라,
     * 광선은 「하늘이다」까지만 말하고 **누구의 변이 모자란지**는 말 못 한다.
     * 그래서 그 둘레의 면을 월드 좌표로 다 꺼내 어느 변이 어디서 끝나는지 본다.
     *
     * 세로로 훑으면 끊긴 높이가 바로 보인다 — 그것이 틈의 위아래 임자다
     */
    const near = flag('near')
    if (near) {
      const [nx, ny, nz, nr] = near.split(',').map(Number)
      const rows = await page.evaluate(async ([cx, cy, cz, r]) => {
        const THREE = await import('/node_modules/three/build/three.webgpu.js')
        const refs = await import('/src/scene/sceneRefs.ts')
        let root = refs.sceneRefs.player
        while (root?.parent) root = root.parent
        if (!root) return []
        const hub = new THREE.Vector3(cx, cy, cz)
        const out = []
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
        root.traverse((o) => {
          if (!o.isMesh || o.isSkinnedMesh) return
          const g = o.geometry
          const pos = g?.attributes?.position
          if (!pos) return
          const idx = g.index
          const count = idx ? idx.count : pos.count
          if (count > 400_000) return
          const groups = g.groups.length > 0 ? g.groups : [{ start: 0, count, materialIndex: 0 }]
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          for (const grp of groups) {
            const end = Math.min(grp.start + grp.count, count)
            for (let t = grp.start; t + 2 < end; t += 3) {
              const i0 = idx ? idx.getX(t) : t
              const i1 = idx ? idx.getX(t + 1) : t + 1
              const i2 = idx ? idx.getX(t + 2) : t + 2
              a.fromBufferAttribute(pos, i0); o.localToWorld(a)
              b.fromBufferAttribute(pos, i1); o.localToWorld(b)
              c.fromBufferAttribute(pos, i2); o.localToWorld(c)
              const mid = a.distanceTo(hub) < b.distanceTo(hub)
                ? (a.distanceTo(hub) < c.distanceTo(hub) ? a : c)
                : (b.distanceTo(hub) < c.distanceTo(hub) ? b : c)
              if (mid.distanceTo(hub) > r) continue
              const f = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]
              out.push({
                mesh: o.name || o.type,
                mat: mats[grp.materialIndex ?? 0]?.name ?? '?',
                sub: grp.materialIndex ?? 0,
                tri: t / 3,
                y: [+Math.min(a.y, b.y, c.y).toFixed(3), +Math.max(a.y, b.y, c.y).toFixed(3)],
                z: [+Math.min(a.z, b.z, c.z).toFixed(3), +Math.max(a.z, b.z, c.z).toFixed(3)],
                x: [+Math.min(a.x, b.x, c.x).toFixed(3), +Math.max(a.x, b.x, c.x).toFixed(3)],
                v: [f(a), f(b), f(c)],
              })
            }
          }
        })
        // ⚠️ **낮은 쪽을 자르면 안 된다.** 높은 순으로 잘랐더니 틈 **아래**의
        // 면이 통째로 빠져서, 없는 줄 알았던 것이 실은 목록 밖이었다
        return out.sort((p1, p2) => p1.y[0] - p2.y[0]).slice(0, 160)
      }, [nx, ny, nz, nr ?? 1.5])
      console.log(`  ${id} (${String(nx)}, ${String(ny)}, ${String(nz)}) 반경 ${String(nr ?? 1.5)} 안의 면 ${String(rows.length)}개`)
      for (const r of rows) {
        console.log(`     ${r.mat.padEnd(14)} 서브${String(r.sub).padStart(2)} 삼각형 ${String(r.tri).padStart(5)}`
          + ` y ${String(r.y[0]).padStart(7)}~${String(r.y[1]).padEnd(7)}`
          + ` z ${String(r.z[0]).padStart(7)}~${String(r.z[1]).padEnd(7)}`
          + ` x ${String(r.x[0]).padStart(7)}~${String(r.x[1])}`)
      }
    }

    // 배틀 무대 아래에 실제로 무엇이 서 있는지 늘어놓는다.
    //
    // ⚠️ **광선으로는 "없는 것"을 못 가린다.** 포켓몬 모델을 처음 세운 날
    // 화면에 아무것도 없었는데, 어디에 쏴도 무대만 맞으니 **안 붙은 것인지
    // 딴 데 선 것인지**를 알 수가 없었다. 이건 씬을 직접 훑는다
    // 파일의 자바스크립트를 화면 안에서 돌려 그 값을 찍는다 — `--eval=파일`. 파일은 `async () => 값` 꼴 하나다 (탐침용)
    const evalFile = flag('eval')
    if (evalFile) {
      const { readFileSync } = await import('node:fs')
      const out = await page.evaluate(`(${readFileSync(evalFile, 'utf8')})()`)
      console.log(typeof out === 'string' ? out : JSON.stringify(out, null, 1))
      // 탐침이 화면을 바꿨으면(재질을 칠하거나 숨겼으면) 그 뒤를 한 장 더 — `--eval-shot`. 위 그림은 탐침 **전**이다
      if (args.includes('--eval-shot')) {
        const after = resolve(OUT, `${id}-eval.png`)
        writeFileSync(after, await page.screenshot())
        console.log(`   탐침 뒤 그림 ${after}`)
      }
    }
    // 배틀 화면에서 **몸 상자가 화면의 어디에 서는지**를 잰다 — `--boxes`. 겹침(상자 교집합 ÷ 작은 쪽 상자)도 같이 낸다.
    // 상자는 대기 자세에서 잰 3D 상자의 여덟 꼭짓점을 실제 배틀 카메라로 투영한 것이다 (눈대중이 아니다)
    if (args.includes('--boxes')) {
      const rows = await page.evaluate(async ([w, h]) => {
        const THREE = await import('/node_modules/three/build/three.webgpu.js')
        const stage = await import('/src/scene/battle/stageRefs.ts')
        const cam = new THREE.PerspectiveCamera(stage.battleStage.fov, w / h, 0.1, 1000)
        cam.position.copy(stage.battleStage.position)
        cam.up.set(0, 1, 0)
        cam.lookAt(stage.battleStage.target)
        cam.updateMatrixWorld(true)
        cam.updateProjectionMatrix()
        const out = {}
        for (const [slot, b] of Object.entries(stage.slotBox)) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
          for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) {
            const v = new THREE.Vector3(x, y, z).add(stage.STAGE_ORIGIN).project(cam)
            x0 = Math.min(x0, (v.x + 1) / 2 * w); x1 = Math.max(x1, (v.x + 1) / 2 * w)
            y0 = Math.min(y0, (1 - v.y) / 2 * h); y1 = Math.max(y1, (1 - v.y) / 2 * h)
          }
          out[slot] = [x0, y0, x1, y1].map((n) => +n.toFixed(1))
        }
        const world = Object.fromEntries(Object.entries(stage.slotBox).map(([k, b]) => [k, [...b.min, ...b.max].map((n) => +n.toFixed(2))]))
        return { out, world, eye: stage.battleStage.position.toArray().map((n) => +n.toFixed(2)), target: stage.battleStage.target.toArray().map((n) => +n.toFixed(2)) }
      }, [VIEWPORT.width, VIEWPORT.height])
      const names = Object.keys(rows.out)
      console.log(`  ${id} 몸 상자(화면 px) 카메라 ${String(rows.eye)} → ${String(rows.target)}`)
      for (const n of names) console.log(`     ${n} ${String(rows.out[n])}  (3D ${String(rows.world[n])})`)
      if (names.length >= 2) {
        const [a, b] = [rows.out[names[0]], rows.out[names[1]]]
        const iw = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]))
        const ih = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
        const area = (r) => (r[2] - r[0]) * (r[3] - r[1])
        console.log(`     겹침 ${((iw * ih) / Math.min(area(a), area(b)) * 100).toFixed(1)}% (교집합 ÷ 작은 상자)`)
      }
    }
    if (args.includes('--tree')) {
      const rows = await page.evaluate(async () => {
        const THREE = await import('/node_modules/three/build/three.webgpu.js')
        const refs = await import('/src/scene/sceneRefs.ts')
        const stage = await import('/src/scene/battle/stageRefs.ts')
        let root = refs.sceneRefs.player
        while (root?.parent) root = root.parent
        if (!root) return []
        const origin = stage.battleStage.active ? stage.STAGE_ORIGIN : new THREE.Vector3()
        const out = []
        const at = new THREE.Vector3()
        const scale = new THREE.Vector3()
        root.traverse((o) => {
          if (!o.isMesh && !o.isSkinnedMesh) return
          o.getWorldPosition(at)
          if (at.distanceTo(origin) > 60) return
          o.getWorldScale(scale)
          const g = o.geometry
          const tris = g?.index ? g.index.count / 3 : (g?.attributes?.position?.count ?? 0) / 3
          let vis = o.visible
          for (let p = o.parent; p && vis; p = p.parent) vis = p.visible
          // ⚠️ **실제로 어디에 그려지는가**를 정점 하나로 되묻는다. 스킨 메시는
          // 뼈가 정점을 옮기므로 노드 자리와 그려지는 자리가 다를 수 있다 —
          // `getVertexPosition`이 셰이더와 같은 셈을 CPU에서 한다
          const tip = new THREE.Vector3()
          try {
            o.getVertexPosition(0, tip)
            o.localToWorld(tip)
          } catch { tip.set(NaN, NaN, NaN) }
          // **자세를 먹인 뒤 얼마나 높은가.** 바인드 포즈의 상자로는 못 잰다 —
          // 대기 동작이 몸을 세우는 종(갸라도스)은 실제로 훨씬 위까지 올라간다.
          // `precise`가 `getVertexPosition`으로 뼈까지 셈에 넣는다
          let high = NaN
          try { high = new THREE.Box3().setFromObject(o, true).max.y - origin.y } catch { /* 못 잰다 */ }
          const sph = { center: tip.clone().sub(origin), radius: 0 }
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          out.push({
            name: o.name || o.type,
            skin: o.isSkinnedMesh === true,
            vis,
            tris: Math.round(tris),
            at: [+(at.x - origin.x).toFixed(2), +(at.y - origin.y).toFixed(2), +(at.z - origin.z).toFixed(2)],
            high: +high.toFixed(2),
            s: +scale.x.toFixed(2),
            cull: o.frustumCulled,
            ball: [+sph.center.x.toFixed(2), +sph.center.y.toFixed(2), +sph.center.z.toFixed(2)],
            mat: mats[0]?.name || mats[0]?.type || '?',
            op: +(mats[0]?.opacity ?? 1).toFixed(2),
            tr: mats[0]?.transparent === true,
            aT: mats[0]?.alphaTest ?? 0,
          })
        })
        return out
      })
      const cam = await page.evaluate(async () => {
        const stage = await import('/src/scene/battle/stageRefs.ts')
        const p = stage.battleStage.position, o = stage.STAGE_ORIGIN
        return [+(p.x - o.x).toFixed(2), +(p.y - o.y).toFixed(2), +(p.z - o.z).toFixed(2),
          +Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z).toFixed(2)]
      })
      console.log(`  ${id} 무대 위 메시 ${String(rows.length)}개 · 카메라 ${String(cam.slice(0, 3))} 거리 ${String(cam[3])}`)
      for (const r of rows.slice(0, 30)) {
        console.log(`     ${r.vis ? ' ' : '×'} ${r.name.slice(0, 24).padEnd(24)}`
          + ` ${r.skin ? '뼈' : '  '} 삼각형 ${String(r.tris).padStart(7)}`
          + ` 배율 ${String(r.s).padStart(5)} 꼭대기 ${String(r.high).padStart(5)} @ ${String(r.at)}`
          + ` 첫정점 ${String(r.ball).slice(0, 24)} ${r.mat.slice(0, 18)}`
          + ` 불투명 ${String(r.op)}${r.tr ? '·반투명' : ''} 문턱 ${String(r.aT)}`
          + `${r.cull ? '' : ' (컬링끔)'}`)
      }
    }

    // 구석을 잘라 키운다. `--crop=x,y,너비,높이[,배율]`
    const crop = flag('crop')
    if (crop) {
      const [cx, cy, cw, ch, zoom = 4] = crop.split(',').map(Number)
      const file = resolve(OUT, `${id}-crop.png`)
      writeFileSync(file, cropPng(decodePng(png), cx, cy, cw, ch, zoom))
      console.log(`  ${id} 자른 그림 ${String(cw)}×${String(ch)} ×${String(zoom)}`
        + `   ${file.replace(ROOT, '.')}`)
    }

    const stats = statsOf(png)
    const file = resolve(OUT, `${id}.png`)
    writeFileSync(file, png)
    const flat = looksFlat(stats)
    if (flat) bad++
    console.log(
      `${flat ? '⚠️' : '  '} ${id.padEnd(12)} 색 ${String(stats.colors ?? 0).padStart(5)}`
      + ` · 밝기 ${(stats.mean ?? 0).toFixed(1)} ±${(stats.stdev ?? 0).toFixed(1)}`
      + `   ${file.replace(ROOT, '.')}`)
    if (flat) console.log("     ⚠️ 거의 한 색이다 — 그린 것이 아닐 수 있다")
  }

  if (noise.length > 0) {
    console.log(`\n브라우저 오류 ${noise.length}건:`)
    for (const m of [...new Set(noise)].slice(0, 12)) console.log(`  ${m.slice(0, 200)}`)
  }
  await browser.close()
  vite?.child.kill()
  process.exit(bad > 0 ? 1 : 0)
}

await main()
