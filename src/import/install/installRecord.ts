// 설치 기록(`install.json`) 읽기 — 부팅과 설치기가 같이 쓴다
//
// ⚠️ **설치기(`installer`)와 나눠 둔다.** 부팅은 첫 화면이라 여기 든 것이 그대로 첫 화면 예산에 얹힌다. 설치기를 통째로 부르면
// 변환 계약과 그룹 표까지 딸려 왔다 (DEPLOY.md §2)
import type { WritablePackStore } from '../../data/providers/packStore'
import { needsSource, planAssets } from './assetFormat'
// ⚠️ **스키마는 정적으로 안 잡는다.** `manifestSchema`가 zod를 끌고 온다 (실측 gzip 19.4kB). 읽는 자리가 전부 async라 그때 받는다
import type { InstallManifest, ReadResult } from './manifestSchema'
import { missingRequired } from './required'

export type { InstallManifest }

export const INSTALL_FILE = 'install.json'

/** 기록을 확인하는 걸음 — 읽기 · 검사할 코드 받기 · 검사. 부팅이 어디서 기다리는지 적을 때 듣는다 (`app/boot`) */
type RecordStep = 'record' | 'schema' | 'check'

const decoder = new TextDecoder()

export async function readJson(store: WritablePackStore, path: string): Promise<unknown | undefined> {
  const raw = await store.read(path)
  if (!raw) return undefined
  try { return JSON.parse(decoder.decode(raw)) } catch { return null } // null = 깨진 JSON
}

/**
 * 설치 기록을 읽는다.
 *
 * ⚠️ **`none`과 `invalid`를 구별한다.** 없는 것은 "아직 설치를 안 했다"이고
 * 모양이 다른 것은 "무언가 잘못됐다"다 — 화면이 할 말이 다르고, 후자는
 * 리포트를 건드리지 않은 채 다시 설치를 요구해야 한다
 */
export async function readInstall(
  store: WritablePackStore, step?: (at: RecordStep) => void,
): Promise<ReadResult<InstallManifest>> {
  step?.('record')
  const raw = await readJson(store, INSTALL_FILE)
  if (raw === undefined) return { kind: 'none' }
  if (raw === null) return { kind: 'invalid', why: '설치 기록(install.json)을 JSON으로 읽을 수 없습니다' }
  step?.('schema')
  const { parseManifest } = await import('./manifestSchema')
  step?.('check')
  return parseManifest(raw)
}

/**
 * 게임을 시작해도 되는가. **이 함수 하나가 그 판단의 전부다**
 *
 * ⚠️ **해시를 다시 세지 않는다.** `state: 'ready'`와 도장은 그 검사를 통과했을
 * 때만 찍히고, 부팅마다 630MB를 다시 해싱하면 첫 화면이 몇 초씩 늦는다.
 * 무결성은 그 파일을 **처음 읽을 때** 한 번 본다 (`verifiedPackStore.ts`).
 *
 * 보는 것은 넷뿐이고 전부 파일 하나 읽는 값이다 — 기록의 모양, 도장, 산출물
 * 판, 필수 그룹. 여기서 통과하면 원본은 두 번 다시 안 묻는다
 */
export async function installReady(
  store: WritablePackStore, step?: (at: RecordStep) => void,
): Promise<InstallManifest | null> {
  const got = await readInstall(store, step)
  if (got.kind !== 'ok') return null
  if (got.value.state !== 'ready') return null
  // ⚠️ 도장이 없으면 완료가 아니다. `state`만 보고 믿으면, 마지막 검증 전에
  // 죽은 설치가 "준비 완료"로 남는 자리가 생긴다
  if (!got.value.commit) return null
  // ready인데 필수 그룹이 빠져 있으면 그 기록 자체를 안 믿는다
  if (missingRequired(Object.keys(got.value.groups)).length > 0) return null
  // 산출물 판이 낡아 **원본이 있어야만** 되는 그룹이 있으면 그대로 못 쓴다.
  // 옮길 수 있는 것뿐이면 통과시키고, 옮기는 일은 부팅이 이어서 한다
  if (needsSource(planAssets(got.value.groups))) return null
  return got.value
}
