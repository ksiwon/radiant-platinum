// 롬 대사가 DS 버튼을 부를 때 우리 키를 곁에 적는다 (PARITY 8.23)
//
// 러닝슈즈의 설명서는 「B 버튼을 누르면」이라고 하는데 우리 달리기는 Shift다. 대사는 롬의 글이라 **한 글자도 안 고친다** — 대신 그 쪽이
// 떠 있는 동안 대사창 위에 우리 키를 따로 적는다. 키 이름은 `BINDINGS`에서 뽑으므로 키를 옮기면 같이 바뀐다.
//
// 원작의 B는 자리마다 하는 일이 다르다(달리기 · 기어 · 그만두기). 우리는 그 셋이 서로 다른 키라 같은 쪽의 말로 가른다.
import { keyList, type KeyLocale } from './keyNames'
import { BINDINGS } from './keys'

/** 「B 버튼」 · 「B Button」 · 「Ｂボタン」 — 전각은 NFKC로 반각이 된다 */
const BUTTON = /(?<![A-Za-z])([BXY])\s?(?:버튼|Button|ボタン)/
const RUN = /러닝|달리|달릴|dash|Running|ランニング|はしれ/
const GEAR = /기어|자전거|gear|shift|Bicycle|ギア|じてんしゃ/
/** 마이크로 말하는 자리는 통신 놀이라 우리에게 없다 */
const MIC = /마이크|microphone|マイク/i

const HERE: Readonly<Record<KeyLocale, (button: string, keys: string) => string>> = {
  ko: (b, k) => `${b} 버튼 = ${k}`,
  en: (b, k) => `${b} Button = ${k}`,
  ja: (b, k) => `${b}ボタン = ${k}`,
}

/** 이 쪽의 글이 부르는 버튼과 우리 키. 안 부르면 `null` */
export function dsButtonHint(page: string, locale: KeyLocale): string | null {
  const text = page.normalize('NFKC')
  const button = BUTTON.exec(text)?.[1]
  if (button === undefined || MIC.test(text)) return null
  const codes = button === 'X' ? BINDINGS.menu
    : button === 'Y' ? BINDINGS.register
      : RUN.test(text) ? BINDINGS.run
        : GEAR.test(text) ? BINDINGS.gear
          : BINDINGS.cancel
  return HERE[locale](button, keyList(codes, locale))
}
