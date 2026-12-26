// 실내를 **BDSP 방**으로 세운다 (docs/orders/VISUAL_20260929.md §5)
//
// 원작 실내는 저폴리 상자에 작은 그림을 입힌 것이라 가까이서 보면 가구가 판때기다. BDSP는 같은 방을 입체로 다시 지었고
// (`Environments/prefab_map` — 225벌이 우리 맵 이름과 짝이 맞는다), 방 이름이 원작 내부 맵 이름과 같다(`C01R0101`).
//
// ⚠️ **좌표는 대개 옮기지 않는다.** BDSP 방은 원작 칸 좌표 그대로 지어져 있다 — 방송국 1층(`c01r0101`)의 사람 셋과 워프 셋이
// 원작과 같은 칸에 서고(`PlaceData_C01R0101` · `MapWarp_C01R0101`), 바닥이 x 1~20 · z 3~13으로 우리 칸 경계와 같다.
// 그래서 행렬 원점에 그대로 놓는다. 충돌 · 높이 · 워프 · 사람은 여전히 원작 자료가 쥔다 — 이 층은 그림만이다.
// 통째로 칸 단위만큼 밀려 지어진 방만 옮긴다(`placementOf`).
//
// ⚠️ **천장은 1인칭에서만 보인다.** BDSP는 부감 게임이라 방에 천장이 덮여 있고(`Ceil*`), 3인칭 카메라는 그 위에 있다.
// 부감이 안 보여 준 자리(남쪽 벽 · 문간 · 천장 없는 홀)는 그 방의 재질로 메운다(`roomShell`).
//
// ⚠️ **방이 없는 맵은 원작 그림 그대로다.** 짝은 이름이 먼저고, 없으면 같은 원작 방 모양(행렬)을 쓰는 다른 맵의 방을 빌린다 —
// 포켓몬센터 · 상점은 BDSP에 잔모래마을 것 한 벌씩뿐이고(`t02pc0101` · `t02fs0101`) 원작도 방 모양을 돌려쓴다
//
// ⚠️ **움직이는 장치는 원작 쪽이 그린다** (`FeatureProps` · `movingProps`). BDSP 체육관에는 승강판 · 톱니 · 물바닥이 정적 메시로
// 구워져 있어서(애니메이션 0개) 그대로 두면 굳은 BDSP 장치 위에서 원작 장치가 따로 움직였다. 원작 장치가 그 맵에 서면 BDSP의 그
// 부분만 숨긴다(`deviceMaterials`)
import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Box3, BufferAttribute, BufferGeometry, Mesh, Vector3, type Group, type Material, type Object3D } from 'three'
import { assets } from '../data/providers/assetProvider'
import { firstPersonView } from '../engine/actor/camera'
import { npcActors, type NpcActor } from '../engine/actor/npcs'
import { mapById, warpsOf, world } from '../engine/map/world'
import { liftForMap } from '../engine/world/platformLift'
import { PASTORIA_GYM_MAP } from '../engine/world/pastoriaGym'
import { sunyshoreRoomOf } from '../engine/world/sunyshoreGym'
import { disposeTree } from './disposeTree'
import { useBdspMark } from './bdspReady'
import { liveWater } from './BdspField'
import { liveMotion, liveMotionMaterials, type BdspMotion } from './bdspMotion'
import { FieldFx } from './FieldFx'
import { holdBdspDoors } from './DoorAnimations'
import { holdBdspSigns } from './ObjectProps'
import { shellRoom } from './roomShell'
import { repaintStains } from './roomStains'
import { projectGround } from './bdspProjection'

const loader = new GLTFLoader()

/** 구워 둔 방 이름들 (`models/room/index.json`). 없는 설치본이면 빈 목록 — 그때는 다들 원작 그림이다 */
let index: Promise<ReadonlySet<string>> | null = null
function roomIndex(): Promise<ReadonlySet<string>> {
  index ??= assets().text('models/room/index.json')
    .then((t) => new Set((JSON.parse(t) as { rooms?: string[] }).rooms ?? []))
    .catch(() => new Set<string>())
  return index
}

