// 메뉴 화면의 제목 · 바닥 안내 · 한 줄 알림 — 롬에 없는 말을 세 언어로.
//
// ⚠️ **화면 파일에 한국어를 바로 적지 않는다.** 영어 · 일본어로 놀아도 그 줄만 한국어로 뜬다 — 트레이너 카드 제목, 시작 메뉴 바닥 줄,
// 리포트의 「4개」가 그랬다. `screenWords.test`가 메뉴 화면 파일에 남은 한글을 찾아낸다.
//
// 바닥 안내의 동사는 화면마다 같은 말이다(L6): 닫기 · 취소 · 넣기 · 열기 (`footWords` · `menuUiText`와 같은 규칙).
import type { DataLocale } from '../../data/gameData'
import { useGameLocale } from '../../state/optionsStore'

interface ScreenWords {
  start: string
  card: { title: string; foot: string }
  /** 리포트 창의 수 */
  report: { badges: (n: number) => string; seen: (n: number) => string; noName: string; party: string }
  summary: { forget: string; swap: string; moves: string; plain: string; shiny: string; cured: string }
  mailbox: { list: string; menu: string; empty: string; none: string }
  mail: { title: string; writing: string; needWord: string }
  journal: { title: string; turn: string; blank: string }
  capsule: string
  berryTag: { title: string; next: string; none: string }
  easyChat: { title: string; words: string; groups: string; askGroups: string; ask: string; slots: string }
  name: { title: string; hint: string; field: string; ok: string; keep: string }
  reminder: { tutor: string; relearn: string }
  party: {
    notOutside: string
    nobodyKnows: string
    noMail: string
    noEffect: string
    changed: (name: string) => string
    notNow: string
    notEgg: string
    cannotTeach: string
  }
  noWayBack: string
}

