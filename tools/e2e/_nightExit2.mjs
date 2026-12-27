// 재현 2 — 집에서 나서는 순간의 로딩을 시각별로 잰다 (v1.3.9 제보: 낮→밤으로 바뀌고 로딩만 · 못 움직임)
//
//     node tools/e2e/_nightExit2.mjs --hour=22 [--headed]
//
// `_nightExit`은 엄마 대사에 막혀 한 번도 집을 못 나갔다(outside null). 여기는 걷는 동안 대사·스크립트가 뜨면 Space로 민다.
// 읽는 것은 제품이 내보내는 것뿐 — `world.mapId · world.pending` · `worldState.player.position` · `asyncPipelinesState`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { freePort, startVite } from '../devServer.mjs'
import { gpuArgs } from '../gpuFlags.mjs'
import { playOpening } from './drive.mjs'

const HEADED = process.argv.includes('--headed')
const HOUR = Number(process.argv.find((a) => a.startsWith('--hour='))?.slice(7) ?? 22)
const OUT = resolve(import.meta.dirname, `../../.audit/nightExit2-${HOUR}`)
mkdirSync(OUT, { recursive: true })
const t0 = Date.now()
const at = () => Number(((Date.now() - t0) / 1000).toFixed(1))
const out = { hour: HOUR, rows: [], crash: undefined }

const read = (page) => page.evaluate(async () => {
  const w = await import('/src/engine/map/world.ts')
  const s = await import('/src/state/worldState.ts')
  const a = await import('/src/scene/asyncPipelines.ts')
  const f = await import('/src/engine/script/fade.ts')
  const d = document.documentElement.dataset
  const p = s.worldState.player.position
  return {
    map: w.world.mapId, pending: w.world.pending !== null, x: +p.x.toFixed(2), z: +p.z.toFixed(2),
    hour: +s.worldState.time.gameHour.toFixed(3), fade: +f.fadeAlpha().toFixed(2), pipes: a.asyncPipelinesState(),
    script: d.script ?? null, talk: d.talk ?? null, restoring: d.restoring ?? null,
  }
})

let vite = null
let browser = null
try {
  const port = await freePort()
  vite = await startVite(port, 'node_modules/.vite-nightexit2')
  browser = await chromium.launch({ args: gpuArgs('webgpu'), headless: !HEADED })
  const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1609, height: 910 } })
  page.on('pageerror', (e) => { console.error(`  pageerror ${String(e.message).slice(0, 140)}`) })
  await page.goto(vite.url, { waitUntil: 'load', timeout: 900_000 })
  await page.getByRole('button', { name: '시작', exact: true }).waitFor({ timeout: 900_000 })
  await page.getByRole('button', { name: '시작', exact: true }).click()
  await playOpening(page)
  await page.waitForFunction(() => document.documentElement.dataset.renderer === 'live', null, { timeout: 900_000 })
  await page.evaluate(() => { const a = document.activeElement; if (a instanceof HTMLElement) a.blur() })
  console.log(`  [${at()}s] 오프닝 끝`)

  await page.evaluate(async () => {
    const cps = await import('/src/engine/dev/checkpoints.ts')
    const dw = await import('/src/app/devWarp.ts')
    await dw.warpTo(cps.CHECKPOINTS.find((c) => c.id === 'door'))
  })
  await page.waitForFunction(() => document.documentElement.dataset.map === '414' && document.documentElement.dataset.restoring === undefined, null, { timeout: 900_000 })
  await page.waitForTimeout(2000)
  await page.evaluate(async (h) => { (await import('/src/state/worldState.ts')).worldState.time.gameHour = h }, HOUR)
  console.log(`  [${at()}s] 시각 ${HOUR}시로 세움 · 문으로 걷는다`)

  // 120ms마다 적는다. 걷는 동안 대사·스크립트가 뜨면 Space로 밀고, 맵이 바뀌면 그 시각부터 센다
  const start = Date.now()
  let leftAt = null
  let movedAt = null
  let landing = null
  await page.keyboard.down('ArrowDown')
  let lastSpace = 0
  while (Date.now() - start < 120_000) {
    const s = await read(page)
    const t = (Date.now() - start) / 1000
    out.rows.push({ t: +t.toFixed(2), ...s })
    if (s.map !== 414 && leftAt === null) { leftAt = t; landing = { x: s.x, z: s.z } }
    if (leftAt !== null && movedAt === null && (Math.abs(s.x - landing.x) > 0.5 || Math.abs(s.z - landing.z) > 0.5) && !s.pending) movedAt = t
    if (movedAt !== null && t - movedAt > 6) break
    if ((s.talk === '1' || s.script === '1') && t - lastSpace > 0.6) {
      lastSpace = t
      await page.keyboard.down('Space'); await page.waitForTimeout(80); await page.keyboard.up('Space')
    }
    await page.waitForTimeout(120)
  }
  await page.keyboard.up('ArrowDown')
  out.leftAt = leftAt; out.movedAt = movedAt
  console.log(`  [${at()}s] 집을 나선 때 ${leftAt}s · 나선 뒤 처음 움직인 때 ${movedAt}s`)
  await page.screenshot({ path: `${OUT}/end.png` })
} catch (e) {
  out.crash = String(e?.message ?? e).slice(0, 400)
  console.error(`  터졌다 — ${out.crash}`)
} finally {
  await browser?.close()
  vite?.child.kill()
}
writeFileSync(`${OUT}/run.json`, `${JSON.stringify(out)}\n`)
console.log(`\n  ${OUT}`)
process.exit(out.crash === undefined ? 0 : 1)
