// 트레이너 개체 조립. 롬의 난이도 값 하나가 여섯 개체값이 되고, 성격값은 자료에서
// 셈하고, 기술이 비어 있으면 레벨업 기술로 채워진다 — 어느 것이 틀려도 관장이
// 조용히 다른 사람이 된다.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import { speciesFileSchema, trainerFileSchema, type Species } from '../../../data/schema'
import { TRAINER_CLASS_GENDER, TRAINER_CLASS_NAMES } from '../../../import/platinum/trainerClasses'
import { withRom, romPath } from '../../../data/romData.testkit'
import {
  abilityOf, abilitySlotOf, genderOf, isShiny, natureOf, wildMoves,
} from '../../pokemon/instance'
import { natureEffect } from '../../pokemon/stats'
import { trainerIv, trainerMonToInstance } from './trainerParty'

const DATA = resolve(__dirname, '../../../../public/data')
const read = (p: string) => JSON.parse(readFileSync(resolve(DATA, p), 'utf8'))
const species = new Map<number, Species>(
  speciesFileSchema.parse(read('species.json')).species.map((s) => [s.id, s]),
)
const trainers = trainerFileSchema.parse(read('trainers.json')).trainers

describe('난이도 → 개체값', () => {
  it('0은 0, 255는 31이다', () => {
    expect(trainerIv(0)).toBe(0)
    expect(trainerIv(255)).toBe(31)
  })

  it('관장급 200은 24가 된다', () => {
    // 강석의 파티가 전부 200이다. 이 변환이 틀리면 관장이 잡트레이너처럼 약해진다
    expect(trainerIv(200)).toBe(24)
    expect(trainers[250]!.party.every((m) => m.ivs === 200)).toBe(true)
  })

  it('255를 넘으면 바이트로 접힌다', () => {
    // 전진의 에레키블이 2500이다. 303이 47로 접히고, 32 이상이라 개체값을 굴린다
    expect(trainerIv(2500)).toBe(47)
  })
})

