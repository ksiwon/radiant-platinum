// 타이틀 — 설치가 끝난 사람이 보는 화면.
//
// 고를 것 넷이 한 줄에 놓인다: 시작 · 이어하기 · 세이브 파일 내보내기 ·
// 세이브 파일 불러오기. 설정이 그 뒤에 작게 붙는다 — 빼면 게임을 열기 전에
// 설정을 볼 길이 사라진다.
//
// ⚠️ **설치 화면으로 가는 길은 평소에 안 세운다.** 여기까지 왔다는 것이 곧
// 설치가 온전하다는 뜻이라 다시 설치할 일이 없다. 뒤에서 훑다가 어긋난 것을
// 만났을 때만(`watchIntegrity`) 그 경고를 고치는 길로 선다.
//
// ⚠️ **없는 것을 말없이 흐리게 두지 않는다.** 리포트가 없으면 「이어하기」가
// 안 눌리는데, 흐리기만 하면 눌러 보고 나서야 없다는 걸 알게 된다. 그래서
// **왜 못 누르는지를 그 옆에 글로 적는다.**
//
// ⚠️ **「시작」은 되돌릴 수 없다.** 하던 리포트를 지운다. 한동안 이것을 버튼이
// 아니라 요약 아래 작은 글자로 두었는데, 이어하기 옆에 같은 크기로 두면 잘못
// 눌리기 때문이었다. 지금은 넷이 나란히 서므로 대신 **확인을 한 번 받는다** —
// 크기로 막던 것을 걸음으로 막는다. 지우기 전에 파일로 받아 두는 것은 그대로다
// (`resetSave`).
//
// ⚠️ **자동 저장도 「하던 것」이다** (REPAIR §181). 「시작」은 자동 저장 칸도 지우고, 「이어하기」로 리포트에서 이어 가면
// 다음 자동 저장이 그 칸을 덮는다. 그래서 리포트보다 최근인 자동 저장이 있으면 두 단추 다 **한 번 묻는다**
// (`needsNewConfirm` · `continueChoice`). 리포트 없이 자동 저장만 있는 사람에게는 「이어하기」가 그 자동 저장을 연다.
//
// 요약 넷(주인공·플레이 시간·도감·배지)의 글은 원작 `main_menu_options` 뱅크에서
// 온다. 우리가 이름을 새로 짓지 않는다.
import { Fragment, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router'
import { loadUiText, MAIN_MENU } from '../../data/uiTextBank'
import type { DexLists } from '../../engine/pokemon/dexSort'
import { readAutosaveDetailed, readReportDetailed, readSaveTimes } from '../../state/report'
import { refusalWhy, whenWritable } from '../../state/writerLock'
import { useMenuStore } from '../../state/menuStore'
import { useSessionStore } from '../../state/sessionStore'
import { APP_ROOT } from '../../data/assetBase'
import { useGameLocale } from '../../state/optionsStore'
import { useFrontLocale, useFrontWords } from '../../front/frontLocale'
import { titleKo } from '../../front/words/title'
import {
  SAVE_VERSION, useSaveStore,
  type BackupPreview, type ImportPreview, type SaveData,
} from '../../state/saveStore'
import { explainFailure, MAX_PORTABLE_BYTES, PORTABLE_EXT } from '../../state/save/portable'
import { APP_VERSION } from '../../state/save/contract'
import {
  integrityFinding, subscribeIntegrity, verifyEverything, watchIntegrity,
} from '../../app/integrityWatch'
import { typingInto } from '../../engine/input/keys'
import { FLAG_HAS_POKEDEX } from '../../engine/script/vars'
import { BadgeRail } from '../common/BadgeRail'
import { KeyHints } from '../common/KeyHints'
import { bandAt } from '../common/pickBand'
import { dexCounts } from '../menu/dexCounts'
import { clampCursor, useMenuKeys } from '../menu/useMenuKeys'
import { caret, pickBand } from '../theme/window.css'
import { playSong, warmMenu } from '../../engine/audio/lazy'
import { TITLE_SONG } from '../../engine/audio/songIds'
import { unreadPatch } from './patchSeen'
import { ChunkBoundary } from './ChunkBoundary'
import { PopAbove } from './PopAbove'
import { WorldCover } from './WorldCover'
import { FrontLanguage } from './FrontLanguage'
import { protectInstall } from '../../import/install/installMark'
import { frontShell } from '../theme/frontShell.css'
import * as css from './titleScreen.css'
import { pointerMoved } from '../pointerMoved'
import type { DownloadOutcome } from '../../state/save/download'

/**
 * 덮기 전 리포트 받기를 브라우저가 막았는가. 받을 리포트가 없던 것(`no-dom`)은 막힌 게 아니다.
 * 브라우저가 소리 없이 버리는 다운로드는 `started`로도 못 잡는다
 */
function blockedBackup(o: DownloadOutcome): boolean {
  return !o.started && o.why === 'blocked'
}

/** 게임 청크를 미리 받아둔다 — 클릭 시점의 대기를 없앤다 (PLAN §10.4) */
function prefetchGameChunk() {
  void import('../../scene/Stage')
  void import('../../app/PlayRoute')
}

/**
 * 무대가 서기 전의 타이틀에서 **브라우저 기본 동작을 막는다** — 붙이면 떼는 함수를 준다.
 *
 * ⚠️ **무대의 막기는 여기까지 안 온다.** `attachKeyboard`(`engine/input/keys`)가 같은
 * 셋을 막지만 그것은 `scene/Stage`가 설 때 붙는다 — 타이틀은 무대 전이라 맨몸이었고,
 * Tab을 누르면 ▶ 커서와 따로 브라우저 포커스가 돌고, 오른쪽 클릭이 「뒤로 · 새로고침
 * · 검사」를 띄웠다. 그래서 같은 셋을 같은 판별로 여기서도 막는다.
 *
 * - **Tab** — 글 칸(버그 제보의 칸들)은 비켜 준다. 칸 사이를 옮기는 키다
 * - **오른쪽 클릭** — 글 칸은 붙여넣기 메뉴가 있어야 해 비켜 준다
 * - **그림 끌기** — 끌면 반투명 그림이 따라붙는다
 *
 * 그것을 무대 쪽으로 옮겨 붙이지 않고 여기 따로 두는 까닭은 `attachKeyboard`가 한 번
 * 붙으면 안 떼고, 눌린 키를 세기 시작한다는 데 있다 — 타이틀에는 셀 것이 없다.
 * 무대가 서면 타이틀은 내려가므로(`TitleScreen`) 두 막기가 함께 서는 일은 없다
 *
 * @param tabFree Tab을 브라우저에 돌려주는가. **설치 화면이 떠 있는 동안이다** —
 *                그 화면은 제 키 커서가 없어 포커스로만 다룬다. 막으면 키로는 단추에 못 닿는다
 */
export function guardTitleShell(target: Window, tabFree: boolean): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'Tab' || tabFree || typingInto(e.target)) return
    e.preventDefault()
  }
  const onMenu = (e: MouseEvent): void => {
    if (!typingInto(e.target)) e.preventDefault()
  }
  const onDrag = (e: DragEvent): void => {
    if (typeof HTMLImageElement !== 'undefined' && e.target instanceof HTMLImageElement) e.preventDefault()
  }
  target.addEventListener('keydown', onKey)
  target.addEventListener('contextmenu', onMenu)
  target.addEventListener('dragstart', onDrag)
  return () => {
    target.removeEventListener('keydown', onKey)
    target.removeEventListener('contextmenu', onMenu)
    target.removeEventListener('dragstart', onDrag)
  }
}

/**
 * 설정은 여기서만 쓰는 게 아니라 필드 메뉴에도 있다. 타이틀 청크에 정적으로
 * 끌어오면 three를 안 쓰는 화면이 메뉴 화면 뭉치를 통째로 지고 뜬다
 */
const OptionsScreen = lazy(() =>
  import('../menu/OptionsScreen').then((m) => ({ default: m.OptionsScreen })))

/**
 * 에셋 설치 화면 (IMPORT.md §4).
 *
 * ⚠️ **지연 로드다.** 여기서 정적으로 끌어오면 NDS 리더·BDSP 스캐너·설치기가
 * 타이틀 청크에 실린다 — 타이틀은 그 코드를 한 줄도 안 쓴다
 */
const ImportWizard = lazy(() =>
  import('../../import/ui/ImportWizard').then((m) => ({ default: m.ImportWizard })))

/** 패치노트 — 같은 이유로 지연 로드다 (`PatchNotes`) */
const PatchNotes = lazy(() =>
  import('./PatchNotes').then((m) => ({ default: m.PatchNotes })))

/** 원작과 다른 점 (`Differences`) */
const Differences = lazy(() =>
  import('./Differences').then((m) => ({ default: m.Differences })))
/** 버그 제보 — 이 앱이 바깥으로 나가는 유일한 자리다 (`BugReport`) */
const BugReport = lazy(() =>
  import('./BugReport').then((m) => ({ default: m.BugReport })))

/** 「더보기」 — 급하지 않은 넷을 한 겹 안으로 넣은 창 (`MoreMenu`) */
const MoreMenu = lazy(() =>
  import('./MoreMenu').then((m) => ({ default: m.MoreMenu })))


/** 뜨는 창(확인 · 알림)의 폭 */
const CALLOUT_W = 470

/** 알림이 저절로 사라지는 때 */
const NOTICE_MS = 6000

type TitleWords = typeof titleKo

