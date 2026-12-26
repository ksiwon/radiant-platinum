// 버그 제보 — 타이틀 차림표가 여는 창 하나.
//
// ⚠️ **이 게임에서 바깥으로 나가는 유일한 자리다.** CSP `connect-src`의 바깥
// 오리진 하나가 여기 때문에 있다 (`tools/distribution/csp.mjs`). 그 하나를
// 열면서 약속의 등급이 **구조적**에서 **정책적**으로 내려갔으므로, 그 정책을
// 지키는 것이 이 파일의 일이다:
//
//   · 사람이 치고 사람이 누를 때만 나간다. 저 혼자 부르는 자리가 없다
//   · **OPFS를 안 읽는다.** 롬 바이트도 변환 결과도 리포트도 여기 안 담긴다
//   · 담기는 것은 사람이 친 제목·내용(과 **적었다면** 답장 받을 메일)과 판·창 크기·
//     브라우저 종류가 전부다. 메일은 선택이다 — 안 적으면 빈 채로 간다
//   · 무엇이 담기는지를 **누르기 전에** 같은 화면에서 말한다
//
// 무엇이 나가고 무엇이 안 나가는지는 COPYRIGHT.md §11의 표가 정본이다.
// **여기를 고치면 그 표도 같이 고친다.**
//
// ⚠️ **라이브러리를 안 쓴다.** `@emailjs/browser`는 이 `fetch` 한 번을 감싼
// 것뿐인데 묶음이 늘고, 무엇보다 **무엇을 보내는지 이 파일만 봐서는 알 수 없게
// 된다.** 나가는 자리가 하나뿐인 앱에서 그것은 값이 크다.
//
// ⚠️ **아이기스·포케리듬과 같은 서식을 쓴다.** 받는 함이 하나라 제목에 게임
// 이름을 박는다 — 안 그러면 셋의 제보가 섞인다.
import { Fragment, useEffect, useRef, useState } from 'react'
import { menuBeep } from '../../engine/audio/lazy'
import { KeyHints } from '../common/KeyHints'
import { useMenuKeys } from '../menu/useMenuKeys'
import { APP_VERSION } from '../../state/save/contract'
import * as win from './appWindow.css'
import * as css from './bugReport.css'

const API = 'https://api.emailjs.com/api/v1.0/email/send'
const SERVICE = 'service_ymdrp77'
const TEMPLATE = 'template_0gc815a'
/** EmailJS가 코드에 박으라고 준 열쇠다. 이것으로 되는 일은 이 서식으로 보내는 것뿐 */
const PUBLIC_KEY = 'gjdzeRNJdHhXF2hZu'
const TO = 'getosukuri@gmail.com'

const MAX_TITLE = 60
const MAX_BODY = 2000
const MAX_EMAIL = 100

/** 답장 받을 메일의 모양 — 다른 게임들과 같은 식이다. 받는 쪽이 진짜인지는 모른다 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 적은 메일이 보낼 수 없는 모양인가. **비어 있으면 괜찮다** — 선택 칸이다 */
export function emailBad(raw: string): boolean {
  const reply = raw.trim()
  return reply !== '' && !EMAIL_RE.test(reply)
}

export type Phase = 'idle' | 'sending' | 'done' | 'fail'

/**
 * 사람이 안 적어 주는 것들 — 보내는 값과 화면의 「함께 가는 것」 표가 **같은 소스**다.
 *
 * ⚠️ **여기에 롬에서 온 것을 넣지 않는다.** 지역판·설치 해시·리포트는 손만 뻗으면
 * 닿지만, 그것이 곧 COPYRIGHT.md가 「안 나간다」고 적은 그것이다
 */
export function describeMachine(): { label: string, value: string }[] {
  return [
    // 판은 `package.json`의 것이다 — 패치노트 맨 앞 판은 안쪽 정리만 한 판을 안 센다
    { label: '게임 판', value: `v${APP_VERSION}` },
    { label: '창 크기', value: `${String(window.innerWidth)}×${String(window.innerHeight)}` },
    { label: '브라우저', value: navigator.userAgent },
  ]
}

/**
 * 메일 본문 끝에 붙는 줄들. 맨 앞이 답장 받을 메일이고, 나머지는 `describeMachine`과 같은 값이다.
 *
 * ⚠️ **메일은 `reply_to`로도 따로 간다.** 본문에도 적는 것은 받은 메일함에서 한눈에 보이게 하려는 것이다
 */
export function machine(reply: string): string {
  return [
    `답장 받을 메일: ${reply === '' ? '안 적음' : reply}`,
    ...describeMachine().map((row) => (
      row.label === '게임 판' ? `판 ${row.value}` : row.label === '창 크기' ? `창 ${row.value}` : row.value
    )),
  ].join('\n')
}