/**
 * **원작 방과 생김이 다른** BDSP 방 — 이름은 짝이 맞지만 BDSP가 체육관을 다시 지어서 원작 칸 위에 얹으면 어긋난다. 이 방들은
 * 원작 그림으로 그린다(장치도 원작 쪽이 움직인다).
 *
 * 실측 (`models/room/*.glb` ↔ 원작 이벤트 자료):
 * · `c02gym0101` 운하 — 층 바닥이 y 0 · 21 · 42 · 63이다. 원작은 10칸 간격(10 · 20 · 30 · `CANALAVE_FLOOR_HEIGHT`)이고 관장이 30에
 *   선다 — 2층부터 발밑이 비고 판 스물넷이 허공을 오간다
 * · `c04gym0101` 영원 — BDSP는 입구 방(x 3~14 · z −1~12)과 꽃밭(`c04gym0102`)을 따로 지었다. 원작은 한 방이라 입구 워프 (11, 27)와
 *   시계 한가운데 (11, 13)가 BDSP 바닥 밖이다
 * · `c07gym0101` 장막 — 입구 매트가 z 25.7인데 원작 워프는 z 30이고, 바닥이 z 26에서 끝나 원작 사람 (13, 29)가 바닥 밖에 선다.
 *   BDSP 타이어 열(바닥에 누운 것)과 원작 타이어 더미 열하나는 (8, 10) 한 곳만 겹친다
 * · `c05gym0101` · `c05gym0104` 연고 체육관 입구 · 넷째 방 — BDSP는 두 이름에 같은 한 방(바닥 x 1~18 · z 0~23, 문 매트
 *   (9, 22))을 구웠다. 원작 입구 방은 바깥 문이 (4, 8)이고 넷째 방은 (4, 13)으로 돌아간다 — 문만 x 5 · z 14칸 어긋난다
 * · `c01r0601` GTS — BDSP 문 매트는 (10, 15)인데 원작 문은 (13, 18)이다. 방을 (3, 3) 옮겨도 원작 사람 (24, 7) · (25, 12) ·
 *   (3, 9) · (3, 13)이 바닥(옮긴 뒤 x 4~23) 밖이다 — 원작 방이 더 넓다(행렬 205 건물이 x 26.5까지)
 * · `c07r0101` 게임코너(맵 136) — BDSP는 게임코너를 없앴고 이 이름에 **옷가게**를 지었다(옷걸이 · 마네킹 · 매대). 칸은 맞지만
 *   슬롯 · 코인 교환대가 하나도 없다 (PARITY §7.6 — 슬롯은 돈다)
 * · `d31r0201` 배틀타워 로비(맵 326 · 던전이지만 짝짓기가 같다) — BDSP 바닥이 x 1~22 · z 0~18인데 원작 입구는 (14~16, 19)이고
 *   사람이 (25, 13) · (24, 7)까지 선다. 원작 방이 더 넓고 깊어서 어떻게 옮겨도 입구와 오른쪽 사람이 바닥 밖 허공이다
 *   (`.audit/shots/review-after/places/battletower-3p-b.png`)
 * · `c10r0101` 포켓몬리그 로비(맵 175) — 원작은 뒷벽에 파인 알코브 둘에 간호순 (4, 1) · 점원 (16, 1) · (17, 1)이 서고 PC가
 *   그 사이 (8, 0)이다(카운터 타일은 z 2 줄). BDSP는 알코브 없는 홀로 다시 지어 뒷벽이 z 2.5 통벽이고 카운터를 그 앞
 *   z 5~6에 놓았다 — 원작 사람과 PC가 통벽 **뒤**에 서서 안 보이고, 원작 충돌로는 카운터에 못 닿고 BDSP 기계 속을 걷는다
 *   (`.audit/probe/rfCheck.mjs` — 사람 칸이 바닥 밖 · 벽 뒤인지 방마다 잰다)
 * · `c04r0401`(맵 80) — 원작은 벽(x 5 · x 9, z 3~12)으로 나뉜 통로 셋(x 2~4 · 6~8 · 10~12)이다. BDSP는 트인 홀 하나에 바닥이
 *   x 1~10이라 오른쪽 통로 사람 (10, 7)이 오른벽 밖에 서고, 원작 충돌로는 보이지 않는 벽에 막힌다
 * · `c05r0101`(맵 103) — 원작은 위 복도(z 3~4) 아래로 오른쪽 x 11~20이 z 12까지 트여 있다. BDSP는 그 자리에 칸막이 벽(z 7 줄,
 *   가운데만 뚫림)을 세워 원작 사람 (19, 7) · (20, 7)이 벽 속에 서고 주인공이 벽을 지나간다
 * · `c04r0201` · `c04r0202` · `c04r0203` 갤럭시단 빌딩 1~3층(맵 72~74) — 원작 걸음칸은 x 1~22인데 BDSP 바닥은 x 3~19이고, 계단도
 *   원작은 층마다 넷(x 3 · 8 · 14 · 20 줄)인데 BDSP는 둘이다. 2층 오름계단 (14, 3)이 3층 (2, 3) — 서쪽 벽 밖 허공 — 에 내려서 4층
 *   간부에게 가는 길이 허공을 지난다. 1층 로토무 방 벽(깃발 710)과 그 문 (2, 2), 2층 단원 (19, 8)도 벽 너머다. 원작 칸막이는
 *   계단 칸을 나눌 뿐 퍼즐이 아니라 원작 그림으로 둔다. 4층(`c04r0204`)은 BDSP 방이 없어 원래 원작 그림이다
 * · (관문 `r218r0101` · `c05r0301`은 더 이상 여기 없다 — 원작 홈 칸을 `roomClosed`가 막고 BDSP 방을 쓴다. 사용자 결정 2026-10-12)
 * · `c05r0801`(맵 112) — BDSP가 z 7 줄에 흰 칸막이 벽을 세워 원작 걸음칸 (12~20, 7) 아홉이 벽 속이다
 *   (`.audit/probe/rfCheck.mjs` 걸음칸 검사 · `shots/followup/rooms/ov_109_*` · `ov_112_*`)
 */
