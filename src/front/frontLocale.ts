// 앞 화면(타이틀 · 설치 · 오류 안내)의 언어
//
// ⚠️ **게임 글의 언어(`state/optionsStore`의 `language`)와 따로다.** 그쪽은 설치한 롬이 정한다 — 영어로 고르려면 영어 롬이
// 있어야 한다. 이쪽은 롬이 없는 첫 화면에서도 읽혀야 하므로 우리가 쓴 세 벌이 늘 있다.
//
// ⚠️ **한국어만 첫 묶음에 든다.** 영어 · 일본어 표는 그 언어일 때만 받는다 (`words/en` · `words/ja`) — 첫 화면 예산이
// 150kB(gzip)이고 이미 거의 찼다. 못 받으면 한국어로 뜬다: 글을 못 받아서 화면이 안 서는 일은 없어야 한다.
//
// `startFront`를 부르기 전에는 한국어다. 화면 밖(시험)에서 이 모듈을 거치는 글은 그래서 늘 한국어로 나온다
import { create } from 'zustand'
import { FRONT_LOCALE_KEY } from '../state/storageNames'
import type { FrontWords } from './words'

export type FrontLocale = 'ko' | 'en' | 'ja'

export const FRONT_LOCALES: readonly FrontLocale[] = ['ko', 'en', 'ja']

/** 언어 이름은 그 언어로 적는다 — 못 읽는 화면에서 제 언어를 찾는 자리다 */
export const FRONT_LOCALE_NAMES: Readonly<Record<FrontLocale, string>> = {
  ko: '한국어', en: 'English', ja: '日本語',
}

/**
 * 무슨 언어로 띄울까. 고른 것이 있으면 그것이고, 없으면 브라우저의 언어를 본다.
 *
 * 한국어는 한국어, 일본어는 일본어, 나머지는 모두 영어다
 */
export function pickFrontLocale(saved: string | null, browser: string | undefined): FrontLocale {
  if (saved !== null && (FRONT_LOCALES as readonly string[]).includes(saved)) return saved as FrontLocale
  const primary = (browser ?? '').toLowerCase().split(/[-_]/)[0]
  return primary === 'ko' || primary === 'ja' ? primary : 'en'
}

/** 저장소가 막힌 창에서는 읽는 것부터 던진다 — 그때는 고른 적이 없는 것으로 친다 */
export function savedFrontLocale(): string | null {
  try { return localStorage.getItem(FRONT_LOCALE_KEY) } catch { return null }
}

const LOADERS: Readonly<Record<Exclude<FrontLocale, 'ko'>, () => Promise<FrontWords>>> = {
  en: () => import('./words/en').then((m) => m.en),
  ja: () => import('./words/ja').then((m) => m.ja),
}

interface FrontState {
  locale: FrontLocale
  /** 받아 둔 표. 한국어면 null이다 — 한국어 글은 쓰는 화면이 제 표를 들고 온다 */
  pack: FrontWords | null
}

const useFrontStore = create<FrontState>(() => ({ locale: 'ko', pack: null }))

/** 부른 차례. 늦게 온 표가 그 뒤에 고른 언어를 덮지 않게 한다 */
let asked = 0

async function show(locale: FrontLocale): Promise<boolean> {
  const turn = ++asked
  let pack: FrontWords | null = null
  if (locale !== 'ko') {
    try {
      pack = await LOADERS[locale]()
    } catch (e) {
      console.warn('[front] 언어 표를 못 받았다', locale, e)
      return false
    }
  }
  if (turn !== asked) return false
  useFrontStore.setState({ locale, pack })
  if (typeof document !== 'undefined') document.documentElement.lang = locale
  return true
}

/** 표를 기다리는 한도. 실패는 곧 돌아오지만, 답이 안 오는 연결은 아무 말이 없어 빈 화면으로 묶인다 */
const PACK_WAIT_MS = 4000

/**
 * 앱을 그리기 전에 한 번. 표를 못 받거나 `PACK_WAIT_MS`를 넘겨도 끝난다 — 그때는 한국어로 그린다.
 * 넘긴 뒤에라도 표가 오면 그 언어로 바뀐다
 */
export async function startFront(): Promise<void> {
  const browser = typeof navigator === 'undefined' ? undefined : navigator.language
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<void>((done) => { timer = setTimeout(done, PACK_WAIT_MS) })
  await Promise.race([show(pickFrontLocale(savedFrontLocale(), browser)), late])
  clearTimeout(timer)
}

/**
 * 사람이 고른 언어로 바꾼다. 표를 받은 뒤에 바뀐다 — 못 받으면 지금 언어 그대로 두고 `false`를 준다.
 *
 * 저장이 막혀 있어도 이 탭에서는 바뀐다. 다음에 열 때 브라우저의 언어로 돌아갈 뿐이다
 */
export async function chooseFrontLocale(locale: FrontLocale): Promise<boolean> {
  if (!await show(locale)) return false
  try { localStorage.setItem(FRONT_LOCALE_KEY, locale) } catch { /* 이 탭에서만 바뀐다 */ }
  return true
}

export function useFrontLocale(): FrontLocale {
  return useFrontStore((s) => s.locale)
}

export function frontLocale(): FrontLocale {
  return useFrontStore.getState().locale
}

/** 화면이 쓰는 글. `ko`는 그 화면이 들고 오는 한국어 표다 */
export function useFrontWords<K extends keyof FrontWords>(section: K, ko: FrontWords[K]): FrontWords[K] {
  return useFrontStore((s) => s.pack)?.[section] ?? ko
}

/** 화면 밖에서 지금 언어의 글을 읽는다 */
export function frontWords<K extends keyof FrontWords>(section: K, ko: FrontWords[K]): FrontWords[K] {
  return useFrontStore.getState().pack?.[section] ?? ko
}
