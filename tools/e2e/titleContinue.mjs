// 타이틀의 「이어하기」를 누르고, 묻는 창이 뜨면 「리포트에서 이어하기」를 고른다 (REPAIR §181 · §199)
//
// ⚠️ **「이어하기」 한 번으로 `/play`에 간다고 믿지 않는다.** 자동 저장이 리포트보다 최근이면 타이틀이 한 번 묻는다
// (`ui/screens/TitleScreen`의 `continueChoice` → `ask`). 하네스가 리포트를 쓰고 앱을 다시 켜는 사이에 탭이 숨거나 맵이
// 바뀌어 자동 저장이 한 벌 더 쓰이면 그 창이 뜨고, `/play`를 기다리던 하네스는 거기서 시간 초과로 섰다.
//
// 하네스들이 재는 것은 「리포트한 자리에서 이어진다」라서 고르는 것도 리포트다. 창이 안 뜨면(리포트가 더 최근) 아무것도
// 안 고른다 — 지금까지와 같은 길이다. 돌려주는 값으로 어느 길이었는지 적을 수 있다.

/**
 * 「이어하기」를 기다려 누르고 `answerContinueAsk`로 넘긴다.
 *
 * @param {import('playwright').Page} page
 * @param {{ timeout?: number }} [opts]
 * @returns {Promise<'direct' | 'asked'>}
 */
export async function pressContinue(page, opts = {}) {
  const timeout = opts.timeout ?? 120_000
  const cont = page.getByRole('button', { name: '이어하기', exact: true })
  await cont.waitFor({ timeout })
  await cont.click()
  return answerContinueAsk(page, timeout)
}

/**
 * 「이어하기」를 누른 **뒤** — `/play`로 넘어가면 그대로, 묻는 창이 뜨면 「리포트에서 이어하기」를 누른다.
 * 누르기 전에 따로 할 일이 있는 하네스(journey ⑭)는 제 손으로 누르고 이것만 부른다
 *
 * @param {import('playwright').Page} page
 * @param {number} [timeout]
 * @returns {Promise<'direct' | 'asked'>}
 */
export async function answerContinueAsk(page, timeout = 120_000) {
  const fromReport = page.getByRole('button', { name: '리포트에서 이어하기', exact: true })
  const until = Date.now() + timeout
  while (Date.now() < until) {
    if (new URL(page.url()).pathname.endsWith('/play')) return 'direct'
    if (await fromReport.isVisible().catch(() => false)) {
      await fromReport.click()
      return 'asked'
    }
    await page.waitForTimeout(100)
  }
  throw new Error(`「이어하기」 뒤 ${String(timeout)}ms 안에 /play도 묻는 창도 안 떴다`)
}