describe('트레이너 개체', () => {
  const byron = trainers[250]!

  it('색이 다른 상대는 없다', () => {
    // 원작이 색이 안 다른 트레이너 번호가 나올 때까지 뽑는다 (`OTID_NOT_SHINY`)
    for (const t of trainers) for (const entry of t.party) {
      const mon = trainerMonToInstance(entry, species.get(entry.species)!, t)
      expect(isShiny(mon.pid, mon.otId, mon.otSecretId), `#${t.id} ${entry.species}`).toBe(false)
    }
  })

  it('지정 기술이 그대로 들어간다', () => {
    const entry = byron.party[0]!
    expect(entry.moves.length, '강석 파티는 기술이 지정돼 있다').toBeGreaterThan(0)
    const mon = trainerMonToInstance(entry, species.get(entry.species)!, byron)
    expect(mon.moves.map((m) => m.move)).toEqual(entry.moves)
  })

  it('기술이 비어 있으면 그 레벨의 레벨업 기술로 채운다', () => {
    // 928명 중 676명이 이쪽이다. 빈 채로 두면 sim이 발버둥만 쓰게 된다
    const plain = trainers.find((t) => t.party.length && !t.party[0]!.moves.length)!
    const entry = plain.party[0]!
    const sp = species.get(entry.species)!
    const mon = trainerMonToInstance(entry, sp, plain)
    expect(mon.moves.length).toBeGreaterThan(0)
    expect(mon.moves.map((m) => m.move)).toEqual(wildMoves(sp, entry.level).map((m) => m.move))
  })

  it('레벨과 경험치가 어긋나지 않는다', () => {
    // 어긋나면 배틀 중 보상이 들어오는 순간 레벨이 튄다
    for (const t of [trainers[250]!, trainers[267]!]) {
      for (const entry of t.party) {
        const sp = species.get(entry.species)!
        const mon = trainerMonToInstance(entry, sp, t)
        expect(mon.level).toBe(entry.level)
        expect(mon.exp).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('928명 전부 조립된다', () => {
    // 종족·기술 번호가 하나라도 데이터 밖이면 여기서 터진다
    let mons = 0
    for (const t of trainers) {
      for (const entry of t.party) {
        const sp = species.get(entry.species)
        expect(sp, `트레이너 #${t.id}의 종족 ${entry.species}`).toBeDefined()
        const mon = trainerMonToInstance(entry, sp!, t)
        expect(mon.moves.length, `#${t.id} ${entry.species} 기술 없음`).toBeGreaterThan(0)
        mons++
      }
    }
    expect(mons).toBe(1878)
  })

  it('파티 개체의 폼 칸이 개체에 실린다', () => {
    // 이전엔 form이 0으로 고정돼 트레이너의 도롱마담이 언제나 풀 옷감이었다
    const withForm = trainers.flatMap((t) => t.party.filter((m) => (m.form ?? 0) > 0).map((m) => ({ t, m })))
    expect(withForm.length).toBeGreaterThan(0)
    for (const { t, m } of withForm) {
      const mon = trainerMonToInstance(m, species.get(m.species)!, t)
      expect(mon.form, `#${t.id} ${m.species}`).toBe(m.form)
    }
    // 폼 칸이 없는 개체는 기본형이다
    const plain = trainers[250]!.party[0]!
    expect(trainerMonToInstance(plain, species.get(plain.species)!, trainers[250]!).form).toBe(0)
  })
})

/**
 * 원작 식의 기준값.
 *
 * ⚠️ **우리 코드로 만든 값이 아니다.** 세 지역판 롬의 `trdata` · `trpoke`를 바로 읽어 `TrainerData_BuildParty`를
 * 따로 옮긴 파이썬이 낸 값이다(세 판이 같다). 강석 · 자두 · 충호 · 난천과 전진의 개체값은 밖에서 정리된 목록
 * (스모곤 「Pokemon Platinum Trainer Data」)과도 같다. `[종족, 성격값, 성격 번호, 성별, 특성]`
 */
type Row = readonly [number, number, number, 'male' | 'female' | 'genderless', number]
const CARTRIDGE: Readonly<Record<number, readonly Row[]>> = {
  // 용식 — 첫 대결(갈래 63 · 남)
  850: [[387, 69256, 6, 'male', 65]],
  851: [[390, 16394120, 20, 'male', 66]],
  852: [[393, 15941768, 18, 'male', 67]],
  247: [[396, 4890760, 10, 'male', 51], [387, 1487752, 2, 'male', 65]],
  // 강석
  246: [[74, 7112584, 9, 'male', 69], [95, 4595080, 5, 'male', 69], [408, 388488, 13, 'male', 104]],
  // 자두 — 루카리오는 성비가 8:1이라 여성 갈래여도 수컷이고, 불굴의마음이다
  317: [[307, 14828152, 2, 'female', 74], [67, 1533304, 4, 'male', 62], [448, 9065336, 11, 'male', 80]],
  // 동관
  250: [[82, 93832, 7, 'genderless', 42], [208, 9151112, 12, 'male', 69], [411, 8386184, 9, 'male', 5]],
  // 전진
  320: [[135, 9521032, 7, 'male', 10], [26, 10236296, 21, 'male', 9],
    [405, 2965384, 9, 'male', 79], [466, 15497608, 8, 'male', 78]],
  // 충호 — 색안경 · 테크니션 · 근성이 아니라 가속 · 벌레의알림 · 벌레의알림
  261: [[469, 14014344, 19, 'male', 3], [212, 975496, 21, 'male', 68], [416, 6349448, 23, 'female', 46],
    [214, 6727304, 4, 'male', 68], [452, 16292488, 13, 'male', 4]],
  // 난천
  267: [[442, 7210360, 10, 'female', 46], [407, 13956216, 16, 'female', 30], [468, 11879800, 0, 'male', 55],
    [448, 15734648, 23, 'male', 80], [350, 1454456, 6, 'female', 63], [445, 12572024, 24, 'female', 8]],
  870: [[442, 1988216, 16, 'female', 46], [407, 8734072, 22, 'female', 30], [468, 6657656, 6, 'male', 55],
    [448, 10512504, 4, 'male', 80], [350, 13009528, 3, 'female', 63], [445, 7349880, 5, 'female', 8]],
}

describe('성격값은 카트리지의 식이다 (`TrainerData_BuildParty`)', () => {
  it.each(Object.keys(CARTRIDGE).map(Number))('#%i의 성격 · 성별 · 특성이 원작과 같다', (id) => {
    const t = trainers[id]!
    const got = t.party.map((entry) => {
      const sp = species.get(entry.species)!
      const { pid } = trainerMonToInstance(entry, sp, t)
      return [entry.species, pid, natureOf(pid), genderOf(pid, sp.genderRatio), abilityOf(pid, sp.abilities)]
    })
    expect(got).toEqual(CARTRIDGE[id])
  })

  it('1,878마리의 성격값과 개체값이 모두 기준값과 같다', () => {
    // 위와 같은 파이썬이 같은 차례로 접은 FNV-1a다. 한 마리의 한 값만 달라도 갈린다
    let hash = 2166136261
    let plain = 0
    for (const t of trainers) for (const entry of t.party) {
      const { pid, ivs } = trainerMonToInstance(entry, species.get(entry.species)!, t)
      for (const v of [pid, ivs.hp, ivs.atk, ivs.def, ivs.spe, ivs.spa, ivs.spd]) {
        hash = Math.imul(hash ^ v, 16777619) >>> 0
      }
      expect(abilitySlotOf(pid), `#${t.id} ${entry.species}`).toBe(0)
      if (natureEffect(natureOf(pid)).up === null) plain++
    }
    expect(hash).toBe(1023943937)
    expect(plain, '무보정 성격').toBe(400)
  })

  it('전진의 에레키블은 개체값을 굴린다', () => {
    const volkner = trainers[320]!
    const mon = trainerMonToInstance(volkner.party[3]!, species.get(466)!, volkner)
    expect(mon.ivs).toEqual({ hp: 4, atk: 3, def: 29, spe: 19, spa: 18, spd: 15 })
  })

  it('갈래 성별표가 갈래 이름과 짝이 맞는다', () => {
    expect(TRAINER_CLASS_GENDER).toHaveLength(TRAINER_CLASS_NAMES.length)
    const of = (name: string) => TRAINER_CLASS_GENDER[TRAINER_CLASS_NAMES.indexOf(name)]
    expect(of('CHAMPION_CYNTHIA')).toBe(1)
    expect(of('RIVAL')).toBe(0)
    // 둘이 한 조인 갈래는 여성이 아니라서 136을 쓴다
    expect(of('YOUNG_COUPLE')).toBe(2)
  })
})

withRom('en', 'ko', 'ja')('갈래 성별표 ↔ 롬', () => {
  it.each(['en', 'ko', 'ja'] as const)('%s 롬에 같은 105바이트가 한 번 있다', (locale) => {
    const rom = readFileSync(romPath(locale)!)
    const table = Buffer.from(TRAINER_CLASS_GENDER)
    const at = rom.indexOf(table)
    expect(at).toBeGreaterThan(0)
    expect(rom.indexOf(table, at + 1)).toBe(-1)
  })
})