/**
 * 창 아래 안내.
 *
 * ⚠️ **X는 안 적는다.** 창이 뜨면 첫 칸에 포커스가 가 있어서 X는 글자로 들어간다.
 * 입력칸 안에서도 맞는 것은 Esc 하나다(`escClosesForm`). 적은 글을 붙잡아 두지
 * 않으므로 사라진다는 것을 같은 줄에서 말한다
 */
export const BUG_HINT = 'Esc 닫기 (적은 글은 사라집니다)'

/**
 * 폼 안에서 누른 키가 창을 닫는가.
 *
 * ⚠️ `useMenuKeys`는 글자 칸으로 간 키를 **통째로** 비켜 준다(`typingInto`) —
 * X·Backspace가 글자를 못 치게 되기 때문이다. Esc는 글자가 아닌데 같이 비켜져서,
 * 열자마자(첫 칸에 포커스) 안내대로 눌러도 안 닫혔다. 그 비켜주기를 고치면 입력칸이
 * 있는 모든 화면에 번지므로, 이 폼만 Esc를 따로 받는다.
 *
 * 받지 않는 때:
 *   · **보내는 중** — 답을 못 받은 채 창이 사라지면 갔는지 모른다
 *   · **한글 조합 중** — Esc는 조합을 끝내는 키다. 그 한 번에 창까지 닫히면 안 된다
 *   · **누르고 있어 다시 온 키**(`repeat`) — `useMenuKeys`의 `ONCE`처럼 물러나기는
 *     새로 누른 것만 받는다
 */
export function escClosesForm(key: string, composing: boolean, repeat: boolean, phase: Phase): boolean {
  return key === 'Escape' && !composing && !repeat && phase !== 'sending'
}

interface Props { onClose: () => void }

