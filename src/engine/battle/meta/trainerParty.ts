// 트레이너 파티 조립 (DATA.md §2.9 → PLAN §7.6)
//
// 롬의 트레이너 개체는 야생과 다른 모양이다. 개체값 여섯 대신 **난이도 값 하나**를
// 갖고, 성격값(PID)은 아예 안 담는다. 기술은 지정돼 있거나 없다(없으면 그 레벨의
// 레벨업 기술로 싸운다).
//
// 성격값이 없는 것은 게임이 **자료에서 셈하기** 때문이다(`src/trainer_data.c`의
// `TrainerData_BuildParty`). 씨앗이 자료뿐이라 같은 트레이너의 포켓몬은 몇 번을 싸워도
// 성격 · 특성 · 성별이 같다 — 난천의 한카리아스는 늘 변덕 암컷이다.
import type { Species, Stats, TrainerMon } from '../../../data/schema'
import { TRAINER_CLASS_GENDER } from '../../../import/platinum/trainerClasses'
import { expForLevel } from '../../pokemon/exp'
import { isShiny, wildMoves, type MoveSlot, type PokemonInstance } from '../../pokemon/instance'
import { lcrng } from '../../pokemon/lcrng'
import { noOrigin } from '../../pokemon/origin'

/** 그 포켓몬을 데리고 있는 사람. 성격값의 씨앗과 굴리는 횟수가 여기서 나온다 */
interface TrainerOf {
  id: number
  /** 트레이너 갈래 (`trainers.json`의 `class`) */
  class: number
}

/** `MAX_IV_SCALE` · `MAX_IVS_SINGLE_STAT` */
const MAX_IV_SCALE = 255
const MAX_IV = 31
/** 이보다 작은 개체값만 그대로 쓴다. 이상이면 여섯을 굴린다 (`INIT_IVS_RANDOM`) */
const INIT_IVS_RANDOM = 32

/** 성격값의 아래 바이트. 이 둘뿐이라 **특성은 늘 첫째 칸**이고 성별은 성비가 가른다 */
const GENDER_MOD_FEMALE = 120
const GENDER_MOD_OTHER = 136
/** `GENDER_FEMALE` */
const FEMALE = 1

/**
 * 롬이 적은 난이도 값 (`ivScale` · 16비트).
 *
 * 산출물은 아래 바이트를 `ivs`에, 위 바이트를 `unknown1`에 따로 담는다. 위 바이트가 있는 것은
 * 1,878마리 중 전진의 에레키블 하나다 — 2500이고, 동료 셋은 250이다
 */
function ivScaleOf(mon: TrainerMon): number {
  return mon.ivs + (mon.unknown1 ?? 0) * 256
}

/**
 * 난이도 값 → 여섯 능력치 공통 개체값.
 *
 * 관장급은 200~250, 잡트레이너는 0이다 — 그래서 이 값 하나가 곧 그 트레이너의 강함이다.
 * 원작은 `u8`에 담으므로 255를 넘는 값은 접힌다
 */
export function trainerIv(ivScale: number): number {
  return Math.floor((ivScale * MAX_IV) / MAX_IV_SCALE) & 0xff
}

/**
 * 트레이너 개체의 성격값 · 트레이너 번호 · 개체값 (`TrainerData_BuildParty` → `Pokemon_InitWith`).
 *
 * 난이도 값 + 레벨 + 종족 + 트레이너 번호로 씨앗을 심고, **갈래 번호만큼** 난수를 굴린 마지막 값을
 * 여덟 비트 올려 갈래 성별의 상수를 더한다. 갈래가 0이면 한 번도 안 굴려 씨앗이 그대로 쓰인다.
 *
 * 트레이너 번호는 이어지는 난수로 **색이 안 다른 것이 나올 때까지** 뽑는다(`OTID_NOT_SHINY`).
 * 상대의 색을 정하는 값이라 0으로 두면 안 된다 — 성격값이 0에 가까운 개체가 색이 다르게 선다
 */
function personalityOf(mon: TrainerMon, trainer: TrainerOf): {
  pid: number
  otId: number
  otSecretId: number
  ivs: Stats
} {
  const ivScale = ivScaleOf(mon)
  const seed = ivScale + mon.level + mon.species + trainer.id
  const rng = lcrng(seed)
  let rnd = seed
  for (let i = 0; i < trainer.class; i++) rnd = rng.next()

  const mod = TRAINER_CLASS_GENDER[trainer.class] === FEMALE ? GENDER_MOD_FEMALE : GENDER_MOD_OTHER
  const pid = ((rnd << 8) + mod) >>> 0

  let otId: number
  let otSecretId: number
  do {
    otId = rng.next()
    otSecretId = rng.next()
  } while (isShiny(pid, otId, otSecretId))

  const iv = trainerIv(ivScale)
  if (iv < INIT_IVS_RANDOM) {
    return { pid, otId, otSecretId, ivs: { hp: iv, atk: iv, def: iv, spa: iv, spd: iv, spe: iv } }
  }
  // 넘친 값은 「정해 주지 않았다」로 읽혀 야생처럼 굴린다. 다섯 비트씩 셋, 차례는 HP·공·방 다음 스피드·특공·특방이다
  const a = rng.next()
  const b = rng.next()
  return {
    pid,
    otId,
    otSecretId,
    ivs: {
      hp: a & 31, atk: (a >> 5) & 31, def: (a >> 10) & 31,
      spe: b & 31, spa: (b >> 5) & 31, spd: (b >> 10) & 31,
    },
  }
}

/**
 * 롬 트레이너 개체 → 우리 개체 모델.
 *
 * 기술이 지정돼 있지 않으면 그 레벨의 레벨업 기술을 쓴다 — 928명 중 676명이
 * 그렇다. PP는 기술 데이터를 여기서 모르므로 부르는 쪽이 채운다
 */
export function trainerMonToInstance(
  mon: TrainerMon,
  species: Species,
  trainer: TrainerOf,
): PokemonInstance {
  const { pid, otId, otSecretId, ivs } = personalityOf(mon, trainer)
  const moves: MoveSlot[] = mon.moves.length
    ? mon.moves.map((move) => ({ move, pp: 0, ppUps: 0 }))
    : wildMoves(species, mon.level)

  return {
    species: mon.species,
    pid,
    nickname: null,
    exp: expForLevel(species.growthRate, mon.level),
    level: mon.level,
    ivs,
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves,
    // 부르는 쪽이 statsOf로 채운다
    hp: 0,
    status: 'ok',
    statusTurns: 0,
    heldItem: mon.item ?? 0,
    friendship: species.baseFriendship,
    isEgg: false,
    // 잡을 수 없는 개체라 색을 가르는 데만 쓰인다
    otId,
    otSecretId,
    ball: 0,
    // 잡을 수 없으므로 출신도 안 남는다. 세이브에 안 들어가는 개체다
    origin: noOrigin({ name: '', gender: 'male' }),
    // 파티 종족 값의 상위 비트가 폼이다(디컴프 0xFC00). 도롱마담 옷감·트리토돈 동서·
    // 셸로스 쪽 같은 폼 종이 여기서 정해진다. 칸이 없는 대다수는 기본형 0이다
    form: mon.form ?? 0,
    // 상대 개체에는 포켓루스가 안 붙는다. 노력치를 안 쌓으므로 쓸 자리도 없다
    pokerus: 0,
    // 트레이너의 마리는 편지를 안 지닌다 — 붙이는 길이 사람 손뿐이다
    mail: null,
  }
}