/**
 * 리포트보다 **더 최근인** 자동 저장의 사정 (`scene/autosave`).
 *
 * - `none` — 자동 저장이 없거나 리포트가 같거나 더 최근이다
 * - `ok` — 있고 읽힌다. 「이어하기」가 고르게 한다
 * - `unreadable` — 있는데 이 버전이 못 읽는다. 열 수는 없지만 **지워지거나 덮일 수 있는 것**이라 묻는 데는 든다
 */
type NewerAuto = 'none' | 'ok' | 'unreadable'

/**
 * 「시작」이 지우기 전에 한 번 물어야 하는가 — 지워질 것이 하나라도 있으면 묻는다.
 *
 * ⚠️ **자동 저장만 있어도 묻는다.** 한때 조건이 리포트뿐이라, 리포트를 한 번도 안 쓰고 자동 저장으로만 이어 온 사람이
 * 타이틀에서 누른 Enter 한 번에 그 자동 저장이 지워졌다(`resetSave`가 두 칸을 다 지운다 — 코드로 따진 것이다)
 */
export function needsNewConfirm(hasSave: boolean, unreadable: boolean, auto: NewerAuto): boolean {
  return hasSave || unreadable || auto !== 'none'
}

/**
 * 「이어하기」가 할 일.
 *
 * - `report` — 리포트에서 잇는다. 원칙이다(「이어하기는 리포트한 자리」)
 * - `auto` — 리포트가 없고 읽히는 자동 저장만 있다. 그것을 연다 — 달리 이을 것이 없다
 * - `ask` — 리포트도 있고 더 최근인 자동 저장도 있다. 리포트에서 이으면 다음 자동 저장이 그 칸을 덮으므로 고르게 한다
 * - `none` — 이을 것이 없다 (못 읽는 것만 있는 때도 여기다 — 그 사정은 줄 2가 적는다)
 */
export function continueChoice(hasSave: boolean, auto: NewerAuto): 'report' | 'auto' | 'ask' | 'none' {
  if (!hasSave) return auto === 'ok' ? 'auto' : 'none'
  return auto === 'none' ? 'report' : 'ask'
}

/** 확인 창에 적는 판 한 줄 — 사람이 알아볼 수 있는 것은 이름과 시간이다 */
interface HeldGame { name: string, playtimeMs: number }

function heldLine(g: HeldGame, t: TitleWords): string {
  return `${g.name || t.noName} · ${clock(g.playtimeMs)}`
}

/**
 * 「시작」 확인 창의 글 — **무엇이 지워지는지를 있는 그대로** 적는다.
 *
 * 리포트가 있으면 리포트를 앞세우고, 더 최근인 자동 저장이 있으면 그것도 같이 지워진다고 덧붙인다. 리포트가 없으면
 * 남은 것(자동 저장 · 못 읽는 리포트)을 그 이름으로 부른다 — 「지금 리포트가 지워집니다」라고 하면 없는 것을 말하게 된다
 */
export function newConfirmText(held: {
  report: HeldGame | null
  /** 저장돼 있지만 이 버전이 못 읽는 리포트가 있다 */
  unreadable: boolean
  /** 리포트보다 최근이고 읽히는 자동 저장 */
  auto: HeldGame | null
  /** 리포트보다 최근인데 이 버전이 못 읽는 자동 저장이 있다 */
  autoStuck: boolean
}, t: TitleWords = titleKo): string {
  if (held.report !== null) {
    return t.newReport(heldLine(held.report, t))
      + (held.auto !== null
        ? t.newAlsoAuto(clock(held.auto.playtimeMs))
        : held.autoStuck ? t.newAlsoAutoStuck : '')
  }
  if (held.auto !== null) return t.newAuto(heldLine(held.auto, t))
  return !held.unreadable ? t.newStuckAuto : held.autoStuck ? t.newStuckBoth : t.newStuckReport
}

/**
 * 타이틀 — **이 탭에서 이미 세계를 세웠으면 통째로 다시 켠다** (원작의 리셋).
 *
 * ⚠️ **라우터로만 돌아오면 세계가 그대로 남는다.** 캔버스는 라우트 위에 떠 있어서
 * (`app/App.tsx`의 영속 Canvas) 타이틀에서도 맵과 스크립트가 선 채로 기다리고,
 * 필드가 리포트를 붓는 자리(`MapStreamer`의 복원 · `loadVars`)는 **처음 한 번만** 돈다.
 * 그 위에서 「이어하기」·「불러오기」·「되찾기」를 누르면 스토어만 리포트로 바뀌고
 * 자리와 스크립트 플래그는 **리포트를 안 쓴 그 판의 것**이 남는다 — 다음 리포트가 그
 * 둘을 섞어서 쓴다. 「시작」도 같아서 새 판이 옛 판의 자리에서 열린다.
 * 크레딧이 같은 까닭으로 `location.assign`으로 나간다(`CreditsScreen`의 `leave` · 실측 p9).
 *
 * 돌아오는 길이 여럿이라(Escape · 복원 실패 창의 「타이틀로」 · 브라우저 뒤로) 나가는
 * 쪽이 아니라 **닿는 쪽**에서 한 번에 막는다
 */
export function TitleScreen() {
  const stale = useSessionStore((s) => s.stageMounted)
  useEffect(() => {
    if (stale) location.replace(APP_ROOT)
  }, [stale])
  return stale ? null : <TitleMenu />
}

