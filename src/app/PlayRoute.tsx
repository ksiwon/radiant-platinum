// /play — 오버월드. 게임 청크 마운트·입력 활성화와 오버월드 DOM 오버레이.
//
// 대사창을 여기서 그린다. App에서 그리면 엔진 모듈(→ three)이 초기 청크의
// 정적 그래프에 들어와서 타이틀 화면이 three를 끌고 오게 된다 (PLAN §10.4)
//
// ⚠️ **필드는 판이 정해진 뒤에만 선다** (`PlayRoute` → `PlayField` · `coldEntry.ts` · REPAIR §180). 문서가 `/play`에서 새로
// 뜨면 스토어에 부어 둔 판이 없다 — 그때 무대부터 세우면 빈 판이나 옛 리포트로 걷게 되고, 자동 저장이 그것을 칸에 쓴다
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { setGameActive } from '../engine/input/keyboard'
import { startPlayClock } from '../engine/world/playTime'
import { BINDINGS, isGameActive, isUiCaptured, typingInto } from '../engine/input/keys'
import { exitLook, requestLook, setMouseActive } from '../engine/input/mouse'
import { useOptionsStore } from '../state/optionsStore'
import { useSaveStore } from '../state/saveStore'
import { readSaveTimes } from '../state/report'
import { useRendererStore } from '../state/rendererStore'
import { useSessionStore } from '../state/sessionStore'
import { ControlHintWhenOpen } from '../ui/hud/ControlHint'
import { CurrencyWindow } from '../ui/field/CurrencyWindow'
import { SaveInfoWindow } from '../ui/field/SaveInfoWindow'
import { MessageBox } from '../ui/field/MessageBox'
import { FrontierStage } from '../ui/field/FrontierStage'
import { LibraryTvLayer } from '../ui/field/LibraryTvLayer'
import { EasyChatAskLayer } from '../ui/menu/EasyChatAskLayer'
import { FishingBox } from '../ui/field/FishingBox'
import { PokemonPreview } from '../ui/field/PokemonPreview'
import { HatchScreen } from '../ui/menu/HatchScreen'
import { FadeOverlay } from '../ui/field/FadeOverlay'
import { HmCutInOverlay } from '../ui/field/HmCutInOverlay'
import { CutInOverlay } from '../ui/field/CutInOverlay'
import { MenuLayer } from '../ui/menu/MenuLayer'
import { PoketchWidget } from '../ui/poketch/PoketchWidget'
import { RestoreScreen } from '../ui/screens/RestoreScreen'
import { WorldCover } from '../ui/screens/WorldCover'
import { holdsGame, resolveColdEntry } from './coldEntry'

/**
 * `/play`의 문지기. 판을 든 채 넘어왔으면(타이틀 · 오프닝) 곧바로 필드를 그리고, 문서가 여기서 새로 떴으면 저장소를 먼저 본다.
 *
 * ⚠️ **판정이 끝나기 전에는 덮개 한 장만 그린다.** 무대(`mountStage`) · 단계(`setPhase('overworld')` — 자동 저장이 이것에
 * 걸린다, `app/App`) · 플레이 시계 · 키는 전부 `PlayField` 안에 있다. 그래서 필드가 서는 시점에는 늘 판이 부어져 있고,
 * 필드가 자리를 읽는 자리(`scene/MapStreamer`의 복원)가 리포트보다 먼저 도는 일이 없다.
 *
 * 타이틀로 돌려보낼 때 무대는 선 적이 없다 — 타이틀의 「이미 세계를 세웠으면 통째로 다시 켠다」(`TitleScreen`의 `stale`)에
 * 안 걸리고 라우터로만 넘어간다
 */
export function PlayRoute() {
  const navigate = useNavigate()
  const [entered, setEntered] = useState(() => holdsGame(useSaveStore.getState()))

  useEffect(() => {
    if (entered) return
    let alive = true
    void resolveColdEntry({
      readTimes: readSaveTimes,
      loadReport: () => useSaveStore.getState().loadReport(),
    }).then((to) => {
      if (!alive) return
      if (to === 'play') setEntered(true)
      else void navigate('/', { replace: true })
    })
    return () => { alive = false }
  }, [entered, navigate])

  return entered ? <PlayField /> : <WorldCover />
}

