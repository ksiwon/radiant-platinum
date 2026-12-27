// 라우터 — Canvas는 라우트 트리 *위* (PLAN §3.3). 라우트는 DOM 오버레이만 렌더한다.
//
// 코드 스플리팅 (PLAN §10.4): three.js와 엔진은 이 모듈의 정적 그래프에 들어오면 안 된다.
// 타이틀 화면은 three.js 없이 뜨고, 게임 청크는 /play 진입 시점에 지연 로드된다.
// 한번 마운트되면 라우트가 바뀌어도 언마운트하지 않으므로 영속 Canvas 불변식은 유지된다.
import { type ComponentType, lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router'
import { TitleScreen } from '../ui/screens/TitleScreen'
import { ZoneBanner } from '../ui/hud/ZoneBanner'
import { dayTheme } from '../ui/theme/day.css'
import { installAudioUnlock } from '../engine/audio/unlock'
import { useMenuStore } from '../state/menuStore'
import { useSessionStore } from '../state/sessionStore'
import { RECOVERY_TIMEOUT_MS, useRendererStore } from '../state/rendererStore'
import { SceneBoundary } from '../ui/screens/SceneBoundary'
import { ChunkBoundary } from '../ui/screens/ChunkBoundary'
import { WorldCover } from '../ui/screens/WorldCover'
import { markMap, markMenu, markScene } from './sceneMark'
import { armRecoveryTimeout } from './recoveryTimer'
import { isReadOnlyTab, subscribeWriter } from '../state/writerLock'

const Stage = lazy(() => import('../scene/Stage').then((m) => ({ default: m.Stage })))
// ⚠️ **배틀 화면도 지연이다.** 늘 그려 두면(안에서 null을 내더라도) 배틀 UI
// 서른 모듈이 타이틀 첫 화면에 실린다. 켜지는 순간은 `battleStore`가
// `sessionStore.battleScreen`으로 알려 준다
const BattleScreen = lazy(() =>
  import('../ui/battle/BattleScreen').then((m) => ({ default: m.BattleScreen })))
const PlayRoute = lazy(() => import('./PlayRoute').then((m) => ({ default: m.PlayRoute })))
/** 오래 한 판 경고 (`scene/autosave`) — 필드에서만 받는다. 엔진을 끌고 오므로 타이틀 첫 청크에 안 얹는다 */
const PlayNotice = lazy(() => import('../ui/hud/PlayNotice'))
/** 다른 탭이 저장소를 쥐고 있을 때의 한 줄 (`state/writerLock`) — 그때만 받는다 */
const WriterTabNotice = lazy(() => import('../ui/hud/WriterTabNotice'))
// 그래픽 오류 창은 안내 문장이 길고 정상일 때는 null이다 — 첫 화면 예산(PLAN §10.4)에 얹지 않고 오류 상태가 될 때만 받는다
const RendererTrouble = lazy(() =>
  import('../ui/screens/RendererTrouble').then((m) => ({ default: m.RendererTrouble })),
)
// 인트로는 three를 안 쓴다. 그래도 타이틀 청크에 안 넣는 이유는 대사 인쇄기와
// 뱅크 로더를 끌고 오기 때문이다 — "이어하기"로 들어오면 한 번도 안 쓴다
const IntroRoute = lazy(() =>
  import('../ui/intro/IntroScreen').then((m) => ({ default: m.IntroScreen })))

let bootstrapped = false

export function App() {
  const stageMounted = useSessionStore((s) => s.stageMounted)
  const battleUp = useSessionStore((s) => s.battleScreen)
  const readOnlyTab = useSyncExternalStore(subscribeWriter, isReadOnlyTab)
  /**
   * 개발용 연장을 붙이는가 — **개발 서버에서만**이다.
   *
   * ⚠️ **주소로 켜는 손잡이를 두지 않는다.** 켜는 값이 런타임 값이 되는 순간
   * 아래 조각들이 배포물에 실린다 — 안 받을 뿐 거기 있고, 그러면 그것이
   * 뒷문이다. 굽힌 것과 개발 서버가 같은 화면을 안 내는 것은 사실이지만
   * (실측: 같은 떡잎마을이 development 번들에서 콘솔 2,440줄·최저 48fps,
   * 프로덕션에서 2줄·60fps), **배포본을 상대로 상황을 보는 일은 세이브
   * 파일**이 한다 — `saves/`의 여든여섯 벌이고 굽는 자는 `pnpm saves`다.
   *
   * 빌드 상수라 rollup이 이 가지를 통째로 흔들어 낸다
   */
  const devTools = import.meta.env.DEV

  // 지금 무엇이 떠 있는지를 `<html>`에 적어 둔다 — 읽기 전용이고 `data-boot`과
  // 같은 자리다 (`sceneMark.ts`가 왜인지를 적는다)
  const phase = useSessionStore((s) => s.phase)
  const mapId = useSessionStore((s) => s.mapId)
  const menu = useMenuStore((s) => s.top)
  useEffect(() => {
    // ⚠️ 순서가 곧 우선순위다. 배틀 위에도 메뉴가 뜨는 일은 없지만, 메뉴 위에
    // 배틀이 켜지는 일은 있다 (스크립트가 트레이너 배틀을 연다)
    markScene(battleUp ? 'battle' : menu ? 'menu' : phase === 'overworld' ? 'overworld' : 'title')
    markMenu(menu)
    markMap(mapId)
  }, [battleUp, menu, phase, mapId])

  // 장치를 잃으면 **한 번만** 자동으로 다시 세운다 (기획서 §5.2).
  //
  // ⚠️ **여기가 무한 재시도가 되기 제일 쉬운 자리다.** 상한을 넘으면
  // `retry(true)`가 세우지 않고 `failed`로 옮긴다 — 그때부터는 사람이 누른다
  // 자동 저장 · 오래 한 판 경고를 필드에서만 건다 (`scene/autosave` · REPAIR §153)
  useEffect(() => {
    if (phase !== 'overworld') return
    let off: (() => void) | null = null
    let alive = true
    void import('../scene/autosave').then((m) => { if (alive) off = m.installAutosave() })
    return () => { alive = false; off?.() }
  }, [phase])

  const rendererPhase = useRendererStore((s) => s.phase)
  // 그래픽 오류 창을 **첫 live 뒤로는 계속 달아 둔다** (정상일 때는 스스로 null). 오류가 난 뒤에야 지연 청크를 달면
  // Suspense가 내용을 300ms 묶어 두는데(React 19 `FALLBACK_THROTTLE_MS`) 짧은 손실 복구는 0.3초 안에 끝나 창이 한 번도
  // 안 떴다 (2026-10-26 맥 gpu:loss 04 · lost→recovering→live 0.28초). 첫 화면 예산은 그대로다 — 청크는 첫 프레임 뒤에 온다
  const [troubleArmed, setTroubleArmed] = useState(false)
  useEffect(() => {
    if (rendererPhase === 'live') setTroubleArmed(true)
  }, [rendererPhase])
  useEffect(() => {
    if (rendererPhase !== 'lost') return
    useRendererStore.getState().retry(true)
  }, [rendererPhase])

  // 다시 세우기가 **끝나지 않는** 경우 (기획서 §3.5).
  //
  // ⚠️ **「잠시만 기다려 주세요」가 영원히 떠 있으면 사람에게 고를 것이 없다.**
  // 새 렌더러가 서기는 했는데 씬이 영영 첫 프레임을 못 내는 판이 그렇다 —
  // 화면은 창 하나뿐이고 단추도 없다. 시간이 지나면 실패로 옮겨서 **마지막
  // 리포트로 돌아갈 길**을 준다. 여기서 상태를 굽지는 않는다
  //
  // ⚠️ **보이는 동안만 센다** (`recoveryTimer.ts` · REPAIR §184). 숨은 탭은 프레임을 안 돌려 첫 화면이 못 나가므로,
  // 벽시계로만 세면 숨은 채 잃은 장치의 자동 복구가 늘 시간 초과로 끝난다
  useEffect(() => {
    if (rendererPhase !== 'recovering' && rendererPhase !== 'ready') return
    return armRecoveryTimeout(document, RECOVERY_TIMEOUT_MS, () => {
      useRendererStore.getState().markRecoveryTimedOut()
    })
  }, [rendererPhase])

  useEffect(() => {
    if (bootstrapped) return
    bootstrapped = true
    // 오디오 언락은 three를 끌고 오지 않으므로 초기 청크에 남긴다.
    // 타이틀의 "게임 시작" 클릭이 첫 제스처가 되도록 일찍 설치해야 한다 (§11.1).
    installAudioUnlock()
    // 개발용 손잡이(`window.pt`). 배포본에는 **조각째 안 실린다** — 조건이
    // 빌드 상수라 rollup이 이 가지를 통째로 흔들어 낸다
    if (import.meta.env.DEV) void import('./devConsole').then((m) => { m.installDevConsole() })
    // 스크립트 전수 점검의 게임 쪽 반 — 엿보기 훅과 몰기 (`tools/e2e/scriptsSweep.mjs`).
    // ⚠️ **부른 판에서만 단다** (`__wantScriptSweep`, 러너가 `addInitScript`로 세운다). 이 훅은 배틀을 안 열고 이긴 것으로
    // 돌려주는데, 개발 서버마다 늘 달려 있던 동안(10-11 ~ 10-13) journey · story가 트레이너전 · 관장전을 실제로 안 치렀다
    if (import.meta.env.DEV && (globalThis as { __wantScriptSweep?: boolean }).__wantScriptSweep === true) {
      void import('./devScriptLog').then((m) => { m.installDevScriptLog() })
    }
  }, [])

  return (
    <div className={dayTheme} style={{ height: '100%' }}>
      {/*
        ⚠️ **Canvas 바깥에도 경계가 하나 더 있어야 한다** (기획서 §3.5). 안쪽
        경계는 R3F 나무의 동기 오류를 잡지만, `<Canvas>` 자체가 렌더 중에
        터지는 것은 그 바깥에서만 잡힌다 — 안 잡으면 앱이 통째로 언마운트되어
        대사창도 메뉴도 없는 흰 화면이 남는다
      */}
      {stageMounted && (
        <SceneBoundary where="stage">
          {/*
            ⚠️ **청크 경계는 지연 화면마다 따로 둔다** (`ChunkBoundary`). 하나로
            뭉치면 배틀 화면 청크 하나를 못 받아도 3D 무대와 필드가 같이 내려간다.
            청크 실패가 아닌 오류는 그대로 위(`SceneBoundary`)로 간다
          */}
          <ChunkBoundary where="stage">
            <Suspense fallback={null}>
              <Stage />
            </Suspense>
          </ChunkBoundary>
        </SceneBoundary>
      )}
      {/*
        계기판은 **개발 손잡이가 켜졌을 때만** 뜬다 (PLAN §10.5).
        조건 없이 그리고 있어서 배포된 타이틀 왼쪽 위에 `FPS 0 · backend ?`가
        영구히 앉아 있었다 — 사람이 처음 보는 화면에 앉은 개발 계기다.
        ⚠️ 성능 계측은 이걸 안 본다. `story.mjs`·`shot.mjs`는 DOM이 아니라
        `sceneRefs`의 `perfSnapshot`을 직접 읽으므로 꺼도 그대로 잰다.
        ⚠️ **정적 import로 두면 안 된다.** 그러면 이 조각이 타이틀 초기 청크에
        늘 실린다 — 예전에는 `import.meta.env.DEV`가 상수 `false`라 통째로
        흔들려 나갔지만, 이제 조건이 런타임 값이라 안 흔들린다
      */}
      {/* 이펙트 시험대는 화면 전체가 찍는 판이라 계기판을 안 얹는다 */}
      {devTools && !window.location.pathname.startsWith('/fxlab') && <PerfOverlayHost />}
      <ZoneBanner />
      {readOnlyTab && <Suspense fallback={null}><WriterTabNotice /></Suspense>}
      {phase === 'overworld' && <Suspense fallback={null}><PlayNotice /></Suspense>}
      {/*
        그래픽이 멈췄을 때의 창 (기획서 RP-03). 3D를 한 조각도 안 잡으므로
        **3D가 못 서는 상황에서도 뜬다** — 여기가 뜨는 상황이 곧 그것이다.
        정상일 때는 스스로 null을 낸다
      */}
      {/* 첫 live 전에는 오류 단계에서만 청크를 부른다 — 첫 화면에 안 얹는다 */}
      {(troubleArmed || (rendererPhase !== 'live' && rendererPhase !== 'ready' && rendererPhase !== 'initializing')) && (
        <ChunkBoundary where="trouble">
          <Suspense fallback={null}><RendererTrouble /></Suspense>
        </ChunkBoundary>
      )}
      {battleUp && (
        <ChunkBoundary where="battle">
          <Suspense fallback={null}>
            <BattleScreen />
          </Suspense>
        </ChunkBoundary>
      )}
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<TitleScreen />} />
          <Route
            path="/intro"
            element={
              <ChunkBoundary where="intro">
                <Suspense fallback={null}>
                  <IntroRoute />
                </Suspense>
              </ChunkBoundary>
            }
          />
          <Route
            path="/play"
            element={
              <ChunkBoundary where="field">
                {/* 누른 순간부터 덮는다 — 조각을 받는 동안 뒤의 빈 무대가 비친다 (`ui/screens/RestoreScreen`) */}
                <Suspense fallback={<WorldCover />}>
                  <PlayRoute />
                </Suspense>
              </ChunkBoundary>
            }
          />
          {/* 이펙트 시험대 — **개발 서버에서만** 있는 길이다 (`scene/battle/fx/FxLab`) */}
          {devTools && <Route path="/fxlab" element={<FxLabHost />} />}
        </Routes>
        {/*
          ` — 확인 지점. 라우터 **안**에 두는 이유는 타이틀에서 고르면
          `/play`로 넘어가야 하기 때문이다. **개발 서버에서만 붙는다**
        */}
        {devTools && <DevWarpHost />}
      </BrowserRouter>
    </div>
  )
}

