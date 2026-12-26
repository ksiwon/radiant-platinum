// 「원작과 다른 점」 — 타이틀의 「더보기」가 여는 창.
//
// 일부러 바꾼 것과 넣지 않은 것을 사실만 적는다. 근거는 문서에 있다: 걸음(`actor/player`의 `WALK_SPEED`) · 상대의 판단(PARITY §2.3) ·
// 야생 여덟 종(`battle/wildAdditions`) · 교환 진화(PARITY §12) · 고친 버그(BUGS.md) · 배포(SIWON.md) · 범위 밖(PARITY §9).
//
// ⚠️ **여기는 앱의 말이다.** 롬 글이 아니라 패치노트처럼 한국어로 적는다. 바꾸는 것이 생기면 이 목록도 같이 고친다
import { Fragment, useRef } from 'react'
import { KeyHints } from '../common/KeyHints'
import { useMenuKeys } from '../menu/useMenuKeys'
import * as win from './appWindow.css'
import * as css from './differences.css'

const DIFFERENCES: readonly { group: string, items: readonly string[] }[] = [
  {
    group: '바꾼 것',
    items: [
      '걷기와 달리기가 원작보다 느립니다. 3D 화면에서 보기 편한 속도로 맞췄습니다.',
      '상대 트레이너가 기술을 고르는 방식은 BDSP를 따릅니다. 원작보다 조금 더 셉니다.',
      '플래티넘 야생에 나오지 않던 신오도감 여덟 종을 만날 수 있습니다. 니로우와 무우마는 로스트타워에 밤에 나옵니다.',
      '교환해야 진화하던 포켓몬은 도구를 써서 진화시킵니다.',
      '배포로만 받을 수 있던 포켓몬과 도구는 전당등록을 마친 뒤 게임 안에서 받습니다.',
      '원작의 버그 몇 가지를 고쳤습니다. 낚시와 파도타기에서 듣지 않던 특성이 제대로 듣습니다.',
    ],
  },
  {
    group: '없는 것',
    items: [
      '통신 대전과 교환, Wi-Fi 광장, 팔파크',
      '지하통로와 콘테스트',
      '배틀프런티어는 배틀팩토리만 열려 있습니다.',
    ],
  },
]

const SCROLL_STEP = 56

export function Differences({ onClose }: { onClose: () => void }) {
  const list = useRef<HTMLDivElement>(null)
  useMenuKeys({
    cancel: onClose,
    confirm: onClose,
    up: () => { list.current?.scrollBy({ top: -SCROLL_STEP }) },
    down: () => { list.current?.scrollBy({ top: SCROLL_STEP }) },
  })
  return (
    <div className={win.over} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className={win.window_}
        style={{ ['--w' as string]: `${String(css.WIDTH)}px`, ['--h' as string]: `${String(css.HEIGHT)}px` }}
      >
        <div className={win.head}><h2 className={win.title}>원작과 다른 점</h2></div>
        <div ref={list} className={css.body}>
          {DIFFERENCES.map(({ group, items }) => (
            <Fragment key={group}>
              <h3 className={css.group}>{group}</h3>
              <ul className={css.list}>{items.map((it) => <li key={it} className={css.item}>{it}</li>)}</ul>
            </Fragment>
          ))}
        </div>
        <div className={win.foot}>
          <span className={win.hint}><KeyHints text="X · Esc 닫기" /></span>
          <button type="button" className={win.plain} onClick={onClose}>돌아가기</button>
        </div>
      </div>
    </div>
  )
}
