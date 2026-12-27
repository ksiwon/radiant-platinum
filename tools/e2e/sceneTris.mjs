// 장면마다 그려져야 할 삼각형의 하한 (천 개)
//
// 숫자는 2026-12-26 마지막 전체 실행(60312c82 · 91줄 통과)에서 잰 값이고, 하한은 그 절반이다(`FLOOR_SHARE`). 카메라 · 사람 · 흩뿌린 풀에 따라
// 조금씩 바뀌는 것은 지나가고, 땅이나 지역 한 벌이 통째로 빠진 것은 걸린다. ⚠️ 전에는 「0이 아니면 통과」라 원작 지형 0.6k만 선 201번도로 밤이
// 통과했다. 장면을 일부러 가볍게 만들었으면 다시 재서 숫자를 바꾼다 — 떨어진다고 하한만 낮추지 않는다
//
// gym1은 2026-12-27에 다시 쟀다. 그전 219.1k는 마른 바닥에도 거울을 켜서 무대를 두 번 그리던 값이다(52cf70af에서 껐다).
// gym6도 같은 날 거울 목록을 켜고 끄며 다시 쟀다. 옛 목록은 이 무대에 거울 셋(`M_B_029_Floor_19` · `_20` · `M_CB_029_Floor_01`)을 켜서 무대를 네 번 그렸다.
//
//   | 때 | 거울 없음 (지금) | 거울 셋 (옛 목록) |
//   | 포켓몬이 나오기 전 | 53.7k | (그전 값 209.5k) |
//   | 상대만 나왔다 | 59.5k | 236.9k |
//   | 둘 다 나왔다 | 66.9k | 266.4k |
//
// 빠진 것이 없어 하한을 절반이 아니라 85%로 둔다 — 포켓몬이 나오기 전의 빈 무대도 걸린다

/** 확인 지점 → 잰 삼각형 (천 개) */
export const SCENE_TRIS = {
  room: 16.6, door: 27, twinleaf: 1367.1, grass: 1482, poketch: 1628.6, 'grass-night': 1428.1, wild: 135,
  sandgem: 1348.6, mart: 52.2, jubilife: 1807.2, rival: 130.8, double: 130.8, center: 61.6, oreburgh: 1593.6,
  mine: 65.7, museum: 116.1, 'oreburgh-gate': 52.5, 'mine-deep': 60.5, gym1: 78.1, floaroma: 1265.5, forest: 347.6,
  chateau: 36.6, eterna: 557.8, cycle: 49.1, wayward: 105.1, 'eterna-clock': 45.6, 'gym2-upper': 73.5, gym2: 129.9,
  dept2: 56.2, galactic: 63.1, hearthome: 1231.6, gts: 59.1, contest: 87, 'hearthome-doors': 36, gym3: 59.8,
  vsseeker: 1863.7, solaceon: 1108.2, veilstone: 741.2, depot: 41.2, gamecorner: 93, 'veilstone-bags': 18, gym4: 149.6,
  pastoria: 1197, 'pastoria-water': 38.3, gym5: 104.4, marsh: 126.8, safari: 35.9, route213: 1290.6, celestic: 382.3,
  canalave: 455.5, library: 33.7, ironworks: 794.9, ironisle: 72.5, valor: 185.9, 'canalave-floats': 13.7, gym6: 66.9,
  coronet: 36.5, route217: 757.9, snowpoint: 379.8, 'coronet-4f': 40.9, 'coronet-peak': 80.8, gym7: 161.4,
  spear: 187.4, distortion: 26.9, 'distortion-b3f': 12.7, 'distortion-b4f': 13.6, sunyshore: 513.3,
  'galactic-hq': 814.6, lighthouse: 51.9, 'sunyshore-gears': 40.8, gym8: 310.8, victory: 110.9, league: 75.8,
  elite: 63.2, champion: 91.3, fight: 1122.4, battlepark: 527.6, battletower: 118.9, resort: 1269, survival: 393.1,
  route227: 409.7, route228: 558.4, stark: 119.8, frontier: 43.7, siwon: 26.6, origin: 48.2, turnback: 21.2,
  giratina: 11.9, mart8: 52.2,
}

export const FLOOR_SHARE = 0.5
/** 갈래까지 세어 본 장면은 더 바짝 본다 */
const SCENE_SHARE = { gym6: 0.85 }

/** 이 장면의 하한(개). 표에 없는 새 장면이면 1 — 「하나도 안 올라갔다」만 본다 */
export function trisFloor(id) {
  const k = SCENE_TRIS[id]
  return k === undefined ? 1 : Math.round(k * 1000 * (SCENE_SHARE[id] ?? FLOOR_SHARE))
}