export const SCREEN_WORDS: Readonly<Record<DataLocale, ScreenWords>> = {
  ko: {
    start: '↑↓ 고르기 · Z 결정 · X 닫기',
    card: { title: '트레이너 카드', foot: 'Z 뒤집기 · ↑↓←→ 배지 · X 닫기' },
    report: { badges: (n) => `${String(n)}개`, seen: (n) => `${String(n)}마리`, noName: '이름 없음', party: '파티' },
    summary: {
      forget: '↑↓ 기술 · Z 고르기 · X 취소',
      swap: '↑↓ 자리 · Z 여기와 바꾸기 · X 취소',
      moves: '←→ 쪽 · ↑↓ 기술 · Z 자리 바꾸기 · Tab 다음 포켓몬 · X 닫기',
      plain: '←→ 쪽 · ↑↓ 포켓몬 · X 닫기',
      shiny: '이로치',
      cured: '포켓루스',
    },
    mailbox: { list: '↑↓ 고르기 · Z 결정 · X 닫기', menu: '↑↓ 고르기 · Z 결정 · X 취소', empty: 'X 닫기', none: '메일이 없다' },
    mail: { title: '메일', writing: '화살표 키 자리 · Z 단어 · 마지막 칸에서 Z 결정 · X 취소', needWord: '단어를 넣어 주십시오' },
    journal: { title: '모험노트', turn: '←→ 쪽 넘기기 · X 닫기', blank: '아직 아무것도 적혀 있지 않다' },
    capsule: '↑↓ 고르기 · Z 결정 · X 취소',
    berryTag: { title: '나무열매 태그', next: '↑↓ 이웃 열매 · Z · X 닫기', none: '나무열매가 아니다' },
    easyChat: {
      title: '단어를 선택하세요.',
      words: '↑↓ 단어 · Q/E 한 쪽씩 · Z 넣기 · X 무리로',
      groups: '↑↓ 무리 · Z 열기 · X 비우고 나가기',
      askGroups: '↑↓ 무리 · Z 열기 · X 칸으로',
      ask: '↑↓ · Z 결정',
      slots: '←→ 칸 · ↓ 결정/취소 · Z 단어 · X 취소',
    },
    name: { title: '이름 짓기', hint: 'Enter 결정 · Esc 그대로 두기', field: '별명', ok: '결정', keep: '그대로 두기' },
    reminder: { tutor: '기술가르침', relearn: '기술 되살리기' },
    party: {
      notOutside: '밖에서는 쓸 수 없는 기술이다.',
      nobodyKnows: '그 기술을 쓸 수 있는 포켓몬이 없다.',
      noMail: '메일을 지니고 있지 않다.',
      noEffect: '효과가 없을 것 같다.',
      changed: (name) => `${name}의 모습이 바뀌었다!`,
      notNow: '지금은 쓸 수 없다.',
      notEgg: '알에게는 지니게 할 수 없다.',
      cannotTeach: '가르칠 수 없다.',
    },
    noWayBack: '돌아갈 자리가 없다.',
  },
  en: {
    start: '↑↓ Select · Z Confirm · X Close',
    card: { title: 'Trainer Card', foot: 'Z Flip · ↑↓←→ Badges · X Close' },
    report: { badges: (n) => String(n), seen: (n) => String(n), noName: 'No name', party: 'Party' },
    summary: {
      forget: '↑↓ Move · Z Select · X Cancel',
      swap: '↑↓ Slot · Z Swap here · X Cancel',
      moves: '←→ Page · ↑↓ Move · Z Reorder · Tab Next Pokémon · X Close',
      plain: '←→ Page · ↑↓ Pokémon · X Close',
      shiny: 'Shiny',
      cured: 'Pokérus',
    },
    mailbox: { list: '↑↓ Select · Z Confirm · X Close', menu: '↑↓ Select · Z Confirm · X Cancel', empty: 'X Close', none: 'No Mail here' },
    mail: { title: 'Mail', writing: 'Arrows Slot · Z Word · Z on the last slot Confirm · X Cancel', needWord: 'Please enter a word.' },
    journal: { title: 'Journal', turn: '←→ Turn page · X Close', blank: 'Nothing is written here yet' },
    capsule: '↑↓ Select · Z Confirm · X Cancel',
    berryTag: { title: 'Berry Tag', next: '↑↓ Next Berry · Z · X Close', none: 'This is not a Berry' },
    easyChat: {
      title: 'Choose a word.',
      words: '↑↓ Word · Q/E Page · Z Insert · X Groups',
      groups: '↑↓ Group · Z Open · X Clear and leave',
      askGroups: '↑↓ Group · Z Open · X Slots',
      ask: '↑↓ · Z Confirm',
      slots: '←→ Slot · ↓ Confirm/Cancel · Z Word · X Cancel',
    },
    name: { title: 'Name', hint: 'Enter Confirm · Esc Keep as is', field: 'Nickname', ok: 'OK', keep: 'Keep as is' },
    reminder: { tutor: 'Move Tutor', relearn: 'Move Reminder' },
    party: {
      notOutside: 'That move can’t be used outside battle.',
      nobodyKnows: 'No Pokémon can use that move.',
      noMail: 'It isn’t holding any Mail.',
      noEffect: 'It won’t have any effect.',
      changed: (name) => `${name} changed form!`,
      notNow: 'It can’t be used now.',
      notEgg: 'An Egg can’t hold an item.',
      cannotTeach: 'It can’t be taught.',
    },
    noWayBack: 'There is nowhere to return to.',
  },
  ja: {
    start: '↑↓ 選ぶ · Z 決定 · X 閉じる',
    card: { title: 'トレーナーカード', foot: 'Z うらがえす · ↑↓←→ バッジ · X 閉じる' },
    report: { badges: (n) => `${String(n)}こ`, seen: (n) => `${String(n)}ひき`, noName: 'なまえなし', party: 'てもち' },
    summary: {
      forget: '↑↓ わざ · Z 選ぶ · X やめる',
      swap: '↑↓ ばしょ · Z ここと入れかえる · X やめる',
      moves: '←→ ページ · ↑↓ わざ · Z ならべかえ · Tab 次のポケモン · X 閉じる',
      plain: '←→ ページ · ↑↓ ポケモン · X 閉じる',
      shiny: 'いろちがい',
      cured: 'ポケルス',
    },
    mailbox: { list: '↑↓ 選ぶ · Z 決定 · X 閉じる', menu: '↑↓ 選ぶ · Z 決定 · X やめる', empty: 'X 閉じる', none: 'メールが ありません' },
    mail: { title: 'メール', writing: '矢印キー ばしょ · Z たんご · 最後のマスで Z 決定 · X やめる', needWord: 'たんごを いれてください' },
    journal: { title: 'ぼうけんノート', turn: '←→ ページをめくる · X 閉じる', blank: 'まだ なにも かかれていない' },
    capsule: '↑↓ 選ぶ · Z 決定 · X やめる',
    berryTag: { title: 'きのみタグ', next: '↑↓ となりの きのみ · Z · X 閉じる', none: 'きのみでは ありません' },
    easyChat: {
      title: 'たんごを えらんでください。',
      words: '↑↓ たんご · Q/E ページ · Z 入れる · X グループへ',
      groups: '↑↓ グループ · Z 開く · X 消して出る',
      askGroups: '↑↓ グループ · Z 開く · X マスへ',
      ask: '↑↓ · Z 決定',
      slots: '←→ マス · ↓ 決定/やめる · Z たんご · X やめる',
    },
    name: { title: 'なまえ', hint: 'Enter 決定 · Esc そのままにする', field: 'ニックネーム', ok: '決定', keep: 'そのままにする' },
    reminder: { tutor: 'わざおしえ', relearn: 'わざおもいだし' },
    party: {
      notOutside: 'せんとう いがいでは つかえない わざです。',
      nobodyKnows: 'その わざを つかえる ポケモンが いません。',
      noMail: 'メールを もっていません。',
      noEffect: 'つかっても こうかが ないようだ。',
      changed: (name) => `${name}の すがたが かわった！`,
      notNow: 'いまは つかえません。',
      notEgg: 'タマゴには もたせられません。',
      cannotTeach: 'おしえることが できません。',
    },
    noWayBack: 'もどる ばしょが ない。',
  },
}

export const screenWords = (locale: DataLocale): ScreenWords => SCREEN_WORDS[locale]

export function useScreenWords(): ScreenWords {
  return SCREEN_WORDS[useGameLocale()]
}
