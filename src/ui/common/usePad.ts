// 패드가 꽂혀 있는가. 꽂거나 빼면 떠 있는 안내가 그 자리에서 다시 그려진다
import { useSyncExternalStore } from 'react'
import { padConnected, subscribePad } from '../../engine/input/gamepad'

export function usePad(): boolean {
  return useSyncExternalStore(subscribePad, padConnected, () => false)
}