export const MISFIT_ROOMS: ReadonlySet<string> = new Set([
  'c02gym0101', 'c04gym0101', 'c07gym0101', 'c05gym0101', 'c05gym0104', 'c01r0601', 'c07r0101', 'd31r0201', 'c10r0101',
  'c04r0401', 'c05r0101', 'c04r0201', 'c04r0202', 'c04r0203', 'c05r0801',
])

/**
 * **같은 행렬의 남의 방을 빌리지 않는** 맵 (원작 맵 이름, 소문자). 제 방이 없을 때 `roomFor`는 같은 행렬의 다른 맵 방을 빌리는데,
 * 생김이 다르면 원작 그림으로 둔다. 빌려 주는 쪽의 제 방은 그대로다(`MISFIT_ROOMS`와 다른 점).
 * · `c05r0601`(맵 110) — `r218r0101`(218번 도로 게이트)을 빌렸는데 원작은 북쪽 벽에 알코브(x 8~10 · z 3~4)가 있고 사람이
 *   (9, 4)에 선다. 빌린 방은 북쪽 벽이 z 4.5 통벽이라 그 사람이 벽 속에 묻힌다 (같은 행렬의 다른 관문은 홈을 막고 BDSP 방을 쓴다 — `roomClosed`)
 */
const NO_BORROW_MAPS: ReadonlySet<string> = new Set(['c05r0601'])

/**
 * **칸 단위로 통째 밀려 지어진 방** — 그만큼 옮겨 놓는다 (칸, [x, z]). 잰 법: 바깥으로 나가는 문 워프 칸 한가운데 ↔ 같은 x의
 * 문 매트(`M_C_001_Mat_*`, 바닥에 누운 것) z 한가운데. 맞는 방은 매트가 칸 한가운데보다 0.21 남쪽이다(`t01r0301` 8.71 ↔ 문
 * (4, 8) · `c07r0201` 12.71 ↔ (10, 12) — 방 83벌이 같다).
 * · `c04r0201` 갤럭시단 빌딩 1층(맵 72 · 같은 행렬의 572) — 매트 z 12.71 ↔ 문 (11, 15) 15.5: −2.79 = −3.00 − (−0.21). 계단
 *   (`Stair_01` z 2.95~4.79)도 원작 계단 워프 (14, 6)과 같은 3칸이다. 지금은 방 폭이 달라 `MISFIT_ROOMS`에 들어 안 쓴다
 */
