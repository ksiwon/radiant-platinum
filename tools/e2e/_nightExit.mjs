// 재현 — 저녁 무렵 집에서 나서자 로딩이 안 끝나고 못 움직인다는 메일 (v1.3.9)
//
//     node tools/e2e/_nightExit.mjs [--headed] [--hour=19.97]
//
// 흐름: 시작 → 오프닝(playOpening) → `door` 확인 지점(현관 앞) → 시각을 저녁 직전에 세움 →
// 문 쪽으로 걸어 나감. 120ms마다 맵·대사·스크립트·시각을 적고, 끝나면 세 장 찍는다.
// 입력은 `_door42`와 같이 Space로 컷신을 밀고, 방향키는 누르고 있는다.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { freePort, startVite } from '../devServer.mjs'
import { gpuArgs } from '../gpuFlags.mjs'
import { playOpening } from './drive.mjs'

const HEADED = process.argv.includes('--headed')
const HOUR = Number(process.argv.find((a) => a.startsWith('--hour='))?.slice(7) ?? 19.97)
const OUT = resolve(import.meta.dirname, '../../.audit/nightExit')
mkdirSync(OUT, { recursive: true })
const t0 = Date.now()
const at = () => ((Date.now() - t0) / 1000).toFixed(1)
const out = { hour: HOUR, samples: [], crash: undefined }

const probe = (page) => page.evaluate(() => {
  const d = document.documentElement.dataset
  return { map: d.map ?? null, restoring: d.restoring ?? null, script: d.script ?? null, talk: d.talk ?? null, scene: d.scene ?? null, renderer: d.renderer ?? null }
})

let vite = null
let browser = null
try {
  const port = await freePort()
  vite = await startVite(port, 'node_modules/.vite-nightexit')
  browser = await chromium.launch({ args: gpuArgs('webgpu'), headless: !HEADED })
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 960, height: 640 } })
  page.on('pageerror', (e) => { console.error(`  pageerror ${String(e.message).slice(0, 140)}`) })

  await page.goto(vite.url, { waitUntil: 'load', timeout: 900_000 })
  await page.getByRole('button', { name: '시작', exact: true }).waitFor({ timeout: 900_000 })
  await page.getByRole('button', { name: '시작', exact: true }).click()
  await playOpening(page)
  await page.waitForFunction(() => document.documentElement.dataset.renderer === 'live', null, { timeout: 900_000 })
  console.log(`  [${at()}s] 오프닝 끝 · 실내 진입 준비`)
  // ⚠️ **글 칸에 초점이 남으면 게임이 키를 안 받는다** (`engine/input/keys.ts`의 `typingInto`).
  // 오프닝의 이름 칸이 그대로 초점을 쥐고 있으면 Space·Z·방향키가 모두 칸으로 간다
  out.focusBefore = await page.evaluate(() => document.activeElement?.tagName ?? null)
  await page.evaluate(() => { const a = document.activeElement; if (a instanceof HTMLElement) a.blur() })

  await page.evaluate(async () => {
    const cps = await import('/src/engine/dev/checkpoints.ts')
    const dw = await import('/src/app/devWarp.ts')
    await dw.warpTo(cps.CHECKPOINTS.find((c) => c.id === 'door'))
  })
  await page.waitForFunction(() => document.documentElement.dataset.map === '414' && document.documentElement.dataset.restoring === undefined, null, { timeout: 900_000 })
  await page.waitForTimeout(2000)

  // 컷신이 있으면 Space로 민다 (_door42와 같은 방식)
  const busy = () => page.evaluate(() => {
    const d = document.documentElement.dataset
    return d.script === '1' || d.talk === '1' || d.scene === 'menu'
  })
  // 대사 상자는 Space로 넘어간다 (talk=1 · ▼가 뜰 때까지 기다렸다가 누른다)
  // 대사 한 줄이 끝나면 다음 줄이 뒤따를 수 있으므로, 연달아 여섯 번(약 3초) 조용해야 끝으로 본다
  let presses = 0
  let quiet = 0
  for (let i = 0; i < 300 && quiet < 6; i++) {
    if (await busy()) {
      quiet = 0
      await page.waitForTimeout(350)
      await page.keyboard.down('Space'); await page.waitForTimeout(100); await page.keyboard.up('Space')
      presses++
    } else {
      quiet++
      await page.waitForTimeout(500)
    }
  }
  const clear = !await busy()
  console.log(`  [${at()}s] 현관 앞 · 대사·컷신 ${presses}번 넘김 · ${clear ? '정리됨' : '안 끝남'}`)
  out.preClear = clear
  await page.screenshot({ path: `${OUT}/0-현관.png` })

  // 저녁 직전에 시각을 세운다 — 문을 나서는 동안 20시 경계를 넘도록
  await page.evaluate(async (h) => {
    const w = await import('/src/state/worldState.ts')
    w.worldState.time.gameHour = h
  }, HOUR)

  const tick = setInterval(() => {
    probe(page).then((s) => { out.samples.push({ t: at(), ...s }) }, () => {})
  }, 120)

  const start = Date.now()
  let outside = null
  await page.keyboard.down('ArrowDown')
  for (let i = 0; i < 150 && outside === null; i++) {
    await page.waitForTimeout(100)
    const s = await probe(page)
    if (s.map !== '414' && s.map !== null) outside = { t: at(), map: s.map }
  }
  await page.keyboard.up('ArrowDown')
  console.log(`  [${at()}s] 맵 전환: ${outside === null ? '없음 (15초 안에 현관을 못 나섬)' : `${outside.map}번 맵 도착 (${outside.t}s)`}`)
  await page.waitForTimeout(2000)
  for (let k = 0; k < 4; k++) {
    await page.keyboard.down('ArrowDown'); await page.waitForTimeout(400); await page.keyboard.up('ArrowDown'); await page.waitForTimeout(150)
  }
  await page.waitForTimeout(3000)
  await page.screenshot({ path: `${OUT}/1-걸은뒤.png` })
  await page.waitForTimeout(8000)
  clearInterval(tick)
  await page.screenshot({ path: `${OUT}/2-8초뒤.png` })
  out.outside = outside
  out.walkMs = Date.now() - start
  out.hourNow = await page.evaluate(async () => (await import('/src/state/worldState.ts')).worldState.time.gameHour)
} catch (e) {
  out.crash = String(e?.message ?? e).slice(0, 400)
  console.error(`  터졌다 — ${out.crash}`)
} finally {
  await browser?.close()
  vite?.child.kill()
}
writeFileSync(`${OUT}/실행.json`, `${JSON.stringify(out, null, 1)}\n`)
console.log(`\n  ${OUT}`)
process.exit(out.crash === undefined ? 0 : 1)