function PlayField() {
  const setPhase = useSessionStore((s) => s.setPhase)
  const mountStage = useSessionStore((s) => s.mountStage)

  // 플레이 시간 — 게임에 들어선 동안 흐른다 (`PlayTime_Start` · 메인 고리의 `PlayTime_IncrementTimer`).
  // 메뉴·배틀·컷신도 이 화면 위에서 돌므로 가리지 않는다. 타이틀로 나가면 원작의 리셋처럼 멈춘다
  useEffect(() => startPlayClock((ms) => { useSaveStore.getState().addPlaytime(ms) }), [])

  // V로 시점을 바꾼다. 휠과 설정 화면에도 같은 항목이 있고 값은 한 곳에만 있다.
  //
  // 1인칭으로 들어가면 곧바로 시선을 잡는다 — 키를 누른 것이 사용자 동작이라
  // 브라우저가 이 자리에서는 허락한다. 클릭을 한 번 더 시키지 않는다.
  //
  // ⚠️ **글 칸·메뉴·배틀에서는 안 바꾼다.** 두벌식의 ㅍ이 V 자리라, 별명에 ㅍ을 치면
  // 시점이 바뀌고 포인터가 잠겨 「결정」 단추를 마우스로 못 눌렀다
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (typingInto(e.target)) return
      if (!BINDINGS.view.includes(e.code) || e.repeat) return
      if (!isGameActive() || isUiCaptured()) return
      const options = useOptionsStore.getState()
      const next = options.view === 0 ? 1 : 0
      options.set('view', next)
      if (next === 1) requestLook()
      else exitLook()
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])

  useEffect(() => {
    mountStage() // 멱등 — 이미 켜져 있으면 그대로 둔다
    setGameActive(true)
    setMouseActive(true)
    setPhase('overworld')
    // ⚠️ **Esc는 타이틀로 안 나간다.** 필드가 한가할 때는 시작 메뉴가 받고
    // (`ui/menu/MenuLayer`), 대사·배틀·필드 태스크·복원 중에는 아무 일도 없다.
    // 한때 여기서 Esc를 타이틀로 보냈는데, MenuLayer가 비켜 주는 때가 바로 그 바쁜
    // 때라서 대사를 닫으려던 Esc 한 번에 리포트 뒤의 진행이 물음도 없이 날아갔다.
    // 원작의 리셋은 L+R+START+SELECT를 한꺼번에 눌러야만 된다 (`main.c`의 `RESET_COMBO`)
    return () => {
      setGameActive(false)
      setMouseActive(false)
      setPhase('title')
    }
  }, [setPhase, mountStage])

  // 렌더러를 다시 세운 뒤에 조작을 되돌린다.
  //
  // ⚠️ **위 효과가 이걸 못 한다.** 저것은 이 화면이 뜰 때 한 번만 돌고,
  // 장치 손실은 화면을 안 갈아 끼운다(Canvas만 다시 선다) — 그래서 복구가
  // 끝나도 `rendererStore`가 껐던 조작이 꺼진 채로 남아, 화면은 돌아왔는데
  // 주인공만 안 움직이는 자리가 된다.
  //
  // ⚠️ **`ready`가 아니라 `live`다** (기획서 §6.2). `ready`는 `renderer.init()`이
  // 끝난 것뿐이라 그 시점의 씬은 아직 다시 서는 중이다 — 거기서 조작을 돌려주면
  // 사람은 **아직 안 그려진 세계**를 걷는다. 한 프레임이 실제로 나간 뒤가 `live`고,
  // 그것을 적는 자리는 `scene/EngineDriver`의 프레임 콜백이다
  const rendererPhase = useRendererStore((s) => s.phase)
  useEffect(() => {
    if (rendererPhase !== 'live') return
    setGameActive(true)
    setMouseActive(true)
  }, [rendererPhase])

  return (
    <>
      <MessageBox />
      <CurrencyWindow />
      <SaveInfoWindow />
      <FishingBox />
      <PokemonPreview />
      <HatchScreen />
      <FadeOverlay />
      <FrontierStage />
      <LibraryTvLayer />
      <HmCutInOverlay />
      <CutInOverlay />
      <PoketchWidget />
      <ControlHintWhenOpen />
      <MenuLayer />
      <EasyChatAskLayer />
      {/*
        ⚠️ **제일 뒤에 그린다.** 저장한 자리를 세우는 동안은 그 위의 대사창·
        메뉴가 아직 「저장한 곳이 아닌 세계」의 것이라 다 덮어야 한다
        (`state/restoreStore`)
      */}
      <RestoreScreen />
    </>
  )
}