const ROOM_PLACEMENT: Readonly<Record<string, readonly [number, number]>> = { c04r0201: [0, 3] }

/**
 * **제 이름의 방이 없고 같은 행렬의 형제도 없는 건물이 BDSP에서 어느 방을 쓰는가** (원작 맵 이름 → 방 번들 이름, 소문자).
 *
 * BDSP는 집 · 상점 · 건물 층을 **한 벌씩 돌려쓴다** — 존 표(`Dpr/scriptableobjects/gamesettings`의 `MapInfo.ZoneData[].AssetBundleName`)에서
 * 민가 마흔 곳이 `t01r0301` · `c05r0901` · `c04r0701` · `c02r0501` … 예닐곱 번들에 나뉜다. 원작은 같은 집을 맵마다 다른 행렬로 두었으므로
 * (행렬 125 하나가 아홉 맵) 이름 · 행렬로는 짝이 안 맺힌다. 그래서 **BDSP가 그 건물에 붙여 둔 번들**을 적는다.
 *
 * 근거는 둘이다 — ① 존 표의 캡션(`トバリ:民家1 · 2` → `c05r0901` · `サバイバルエリア:民家2` → `c05r0901` · `208ばんどうろ:民家（木の実爺）` →
 * `t01r0301` · `213ばんどうろ:足跡博士の家` → `c05r0901` · `ノモセ:フレンドリィショップ` → `t02fs0101`) ② 원작 칸(통행 · 사람 · 워프)을 방 바닥에
 * 얹어 센 맞춤(`.audit/probe/pairSearch.mjs` · `ascii.mjs`) — 걸을 수 있는 칸에 BDSP 바닥이 없는 칸 0 · 사람 · 워프가 바닥 밖 0 · 벽 뒤 0.
 *
 * · 행렬 125 집(`c01r0901` · `c01r1001` · `c06r0401` · `c07r0501` · `c07r0601` · `c08r0701` · `t06r0201` · `r228r0301`) — 원작 방 안쪽이 x 1~9 · z 3~8이고
 *   BDSP `c05r0901` 바닥이 x 1~10 · z 3~9다. 걸음 37칸이 전부 바닥 위고 막힌 17칸 중 7칸이 빈 바닥(BDSP 가구가 더 적다)이다
 * · `r208r0101` — `t01r0301`: 걸음 38칸 전부 바닥 위 · 사람 넷이 바닥 안
 * · `r213r0201` 발자국 박사의 집 — BDSP 존 표가 `c05r0901`을 붙였다
 * · `c06fs0101` 연못시티 프렌들리숍 — BDSP 상점 `t02fs0101`이 원작 행렬 206 위에 걸음 64칸이 전부 바닥 위다
 * · `c03r0103` · `c03r0203` 철광마을 건물 3층 — BDSP는 2층까지만 지었고 같은 바닥(x 3~19 · z 3~13)의 건물 2층 `c01r0302`를 쓴다
 *
 * ⚠️ **행렬 125 맵 중 `c01r0401`은 뺀다** — 들어올 문이 없는 자리표시 맵이고 문이 (9, 11)로 방(z 3~8) 밖이다
 */
export const ROOM_ALIAS: Readonly<Record<string, string>> = {
  c01r0901: 'c05r0901', c01r1001: 'c05r0901', c06r0401: 'c05r0901', c07r0501: 'c05r0901', c07r0601: 'c05r0901',
  c08r0701: 'c05r0901', t06r0201: 'c05r0901', r228r0301: 'c05r0901', r213r0201: 'c05r0901',
  r208r0101: 't01r0301', c06fs0101: 't02fs0101', c03r0103: 'c01r0302', c03r0203: 'c01r0302',
  // 세로 관문 — BDSP 존 표가 212번 · 214번 · 225번 관문에 붙인 번들. 네 모서리 홈은 `roomClosed`가 막는다
  c05r0701: 'c05r0301', c11r0201: 'c05r0301', r214r0101: 'c05r0301',
}

/** 그 방을 놓을 자리 (칸) — 대개 원점이다 */
export function placementOf(room: string): { x: number, z: number } {
  const p = ROOM_PLACEMENT[room]
  return p ? { x: p[0], z: p[1] } : { x: 0, z: 0 }
}

