// 우편의 모양과 빈 것 — 빈 편지 · 빈 우편함 · 편지지 번호 (`mail.ts`에서 떼었다)
//
// ⚠️ **세이브 스토어가 새 게임을 세울 때 이것만 부른다.** 우편 규칙(`mail.ts`)은 낱말 고르기의 낱말 표(`easyChatTable` ·
// 자동 생성)를 끌고 와서, 빈 우편함 하나 때문에 둘이 통째로 타이틀 첫 화면에 실렸다 (REPAIR §199 · §197과 같은 자리).
// 규칙은 `mail.ts`에 그대로 있고 거기서 이것을 다시 내보낸다.
//
// ⚠️ **빈 낱말 번호를 표에서 안 읽는다.** 표를 읽으면 표가 다시 따라온다. 값은 원작의 `WORD_NONE`(0xffff) 그대로이고,
// `easyChatTable`의 `EASY_CHAT_WORD_NONE`과 같은지는 `mail.test.ts`가 빈 편지의 낱말로 맞댄다

/** 편지지 도구 번호의 첫 칸 (`ITEM_GRASS_MAIL`) */
export const MAIL_ITEM_FIRST = 137
/** 편지지 열두 장 (`NUM_MAIL_TYPES`) */
export const MAIL_TYPE_COUNT = 12
/** 아무 편지도 아님 (`MAIL_TYPE_NONE`) */
export const MAIL_TYPE_NONE = 0xffff
/** 우편함 (`MAILBOX_SIZE`) */
export const MAILBOX_SIZE = 20
/** 한 편지의 줄 수 (`MAIL_MAX_SENTENCES`) */
export const MAIL_LINES = 3
/** 한 줄의 낱말 수 (`MAX_EASY_CHAT_SENTENCE_WORD_SLOTS`) */
export const MAIL_WORDS_PER_LINE = 2
/** 빈 낱말 (`WORD_NONE`) — `easyChatTable`의 `EASY_CHAT_WORD_NONE`과 같다 */
const MAIL_WORD_NONE = 0xffff

/**
 * 도구 번호 → 편지지 번호. 편지지가 아니면 `null`.
 *
 * 상자에 맡길 때 편지를 지닌 마리를 가르는 데 쓰여(`engine/pokemon/boxes`) 세이브 스토어와 같이 첫 화면에 선다
 */
export function mailTypeOfItem(item: number): number | null {
  const at = item - MAIL_ITEM_FIRST
  return at >= 0 && at < MAIL_TYPE_COUNT ? at : null
}

/** 편지에 새겨지는 아이콘 하나 — 그때 파티에 있던 마리다 */
export interface MailIcon {
  species: number
  form: number
  isEgg: boolean
}

export interface Mail {
  /** 편지지 번호 0~11. `MAIL_TYPE_NONE`이면 빈 칸이다 */
  type: number
  trainerId: number
  trainerName: string
  /** 0 남자 · 1 여자 */
  trainerGender: number
  icons: MailIcon[]
  /** 줄 셋 × 낱말 둘. 안 쓴 칸은 `EASY_CHAT_WORD_NONE` */
  lines: number[][]
}

/** 빈 편지 (`Mail_Reset`) */
export function newMail(): Mail {
  return {
    type: MAIL_TYPE_NONE,
    trainerId: 0,
    trainerName: '',
    trainerGender: 0,
    icons: [],
    lines: Array.from({ length: MAIL_LINES }, () =>
      Array.from({ length: MAIL_WORDS_PER_LINE }, () => MAIL_WORD_NONE)),
  }
}

/** 빈 우편함 (`Mailbox_Init`) */
export function newMailbox(): Mail[] {
  return Array.from({ length: MAILBOX_SIZE }, () => newMail())
}