export function BugReport({ onClose }: Props) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [email, setEmail] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  /** 보낼 때 적혀 있던 메일 — 보낸 뒤 문구가 어디로 알려 드리는지를 말한다 */
  const [sentTo, setSentTo] = useState('')
  const first = useRef<HTMLInputElement | null>(null)
  // 「함께 가는 것」 표의 창 크기는 보내는 값 그대로 실시간이다
  const [machineRows, setMachineRows] = useState(describeMachine)
  useEffect(() => {
    const refresh = (): void => { setMachineRows(describeMachine()) }
    window.addEventListener('resize', refresh)
    return () => { window.removeEventListener('resize', refresh) }
  }, [])

  useEffect(() => { first.current?.focus() }, [])

  // ⚠️ **보내는 중에는 안 닫는다.** 답을 못 받은 채 창이 사라지면 갔는지 모르니
  // 같은 제보를 두 번 쓰게 된다. `useMenuKeys`는 글자 칸으로 간 키를 이미
  // 비켜 주므로(`typingInto`), 치는 중에 X가 창을 닫지는 않는다. 칸 안의 Esc는
  // 폼이 따로 받는다(`escClosesForm`)
  useMenuKeys({ cancel: onClose }, phase !== 'sending')

  const badEmail = emailBad(email)
  const ready = title.trim() !== '' && body.trim() !== '' && !badEmail && phase !== 'sending'

  async function send(e: React.FormEvent): Promise<void> {
    e.preventDefault()
    if (!ready) return
    const reply = email.trim().slice(0, MAX_EMAIL)
    setPhase('sending')
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: SERVICE,
          template_id: TEMPLATE,
          user_id: PUBLIC_KEY,
          template_params: {
            name: 'Radiant Platinum 플레이어',
            title: `[레디언트] ${title.trim().slice(0, MAX_TITLE)}`,
            message: `${body.trim().slice(0, MAX_BODY)}\n\n────────\n${machine(reply)}`,
            to_email: TO,
            // 안 적었으면 빈 글자다
            reply_to: reply,
          },
        }),
      })
      if (!res.ok) throw new Error(`${String(res.status)}`)
      setSentTo(reply)
      setPhase('done')
    } catch (err) {
      console.warn('제보를 못 보냈습니다', err)
      setPhase('fail')
    }
  }

  return (
    <div
      className={win.over}
      onClick={(e) => { if (e.target === e.currentTarget && phase !== 'sending') onClose() }}
    >
      <div
        className={win.window_}
        style={{ ['--w' as string]: `${String(css.WIDTH)}px`, ['--h' as string]: `${String(css.HEIGHT)}px` }}
      >
        <div className={win.head}>
          <h2 className={win.title}>버그 제보</h2>
          <span className={win.note}>만든 사람에게 곧장 갑니다. 계정도 로그인도 없습니다.</span>
        </div>

        {phase === 'done' ? (
          <>
            <div className={css.doneBody}>
              <p className={css.done}>
                {sentTo === '' ? '보냈습니다. 읽고 고치겠습니다.' : `보냈습니다. 고치면 ${sentTo} 주소로 알려 드리겠습니다.`}
                <br />
                대학원생이라 답이 조금 늦을 수 있습니다.
              </p>
              <p className={css.intro}>
                같은 것이 또 보이면 한 번 더 적어 주세요. 어디서 무엇을 하다가 났는지가
                적혀 있으면 훨씬 빨리 찾습니다.
              </p>
            </div>
            <div className={win.foot}>
              <span className={win.hint} />
              <button type="button" className={win.plain} onClick={onClose}>돌아가기</button>
            </div>
          </>
        ) : (
          <form
            className={css.form}
            onSubmit={(e) => { void send(e) }}
            onKeyDown={(e) => {
              if (!escClosesForm(e.key, e.nativeEvent.isComposing, e.repeat, phase)) return
              // 필드 쪽 Escape 처리로 새지 않게 여기서 끊는다. 소리는 칸 밖에서 누른
              // Esc(`useMenuKeys`)와 같게 낸다
              e.preventDefault()
              e.stopPropagation()
              menuBeep()
              onClose()
            }}
          >
            <div className={css.split}>
              <div className={css.write}>
                <label className={css.row}>
                  <span className={css.label}>무엇이</span>
                  <input
                    ref={first}
                    className={css.input}
                    type="text"
                    value={title}
                    maxLength={MAX_TITLE}
                    placeholder="한 줄로 적어 주세요. 예: 연고시티에서 못 나감"
                    onChange={(e) => { setTitle(e.target.value) }}
                  />
                </label>

                <label className={`${css.row} ${css.rowGrow}`}>
                  <span className={css.label}>어떻게</span>
                  <textarea
                    className={css.textarea}
                    value={body}
                    maxLength={MAX_BODY}
                    placeholder={'어디서 무엇을 하다가 났는지 적어 주시면 가장 빠릅니다.'}
                    onChange={(e) => { setBody(e.target.value) }}
                  />
                </label>

                <label className={css.row}>
                  <span className={css.label}>답장 받을 메일 (선택)</span>
                  <input
                    className={css.input}
                    type="email"
                    autoComplete="email"
                    value={email}
                    maxLength={MAX_EMAIL}
                    placeholder="고친 뒤 알림을 받고 싶으면 적어 주세요"
                    aria-invalid={badEmail}
                    onChange={(e) => { setEmail(e.target.value) }}
                  />
                  {badEmail && <span className={css.fieldError} role="alert">메일 주소 모양이 아닙니다</span>}
                </label>

                {/* ⚠️ 누르기 전에 같은 화면에서 늘 보인다 — 늦는 까닭과 메일을 받는 까닭을 같이 말한다 */}
                <p className={css.notice}>
                  만든 사람이 대학원생이라 확인과 수정이 늦을 수 있습니다. 메일을 남기시면 고친 뒤 알려 드립니다.
                </p>

                {phase === 'fail' && (
                  <p className={css.fail}>
                    못 보냈습니다. 잠시 뒤에 다시 눌러 보세요. 인터넷이 끊겨 있어도 게임은
                    그대로 됩니다.
                  </p>
                )}
              </div>

              {/* ⚠️ 접지 않는다 — 첫 화면이 「서버로 안 간다」를 약속한 게임이다 */}
              <div className={css.promise}>
                <h3 className={css.promiseHead}>함께 가는 것</h3>
                <dl className={css.table}>
                  <dt className={css.cellHead}>적으신 글</dt>
                  <dd className={css.cellValue}>제목과 내용</dd>
                  <dt className={css.cellHead}>적으신 메일</dt>
                  <dd className={css.cellValue}>적은 경우만</dd>
                  {machineRows.map((row) => (
                    <Fragment key={row.label}>
                      <dt className={css.cellHead}>{row.label}</dt>
                      <dd className={css.cellValue}>{row.value}</dd>
                    </Fragment>
                  ))}
                </dl>
                <h3 className={css.promiseHead}>가지 않는 것</h3>
                <p className={css.never}>
                  롬에서 나온 것은 보내지 않습니다. 설치본과 리포트, 파일 이름도 마찬가지입니다.
                </p>
              </div>
            </div>

            <div className={win.foot}>
              <span className={win.hint}><KeyHints text={BUG_HINT} /></span>
              <button
                type="button"
                className={win.plain}
                onClick={onClose}
                disabled={phase === 'sending'}
              >
                그만두기
              </button>
              <button type="submit" className={win.primary} disabled={!ready}>
                {phase === 'sending' ? '보내는 중…' : '보내기'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
