// 설치 화면이 왜 떴는지의 덧붙임을 문장으로 (`app/boot`의 `BootDetail`)
//
// 부팅에 두지 않는다 — 그룹 이름 세 언어(`groupLabels`)가 첫 화면에 얹힌다
import type { BootDetail } from '../../app/boot'
import type { FrontLocale } from '../../front/frontLocale'
import { installKo } from '../../front/words/install'
import { groupLabels } from '../install/groupLabels'

/** 그룹은 사람 이름으로 적는다 */
export function bootDetail(
  detail: BootDetail, t: typeof installKo.why = installKo.why, locale: FrontLocale = 'ko',
): string {
  if (detail.key === 'gone') return t.gone(detail.at)
  return detail.key === 'outdated' || detail.key === 'added'
    ? t[detail.key](detail.groups.length, groupLabels(detail.groups, locale))
    : t[detail.key]
}