/** 이 맵이 쓸 방. 이름이 먼저 · 없으면 같은 행렬의 다른 맵 방 · 둘 다 없으면 `null`. 생김이 다른 방(`MISFIT_ROOMS`)은 안 쓴다 */
export function roomFor(mapId: number, rooms: ReadonlySet<string>): string | null {
  const here = mapById(mapId)
  if (!here || here.matrix === 0) return null
  const fits = (name: string): boolean => rooms.has(name) && !MISFIT_ROOMS.has(name)
  const own = here.name.toLowerCase()
  if (rooms.has(own)) return fits(own) ? own : null
  if (NO_BORROW_MAPS.has(own)) return null
  // BDSP가 그 건물에 붙여 둔 번들이 먼저다 — 같은 행렬의 형제는 그것이 없을 때만
  const alias = ROOM_ALIAS[own]
  if (alias !== undefined && fits(alias)) return alias
  for (const m of world.maps ?? []) {
    if (m.matrix !== here.matrix) continue
    const name = m.name.toLowerCase()
    if (fits(name)) return name
  }
  return null
}

/**
 * 이 맵에서 원작 장치(`movingProps`의 `featureProps`)가 **실제로 서는** BDSP 장치 재질. 없으면 `null` — 그대로 둔다.
 *
 * 움직이는 부분만이다 — 틀 · 단추는 원작 쪽이 따로 안 그리므로 BDSP 것이 남아야 한다(들판 체육관 단추 `Button_0x` ·
 * `SwitchFrame`은 둔다). 실측 자리:
 * · 승강판(`platformLift` — 강철섬 B1F · B2F · B3F, 사천왕 방 앞 다섯, 챔피언 방): BDSP `…_Elevator_01`이 원작 시작 칸에 판 크기로
 *   선다(사천왕 방 앞 x 3.02~5.98 · z 11.02~12.98 ↔ 원작 (3, 11) · 챔피언 방 (7.02~9.98, 8.02~9.98) ↔ (7, 8))
 * · 들판 물바닥(`PASTORIA_GYM_MAP`): BDSP `SeaWater_03`이 y 4 한 장(x 1~26 · z 2~40)이다 — 원작 높이판 상자(1, 2, 25, 38)와 같은
 *   자리이고, 높이는 원작 세 단(0 · 2 · 4) 중 가장 높은 단에 굳어 있다
 * · 물가 톱니(`sunyshoreRoomOf`): `GearCorner_01`이 톱니, `Switch_01`이 톱니 위 길이다 — 1번 방 톱니 셋의 한가운데가
 *   (3.5, 8.5) · (8.5, 8.5) · (13.5, 8.5)로 원작 `SUNYSHORE_GEARS` + `SUNYSHORE_PROP_OFFSET`과 같다
 */
export function deviceMaterials(mapId: number): RegExp | null {
  if (liftForMap(mapId) !== null) return /_Elevator_\d/
  if (mapId === PASTORIA_GYM_MAP) return /_SeaWater_\d/
  if (sunyshoreRoomOf(mapId) !== null) return /_(GearCorner|Switch)_\d/
  return null
}

/** 원작 장치가 대신 그리는 BDSP 장치를 숨긴다. 숨긴 메시들을 돌려준다 — 맵이 바뀌면 되살릴 몫이다 */
export function hideDevices(root: Object3D, mapId: number): Mesh[] {
  const re = deviceMaterials(mapId)
  const out: Mesh[] = []
  if (!re) return out
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (!mats.some((m) => re.test(m.name))) return
    o.visible = false
    out.push(o)
  })
  return out
}

/** 지금 맵의 방 이름 — 목차가 오기 전과 방이 없는 맵은 `null` */
export function useBdspRoom(mapId: number): string | null {
  const [rooms, setRooms] = useState<ReadonlySet<string> | null>(null)
  useEffect(() => {
    let alive = true
    void roomIndex().then((r) => { if (alive) setRooms(r) })
    return () => { alive = false }
  }, [])
  return rooms ? roomFor(mapId, rooms) : null
}

/**
 * 사천왕 방문 그림 번호 (`OBJ_EVENT_GFX_ELITE_FOUR_ROOM_DOOR` — `generated/object_events_gfx.txt` 210째 줄, 0부터 209)
 */
