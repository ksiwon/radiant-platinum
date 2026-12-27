// 앞 화면 글의 갈래. 영어 · 일본어 표가 이 모양을 채운다 — 글 하나라도 빠지면 타입에서 선다
//
// ⚠️ **한국어 표는 갈래마다 파일이 다르다.** 설치 화면의 글을 타이틀이 지고 뜨지 않게, 쓰는 화면이 제 것만 든다
// (`frontLocale`의 `useFrontWords`). 영어 · 일본어는 통째로 한 번에 받는다. 세 벌을 나란히 보는 것은 `words.test`가 한다
import type { bootKo } from './boot'
import type { bugKo } from './bug'
import type { differencesKo } from './differences'
import type { fieldKo } from './field'
import type { installKo } from './install'
import type { moreKo } from './more'
import type { saveKo } from './save'
import type { titleKo } from './title'
import type { troubleKo } from './trouble'

export interface FrontWords {
  boot: typeof bootKo
  title: typeof titleKo
  more: typeof moreKo
  differences: typeof differencesKo
  bug: typeof bugKo
  save: typeof saveKo
  trouble: typeof troubleKo
  field: typeof fieldKo
  install: typeof installKo
}