/**
 * 확인 지점 화면을 백틱(`)으로 여닫는다 — **개발 서버에서만 붙는다.**
 *
 * 화면은 눌렀을 때 받는 동적 import다. 그래서 안 켜면 `ui/dev/*`를 **한 바이트도
 * 안 받는다** — `lazy()`를 모듈 꼭대기에 두면 그 가지가 늘 살아 있어서 이렇게
 * 못 한다 (devConsole과 같은 수법).
 *
 * 이 껍데기가 아무것도 정적으로 안 끌어오는 것이 중요하다. 여기서 메뉴 스토어를
 * import 하면 그것이 타이틀 청크에 남는다 — 스택에 올리는 일은 화면이 직접 한다
 */
/**
 * 계기판을 **받아서** 붙인다.
 *
 * ⚠️ **`lazy()`도 정적 import도 안 된다.** 둘 다 모듈 꼭대기에서 그래프를
 * 살려 두므로 타이틀 초기 청크에 늘 실린다 — 개발 서버에서도 그렇다
 */
function PerfOverlayHost() {
  const [Overlay, setOverlay] = useState<ComponentType | null>(null)
  useEffect(() => {
    void import('../ui/hud/PerfOverlay')
      .then((m) => { setOverlay(() => m.PerfOverlay) })
      .catch((err: unknown) => { console.error('계기판을 못 받았다', err) })
  }, [])
  return Overlay ? <Overlay /> : null
}