export const ELITE_FOUR_DOOR_GFX = 209

/** 사천왕 방 넷 (맵 177 · 179 · 181 · 183 — 나무 · 대지 · 불꽃 · 사념) */
const ELITE_FOUR_ROOM = /^c10r010[3579]$/

/**
 * **사천왕 방문 — BDSP 문짝을 원작 문 객체에 매단다.** 원작은 방문 둘이 객체다(`LOCALID_ENTRANCE_DOOR` (8, 12) ·
 * `LOCALID_EXIT_DOOR` (8, 2), `FLAG_HIDE_POKEMON_LEAGUE_*_DOOR`) — 들어오면 뒷문이 닫히고 이기면 앞문이 열린다(객체가 사라진다).
 * BDSP는 두 문짝을 **닫힌 채 한 조각**(`M_D_047_DoorInner_01`, z 2.40~2.46 · 12.40~12.46)으로 구웠고, 원작 문 객체는 BDSP 위에서
 * 안 선다(`ObjectProps`의 `BDSP_BAKED_KINDS`) — 그대로 두면 이긴 뒤에도 앞문이 닫힌 채 그 속으로 걸어 나갔다.
 *
 * 그래서 문짝을 z로 둘로 갈라 각자 그 칸의 문 객체가 서 있을 때만 보인다(`eliteDoorShown`). 갈라 둔 조각은 `holdBdspDoors`가
 * 문짝 하나씩으로 잡는다
 */
export function splitEliteFourDoors(root: Object3D, room: string): { mesh: Mesh, x: number, z: number }[] {
  if (!ELITE_FOUR_ROOM.test(room)) return []
  const found: Mesh[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
    if (mats.length === 1 && /_DoorInner_\d/.test(mats[0]!.name)) found.push(o)
  })
  const out: { mesh: Mesh, x: number, z: number }[] = []
  for (const o of found) {
    const g = (o.geometry as BufferGeometry).index ? (o.geometry as BufferGeometry).toNonIndexed() : o.geometry as BufferGeometry
    const pos = g.getAttribute('position')
    g.computeBoundingBox()
    const mid = (g.boundingBox!.min.z + g.boundingBox!.max.z) / 2
    const halves: [number[], number[]] = [[], []]
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3
      halves[cz < mid ? 0 : 1].push(i)
    }
    if (halves[0].length === 0 || halves[1].length === 0) continue
    const parent = o.parent
    if (!parent) continue
    for (const tris of halves) {
      const piece = new BufferGeometry()
      for (const [key, attr] of Object.entries(g.attributes)) {
        const a = attr as BufferAttribute
        const arr = new (a.array.constructor as new (n: number) => Float32Array)(tris.length * 3 * a.itemSize)
        for (const [k, i] of tris.entries()) {
          for (let v = 0; v < 3 * a.itemSize; v++) arr[k * 3 * a.itemSize + v] = a.array[i * a.itemSize + v]!
        }
        piece.setAttribute(key, new BufferAttribute(arr, a.itemSize, a.normalized))
      }
      const mesh = new Mesh(piece, o.material)
      mesh.name = `${o.name} (${String(out.length)})`
      mesh.position.copy(o.position); mesh.quaternion.copy(o.quaternion); mesh.scale.copy(o.scale)
      mesh.receiveShadow = o.receiveShadow; mesh.castShadow = o.castShadow
      parent.add(mesh)
      mesh.updateMatrixWorld(true)
      const c = new Box3().setFromObject(mesh).getCenter(new Vector3())
      // 방 그룹 안 좌표 — 놓을 자리(`placementOf`)는 아직 안 걸었다
      out.push({ mesh, x: Math.floor(c.x), z: Math.floor(c.z) })
    }
    parent.remove(o)
    if (g !== o.geometry) g.dispose()
    o.geometry.dispose()
  }
  return out
}

/** 그 칸에 사천왕 방문 객체가 서 있는가 — 깃발로 숨은 문은 배치표에서 아예 안 선다 */
export function eliteDoorShown(list: readonly NpcActor[], x: number, z: number): boolean {
  return list.some((a) => a.gfx === ELITE_FOUR_DOOR_GFX && a.x === x && a.z === z && a.visible)
}

