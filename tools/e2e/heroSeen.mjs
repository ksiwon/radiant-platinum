// 주인공이 화면에 정말 보이는가 — 켜고 · 끄고 · 다시 켜서 찍은 세 장을 견준다
//
// ⚠️ **자리나 `visible`로는 못 잰다.** 장막 체육관에서 천장 레일이, 213번도로에서 관문이 주인공을 덮었을 때 자리도 맵도 걷기도
// 다 맞았고 이야기 시험은 통과했다(2026-12-26). 덮였는지는 **그려진 화면**만 안다: 주인공만 끄고 찍어 달라진 화소가 보이는 화소다.
// 물결 · 바람 · 깜빡임처럼 저절로 바뀌는 화소는 다시 켜고 찍은 셋째 장이 첫 장과 다르므로 뺀다.
import { decodePng } from '../shot/png.mjs'

/** 이만큼(0~255, 세 색의 합) 넘게 다르면 달라진 화소다 */
const DIFFERENT = 24
/** 몸을 둘러싼 네모에서 이만큼은 달라져야 보이는 것이다. 다 보이면 0.3~0.5가 나온다 */
export const SEEN_LEAST = 0.12

/**
 * 네모 안에서 주인공 때문에 달라진 화소의 몫.
 *
 * @param {{ w: number, h: number, bpp: number, pixels: Buffer }} on 켠 것
 * @param {typeof on} off 끈 것
 * @param {typeof on} again 다시 켠 것
 * @param {readonly [number, number, number, number]} box 왼쪽 · 위 · 오른쪽 · 아래 (화소)
 */
export function seenShare(on, off, again, [x0, y0, x1, y1]) {
  const l = Math.max(0, Math.floor(x0)), t = Math.max(0, Math.floor(y0))
  const r = Math.min(on.w, Math.ceil(x1)), b = Math.min(on.h, Math.ceil(y1))
  // 화면 밖으로 나간 몫은 안 보이는 것이다 — 네모는 자르기 전의 넓이로 나눈다
  const whole = Math.max(1, (x1 - x0) * (y1 - y0))
  if (r <= l || b <= t) return 0
  const far = (p, q, x, y) => {
    const i = (y * p.w + x) * p.bpp, j = (y * q.w + x) * q.bpp
    return Math.abs(p.pixels[i] - q.pixels[j]) + Math.abs(p.pixels[i + 1] - q.pixels[j + 1])
      + Math.abs(p.pixels[i + 2] - q.pixels[j + 2])
  }
  let seen = 0
  for (let y = t; y < b; y++) {
    for (let x = l; x < r; x++) {
      if (far(on, off, x, y) > DIFFERENT && far(again, off, x, y) > DIFFERENT && far(on, again, x, y) <= DIFFERENT) seen++
    }
  }
  return seen / whole
}

/**
 * 지금 화면에서 잰다. 잴 수 없는 자리(배틀 · 1인칭 · 스크립트가 숨김)면 `share`가 null이고 `why`에 까닭이 있다
 *
 * @param {import('playwright').Page} page
 * @returns {Promise<{ share: number | null, why?: string, box?: number[] }>}
 */
export async function heroSeen(page) {
  const at = await page.evaluate(async () => {
    const { sceneRefs } = await import('/src/scene/sceneRefs.ts')
    const { worldState } = await import('/src/state/worldState.ts')
    const hero = sceneRefs.player, camera = sceneRefs.stage.camera
    if (hero === null || camera === null) return { why: '주인공이 아직 없다' }
    if (worldState.player.hidden) return { why: '스크립트가 숨겼다' }
    if (!hero.visible) return { why: '1인칭이다' }
    const canvas = document.querySelector('canvas').getBoundingClientRect()
    // 발치에서 정수리까지 — 뼈가 움직이는 몸이라 기하의 상자가 아니라 서 있는 자리로 잡는다
    const V = hero.position.constructor
    const foot = hero.getWorldPosition(new V())
    const xs = [], ys = []
    for (const [dx, dy] of [[-0.35, 0], [0.35, 0], [-0.35, 1.5], [0.35, 1.5]]) {
      const right = new V().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(dx)
      const p = foot.clone().add(right); p.y += dy
      p.project(camera)
      if (p.z > 1) return { why: '카메라 뒤다' }
      xs.push(canvas.left + (p.x + 1) / 2 * canvas.width); ys.push(canvas.top + (1 - p.y) / 2 * canvas.height)
    }
    return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
  })
  if (at.box === undefined) return { share: null, why: at.why }
  const show = async (on) => {
    await page.evaluate(async (on) => {
      const { sceneRefs } = await import('/src/scene/sceneRefs.ts')
      // `visible`은 `EngineDriver`가 프레임마다 쓴다. 층(`layers`)은 아무도 안 건드린다
      sceneRefs.player.traverse((o) => {
        if (on) { if (o.userData.heroSeenMask !== undefined) o.layers.mask = o.userData.heroSeenMask; delete o.userData.heroSeenMask }
        else { o.userData.heroSeenMask = o.layers.mask; o.layers.mask = 0 }
      })
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r))
    }, on)
    return decodePng(await page.screenshot())
  }
  const on = decodePng(await page.screenshot())
  let off, again
  try { off = await show(false) } finally { again = await show(true) }
  return { share: seenShare(on, off, again, at.box), box: at.box.map(Math.round) }
}
