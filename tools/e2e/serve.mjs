// `dist/`를 **정본 응답 헤더로** 띄우는 시험용 서버 (DEPLOY.md §3)
//
// ⚠️ **이것은 배포 수단이 아니다.** 여기서 헤더가 붙는다고 실제 호스트에서
// 붙는다는 뜻이 아니다 — blocker 2번은 이 서버로 안 풀린다. 이 서버가 재는
// 것은 하나다: **정본 CSP 아래에서 앱이 실제로 도는가.** 정책을 적어 놓고
// 그 아래에서 켜 본 적이 없으면, 첫 배포날 흰 화면을 보게 된다.
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { cspHeader, EXTRA_HEADERS } from '../distribution/csp.mjs'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
}

/**
 * e2e가 dist를 띄우는 자리 (REPAIR §198 · §199).
 *
 * ⚠️ **윈도우 동적 포트 범위 밖이다.** 이 기계의 동적 범위는 1024부터 13,977개(`netsh int ipv4 show dynamicport tcp` —
 * 1024~15000)이고, Hyper-V · WinNAT이 그 안에서 100칸씩 예약을 잡는다. 예전 자리 5199는 2026-12-03에 예약 범위
 * 5106~5205에 들어 `listen EACCES`로 `pnpm e2e` 전체가 못 돌았다(예약은 재부팅마다 자리가 바뀐다). 범위 밖이면 그 예약에
 * 안 걸린다. 그래도 걸리면 `PT_E2E_PORT`로 옮긴다.
 *
 * ⚠️ **한 판 안에서는 고정이어야 한다** — ⑮가 깐 설치본(OPFS)은 출처별이고 ㉙가 같은 자리에 개발 서버를 띄워 이어 쓴다
 * (`run.mjs`의 `installedBox`). 설치본 프로필은 판 첫머리에 비우므로 판 사이에 자리가 바뀌어도 잃는 것은 없다
 */
export const E2E_PORT = Number(process.env.PT_E2E_PORT ?? 25199)

/**
 * 정적 서버를 연다. `{ url, close() }`를 돌려준다.
 *
 * SPA 폴백을 넣는다 — 없는 경로는 `index.html`이다. 그것이 호스트에 요구하는
 * 조건 둘 중 하나이므로 여기서도 같은 모양이어야 한다
 */
export function serveDist(dist, port = E2E_PORT) {
  const root = resolve(dist)
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    let rel = decodeURIComponent(url.pathname)
    // 위로 못 올라간다. 시험용이라도 뚫린 서버를 두지 않는다
    const safe = normalize(rel).replace(/^(\.\.[/\\])+/, '')
    let at = join(root, safe)
    if (!existsSync(at) || statSync(at).isDirectory()) {
      at = join(root, 'index.html')
      rel = '/index.html'
    }
    const headers = {
      'Content-Type': TYPES[extname(at)] ?? 'application/octet-stream',
      'Content-Security-Policy': cspHeader(),
      ...EXTRA_HEADERS,
    }
    res.writeHead(200, headers)
    createReadStream(at).pipe(res)
  })
  return new Promise((done, fail) => {
    // ⚠️ **못 열면 까닭과 할 일을 적고 떨어진다.** 듣는 쪽이 없으면 `error`가 잡히지 않은 채 프로세스를 죽여, 한 줄짜리
    // `listen EACCES`만 남았다 (REPAIR §198)
    server.once('error', (e) => {
      const why = e?.code === 'EACCES'
        ? `윈도우 예약 범위에 든 것 같다 — \`netsh int ipv4 show excludedportrange protocol=tcp\`로 보고 PT_E2E_PORT로 옮긴다`
        : e?.code === 'EADDRINUSE' ? '다른 프로세스가 쓰고 있다 — 앞 판이 남긴 서버인지 본다' : String(e?.message ?? e)
      fail(new Error(`e2e 서버 자리 127.0.0.1:${String(port)}를 못 열었다 (${String(e?.code ?? '?')}) — ${why}`))
    })
    server.listen(port, '127.0.0.1', () => {
      // 닫으면 붙어 있던 연결도 끊는다 — ㉙가 같은 자리에 개발 서버를 다시 띄운다 (`run.mjs`의 `installedBox`)
      const close = () => new Promise((ok) => { server.closeAllConnections?.(); server.close(() => { ok() }) })
      done({ url: `http://127.0.0.1:${String(port)}`, close })
    })
  })
}