export function BdspRoom({ name, mapId }: { name: string, mapId: number }) {
  const [scene, setScene] = useState<Group | null>(null)
  const [failed, setFailed] = useState(false)
  /** 렌즈마다 켜고 끌 것 (`shellRoom`) · 문 객체에 매단 사천왕 방문 */
  const [lens, setLens] = useState<{
    first: readonly Object3D[], hanging: readonly Object3D[], shafts: readonly Object3D[]
    doors: readonly { mesh: Mesh, x: number, z: number }[]
  }>({ first: [], hanging: [], shafts: [], doors: [] })
  useBdspMark(name, scene !== null, failed)
  const motion = useRef<BdspMotion | null>(null)
  const eye = useRef(new Vector3())

  useEffect(() => {
    let alive = true
    const path = `models/room/${name}.glb`
    const provider = assets()
    let held: Group | null = null
    let release: (() => void)[] = []
    provider.objectUrl(path)
      .then((url) => loader.loadAsync(url).finally(() => { provider.releaseObjectUrl(path) }))
      .then((gltf) => {
        if (!alive) { disposeTree(gltf.scene); return }
        held = gltf.scene
        repaintStains(gltf.scene, name)
        projectGround(gltf.scene)
        hideDevices(gltf.scene, mapId)
        liveWater(gltf.scene)
        // 흐르는 그림(TV · PC 화면 · 기계 불빛) · 바람 흔들림 — 물 뒤에 (`bdspMotion`)
        liveMotionMaterials(gltf.scene)
        motion.current = liveMotion(gltf.scene, gltf.animations)
        const at = placementOf(name)
        const doors = splitEliteFourDoors(gltf.scene, name)
          .map((d) => ({ mesh: d.mesh, x: d.x + at.x, z: d.z + at.z }))
        // 껍데기는 방 그룹 안 좌표로 짓는다 — 워프도 그 좌표로 옮겨 넘긴다
        const shell = shellRoom(gltf.scene, warpsOf(mapId).map((w) => ({ x: w.x - at.x, z: w.z - at.z })))
        gltf.scene.position.set(at.x, 0, at.z)
        // 문짝 · 간판 자리는 세계 좌표로 잡는다 — 놓을 자리를 건 뒤에
        release = [holdBdspDoors(gltf.scene), holdBdspSigns(gltf.scene)]
        // 문빛(`EntranceLight`)은 줄기이면서 바닥 남쪽 끝 너머에 매달려 있다 — 어느 렌즈에서도 안 그린다
        const both = shell.shafts.filter((s) => shell.hanging.includes(s))
        for (const o of both) o.visible = false
        setLens({
          first: shell.first,
          hanging: shell.hanging.filter((o) => !both.includes(o)),
          shafts: shell.shafts.filter((o) => !both.includes(o)),
          doors,
        })
        setScene(gltf.scene)
      })
      .catch((e: unknown) => {
        console.error(`방 ${name}을 못 세웠다`, e)
        if (alive) setFailed(true)
      })
    // ⚠️ **떼면 버린다** (`disposeTree`)
    return () => {
      alive = false
      for (const r of release) r()
      motion.current?.dispose()
      motion.current = null
      if (held) disposeTree(held)
    }
  }, [name, mapId])

  useFrame(({ camera }, dt) => {
    motion.current?.update(dt, camera.getWorldPosition(eye.current))
    // ⚠️ **눈이 실제로 어디 있나로 가른다** (`firstPersonView`) — 설정 값을 보면 컷신 동안 3인칭 카메라가 천장에 막힌다
    const first = firstPersonView()
    for (const c of lens.first) c.visible = first
    // 바닥 남쪽 끝 너머 문 · 문턱 · 문빛은 부감에서 방 앞 허공에 매달린다
    for (const c of lens.hanging) c.visible = first
    // 빛 줄기는 눈높이에서 사람 모양 흰 덩이로 읽힌다
    for (const c of lens.shafts) c.visible = !first
    for (const d of lens.doors) d.mesh.visible = eliteDoorShown(npcActors.list, d.x, d.z)
  })

  return scene ? <><primitive object={scene} /><FieldFx root={scene} /></> : null
}
