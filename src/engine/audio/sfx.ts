// 효과음 번호 (DATA.md §2.18)
//
// **어느 소리를 언제 내는지는 디컴프가 정한다.** 이름만 보고 고르면 그럴듯한
// 다른 소리를 집게 된다 — BGM에서 이미 한 번 그랬다(야생 배틀 곡 자리에
// 아카기 곡을 적었다).
//
// 이름 → 번호는 `generated/sdat.txt`가 준다. 그 파일은 `이름 = 숫자` 닻을 두고
// 그 뒤로 하나씩 올라가는 목록이라 **줄 번호에 상수를 더하는 방식으로는 안 된다** —
// SE 구간에서 어긋난다. 닻을 읽어 세면 SEQ 이름 1013개 중 982개가 SDAT의 `SYMB`와
// 글자까지 같고, 다른 31개는 디컴프가 일부러 고쳐 붙인 이름이다.
//
// ⚠️ `SEQ_SE_CONFIRM`이 그 31개 중 하나다. SDAT는 같은 번호를 `SEQ_SE_DP_SELECT`라
// 부른다 — 이름으로 찾으면 못 찾는다.

export const SFX = {
  /**
   * 메뉴. `Menu_ProcessInput`이 **A·B·상하좌우 전부** 이 하나를 쓴다
   * (`menu.c` 71~110줄). 고르는 소리와 움직이는 소리가 따로가 아니다
   */
  MENU: 1500,
  /**
   * `SEQ_SE_DP_SELECT78`. 시작 메뉴의 **커서 이동**
   * (`start_menu.c:690` `Menu_ProcessInputWithSound(menu->menu, SEQ_SE_DP_SELECT78)`).
   * 결정·취소는 그대로 `SEQ_SE_CONFIRM`(`MENU`)이다 (`menu.c`의 `Menu_ProcessInputWithSound`)
   */
  START_MENU_MOVE: 1504,
  /** `SEQ_SE_DP_WIN_OPEN`. 시작 메뉴를 여는 순간 (`overlay005/field_control.c:332`) */
  WIN_OPEN: 1533,
  /** `SEQ_SE_DP_DECIDE`. 배틀 화면이 고를 때 쓴다 (`battle_display.c`) */
  DECIDE: 1501,
  /** `SEQ_SE_DP_DOOR_OPEN`. 문 (`ov5_021D431C.c`) */
  DOOR: 1541,
  /**
   * 문 소리 (`DoorAnimation_GetSoundEffectType` · `overlay005/ov5_021D431C.c:141-146·466-477`).
   *
   * 열 때: 미닫이 `DOOR10` · 상점 문 `PL_DOOR_OPEN5` · 나머지 `DOOR_OPEN`(`DOOR`).
   * 닫을 때: 미닫이와 상점 문은 **소리가 없고**(`:189-194`) 나머지만 `DOOR_CLOSE2`다
   */
  DOOR_SLIDING: 1544,
  DOOR_STORE: 1492,
  DOOR_CLOSE: 1543,
  /** `SEQ_SE_DP_FW015`. 풀베기 (`overlay006/ov6_02248050.c:211`) */
  FIELD_CUT: 1611,
  /** `SEQ_SE_DP_FW088`. 바위깨기 (`ov6_02248050.c:290·309`) */
  FIELD_ROCK_SMASH: 1610,
  /**
   * `SEQ_SE_DP_FW463`. 폭포를 오르내리기 시작할 때 (`ov5_021DFB54.c:1235·1352`).
   *
   * ⚠️ **`WATERFALL`(1488, `SE_PL_FW463`)과 다른 소리다** — 그쪽은 깨어진 세계의 폭포
   */
  WATERFALL_CLIMB: 1613,
  /** `SEQ_SE_DP_JITENSYA`. 자전거에 올라탈 때 (`PlayerAvatar_RequestStateCycle`, `ov5_021DFB54.c:296`) */
  BIKE_RIDE: 1560,
  /**
   * `SEQ_SE_DP_F209`. 도는 판에 올라설 때마다 (`ov5_021E1154.c:65`) — 판 하나마다 한 번이다.
   * 얼음(`actor/ice`)이 아니라 골풀무제철소의 `TILE_BEHAVIOR_SLIDE_*`다
   */
  SLIDE_PANEL: 1624,
  /**
   * `SEQ_SE_DP_UG_023`. 괴력 바위를 밀기 시작할 때(`ov5_021DFFBC`, 578줄)와
   * 바위오르기가 벽에 올라붙을 때(`SubTask_RockClimb_CreateMount`, 1085줄)
   */
  ROCK_MOVE: 1575,
  /** `SEQ_SE_DP_KAIDAN2`. 계단·동굴 (`field_map_change.c` 631·1516줄) */
  STAIRS: 1539,
  /** `SEQ_SE_DP_NAGERU`. 공 던지기 (`battle_script.c` 10398줄) */
  THROW: 1802,
  /** `SEQ_SE_DP_POKE_DEAD3`. 쓰러질 때 */
  FAINT: 1795,
  /** `SEQ_SE_DP_HINSI`. 체력이 바닥일 때 (`battle_main.c` 1564줄) */
  LOW_HP: 1796,
  /** `SEQ_SE_DP_KAIFUKU`. 회복 */
  HEAL: 1516,
  /** `SEQ_SE_DP_SAVE`. 저장 (`clear_game.c` 136줄) */
  SAVE: 1563,
  /**
   * `SEQ_SE_PL_FW463`. 깨어진 세계의 폭포 (`ov9_02249960.c` 8223·8545줄).
   *
   * 뛰어들 때 켜고 다 내려간 자리에서 끈다(8429·8726줄) — 11초를 흐른다
   */
  WATERFALL: 1488,
  /**
   * `SEQ_SE_PL_FW089`. 깨어진 세계의 승강 발판 — 떨기 시작할 때 켜고(`ov9_02249960.c:5275`) 마지막
   * 다리가 닿을 때 끈다(5471). 두 다리짜리 자리에서도 한 번만 켠다
   */
  DISTORTION_ELEVATOR: 1481,
  /**
   * `SEQ_SE_PL_FW089B`. B2F의 미끄러지는 판 — 떨기 시작할 때 켜고(6500) 다 가서 끈다(6650).
   * 사건 하나에 판 밀기가 둘이라 두 번 난다
   */
  DISTORTION_SLIDE: 1482,
  /**
   * `SEQ_SE_PL_SYUWA3`. B6F에서 B7F로 가는 발판이 디딤돌 깃발(2423)로 나타날 때
   * (`DistWorldMovingPlatformProp_AnimTick`, 6240)
   */
  DISTORTION_APPEAR: 1484,
  /**
   * `SEQ_SE_DP_SUTYA2`. 깨어진 세계에서 벽·천장으로 뛰어 내려설 때
   * (`JumpOnFloatingPlatform`의 `..._MOVE_PLAYER` 끝, `ov9_02249960.c:2887`)
   */
  DISTORTION_LAND: 1607,
  /**
   * `SEQ_SE_DP_ELEBETA2`. 승강기가 오르내리는 소리
   * (`overlay006/elevator_animation.c`의 `..._STATE_PLAY_WITH_SOUND`).
   *
   * ⚠️ **오르든 내리든 같은 소리다.** 원작이 `if (dir == UP) … else …`로 갈라
   * 놓고 양쪽에 같은 번호를 적었다 — 방향으로 소리를 나누면 원작에 없는 것을 짓는 셈이다
   */
  ELEVATOR: 1554,
  /** `SEQ_SE_DP_PINPON`. 승강기가 다 왔을 때의 「띵동」. 이 소리가 끝나야 문이 열린다 */
  ELEVATOR_DING: 1521,
  /**
   * `SEQ_SE_DP_FW019`. 기라티나 그림자가 **달아날 때**
   * (`ov9_02249960.c`의 `GIRATINA_SHADOW_PROP_SFX_KIND_FLEE`).
   *
   * 그림자 넷 중 소리가 갈린다 — 1F와 B4F 셋은 울음소리(`SFX_KIND_CRY`)고,
   * 기라티나 방 둘째만 이 소리다. 첫째는 소리가 없다
   */
  GIRATINA_FLEE: 1609,
  /**
   * `SEQ_SE_PL_GIRA`. 기라티나가 하늘에서 내려설 때
   * (`EventCmdPlayGiratinaArrival_InitSpriteAndSky`)
   */
  GIRATINA_ARRIVE: 1489,
  /**
   * `SEQ_SE_PL_W363`. 쉐이미가 그라시데아로 모습을 바꿀 때 — 입자를 세우는 순간 울린다
   * (`LoadParticleResources`의 `SPECIES_SHAYMIN` 갈래, `form_change.c`). 울음소리는 입자가 다 흩어진 뒤다.
   * 번호는 `sdat.txt`의 닻(1282 = 1350)에서 센 1296번째 줄이다 (기라티나 쪽 `…W467109`는 바로 앞 줄, 1363)
   */
  SHAYMIN_FORM_CHANGE: 1364,

  /**
   * 기술이 맞는 소리 셋. **효과에 따라 다른 소리다** —
   * `BattleDisplay_FlyMoveHitSoundEffect`(`battle_display.c` 1694줄)가
   * `effectiveness`로 갈라 `Sound_PlayPannedEffect`를 부른다:
   * 0(보통) → `KOUKA_M` · 1(별로) → `KOUKA_L` · 2(굉장) → `KOUKA_H`.
   *
   * ⚠️ 쇼다운은 **보통일 때 아무 줄도 안 보낸다.** `-supereffective`/`-resisted`가
   * 없다는 것이 곧 보통이므로, 없을 때 `KOUKA_M`을 내야 대부분의 타격에 소리가 난다
   */
  HIT_SUPER: 1788,
  HIT_WEAK: 1789,
  HIT_NORMAL: 1790,
  /** `SEQ_SE_DP_BOWA2`. 공에서 나올 때 (`battle_display.c` 2058줄) */
  SEND_OUT: 1798,
  /** `SEQ_SE_DP_NIGERU`. 도망 */
  FLEE: 1792,
  /** `SEQ_SE_DP_GETTING`. 잡았다 (`battle_script.c` 10482줄) */
  CAUGHT: 1801,
  /** `SEQ_SE_DP_KON`. 공이 흔들릴 때 (`battle_script.c` 10420줄) */
  BALL_SHAKE: 1510,
  /**
   * `SEQ_SE_DP_BAG_030`. 서류가방이 열릴 때
   * (`choose_starter_app.c`의 `CHOICE_STEP_PLAY_BAG_NOISE`)
   */
  BAG_OPEN: 1738,
  /**
   * `SEQ_SE_DP_FW104`. 낚싯대를 던져 찌가 물에 떨어지는 소리
   * (`fishing.c`의 `FishingTask_CastRod`, 던지고 10프레임째)
   */
  CAST_ROD: 1616,
  /**
   * `SEQ_SE_DP_WALL_HIT`. 한 걸음이 **충돌로 끝났을 때**
   * (`player_move.c` 1035·1070줄 등 아홉 자리).
   *
   * ⚠️ **워프일 때는 안 낸다** — 아홉 자리가 다 `(collision & PLAYER_COLLISION_WARP) == 0`을
   * 앞세운다. 문에 대고 걸으면 소리 없이 들어간다 (`actor/footstep`의 `isWarpStep`)
   */
  WALL_HIT: 1537,
  /**
   * `SEQ_SE_DP_KUSA`. 긴 풀을 스칠 때 (`player_move.c` 322줄).
   *
   * ⚠️ **닿는 칸과 떠난 칸 **둘 중 하나**면 난다** — 원작이
   * `IsVeryTallGrass(nextTile) || IsVeryTallGrass(curTile)`로 묻는다.
   * 그리고 제자리걸음(벽에 막힌 걸음)에서는 **안 낸다**
   */
  GRASS_BRUSH: 1619,
  /** `SEQ_SE_PL_YUKI`. 눈 (`player_move.c` 301줄) */
  SNOW_STEP: 1353,
  /** `SEQ_SE_DP_FOOT3_0`. 웅덩이 (`player_move.c` 305줄) */
  PUDDLE_STEP: 1601,
  /** `SEQ_SE_DP_FOOT3_1`. 얕은 물 (`player_move.c` 309줄) */
  SHALLOW_WATER_STEP: 1602,
  /**
   * `SEQ_SE_DP_MARSH_WALK`. 진흙 (`player_move.c` 315줄).
   *
   * ⚠️ **깊은 진흙에서는 안 난다** — `IsMud && !IsDeepMud`다. 그리고 대습초원의
   * **풀 있는 진흙**(0xA6·0xA7)은 `IsMud`에 아예 안 든다
   */
  MUD_STEP: 1621,
  /**
   * 자전거가 내는 소리 셋 (PARITY §1.9 · §8.13).
   *
   * ⚠️ **번호를 이름으로 짐작하지 않았다** — 셋 다 우리가 구운 SDAT 목차에서
   * 이름으로 찾은 값이다(`public/data/sound/index.json`).
   *
   * · `SEQ_SE_DP_GEAR`·`GEAR2` — 단을 바꿀 때 (`TryCyclingGearChange`).
   *   ⚠️ **차례가 거꾸로 보인다**: 원작이 `gear == 0`(3단)일 때 `GEAR2`고
   *   4단일 때 `GEAR`다
   * · `SEQ_SE_DP_SUNA` — 진흙 비탈에 올라설 때 (`TileMove_BikeSlope` 첫 줄).
   *   **오르든 내리든 갈래 앞에서 한 번** 울린다
   * · `SEQ_SE_DP_DANSA4` — 도약대의 **먼 도약에만** 붙는다. 가까운 도약은
   *   `InitJump`가 기본으로 내는 `SEQ_SE_DP_DANSA`라 따로 안 적는다
   */
  BIKE_GEAR_UP: 1561,
  BIKE_GEAR_DOWN: 1564,
  BIKE_SLOPE: 1620,
  BIKE_RAMP_FAR: 1622,
  /** 눈덩이가 깨질 때 (`ov5_021E06A8`의 `SEQ_SE_DP_FW291` · 우리 SDAT 목차에서 이름으로 찾았다) */
  SNOWBALL_BREAK: 1627,

  /**
   * `SEQ_SE_DP_EXP`. 경험치 바가 차는 동안 (`battle_display.c` 4928줄).
   *
   * ⚠️ **끝나면 끊는다** (4940·4951줄). 원작이 최소 8프레임을 보장하고 나서
   * `Sound_StopEffect`를 부른다 — 짧은 경험치도 소리가 잘려 들리지 않게
   */
  EXP_GAIN: 1803,
  /** `SEQ_SE_DP_EXPMAX`. 레벨이 오를 때 (`battle_display.c` 5180줄) */
  LEVEL_UP: 1804,
  /**
   * 배틀이 열릴 때의 지형 번쩍임 둘 (`battle_display.c`의 `SysTask_SetupUI`).
   *
   * 0프레임에 `PASA2`(5311줄), **23프레임에** `PASA3`(5343줄)이다 —
   * `frameCount == 23`이 원작에 그대로 적혀 있다.
   *
   * ⚠️ **체력 바에는 소리가 없다.** `Task_UpdateHPGauge`(4896줄)에 `Sound_*`가
   * 한 줄도 없다 — 바가 줄어드는 소리를 붙이면 원작에 없는 것을 짓는 셈이다
   */
  BATTLE_FLASH: 2127,
  BATTLE_FLASH2: 2128,

  /**
   * `SEQ_SE_DP_VS_SEEKER_BEEP`. VS시커가 둘레를 훑는 소리
   * (`vs_seeker.c`의 `VS_SEEKER_STATE_START`).
   *
   * ⚠️ **이 소리가 끝날 때까지 스크립트가 선다** — 원작이 소리 하나로 연출
   * 길이를 잰다 (`VS_SEEKER_STATE_WAIT_FOR_VS_SEEKER_SFX`)
   */
  VS_SEEKER: 1568,

  /**
   * 진화 연출의 소리 넷 (`evolution.c`의 상태 기계). 마디는 `pokemon/evolutionBeat`의
   * `EVO_BEATS`가 정하고, 소리마다 그 마디의 첫 프레임에 한 번 난다:
   *
   *   `SEQ_SE_DP_W025`  `START_FADE` — 몸이 하얘지기 시작할 때 (361줄)
   *   `SEQ_SE_DP_W060C` `CLAMP_IN`이 끝나고 교대가 시작할 때 (380줄)
   *   `SEQ_SE_DP_W062`  교대가 끝나고 흰 막이 설 때 (398줄)
   *   `SEQ_SE_DP_W080`  창이 열리며 흰 막이 걷힐 때 (415줄)
   */
  EVO_FADE: 1529,
  EVO_ALTERNATE: 1530,
  EVO_SWAP: 1531,
  EVO_REVEAL: 1532,
  /**
   * 팡파르 둘. 원작은 곡을 잠깐 멈추고 트는데(`Sound_PlayFanfare`) 우리는 곡을 안
   * 멈추므로 효과음 길로 낸다 — 스크립트의 `PlayFanfare`와 같다 (`scene/fieldServices`).
   *
   * · `SEQ_FANFA5` — 「축하합니다! …진화했습니다!」 줄의 `{CALLBACK 3}` (`Evolution_TextPrinterCallback`)
   * · `SEQ_FANFA1` — 「…배웠다!」 줄의 `{CALLBACK 5}` (같은 함수 · 배틀 뱅크 4번 줄)
   */
  FANFARE_EVOLVED: 1156,
  FANFARE_LEARNED: 1155,
  /**
   * `SEQ_SE_DP_DOKU2`. 독 걸린 포켓몬을 데리고 걸어서 독이 들 때
   * (`Field_DoPoisonEffect`, `overlay005/ov5_021EF4BC.c:76`) — 화면이 일렁이는 그 순간에 난다
   */
  FIELD_POISON: 1552,
  /**
   * `SEQ_SE_DP_REGI`. 계산대 소리 — 프렌들리숍에서 값 확인에 「예」를 고른 순간
   * (`Shop_SelectConfirmPurchase`, `overlay007/shop_menu.c:1196`)과
   * 가방에서 팔 때(`applications/bag/main.c:2804`의 `ResolveSale`)
   */
  CASH_REGISTER: 1604,
  /**
   * `SEQ_SE_DP_BAG_004`. 개수 창의 수가 바뀔 때 (`Shop_SelectPurchaseMenu`, `overlay007/shop_menu.c:1000`) —
   * 상점 목록에서 줄을 옮길 때도 같은 소리다(`Shop_MenuCursorCallback`, 703줄).
   *
   * ⚠️ 메뉴 소리(`MENU`)가 아니다. 번호는 우리가 구운 SDAT 목차에서 이름으로 찾았다
   * (`public/data/sound/index.json`의 1592째 · `generated/sdat.txt`에서 `REGI`보다 12줄 앞)
   */
  BAG_COUNT: 1592,
  /**
   * 날씨가 계속 내는 소리와 천둥 (`overlay005/ov5_021D5EB8.c`). 이름은 `SEQ_SE_DP_T_AME`(비) · `T_OOAME`(장대비 · 뇌우) ·
   * `T_KAMI`(가까운 천둥) · `T_KAMI2`(먼 천둥)다. 어느 날씨가 무엇을 트는지는 `audio/weatherSound`와 `world/thunder`
   */
  WEATHER_RAIN: 1593,
  WEATHER_HEAVY_RAIN: 1595,
  THUNDER_NEAR: 1596,
  THUNDER_FAR: 1597,
} as const

export type SfxName = keyof typeof SFX
