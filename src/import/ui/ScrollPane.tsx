// 설치 화면의 스크롤 칸 — 공용 `ScrollKnob`을 픽셀로 쓴다.
//
// 칸이 넘쳐도 브라우저 스크롤막대가 얇거나 겹쳐 그려져 스크롤할 수 있는지 안 보였다(1280×720에서 왼쪽 사실 넷과
// 오른쪽 준비물 끝이 잘린 채로 보였다). 다른 메뉴처럼 6px 홈과 손잡이를 늘 세운다. 줄 대신 픽셀을 넣으면
// `knobSpan`이 같은 식으로 손잡이를 잰다.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ScrollKnob } from '../../ui/common/ScrollKnob'
import * as css from './importWizard.css'

/** 이만큼(px)도 안 남았으면 끝까지 본 것으로 친다 */
const LAST_LINE = 16
/** 「아래에 더 있습니다」 띠의 높이(px) — 이름이 그 밑에 깔린 단계도 안 보이는 것이다 */
const BAR = 34

/** `next`는 이름이 아직 안 보이는 첫 단계다 (`data-step`) */
interface Span { at: number, visible: number, total: number, next: string }

export function ScrollPane(
  { pane, inner, more, children }: {
    pane: string
    inner: string
    /** 아래에 더 있을 때 칸 바닥에 서는 글. 숨은 첫 단계의 이름이 뒤에 붙고, 누르면 한 화면 내려간다 */
    more: string
    children: ReactNode
  },
) {
  const ref = useRef<HTMLDivElement>(null)
  const [span, setSpan] = useState<Span>({ at: 0, visible: 1, total: 1, next: '' })

  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const read = () => {
      const floor = el.getBoundingClientRect().bottom - BAR
      const next = [...el.querySelectorAll<HTMLElement>('[data-step]')]
        .find((step) => (step.firstElementChild ?? step).getBoundingClientRect().bottom > floor)?.dataset.step ?? ''
      setSpan({ at: el.scrollTop, visible: el.clientHeight, total: el.scrollHeight, next })
    }
    // 접힌 칸을 열거나 글이 바뀌면 높이가 바뀐다 — 칸과 그 아이들의 크기를 같이 본다
    const sizes = new ResizeObserver(read)
    const watch = () => {
      sizes.disconnect()
      sizes.observe(el)
      for (const child of el.children) sizes.observe(child)
      read()
    }
    const kids = new MutationObserver(watch)
    kids.observe(el, { childList: true })
    el.addEventListener('scroll', read, { passive: true })
    watch()
    return () => {
      el.removeEventListener('scroll', read)
      kids.disconnect()
      sizes.disconnect()
    }
  }, [])

  return (
    <div className={`${css.scrollPane} ${pane}`}>
      <div ref={ref} className={inner}>{children}</div>
      {/* ⚠️ **얇은 손잡이만으로는 모자랐다.** ③이 스크롤 아래에 숨고 그 밑에 늘 보이는 ④가 바로 이어져, 한 단계가 빠진
          것처럼 읽혔다. 남은 것이 한 줄보다 적으면 띄우지 않는다 */}
      {span.total - span.visible - span.at > LAST_LINE && (
        <button
          type="button"
          className={css.below}
          onClick={() => { ref.current?.scrollBy({ top: span.visible * 0.8, behavior: 'smooth' }) }}
        >
          {`↓ ${more}${span.next === '' ? '' : `: ${span.next}`}`}
        </button>
      )}
      <ScrollKnob at={span.at} visible={span.visible} total={span.total} />
    </div>
  )
}
