// 낱말 고르기에서 열어 둔 것과 그 빈 것 (`easyChat.ts`에서 떼었다)
//
// ⚠️ **세이브 스토어가 새 게임을 세울 때 이것만 부른다.** `easyChat.ts`는 낱말 표(`easyChatTable` · 자동 생성)를 통째로
// 잡아서, 빈 것 하나 때문에 표가 타이틀 첫 화면에 실렸다 (REPAIR §199 · §197과 같은 자리)

/** 무엇을 열어 뒀는가 (`UnlockedEasyChatWords`) */
export interface EasyChatUnlocks {
  /** 다른 나라 말 인사. 비트 하나가 인사 하나다 */
  greetings: number
  /** 어려운 낱말 서른둘 */
  tough: number
}

export function newEasyChatUnlocks(): EasyChatUnlocks {
  return { greetings: 0, tough: 0 }
}