function TitleMenu() {
  const navigate = useNavigate()
  const [text, setText] = useState<string[]>([])
  const [report, setReport] = useState<SaveData | null | undefined>(undefined)
  /**
   * 리포트보다 **더 최근인** 자동 저장 (`scene/autosave`). 없거나 리포트가 더 최근이면 null.
   * 리포트 칸은 안 바뀌므로 「이어하기」는 그대로 리포트로 가고, 이것은 따로 고르는 길이다
   */
  const [auto, setAuto] = useState<SaveData | null>(null)
  /**
   * 자동 저장 칸을 어디까지 읽었나 — `reading`이면 아직 모른다.
   *
   * ⚠️ **모르는 동안에는 「시작」도 「이어하기」도 아무 일을 안 한다.** 리포트와 자동 저장은 따로 읽혀서, 리포트가 먼저
   * 오고 자동 저장이 아직인 틈이 있다 — 그 틈에 누르면 「지워질 자동 저장이 있는가」를 모르는 채로 지우거나 덮는 갈래로
   * 간다(리포트를 읽기 전의 「시작」과 같은 자리다 · 아래 `new` 칸).
   * `unreadable`은 더 최근인 자동 저장이 있는데 이 버전이 못 읽는다는 뜻이다 — `auto`는 null이지만 없는 것이 아니다
   */
  const [autoState, setAutoState] = useState<'reading' | NewerAuto>('reading')
  /** 두 칸을 다시 읽게 하는 손잡이 — 이어하기가 실패했을 때 화면이 본 것이 옛것이다 */
  const [reread, setReread] = useState(0)
  /** 두 칸을 읽을 때 적혀 있던 시각 — 그 뒤에 다른 탭이 썼는지 「시작」이 견준다 */
  const slotsAt = useRef<{ report: number | null, auto: number | null } | null>(null)
  /** 「시작」을 누르고 답을 기다리는 중 */
  const starting = useRef(false)
  /** 저장돼 있지만 **이 판이 못 읽는** 리포트. 없는 것과 다른 일이다 */
  const [unreadable, setUnreadable] = useState<StoredFault | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** 이어하기를 눌렀다 — 리포트를 읽는 사이에도 곧바로 덮는다. 안 그러면 누르고도 한동안 타이틀이 그대로다 */
  const [leaving, setLeaving] = useState(false)
  const [pending, setPending] = useState<(ImportPreview & { ok: true }) | null>(null)
  /** 「시작」을 눌렀는데 하던 것(리포트 · 자동 저장)이 있다. 지우기 전에 한 번 묻는다 */
  const [confirmNew, setConfirmNew] = useState(false)
  /** 「이어하기」를 눌렀는데 리포트보다 최근인 자동 저장이 있다. 어느 쪽에서 이을지 한 번 묻는다 */
  const [confirmContinue, setConfirmContinue] = useState(false)
  /**
   * 지우거나 덮기 직전에 남겨 둔 한 벌 (REPAIR.md §10 · IMPORT.md §11-8).
   *
   * `null`이면 아직 안 읽었다 — 「없다」(`kind: 'none'`)와 다른 상태다.
   * 읽기 전에 단추를 세우면 백업이 없는 사람에게도 되찾기가 한 칸 서 있게 된다
   */
  const [kept, setKept] = useState<BackupPreview | null>(null)
  /** 되찾기를 눌렀다. 덮기 전에 무엇이 덮이는지를 보이고 한 번 묻는다 */
  const [confirmRestore, setConfirmRestore] = useState(false)
  /** 에셋 설치 화면이 떠 있는가 */
  const [importing, setImporting] = useState(false)
  const [showPatch, setShowPatch] = useState(false)
  const [showBug, setShowBug] = useState(false)
  const [showDiff, setShowDiff] = useState(false)
  const [showMore, setShowMore] = useState(false)
  /** 안 본 판이 있으면 차림표 칸에 점 하나. 한 번 열면 꺼진다 (`patchNotes.ts`) */
  const [newPatch, setNewPatch] = useState(unreadPatch)
  /**
   * 마지막으로 잰 설치본 (`integrityFinding`).
   *
   * ⚠️ **여기서 따로 들고 있지 않는다.** 한때 타이틀의 뒷검사 결과만 이 화면의
   * 상태에 담았다 — 그러면 설정의 「에셋 확인」이 찾은 손상은 고칠 단추를 못
   * 세우고, 설치 화면에서 고치고 돌아와도 옛 경고가 그대로 남았다
   */
  const integrity = useSyncExternalStore(subscribeIntegrity, integrityFinding)
  const assetBroken = integrity !== null && integrity.broken.length > 0
  /** 설치 화면을 닫고 다시 재는 중. 끝나야 경고가 서거나 사라진다 */
  const [rechecking, setRechecking] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  /** 고를 것 칸들 — 금 띠의 자리와 뜨는 창의 꼭지가 이 칸을 잰다 */
  const buttonEls = useRef(new Map<string, HTMLButtonElement>())
  const bar = useRef<HTMLDivElement>(null)
  // 설정은 필드 메뉴와 **같은 화면**을 쓴다. 스택에 올려 두면 그쪽의 "돌아가기"가
  // 그대로 동작하고, 스택이 비면 여기서도 닫힌다
  const menuTop = useMenuStore((s) => s.top)
  // 설정의 언어. 타이틀에서 바꾸면 곧바로 그 언어로 다시 그린다
  const locale = useGameLocale()
  /** 이 화면의 글은 게임 글과 다른 언어일 수 있다 (`front/frontLocale`) */
  const front = useFrontLocale()
  /** 어긋난 그룹의 이름. 표가 세 언어라 어긋난 것이 있을 때만 받는다 — 못 받으면 수만 적는다 */
  const [brokenNames, setBrokenNames] = useState('')
  useEffect(() => {
    if (integrity === null || integrity.groups.length === 0) return
    let stale = false
    void import('../../import/install/groupLabels').then(
      (m) => { if (!stale) setBrokenNames(m.groupLabels(integrity.groups, front)) },
      () => { /* 이름 없이 수만 보인다 */ },
    )
    return () => { stale = true }
  }, [integrity, front])
  const t = useFrontWords('title', titleKo)
  /** 도감 목록 — 전국도감 전의 수를 게임 안과 같게 세려면 신오 목록이 있어야 한다 (`titleSeen`) */
  const [dexLists, setDexLists] = useState<DexLists | null>(null)
  useEffect(() => {
    let alive = true
    // ⚠️ **`gameData`를 정적으로 들이지 않는다** — 스키마 묶음이 같이 와서 첫 화면이 gzip 171kB가 됐다 (예산 150kB)
    void import('../../data/gameData').then((m) => m.loadPokedexSort(locale)).then(
      (s) => { if (alive) setDexLists(s.lists) },
      () => { if (alive) setDexLists(null) },
    )
    return () => { alive = false }
  }, [locale, importing])

  useEffect(() => {
    // 초기 렌더를 방해하지 않도록 유휴 시점에. Safari에는 requestIdleCallback이 없다
    const idle = window.requestIdleCallback
    if (idle) {
      const id = idle(prefetchGameChunk)
      return () => window.cancelIdleCallback?.(id)
    }
    const timer = window.setTimeout(prefetchGameChunk, 300)
    return () => window.clearTimeout(timer)
  }, [])

  // 메뉴 소리를 미리 펴 둔다. 깨어나기 전이면 줄을 서고 첫 입력 때 받는다 —
  // 안 그러면 타이틀에서 처음 커서를 움직일 때 452KB를 기다린다
  useEffect(() => { warmMenu() }, [])

  // 타이틀에 닿았으면 이제 설치본을 뒤에서 훑는다 (IMPORT.md §15).
  //
  // ⚠️ **부팅에서 안 한 일이 여기 있다.** 켤 때 630MB를 다시 해싱하면 첫 화면이
  // 몇 초씩 늦는다. 그렇다고 안 보면 브라우저가 조용히 되찾아 간 파일을 게임이
  // 만난다 — 그래서 화면이 뜬 뒤 한가할 때 본다. 개발판은 설치 기록이 없어서
  // 아무 일도 안 일어난다
  useEffect(() => watchIntegrity(), [])

  // 무대 전의 타이틀에서 브라우저가 새지 않게 (`guardTitleShell`). 설치 화면이 떠 있는
  // 동안만 Tab을 돌려준다
  useEffect(() => guardTitleShell(window, importing), [importing])

  /**
   * 설치 화면을 닫는다 — 끝까지 고쳤든(`onReady`) 도중에 닫았든.
   *
   * ⚠️ **닫는 것만으로 경고를 안 지운다.** 그만두고 나왔을 수도 있고, 고친 뒤에도
   * 또 어긋날 수 있다. 다시 재서 **깨끗할 때만** 경고와 단추가 내려간다
   */
  const closeWizard = (): void => {
    setImporting(false)
    setRechecking(true)
    void verifyEverything()
      .catch(() => { /* 못 쟀으면 지난 결과가 그대로 선다 */ })
      .finally(() => { setRechecking(false) })
  }

  /**
   * 타이틀 곡 (`SEQ_TITLE01`).
   *
   * ⚠️ **브라우저가 여기서는 아직 소리를 못 낸다.** 사용자가 한 번 건드리기
   * 전에는 `AudioContext`가 안 열린다. `music.play`가 그걸 알고 곡 번호만
   * 적어 두었다가 깨어날 때 트므로 여기서는 그냥 부르면 된다 — 첫 키·첫
   * 클릭에서 흐르기 시작한다.
   *
   * 나갈 때 안 끈다. 필드로 들어가면 `MusicDirector`가 1초 안에 맵 헤더의
   * 곡으로 갈아타면서 이 곡을 겹쳐 끈다(`FADE`) — 여기서 먼저 끊으면
   * 그 사이가 정적이 된다
   */
  useEffect(() => { playSong(TITLE_SONG) }, [])

  useEffect(() => {
    let alive = true
    void readReportDetailed(SAVE_VERSION).then((got) => {
      if (!alive) return
      setReport(got.kind === 'ok' ? got.save : null)
      // ⚠️ **"없다"로 뭉개지 않는다.** 앱을 한 번 올린 것뿐인데 진행이 사라진
      // 것처럼 보이던 자리다 (IMPORT.md §11 끝) — 원본을 파일로 돌려줄 수 있다
      setUnreadable(got.kind === 'unreadable' ? got.reason.kind : null)
    }).catch(() => { if (alive) setReport(null) })
    void readSaveTimes().then(async (at) => {
      if (alive) slotsAt.current = at
      const newer = at.auto !== null && (at.report === null || at.auto > at.report)
      const got = newer ? await readAutosaveDetailed(SAVE_VERSION) : null
      if (!alive) return
      setAuto(got?.kind === 'ok' ? got.save : null)
      setAutoState(got === null || got.kind === 'none' ? 'none' : got.kind)
    }).catch(() => {
      // 자동 저장이 없는 것으로 친다 — 저장소가 죽었으면 누르는 쪽이 제 알림을 낸다(`storageDead`)
      if (alive) { setAuto(null); setAutoState('none') }
    })
    // 남겨 둔 한 벌이 있는가. **여기서는 열어 보기만 한다** — 되찾는 것은
    // 사람이 단추를 누른 뒤고, 그때까지 저장된 것은 한 바이트도 안 바뀐다
    void useSaveStore.getState().previewBackup()
      .then((got) => { if (alive) setKept(got) })
      .catch(() => { if (alive) setKept({ kind: 'none' }) })
    void loadUiText('mainMenu', locale).then((bank) => { if (alive) setText(bank) })
      .catch(() => { /* 우리 글로 떨어진다 */ })
    return () => { alive = false }
    // 못 읽는 백업의 까닭(`kept`)은 읽는 순간의 언어로 적힌다 — 언어를 바꾸면 다시 읽는다
  }, [locale, front, reread])

  // 롬 글은 이 화면과 같은 언어일 때만 쓴다 — 한국어 롬을 넣고 영어로 보는 사람의 요약 네 칸만 한국어로 서지 않게
  const at = (i: number, fallback: string): string => (locale === front ? text[i] : undefined) ?? fallback

  /** 저장소가 약속을 거부했다 — 단추가 말없이 안 먹는 것으로 보이지 않게 알린다 */
  const storageDead = (e: unknown): void => {
    console.warn('[title] 저장소가 거부했다', e)
    setLeaving(false)
    setNotice(t.storageDead)
  }

  /**
   * 이어하기는 바로 필드로, 새 모험은 인트로를 거친다.
   *
   * ⚠️ **부은 것을 확인한 뒤에만 필드로 간다** (REPAIR §181). 한때 `loadReport`의 답을 안 보고 `/play`로 갔다 — 타이틀이
   * 읽은 뒤에 리포트가 사라졌으면(다른 탭이 지웠다 · 못 읽게 됐다) 빈 판으로 필드에 섰다. 들머리의 문지기(`app/PlayRoute`)가
   * 그 판을 다시 돌려보내긴 하지만, 여기서 먼저 말해 주는 쪽이 낫다 — 무슨 일인지와 할 일을 적을 수 있다
   */
  const startFresh = async (): Promise<void> => {
    // 방금 닫은 탭이 저장소를 아직 쥐고 있을 수 있다 — 놓을 때까지 잠깐 기다린 뒤에만 다른 탭이 열려 있다고 말한다
    if (!await whenWritable()) { setNotice(refusalWhy()); return }
    // 그 탭이 닫히며 자동 저장을 남겼으면 화면이 본 것은 옛것이다. 모르고 지우지 않게 다시 읽고 한 번 묻는다
    const seen = slotsAt.current
    const now = await readSaveTimes()
    if (seen !== null && (now.report !== seen.report || now.auto !== seen.auto)) {
      slotsAt.current = now
      setReread((n) => n + 1)
      askNew()
      return
    }
    // 지우기 전에 백업을 시도한다 — 스토어가 알아서 한다 (IMPORT.md §11-8)
    const ok = await useSaveStore.getState().resetSave()
    // 다른 탭이 저장소를 쥐고 있으면 지우지 않았다 — 인트로로 보내면 이 탭에서는 저장도 못 하는 새 모험이 된다
    if (ok) void navigate('/intro')
    else setNotice(refusalWhy())
  }
  const go = (fresh: boolean): void => {
    void protectInstall(true)
    const save = useSaveStore.getState()
    if (fresh) {
      if (starting.current) return
      starting.current = true
      void startFresh().catch(storageDead).finally(() => { starting.current = false })
      return
    }
    setLeaving(true)
    void save.loadReport().then((ok) => {
      if (ok) { void navigate('/play'); return }
      setLeaving(false)
      setNotice(t.reportUnreadable)
      setReread((n) => n + 1)
    }).catch(storageDead)
  }
  /** 자동 저장에서 이어하기 — 리포트 칸은 그대로 두고 스토어만 자동 저장으로 붓는다 */
  const goAuto = (): void => {
    void protectInstall(true)
    setLeaving(true)
    void useSaveStore.getState().loadReport('auto').then((ok) => {
      if (ok) { void navigate('/play'); return }
      setLeaving(false)
      setNotice(t.autoUnreadable)
      setReread((n) => n + 1)
    }).catch(storageDead)
  }

  // ⚠️ **파일 이름만 띄우지 않는다.** 한때 알림 칸에 `이름-날짜.rpsave` 한 줄만
  // 떠서 받았다는 건지 실패했다는 건지 안 읽혔다 — 동사가 있는 문장으로 쓴다
  const backup = (): void => {
    void useSaveStore.getState().exportReport().then((got) => {
      if (got.kind === 'none') { setNotice(t.exportNone); return }
      setNotice(got.outcome.started
        ? t.exported(got.fileName) + (got.raw ? t.exportedRaw : '')
        : t.downloadBlocked)
    }).catch(storageDead)
  }

  // ⚠️ **확인 창은 한 번에 하나만 선다.** 둘이 겹쳐 서면 키가 어느 쪽에 가는지
  // 화면이 안 알려 준다 — 하나를 열 때 나머지를 닫는다
  const askNew = (): void => {
    setPending(null)
    setConfirmRestore(false)
    setConfirmContinue(false)
    setConfirmNew(true)
  }

  const askContinue = (): void => {
    setNotice(null)
    setPending(null)
    setConfirmRestore(false)
    setConfirmNew(false)
    setConfirmContinue(true)
  }

  const askRestore = (): void => {
    setNotice(null)
    setConfirmNew(false)
    setConfirmContinue(false)
    setPending(null)
    setConfirmRestore(true)
  }

  const pickFile = (file: File): void => {
    setNotice(null)
    // ⚠️ **읽기 전에 크기부터 본다.** 상한 검사가 `parsePortable` 안이라 잘못 고른 큰 파일을 통째로 읽은 뒤에야
    // 거절했다 (탭이 죽는 자리). 안내 글은 같은 `too-big` 길이다
    if (file.size > MAX_PORTABLE_BYTES) {
      setPending(null)
      setNotice(explainFailure({ kind: 'too-big', bytes: file.size, limit: MAX_PORTABLE_BYTES }))
      return
    }
    void file.text().then(async (raw) => {
      const preview = await useSaveStore.getState().previewImport(raw)
      if (!preview.ok) { setPending(null); setNotice(preview.why); return }
      setConfirmNew(false)
      setConfirmContinue(false)
      setConfirmRestore(false)
      setPending(preview)
    }).catch(() => { setNotice(t.fileUnreadable) })
  }

  const bringIn = (): void => {
    if (!pending) return
    const target = pending
    setPending(null)
    void useSaveStore.getState().commitImport(target).then((done) => {
      if (!done.ok) { setNotice(t.importFailed(done.why)); return }
      // 덮기 전 리포트를 파일로 못 받았으면 바로 넘어가지 않고 알린다 — 백업에 같은 모험의 더 긴 판이 있으면
      // 그 리포트는 파일로만 나가므로, 막혔다는 것을 모르면 잃은 줄도 모른다 (REPAIR §199 ②)
      if (blockedBackup(done.backedUp)) {
        // 백업에 옮겨졌을 때만 갈 곳을 적는다 — 같은 모험의 더 긴 판이 백업에 있어 안 옮겼으면 그 칸에 이 리포트는 없다
        setNotice(t.importedNoFile + (done.slotted ? t.importedSlotted : '') + t.startWithContinue)
        // 타이틀에 남으므로 방금 쓴 리포트로 다시 읽는다 — 안 그러면 이어하기 · 자동 저장 묻기 · 백업 미리보기가 덮기 전 그대로다.
        // 커서도 묶어 둔다: 다시 읽어 이어하기가 켜지면 커서가 옮겨 가며 알림을 곧바로 지운다(터치에서만 걸림)
        moved.current = true
        setReread((n) => n + 1)
        return
      }
      void navigate('/play')
    }).catch(storageDead)
  }

  /** 남겨 둔 한 벌을 `.rpsave` 파일로 받는다. 못 읽는 것도 원본 그대로 나간다 */
  const saveBackupFile = (): void => {
    void useSaveStore.getState().exportBackup().then((got) => {
      if (got.kind === 'none') { setNotice(t.backupNone); return }
      setNotice(got.outcome.started
        ? t.backupExported(got.fileName) + (got.raw ? t.backupExportedRaw : '')
        : t.downloadBlocked)
    }).catch(storageDead)
  }

  /**
   * 남겨 둔 한 벌로 되돌린다.
   *
   * ⚠️ **백업 슬롯은 안 건드린다** — 스토어가 그 길을 따로 두고 있다
   * (`restoreBackup`). 평소의 「덮기 전 백업」으로 가면 되찾으려는 그 한 벌이
   * 지금 리포트로 덮인다
   */
  const bringBack = (): void => {
    if (kept?.kind !== 'ok') return
    const target = kept.save
    setConfirmRestore(false)
    void useSaveStore.getState().restoreBackup(target).then((done) => {
      if (!done.ok) {
        setNotice(t.restoreFailed(done.why))
        return
      }
      // 되찾기는 백업 칸을 안 건드리므로, 파일로 못 받은 지금 리포트는 파일로도 백업 칸으로도 안 남는다 — 알리고 멈춘다
      if (blockedBackup(done.backedUp)) {
        setNotice(t.restoredNoFile + t.startWithContinue)
        // 타이틀에 남으므로 방금 쓴 리포트로 다시 읽는다 — 안 그러면 이어하기 · 자동 저장 묻기 · 백업 미리보기가 덮기 전 그대로다.
        // 커서도 묶어 둔다: 다시 읽어 이어하기가 켜지면 커서가 옮겨 가며 알림을 곧바로 지운다(터치에서만 걸림)
        moved.current = true
        setReread((n) => n + 1)
        return
      }
      void navigate('/play')
    }).catch(storageDead)
  }

  const hasSave = report !== null && report !== undefined
  /** 리포트보다 최근인 자동 저장의 사정. 아직 읽는 중이면 `none`으로 보이되, 누르는 쪽은 `slotsRead`를 먼저 본다 */
  const newerAuto: NewerAuto = autoState === 'reading' ? 'none' : autoState
  /** 두 칸을 다 읽었는가 — 읽기 전에는 「시작」 · 「이어하기」가 아무 일도 안 한다 */
  const slotsRead = report !== undefined && autoState !== 'reading'
  const continueTo = continueChoice(hasSave, newerAuto)
  /**
   * 고를 것 다섯. **한 줄에 놓이고 커서도 다섯을 다 돈다.**
   *
   * ⚠️ 예전에는 리포트 단추 둘이 따로 떠 있었고 커서는 셋만 돌았다 — 화면에는
   * 다섯이 보이는데 키보드로는 셋만 닿는 상태였다
   */
  const entries: {
    key: string
    label: string
    /** 묶음 — 사이에 세로 구분선이 선다. 으뜸 둘(`main`)만 크게 그린다 */
    group: 'main' | 'files' | 'more'
    /** 눈에 보이는 글. 안 주면 `label`이다 */
    shown?: string
    /** 접근 이름. 안 주면 글 그대로다 */
    name?: string
    go: () => void
    /** 안 본 것이 있다는 점. 글자를 안 건드리고 뒤에 붙는다 */
    dot?: boolean
    /** 눌러도 할 일이 없는 것. 감추지 않고 **왜 못 누르는지**를 보인다 */
    off?: boolean
  }[] = [
    // ⚠️ **「시작」과 「이어하기」를 하나로 묶지 않는다.** 예전에는 리포트가
    // 있으면 「모험 계속하기」만, 없으면 「새로운 모험 시작하기」만 떴다 —
    // 그래서 리포트가 있는 사람에게는 **처음부터 다시 하는 길이 화면에 없었다.**
    // 지우기 전에 백업을 뜨므로(`go`) 새로 시작해도 옛 리포트는 남는다
    //
    // ⚠️ **하던 것이 있으면 곧바로 안 지운다.** 예전에는 이 일이 요약 아래
    // 작은 글자였다 — 크기로 잘못 눌리는 것을 막고 있었다. 넷이 나란히 서는
    // 지금은 크기가 아니라 **걸음**으로 막는다
    {
      key: 'new',
      label: t.newGame,
      group: 'main',
      // ⚠️ **리포트를 아직 읽는 중이면 아무 일도 안 한다.** 그 사이(`report === undefined`)에는 하던 것이 있는지 몰라
      // 확인 창 없이 곧바로 지우는 갈래로 갔다 — 타이틀이 뜨자마자 누른 Enter가 리포트를 지웠다(실측 2026-10-17 · 칸 21
      // 재대결 엔딩 뒤 다시 켜진 타이틀에서 연타가 새 모험으로 들어갔다). 커서는 읽은 뒤 「이어하기」로 옮겨진다
      //
      // ⚠️ **못 읽는 리포트도 「하던 것」이다.** `hasSave`만 보면 미래 판·스키마를 어긴 리포트가 있는 사람의
      // Enter 한 번이 확인 없이 `resetSave()`로 갔다 (실측 2026-10-25 · 칸의 리포트가 지워지고 백업 한 칸만 남음)
      //
      // ⚠️ **자동 저장도 「하던 것」이고, 그것도 읽은 뒤에 정한다** (`needsNewConfirm` · `slotsRead` · REPAIR §181).
      // 리포트 없이 자동 저장만 있는 사람의 Enter 한 번이 확인 없이 그 자동 저장을 지웠다(코드로 따진 것이다)
      go: () => { if (!slotsRead) return; if (needsNewConfirm(hasSave, unreadable !== null, newerAuto)) askNew(); else go(true) },
    },
    {
      key: 'continue',
      // ⚠️ **여기는 롬 글을 안 쓴다.** 한동안 `MAIN_MENU.continue_`를 썼는데,
      // 나란히 선 넷 중 하나만 롬에서 오면 **그 칸만 롬 지역판을 따라간다** —
      // 일본어 롬으로 설치한 사람의 차림표에 「冒険をつづける」 하나가 섞인다.
      // 요약 넷(주인공·시간·도감·배지)은 그대로 롬 글이다. 그쪽은 게임 안의
      // 말이고 이쪽은 앱 껍데기의 말이다
      label: t.continue_,
      group: 'main',
      // ⚠️ **리포트가 없어도 자동 저장이 있으면 눌린다** — 그 사람에게 이을 것은 그 자동 저장 하나다. 리포트도 있고 더
      // 최근인 자동 저장도 있으면 곧바로 리포트로 안 간다: 한 번 묻는다(`askContinue`). 한때는 그 자동 저장을 여는 길이
      // 줄 2의 마우스 링크뿐이라 키보드로는 못 골랐다 (Tab은 `guardTitleShell`이 막는다)
      off: continueTo === 'none',
      go: () => {
        if (!slotsRead) return
        if (continueTo === 'report') go(false)
        else if (continueTo === 'auto') goAuto()
        else if (continueTo === 'ask') askContinue()
      },
    },
    // ⚠️ **리포트가 없어도 보인다.** 새 브라우저·새 기계에서 파일을 들고 온
    // 사람에게는 이 둘이 유일한 입구인데, "리포트가 있을 때만"으로 두면
    // 그 사람에게는 아무 데도 없다 (IMPORT.md §11)
    //
    // ⚠️ **이름은 「리포트」가 아니라 「세이브 파일」이다.** 게임 안에서는 원작
    // 말대로 리포트지만, 이 둘이 다루는 것은 디스크에 놓이는 `.rpsave` **파일**
    // 이고 여기는 아직 게임 밖이다 — 처음 온 사람에게는 그쪽이 읽힌다
    //
    // ⚠️ **눈에는 짧게, 이름은 옛 것 그대로.** 「세이브 파일」 묶음 이름표가 위에 서므로 칸 글은 「내보내기」 · 「불러오기」다.
    // 접근 이름(`aria-label`)이 계약이다 (하네스가 옛 이름으로 찾는다)
    { key: 'backup', label: t.export_, shown: t.exportShort, name: t.export_, group: 'files', go: backup },
    { key: 'load', label: t.import_, shown: t.importShort, name: t.import_, group: 'files', go: () => { filePicker.current?.click() } },
    // ⚠️ **급하지 않은 넷은 한 겹 안이다** (`MoreMenu`). 설정·패치노트·버그
    // 제보·다른 게임을 여기 나란히 세우면 차림표가 여덟이 되는데, 하러 온 일은
    // 위의 넷이다. **빼는 것이 아니라 접는 것이다** — 게임을 열기 전에 설정을
    // 볼 길은 그대로 있고, 여기서 나가는 길도 여전히 차림표 안에 있다.
    //
    // ⚠️ **점을 이 칸이 대신 진다.** 패치노트가 안쪽으로 들어갔으므로, 안 본
    // 판이 있다는 표시는 밖에 있는 이 칸에 떠야 한다 — 안 그러면 창을 열지
    // 않는 사람에게 새 소식이 영영 안 보인다
    // 「더보기」를 다시 누르면 닫힌다
    { key: 'more', label: t.more, group: 'more', dot: newPatch,
      go: () => {
        // ⚠️ **열 때 다른 뜨는 창을 닫는다.** 확인 창이 뜬 채 더보기가 열리면 두 창이 같은 자리에 겹친다
        if (!showMore) {
          setConfirmNew(false); setConfirmContinue(false); setPending(null); setConfirmRestore(false); setNotice(null)
        }
        setShowMore(!showMore)
      },
    },
  ]

  /**
   * 설치 화면으로 가는 길 — **평소에는 안 세운다.**
   *
   * ⚠️ 여기까지 왔다는 것이 곧 설치가 온전하다는 뜻이라(부팅이 `installReady`를
   * 통과해야 타이틀이 열린다) 다시 설치할 일이 없다. 늘 세워 두면 쓸 일 없는
   * 단추가 하나 서 있고, 하필 그 끝이 에셋을 지우는 화면이다.
   *
   * ⚠️ **그런데 딱 한 자리에서 필요하다.** 위 `watchIntegrity`가 뒤에서 훑다가
   * 어긋난 파일을 만나는 때다 — persist가 거부된 채 공간이 모자라면 브라우저가
   * 설치본을 조용히 되찾아 간다 (e2e ㉔). 그때는 기록이 `ready`라 부팅은
   * 통과하는데 실제 파일이 깨져 있고, 이 길이 없으면 사이트 데이터를 통째로
   * 지우는 수밖에 없다 — 그러면 리포트까지 같이 날아간다.
   *
   * 그래서 **경고가 떴을 때만** 그 경고를 고치는 길로 선다
   */
  if (assetBroken) {
    entries.push({
      key: 'import',
      label: t.repair,
      group: 'more',
      go: () => { setImporting(true) },
    })
  }

  /**
   * 백업에서 되찾는 길 — **남겨 둔 것이 있을 때만 선다** (REPAIR.md §10).
   *
   * ⚠️ **늘 세워 두지 않는다.** 이 슬롯은 지우거나 덮기 직전에만 생긴다
   * (`backupBeforeOverwrite`) — 한 번도 그런 적이 없는 사람에게는 누를 것이
   * 없는 단추이고, 하필 그 이름이 「되찾기」라 잃은 것이 있다는 인상만 준다.
   * 「어긋난 에셋 다시 만들기」와 같은 잣대다.
   *
   * ⚠️ **못 읽는 백업에도 선다.** 그때 할 일이 되찾기가 아니라 **파일로 받아
   * 두기**로 바뀔 뿐이고, 감추면 그 사람에게는 남은 한 벌이 아예 없는 것이 된다
   */
  if (kept !== null && kept.kind !== 'none') {
    entries.push({
      key: 'restore',
      label: t.restore,
      group: 'more',
      go: askRestore,
    })
  }

  const [cursor, setCursor] = useState(0)
  /** 사람이 커서를 한 번이라도 옮겼는가. 옮겼으면 우리가 도로 뺏지 않는다 */
  const moved = useRef(false)
  /**
   * 리포트가 있으면 커서를 「이어하기」에 둔다.
   *
   * ⚠️ **첫 칸이 「시작」이라 그렇다.** 타이틀이 뜨자마자 Enter를 누르는 사람이
   * 있는데, 그 자리에 「시작」이 있으면 하던 모험이 지워진다 — 지우기 전에
   * 백업을 뜨긴 하지만(`go`) 그건 되돌리는 길이지 안 겪는 것이 아니다.
   * 리포트는 비동기로 오므로 온 뒤에 옮긴다.
   *
   * 자동 저장만 있는 사람도 같다 — 그 자리의 「시작」은 그 자동 저장을 지운다
   */
  const canContinue = continueTo !== 'none'
  useEffect(() => {
    if (!canContinue || moved.current) return
    const at = entries.findIndex((e) => e.key === 'continue')
    if (at >= 0) setCursor(at)
    // entries는 매 렌더 새로 만들어지므로 의존성에 넣지 않는다 — 넣으면 사람이
    // 커서를 옮긴 직후에도 이 효과가 다시 돌아 도로 끌어온다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canContinue])
  // ⚠️ **버튼이 가로로 놓인다** (`titleScreen.css`의 `menu`가 `flex-direction: row`).
  // 한동안 ↑↓만 묶여 있어서, 나란히 놓인 것을 보고 ←→를 누르면 아무 일도 안
  // 일어났다. 네 방향을 다 받는다
  const move = (delta: number): void => {
    moved.current = true
    setCursor((c) => clampCursor(c, delta, entries.length))
  }
  /** 타이틀 위에 다른 화면이 떠 있다 — 그쪽이 키를 먼저 받는다 */
  const overlay = menuTop !== null || importing || showPatch || showBug || showDiff || showMore
  const askingRestore = confirmRestore && kept !== null && kept.kind !== 'none'
  /**
   * 확인 창이 떠 있다 — 키는 그 창의 것이다 (`TitleConfirm`).
   *
   * ⚠️ **차림표 키를 같이 켜 두지 않는다.** 한때 확인 창이 떠도 ←→·Z가 뒤의
   * 차림표를 움직이고 눌렀다 — 「시작」에서 Z를 다시 누르면 같은 창만 또 열리고,
   * →로 「이어하기」에 가서 Z를 누르면 창이 뜬 채로 게임에 들어갔다
   */
  const asking = confirmNew || confirmContinue || pending !== null || askingRestore
  useMenuKeys({
    left: () => { move(-1) },
    right: () => { move(1) },
    up: () => { move(-1) },
    down: () => { move(1) },
    confirm: () => { entries[cursor]?.go() },
  }, !overlay && !asking)

  /** 고른 칸 — 금 띠가 이 칸의 자리와 폭으로 미끄러진다. 칸 폭이 제각각이라 그린 뒤에 잰다 */
  const cursorKey = entries[cursor]?.key
  const [band, setBand] = useState<{ x: number, w: number } | null>(null)
  const [measured, setMeasured] = useState(0)
  useLayoutEffect(() => {
    const el = cursorKey === undefined ? undefined : buttonEls.current.get(cursorKey)
    if (!el) return
    setBand((b) => (b !== null && b.x === el.offsetLeft && b.w === el.offsetWidth
      ? b
      : { x: el.offsetLeft, w: el.offsetWidth }))
    // 언어를 바꾸면 칸 폭이 다 바뀐다
  }, [cursorKey, entries.length, measured, front])
  // 글꼴이 늦게 오거나 창 크기가 바뀌어 칸 폭이 변해도 따라간다
  useEffect(() => {
    const node = bar.current
    if (!node || typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(() => { setMeasured((n) => n + 1) })
    watch.observe(node)
    for (const el of buttonEls.current.values()) watch.observe(el)
    return () => { watch.disconnect() }
  }, [entries.length])

  // ⚠️ **알림은 그 알림이 난 칸에 고정한다.** 커서를 따라다니면 읽던 말풍선이 옮겨 다닌다. 커서가 움직이거나 몇 초 지나면 지운다
  const [noticeKey, setNoticeKey] = useState<string | null>(null)
  useEffect(() => {
    if (notice === null) { setNoticeKey(null); return }
    setNoticeKey(cursorKey ?? null)
    const timer = window.setTimeout(() => { setNotice(null) }, NOTICE_MS)
    return () => { window.clearTimeout(timer) }
    // 알림이 새로 날 때만 — 커서가 움직여도 이 효과가 다시 돌면 칸이 따라다닌다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice])
  useEffect(() => {
    if (noticeKey !== null && cursorKey !== noticeKey) setNotice(null)
  }, [cursorKey, noticeKey])

  /** 뜨는 창이 꼭지로 가리킬 칸 */
  const anchorOf = (key: string): HTMLElement | null => buttonEls.current.get(key) ?? null

  // ⚠️ **뜨는 창은 사람이 부른 것에 한한다.** 확인 창 셋은 서로 겹치지 않고(`askNew` 등), 알림은 방금 누른 칸에 붙는다.
  // 못 읽는 리포트와 어긋난 에셋은 **그 일을 고치는 칸에 커서가 있을 때만** 자세한 안내가 선다 — 기본 상태는 그림을 안 가린다
  const confirmAnchor = askingRestore ? 'restore' : pending ? 'load' : confirmNew ? 'new' : confirmContinue ? 'continue' : null
  const showUnreadable = unreadable !== null && cursorKey === 'backup'
  const showBroken = assetBroken && cursorKey === 'import'
  const callout = confirmAnchor !== null || notice !== null || showUnreadable || showBroken
  const calloutAnchor = confirmAnchor ?? (notice !== null ? noticeKey : null) ?? cursorKey ?? null

  /** 도감에서 본 수. 목록이 아직 없으면 null이다 */
  const seen = report ? titleSeen(dexLists, report) : null
  const keptSeen = kept?.kind === 'ok' ? titleSeen(dexLists, kept.save) : null
  const gendered = report?.trainer.gender === 'girl' ? css.female : css.male

  return (
    <div className={css.wrap}>
      {leaving && <WorldCover />}
      <div className={`${css.head} ${frontShell}`}>
        <div className={css.ground} />
        {/*
          제목은 배경 그림(`assets/radiant-platinum-intro.png`)이 들고 있다.
          여기 있는 것은 **읽히기 위한** 제목이다 — `crest`가 화면에서만
          걷어내므로 스크린 리더와 문서에는 남는다.

          ⚠️ 예전에 제목 위에 `POKÉMON`을 얹어 두었다. 그건 공식 로고가 놓이는
          자리와 같은 배치고, 화면에 안 보이더라도 문서에는 남아 검색과 스크린
          리더에 그대로 읽힌다. 뺐다 (COPYRIGHT.md §11)
        */}
        <div className={css.crest}>
          <h1>Radiant Platinum</h1>
          <span>{t.unofficial}</span>
        </div>

        {/*
          ⚠️ **눈에 띄는 자리여야 한다** (COPYRIGHT.md §11). `crest`는 화면에서 걷어냈으므로 거기 넣으면 문서에만 있고
          화면에는 없다 — 그건 "표시했다"가 아니다. 그림 위쪽 창에 둔다.
        */}
        {/*
          ⚠️ **줄여도 다섯 가지는 다 남는다** (COPYRIGHT.md §11): 비공식·비제휴 ·
          상표는 권리자의 것 · 적법 보유분만 · 서버는 안 받고 안 저장한다 ·
          무료·비영리·직접 가진 파일이 허가를 뜻하지 않는다. 문장을 붙여 두 줄로
          접었다. 「BYOR」는 줄임말을 아는 사람에게만 읽혀서 풀어 쓴다
        */}
        <p className={css.disclaimer}>
          {t.disclaimer}
          <br />
          {t.disclaimerData}
        </p>
        {/* 앞 화면의 언어. 키로는 「더보기」의 같은 칸으로 바꾼다 */}
        <div className={css.language}><FrontLanguage tabbable={false} /></div>

        <div className={css.stage}><div className={css.sky} /></div>

        <div className={confirmAnchor !== null ? `${css.dock} ${css.dimmed}` : css.dock}>
          <div className={css.row1}>
            {/* ⚠️ **`radiogroup`을 쓰지 않는다** — 하네스의 「첫 radiogroup」은 시작 메뉴다 (SYSTEM §2.3). 줄은 `toolbar`다 */}
            <div ref={bar} className={css.bar} role="toolbar" aria-label={t.toolbar}>
              <span
                className={pickBand.x}
                aria-hidden
                style={band === null ? { display: 'none' } : { transform: `translateX(${String(band.x)}px)`, width: band.w }}
              />
              {entries.map((entry, i) => {
                const prev = entries[i - 1]
                const grouped = prev !== undefined && prev.group !== entry.group
                return (
                  <Fragment key={entry.key}>
                    {grouped && <span className={css.sep} aria-hidden />}
                    {entry.key === 'backup' && <span className={css.groupLabel} aria-hidden>{t.saveFile}</span>}
                    <button
                      ref={(node) => {
                        if (node) buttonEls.current.set(entry.key, node)
                        else buttonEls.current.delete(entry.key)
                      }}
                      type="button"
                      className={[
                        css.item,
                        entry.group === 'main' ? css.itemMain : '',
                        i === cursor ? css.itemOn : '',
                      ].filter(Boolean).join(' ')}
                      disabled={entry.off}
                      // ⚠️ **접근 이름이 계약이다** — 「시작」 · 「이어하기」는 `exact`로 찾고, 파일 둘은 옛 이름을 지킨다
                      {...(entry.name !== undefined ? { 'aria-label': entry.name } : {})}
                      onClick={entry.go}
                      onPointerMove={(e) => {
                        if (!pointerMoved(e) || i === cursor) return
                        moved.current = true
                        setCursor(i)
                        if (entry.key === 'new') prefetchGameChunk()
                      }}
                      // ⚠️ **포커스가 커서를 데려온다.** 브라우저 포커스 링은 걷었으므로(`item`) Tab으로 옮긴 자리도
                      // 금 띠가 가리킨다
                      onFocus={() => { moved.current = true; setCursor(i) }}
                    >
                      {entry.shown ?? entry.label}
                      {entry.dot === true && <span className={css.dot} aria-label={t.news} />}
                    </button>
                  </Fragment>
                )
              })}
              <input
                ref={filePicker}
                type="file"
                accept={PORTABLE_EXT}
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  // 같은 파일을 두 번 고를 수 있어야 한다 — 값을 안 비우면 두 번째
                  // change 이벤트가 아예 안 온다
                  e.target.value = ''
                  if (file) pickFile(file)
                }}
              />
            </div>

            {/*
              판 표시 — 줄 1 오른쪽 끝에 작게. **값은 `package.json` 하나에서 온다**
              (`vite.config`의 `__APP_VERSION__` → `APP_VERSION`). 손으로 또 적지 않는다.

              ⚠️ **누르면 패치노트가 열린다.** 키로 가는 길은 따로 안 낸다 — 커서가 이 칸까지 돌면 「무엇부터 하나」가
              흐려진다. 키로는 「더보기」 → 「패치노트」가 같은 창을 연다. 그래서 Tab도 안 받는다(`tabIndex`)
            */}
            <button
              type="button"
              className={css.version}
              tabIndex={-1}
              title={t.patchNotes}
              aria-label={t.openPatchNotes(APP_VERSION)}
              onClick={() => { setShowPatch(true); setNewPatch(false) }}
            >
              {`v${APP_VERSION}`}
            </button>
          </div>

          {/* 줄 2 — 이어하기 칸의 사정. 읽는 중(`undefined`)이면 비워 두되 높이는 유지한다 */}
          <div className={css.row2}>
            {report ? (
              <dl className={css.summary}>
                <div className={css.pair}>
                  <dt>{at(MAIN_MENU.player, t.player)}</dt>
                  <dd className={gendered}>{report.trainer.name || t.noName}</dd>
                </div>
                <div className={css.pair}>
                  <dt>{at(MAIN_MENU.playtime, t.playtime)}</dt>
                  <dd>{clock(report.trainer.playtimeMs)}</dd>
                </div>
                {/* ⚠️ **도감을 받기 전에는 이 쌍이 없다** (원작 `main_menu.c:733`). 수는 **본 수**다 (`Pokedex_CountSeen`) */}
                {hasPokedex(report.flags) && seen !== null && (
                  <div className={css.pair}>
                    <dt>{at(MAIN_MENU.dex, t.dex)}</dt>
                    <dd>{t.dexCount(seen)}</dd>
                  </div>
                )}
                <div className={css.pair}>
                  <dt className={css.hiddenLabel}>{at(MAIN_MENU.badges, t.badges)}</dt>
                  <dd>
                    <BadgeRail badges={report.badges} size={26} />
                    {t.badgeCount(countBadges(report.badges))}
                  </dd>
                </div>
              </dl>
            ) : (
              /*
                ⚠️ **왜 못 누르는지를 적는다.** 흐리게만 두면 눌러 보고 나서야 없다는 걸 알게 된다. `undefined`는 아직 읽는
                중이라 아무 말도 하지 않는다.

                ⚠️ **남겨 둔 한 벌이 있으면 그 말을 여기서 한다.** 리포트가 없는 사람이 바로 그 한 벌을 찾는 사람이다.
                ⚠️ **못 읽는 리포트가 있으면 「없습니다」라고 안 한다.** 「있는데 못 읽는다」를 말하는데 「없다 — 「시작」으로…」를
                같이 띄우면 남은 리포트를 덮는 길로 이끈다
                ⚠️ **자동 저장만 있을 때도 「없습니다 — 「시작」으로…」라고 안 한다** (REPAIR §181). 그 「시작」이 바로 그 자동
                저장을 지우는 길이다. 이을 것이 있다는 것과 어느 단추인지를 적는다. 자동 저장 칸을 읽기 전에는 말을 미룬다
              */
              report === null && autoState !== 'reading' && (
                <p className={css.status}>
                  {unreadable !== null
                    ? t.statusUnreadable
                    : auto !== null
                      ? t.statusAutoOnly
                      : autoState === 'unreadable'
                        ? t.statusAutoStuck
                        : kept !== null && kept.kind !== 'none' ? t.statusBackup : t.statusNone}
                </p>
              )
            )}
            {/*
              ⚠️ **자동 저장은 고르는 사람만 연다.** 리포트보다 더 최근일 때만 선다 — 탭이 죽어 리포트 뒤의 진행을 잃은 사람이
              찾는 길이다. 「이어하기」의 자리를 바꾸지 않는다(그것은 리포트한 자리다) — 다만 이것이 서 있는 동안에는
              「이어하기」도 한 번 묻는다(`askContinue`). 마우스로는 여기서 곧바로 연다
            */}
            {auto !== null && (
              <button
                type="button"
                className={css.autoLink}
                onClick={goAuto}
                aria-label={t.continueAuto}
                title={t.autoNewer(heldLine(auto.trainer, t))}
              >
                <u>{t.continueAuto}</u>{` ${clock(auto.trainer.playtimeMs)}`}
              </button>
            )}
            {/* 조작 안내 — 조작 쪽지(`controlRows`)는 창 폭을 넘어 여기서는 안 쓴다 */}
            <span className={css.keys}><KeyHints text={t.keys} /></span>
          </div>
        </div>

        {callout && calloutAnchor !== null && (
          <PopAbove anchor={anchorOf(calloutAnchor)} width={CALLOUT_W} className={css.callout}>
            {showUnreadable && unreadable !== null && (
              <div className={css.block}>
                <p className={css.blockText}>
                  {t.unreadableReport(explainStored(unreadable, t))}
                  {/* 못 읽는 리포트를 가진 사람이 바로 그 한 벌을 찾는 사람이다 */}
                  {kept !== null && kept.kind !== 'none' ? t.unreadableHasBackup : ''}
                </p>
              </div>
            )}

            {/*
              ⚠️ **덮기 전에 무엇이 덮이는지를 보인다.** 되찾기는 되돌릴 수 없는 일이고, 사람이 알아볼 수 있는 것은
              이름·시간·배지·도감 넷이다.

              ⚠️ **여기서는 아직 아무것도 안 바뀌었다.** 「그만두기」를 누르면 저장된 것도 백업도 손대지 않은 채로 창만 닫힌다
            */}
            {askingRestore && (
              <div className={css.block}>
                {kept.kind === 'unreadable' ? (
                  <>
                    <p className={css.blockText}>
                      {t.backupUnreadable(kept.why)}
                    </p>
                    <TitleConfirm
                      key="unreadable"
                      enabled={!overlay}
                      initial="cancel"
                      onCancel={() => { setConfirmRestore(false) }}
                      choices={[
                        { key: 'file', label: t.backupFile, go: saveBackupFile },
                        { key: 'cancel', label: t.cancel, go: () => { setConfirmRestore(false) } },
                      ]}
                    />
                  </>
                ) : (
                  <>
                    <p className={css.blockText}>
                      {`${t.backupHeld(heldLine(kept.save.trainer, t))} · ${t.backupBadges(countBadges(kept.save.badges))}`}
                      {keptSeen === null ? '\n' : ` · ${t.backupDex(keptSeen)}\n`}
                      {kept.migrated ? t.backupMigrated : ''}
                      {report ? t.backupOverwrites(heldLine(report.trainer, t)) : t.backupNoReport}
                      {/* ⚠️ **이것을 「외부 백업」이라고 말하지 않는다.** 같은 브라우저 안의 한 벌이라 사이트 데이터를
                          지우면 같이 사라진다 (`state/report.ts`의 `backupReport`) */}
                      <span className={css.warn}>
                        {t.backupLocal}
                      </span>
                    </p>
                    {/* ⚠️ **커서는 「그만두기」에서 시작한다.** 되찾기는 지금 리포트를 덮는다 — 창을 연 Enter를 길게 누르면
                        그 반복이 곧바로 덮는다 */}
                    <TitleConfirm
                      key="ok"
                      enabled={!overlay}
                      initial="cancel"
                      onCancel={() => { setConfirmRestore(false) }}
                      choices={[
                        { key: 'restore', label: t.backupConfirm, go: bringBack },
                        { key: 'file', label: t.backupFile, go: saveBackupFile },
                        { key: 'cancel', label: t.cancel, go: () => { setConfirmRestore(false) } },
                      ]}
                    />
                  </>
                )}
              </div>
            )}

            {pending && (
              <div className={css.block}>
                <p className={css.blockText}>
                  {`${pending.envelope.summary.trainer || t.noName} · `}
                  {`${clock(pending.envelope.summary.playtimeMs)} · `}
                  {t.importSaved(stamp(pending.envelope.createdAt) ?? t.unknownTime)}
                  {pending.migrated ? t.importMigrated : ''}
                  {/* ⚠️ **막지 않고 알린다** (`compareContract`). 무엇이 다른지에 따라 플레이어가 보게 될 것이 다르다 —
                      내부 말(「콘텐츠 계약」)로 뭉치지 않는다 */}
                  {pending.contract !== 'same' && (
                    <span className={css.warn}>
                      {pending.contract === 'other-locale'
                        ? t.importOtherLocale
                        : t.importOtherData}
                    </span>
                  )}
                  {pending.contract !== 'same' ? '\n' : ''}
                  {t.importKeeps}
                </p>
                <TitleConfirm
                  enabled={!overlay}
                  initial="cancel"
                  onCancel={() => { setPending(null) }}
                  choices={[
                    { key: 'bring', label: t.importConfirm, go: bringIn },
                    { key: 'cancel', label: t.cancel, go: () => { setPending(null) } },
                  ]}
                />
              </div>
            )}

            {/* ⚠️ **되돌릴 수 없는 일 앞에 걸음을 하나 둔다.** 지우기 전에 파일로 받아 두긴 하지만(`resetSave`), 그건
                되돌리는 길이지 안 겪는 것이 아니다 — 브라우저가 그 받기를 막을 수도 있다 */}
            {confirmNew && (
              <div className={css.block}>
                <p className={css.blockText}>
                  {newConfirmText({
                    report: report ? { name: report.trainer.name, playtimeMs: report.trainer.playtimeMs } : null,
                    unreadable: unreadable !== null,
                    auto: auto !== null ? { name: auto.trainer.name, playtimeMs: auto.trainer.playtimeMs } : null,
                    autoStuck: autoState === 'unreadable',
                  }, t)}
                </p>
                {/* ⚠️ **커서는 「그만두기」에서 시작한다.** 이 창은 「시작」에서 Enter로 열린다 — 그 Enter를 길게 누르고
                    있으면 반복 키가 곧바로 리포트를 지운다 */}
                <TitleConfirm
                  enabled={!overlay}
                  initial="cancel"
                  onCancel={() => { setConfirmNew(false) }}
                  choices={[
                    { key: 'new', label: t.newConfirm, go: () => { setConfirmNew(false); go(true) } },
                    { key: 'cancel', label: t.cancel, go: () => { setConfirmNew(false) } },
                  ]}
                />
              </div>
            )}

            {/*
              ⚠️ **리포트에서 이으면 더 최근인 자동 저장이 덮인다** (REPAIR §181). 필드에 들어서면 다음 자동 저장이 그 칸에
              리포트 갈래의 판을 쓴다 — 탭이 죽어 타이틀로 돌아온 사람이 평소처럼 「이어하기」를 누르면, 되찾으려던 진행이
              물음 없이 사라진다. 그래서 여기서 한 번 고르게 한다. 「이어하기는 리포트한 자리」는 그대로다: 리포트가 더
              최근이면 이 창은 안 뜬다.

              커서는 「자동 저장에서 이어하기」에서 시작한다 — 이 창이 뜨는 사람이 찾는 것이 대개 그쪽이고, 그쪽은 아무것도
              안 덮는다(리포트 칸은 그대로다). 못 읽는 자동 저장이면 열 수가 없으므로 그 줄이 없고 커서는 「그만두기」다
            */}
            {confirmContinue && (
              <div className={css.block}>
                <p className={css.blockText}>
                  {`${auto !== null ? t.autoNewer(heldLine(auto.trainer, t)) : t.autoNewerStuck}\n`}
                  {t.autoOverwrite}
                </p>
                <TitleConfirm
                  key={auto !== null ? 'auto' : 'stuck'}
                  enabled={!overlay}
                  initial={auto !== null ? 'auto' : 'cancel'}
                  onCancel={() => { setConfirmContinue(false) }}
                  choices={[
                    ...(auto !== null
                      ? [{ key: 'auto', label: t.continueAuto, go: () => { setConfirmContinue(false); goAuto() } }]
                      : []),
                    { key: 'report', label: t.continueReport, go: () => { setConfirmContinue(false); go(false) } },
                    { key: 'cancel', label: t.cancel, go: () => { setConfirmContinue(false) } },
                  ]}
                />
              </div>
            )}

            {notice !== null && (
              <div className={css.block}>
                <p className={css.blockText}>{notice}</p>
              </div>
            )}

            {/* 뒤에서 훑다(또는 설정의 「에셋 확인」이) 어긋난 것을 만났을 때. 화면을 막지 않는다 — 멀쩡한 그룹은 그대로
                열리고, 깨진 그룹을 실제로 읽을 때 그 자리에서 선다 */}
            {showBroken && (
              <div className={css.block}>
                <p className={css.blockText}>
                  {rechecking ? t.rechecking : (
                    <>
                      <span className={css.warn}>
                        {t.brokenFiles(integrity.broken.length)}
                      </span>
                      {integrity.groups.length > 0 && brokenNames !== '' ? `: ${brokenNames}` : ''}
                      {t.brokenNext}
                    </>
                  )}
                </p>
              </div>
            )}
          </PopAbove>
        )}
      </div>

      {/*
        ⚠️ **지연 화면마다 청크 경계를 따로 둔다** (`ChunkBoundary`). 안 두면 맨 바깥
        경계(`main.tsx`)가 받아서 앱이 통째로 내려가고 화면 전체가 창 하나가 된다 —
        「더보기」 하나를 못 받았을 뿐인데 타이틀이 사라진다. 여기서 받으면 타이틀은
        안 내려가고 그 위에 창이 서며, 창이 **어느 화면을 못 받았는지**를 적는다.
        청크 실패가 아닌 오류는 경계가 그대로 위로 넘긴다
      */}
      {menuTop === 'options' && (
        <ChunkBoundary where="options">
          <Suspense fallback={null}>
            <OptionsScreen />
          </Suspense>
        </ChunkBoundary>
      )}

      {importing && (
        <ChunkBoundary where="install">
          <Suspense fallback={null}>
            {/* ⚠️ **다 고쳤으면 스스로 닫힌다.** 설치 화면은 「끝나면 넘어갑니다」라고
                말하는데 여기에 `onReady`가 없어서 다 끝나도 그 화면이 그대로 남았다 */}
            <ImportWizard
              onClose={closeWizard}
              onReady={() => { setNotice(t.repaired); closeWizard() }}
            />
          </Suspense>
        </ChunkBoundary>
      )}

      {showPatch && (
        <ChunkBoundary where="patch">
          <Suspense fallback={null}>
            <PatchNotes onClose={() => { setShowPatch(false) }} />
          </Suspense>
        </ChunkBoundary>
      )}

      {showDiff && (
        <ChunkBoundary where="differences">
          <Suspense fallback={null}>
            <Differences onClose={() => { setShowDiff(false) }} />
          </Suspense>
        </ChunkBoundary>
      )}

      {showBug && (
        <ChunkBoundary where="bug">
          <Suspense fallback={null}>
            <BugReport onClose={() => { setShowBug(false) }} />
          </Suspense>
        </ChunkBoundary>
      )}

      {/* ⚠️ **여는 창마다 「더보기」를 닫는다.** 겹쳐 두면 X를 두 번 눌러야
          타이틀로 돌아오고, 뒤에 깔린 창이 어두워진다 */}
      {showMore && (
        <ChunkBoundary where="more">
          <Suspense fallback={null}>
            <MoreMenu
              newPatch={newPatch}
              anchor={anchorOf('more')}
              onOptions={() => { setShowMore(false); useMenuStore.getState().open('options') }}
              onPatchNotes={() => { setShowMore(false); setShowPatch(true); setNewPatch(false) }}
              onDifferences={() => { setShowMore(false); setShowDiff(true) }}
              onBugReport={() => { setShowMore(false); setShowBug(true) }}
              onClose={() => { setShowMore(false) }}
            />
          </Suspense>
        </ChunkBoundary>
      )}
    </div>
  )
}

/** 저장된 리포트를 왜 못 읽는가. 사용자가 할 일이 갈리므로 뭉치면 안 된다 */
type StoredFault = 'too-new' | 'unsupported-old' | 'invalid'

function explainStored(kind: StoredFault, t: TitleWords): string {
  switch (kind) {
    case 'too-new': return t.storedNewer
    case 'unsupported-old': return t.storedOlder
    case 'invalid': return t.storedMismatch
  }
}

interface ConfirmChoice {
  key: string
  label: string
  go: () => void
}

/**
 * 타이틀의 확인 창 고를 것 — **키로도 답한다.**
 *
 * ⚠️ **한때 마우스로만 답할 수 있었다.** 단추가 맨 `<button>`뿐이었는데 메뉴 키
 * (`useMenuKeys`)가 Enter·Space·Z를 캡처 단계에서 가져가므로 Tab으로 포커스를
 * 옮겨도 단추에 안 닿았다. 그래서 「더보기」(`MoreMenu`)처럼 창이 제 커서를
 * 든다: ←↑·→↓로 고르고 Z·Enter로 누르고 X·Esc로 그만둔다.
 *
 * 줄이 세로로 서고 금 띠 하나가 미끄러진다. 글자 `▶`는 없다 — 단추의 이름은 글자 그대로다.
 * `initial`은 커서가 처음 놓일 칸의 `key`다
 */
function TitleConfirm({ choices, initial, onCancel, enabled }: {
  choices: readonly ConfirmChoice[]
  initial: string
  onCancel: () => void
  /** 다른 화면이 위에 떠 있으면 끈다 — 그쪽이 키를 먼저 받는다 */
  enabled: boolean
}) {
  const [cursor, setCursor] = useState(() => Math.max(0, choices.findIndex((c) => c.key === initial)))
  const step = (delta: number): void => { setCursor((c) => clampCursor(c, delta, choices.length)) }
  useMenuKeys({
    left: () => { step(-1) },
    up: () => { step(-1) },
    right: () => { step(1) },
    down: () => { step(1) },
    confirm: () => { choices[cursor]?.go() },
    cancel: onCancel,
  }, enabled)

  return (
    <div className={css.choices}>
      <span className={pickBand.y} aria-hidden style={bandAt('y', cursor)}>
        <span className={caret} />
      </span>
      {choices.map((choice, i) => (
        <button
          key={choice.key}
          type="button"
          className={i === cursor ? `${css.choice} ${css.choiceOn}` : css.choice}
          onClick={choice.go}
          // 마우스와 키 커서를 **같은 표시**로 둔다 — 차림표와 같은 잣대다
          onPointerMove={(e) => { if (pointerMoved(e)) setCursor(i) }}
          onFocus={() => { setCursor(i) }}
        >
          {choice.label}
        </button>
      ))}
    </div>
  )
}

/** ISO 시각을 그 기계의 시각으로. 파일을 고른 사람이 보는 것은 자기 시계다 */
function stamp(iso: string): string | null {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? null : at.toLocaleString()
}

/** `HH:MM`. 원작 요약창도 시·분까지만 보여준다 */
function clock(ms: number): string {
  const minutes = Math.floor(ms / 60000)
  return `${String(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, '0')}`
}

/**
 * 도감의 본 수. 원작 요약은 **본 수**를 센다.
 *
 * 게임 안과 같은 셈이다 — 전국도감 전에는 신오 목록 안의 것만 센다(`dexCounts`). 비트를 통째로 세던 동안은 같은 리포트가
 * 리포트 창에서 17마리, 여기서 19마리였다. 목록은 설치된 자료에서 오므로 아직 없으면 수를 안 말한다(`null`)
 */
export function titleSeen(lists: DexLists | null, save: Pick<SaveData, 'pokedex' | 'nationalDex'>): number | null {
  return lists === null ? null : dexCounts(lists, save.nationalDex, save.pokedex).seen
}

export function countBadges(mask: number): number {
  let n = 0
  for (let i = 0; i < 8; i++) if (mask & (1 << i)) n++
  return n
}

/** 포켓몬 도감을 받았는가 (`FLAG_HAS_POKEDEX`). 받기 전에는 요약에 도감 쌍이 없다 (원작 `main_menu.c:733`) */
export function hasPokedex(flags: Uint8Array): boolean {
  const byte = flags[FLAG_HAS_POKEDEX >> 3]
  return byte !== undefined && (byte & (1 << (FLAG_HAS_POKEDEX & 7))) !== 0
}
