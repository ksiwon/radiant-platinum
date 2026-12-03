// 이 기기에 키보드가 있어 보이는가 (설치 화면의 「키보드가 필요합니다」 안내용)
//
// 게임 입력은 키보드(와 1인칭 마우스)뿐이다 — 터치 패드도 게임패드도 없다 (`engine/input/keys.ts`).
// 폰·태블릿에서 13분짜리 설치를 마치고 나서야 걷지도 대사를 넘기지도 못한다는 것을 알게 되지 않게,
// 설치 전에 한 번 알린다. **막지는 않는다** — 블루투스 키보드를 붙인 태블릿도 있고, 이 판정은 추정이다.
//
// 왜 `matchMedia`인가: `(any-pointer: fine)`은 「어느 입력 장치든 정밀한 포인터(마우스·트랙패드)가
// 하나라도 있다」는 뜻이라 노트북·PC는 터치 겸용이어도 참이다. 폰·태블릿은 거칠다(coarse)만 있다.
// 판정이 틀려도 해가 작도록 (거짓 경보 = 한 번 더 누르기) 「확실히 터치뿐」일 때만 true를 낸다.

/** 판정에 쓰는 창의 좁은 모양 — 시험에서 가짜 객체를 그대로 넘긴다 */
export interface InputProbeWindow {
  matchMedia?: (query: string) => { matches: boolean }
  navigator?: { maxTouchPoints?: number }
}

/** 터치 화면뿐이라 키보드가 없을 것 같은가. `matchMedia`가 없으면(알 수 없으면) false */
export function keyboardLikelyMissing(win: InputProbeWindow): boolean {
  if (typeof win.matchMedia !== 'function') return false
  if (win.matchMedia('(any-pointer: fine)').matches) return false
  if (win.matchMedia('(any-pointer: coarse)').matches) return true
  return (win.navigator?.maxTouchPoints ?? 0) > 0
}