/**
 * 이펙트 시험대를 **받아서** 붙인다 — 계기판과 같은 수법이다.
 *
 * ⚠️ 받는 자리가 빌드 상수 뒤에 있어야 배포물에 three 시험대가 안 실린다
 */
function FxLabHost() {
  const [Lab, setLab] = useState<ComponentType | null>(null)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    void import('../scene/battle/fx/FxLab')
      .then((m) => { setLab(() => m.FxLab) })
      .catch((err: unknown) => { console.error('이펙트 시험대를 못 받았다', err) })
  }, [])
  return Lab ? <Lab /> : null
}

type DevWarp = ComponentType<{ onClose: () => void }>

function DevWarpHost() {
  const [Screen, setScreen] = useState<DevWarp | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // 백틱(`). 게임이 쓰는 키와 하나도 안 겹치고 브라우저가 가져가는 키도 아니다.
      // `code`라 자판 배열을 안 탄다 — 두벌식에서도 같은 물리 키다
      if (e.code !== 'Backquote' || e.repeat) return
      e.preventDefault() // 어딘가에 글자로 들어가지 않게
      setOpen((was) => !was)
      void import('../ui/dev/DevWarpScreen')
        .then((m) => { setScreen(() => m.DevWarpScreen) })
        .catch((err: unknown) => { console.error('확인 지점 화면을 못 받았다', err) })
    }
    window.addEventListener('keydown', onKey, true)
    return () => { window.removeEventListener('keydown', onKey, true) }
  }, [])

  if (!open || !Screen) return null
  return <Screen onClose={() => { setOpen(false) }} />
}
