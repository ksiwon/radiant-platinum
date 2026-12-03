// PLAN §3.2 ①의 핵심 주장을 고정한다: 도감 비트필드(Uint8Array)가 영속화를 견딘다.
// createJSONStorage로 회귀하면 이 테스트가 깨진다 — 그게 이 파일의 존재 이유다.
import 'fake-indexeddb/auto'
import { describe, it, expect } from 'vitest'
import { del, get, set, createStore } from 'idb-keyval'
import {
  DEX_BYTES, createNewSave, dexHas, dexSet, isBlankGame, startNewGame, unsavableWhy, useSaveStore,
} from './saveStore'
import { writeReportVerified } from './report'
import { NO_EGG_LOCATION } from '../engine/pokemon/friendship'
import type { PokemonInstance } from '../engine/pokemon/instance'
import { noOrigin } from '../engine/pokemon/origin'

describe('도감 비트필드', () => {
  it('세트한 번호만 켜진다', () => {
    let f = new Uint8Array(DEX_BYTES)
    expect(dexHas(f, 387)).toBe(false)
    f = dexSet(f, 387) // 모부기
    expect(dexHas(f, 387)).toBe(true)
    expect(dexHas(f, 386)).toBe(false)
    expect(dexHas(f, 388)).toBe(false)
  })

  it('경계값 1번과 493번을 담는다', () => {
    let f = new Uint8Array(DEX_BYTES)
    f = dexSet(f, 1)
    f = dexSet(f, 493)
    expect(dexHas(f, 1)).toBe(true)
    expect(dexHas(f, 493)).toBe(true)
  })

  it('원본을 변형하지 않는다 — 구독자가 변화를 감지해야 한다', () => {
    const before = new Uint8Array(DEX_BYTES)
    const after = dexSet(before, 25)
    expect(dexHas(before, 25)).toBe(false)
    expect(after).not.toBe(before)
  })
})

describe('IndexedDB 영속화', () => {
  it('structured clone이 Uint8Array를 원형 그대로 보존한다', async () => {
    const store = createStore('radiant-platinum-test', 'save')
    const save = createNewSave()
    save.pokedex.seen = dexSet(save.pokedex.seen, 387)
    save.pokedex.caught = dexSet(save.pokedex.caught, 387)

    await set('save', { state: save, version: save.version }, store)
    const back = await get<{ state: typeof save }>('save', store)

    expect(back).toBeDefined()
    expect(back!.state.pokedex.seen).toBeInstanceOf(Uint8Array)
    expect(back!.state.pokedex.seen.length).toBe(DEX_BYTES)
    expect(dexHas(back!.state.pokedex.seen, 387)).toBe(true)
    expect(dexHas(back!.state.pokedex.caught, 387)).toBe(true)
  })

  it('JSON 직렬화는 같은 데이터를 파괴한다 — createJSONStorage를 쓰면 안 되는 이유', () => {
    const save = createNewSave()
    save.pokedex.seen = dexSet(save.pokedex.seen, 387)

    const viaJson = JSON.parse(JSON.stringify(save)) as typeof save

    // Uint8Array가 숫자 키를 가진 평범한 객체로 뭉개진다.
    // 값 자체는 남아 있어서 읽기는 우연히 동작한다 — 그래서 더 위험하다.
    expect(viaJson.pokedex.seen).not.toBeInstanceOf(Uint8Array)
    expect(dexHas(viaJson.pokedex.seen, 387)).toBe(true)

    // 파손은 다음 쓰기에서 조용히 터진다. new Uint8Array(평범한객체)는 length가 없어
    // 빈 배열을 만들고, 그 순간 기존 도감 기록이 통째로 사라진다.
    const afterWrite = dexSet(viaJson.pokedex.seen, 25)
    expect(afterWrite.length).toBe(0)
    expect(dexHas(afterWrite, 387)).toBe(false) // 387번 기록 소실
  })
})

/**
 * 맡기기·꺼내기의 두 제한.
 *
 * 원작이 막는 자리가 정확히 둘이고, 둘 다 **마릿수가 아니라 살아 있는 수**로
 * 판단한다 (`BoxAppMan_OnLastAliveMon`). 마릿수로 세면 다섯이 기절한 파티에서
 * 남은 하나를 맡길 수 있게 되고, 그 판은 필드에 나가는 순간 끝난다
 */
describe('박스에 맡기고 꺼내기', () => {
  const mon = (species: number, hp = 20): PokemonInstance => ({
    species, pid: species, nickname: null, exp: 0, level: 5,
    ivs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [], hp, status: 'ok', statusTurns: 0, heldItem: 0,
    origin: noOrigin({ name: '', gender: 'male' }),
    friendship: 70, isEgg: false, otId: 0, otSecretId: 0, ball: 0, form: 0, pokerus: 0, mail: null,
  })

  const reset = (party: PokemonInstance[], currentBox = 0): void => {
    useSaveStore.setState({ ...createNewSave(), party, currentBox })
  }

  it('싸울 수 있는 마지막 한 마리는 못 맡긴다', () => {
    reset([mon(387)])
    expect(useSaveStore.getState().depositMon(0)).toBeNull()
    expect(useSaveStore.getState().party).toHaveLength(1)
  })

  it('다섯이 기절해 있으면 남은 하나도 못 맡긴다', () => {
    reset([mon(387), mon(390, 0), mon(393, 0), mon(396, 0), mon(399, 0), mon(400, 0)])
    expect(useSaveStore.getState().depositMon(0)).toBeNull()
    // 기절한 마리는 하나뿐이어도 맡길 수 있다 — 원작이 옮기려는 마리의 HP까지 본다
    expect(useSaveStore.getState().depositMon(1)).toEqual({ box: 0, slot: 0 })
    expect(useSaveStore.getState().party).toHaveLength(5)
  })

  it('맡긴 것은 지금 열려 있는 박스로 간다', () => {
    reset([mon(387), mon(390)], 7)
    expect(useSaveStore.getState().depositMon(1)).toEqual({ box: 7, slot: 0 })
    expect(useSaveStore.getState().boxes[7]![0]?.species).toBe(390)
    expect(useSaveStore.getState().boxes[0]![0]).toBeNull()
  })

  it('파티가 여섯이면 못 꺼낸다', () => {
    reset(Array.from({ length: 6 }, (_, i) => mon(400 + i)))
    useSaveStore.setState({
      boxes: useSaveStore.getState().boxes.map((box, i) =>
        (i === 0 ? [mon(387), ...box.slice(1)] : box)),
    })
    expect(useSaveStore.getState().withdrawMon({ box: 0, slot: 0 })).toBe(false)
    // 한 자리 비우면 들어온다
    useSaveStore.setState({ party: useSaveStore.getState().party.slice(0, 5) })
    expect(useSaveStore.getState().withdrawMon({ box: 0, slot: 0 })).toBe(true)
    expect(useSaveStore.getState().party.at(-1)?.species).toBe(387)
    expect(useSaveStore.getState().boxes[0]![0]).toBeNull()
  })

  it('빈 칸은 못 꺼낸다', () => {
    reset([mon(387)])
    expect(useSaveStore.getState().withdrawMon({ box: 3, slot: 12 })).toBe(false)
  })
})

// 스크립트가 세이브에 무언가를 얹는 자리 (`GivePokemon` · `GiveBadge` ·
// `IncreasePartyMonFriendship`). 셋 다 조용히 틀릴 구석이 있다:
// 파티가 가득 찼는데 일곱 마리가 되거나, 뱃지를 덮어써서 앞의 것이 사라지거나,
// 친밀도가 255를 넘어가거나.
describe('스크립트가 주는 것', () => {
  const mon = (species: number, friendship = 70, ball = 0): PokemonInstance => ({
    species, pid: species, nickname: null, exp: 0, level: 5,
    ivs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [], hp: 20, status: 'ok', statusTurns: 0, heldItem: 0,
    origin: noOrigin({ name: '', gender: 'male' }),
    friendship, isEgg: false, otId: 0, otSecretId: 0, ball, form: 0, pokerus: 0, mail: null,
  })

  const reset = (party: PokemonInstance[]): void => {
    useSaveStore.setState({ ...createNewSave(), party })
  }

  it('파티가 가득 차면 안 들어간다', () => {
    reset(Array.from({ length: 6 }, (_, i) => mon(400 + i)))
    useSaveStore.getState().addToParty(mon(387))
    expect(useSaveStore.getState().party).toHaveLength(6)
    // 한 자리 비면 들어온다
    useSaveStore.setState({ party: useSaveStore.getState().party.slice(0, 5) })
    useSaveStore.getState().addToParty(mon(387))
    expect(useSaveStore.getState().party.at(-1)?.species).toBe(387)
  })

  it('뱃지는 쌓인다 — 앞의 것을 안 지운다', () => {
    reset([mon(387)])
    useSaveStore.getState().giveBadge(0)
    useSaveStore.getState().giveBadge(3)
    expect(useSaveStore.getState().badges).toBe(0b1001)
    // 같은 것을 두 번 줘도 그대로다
    useSaveStore.getState().giveBadge(3)
    expect(useSaveStore.getState().badges).toBe(0b1001)
  })

  it('친밀도는 255에서 멈춘다', () => {
    reset([mon(387, 250)])
    useSaveStore.getState().addFriendship(0, 20)
    expect(useSaveStore.getState().party[0]?.friendship).toBe(255)
  })

  /** `ITEM_LUXURY_BALL`(11)이면 원작이 한 칸 더 얹는다 */
  it('럭셔리볼에 든 아이는 한 칸 더 오른다', () => {
    reset([mon(387, 70), mon(390, 70, 11)])
    useSaveStore.getState().addFriendship(0, 10)
    useSaveStore.getState().addFriendship(1, 10)
    expect(useSaveStore.getState().party[0]?.friendship).toBe(80)
    expect(useSaveStore.getState().party[1]?.friendship).toBe(81)
  })

  it('내리는 값에는 럭셔리볼이 안 붙는다', () => {
    reset([mon(387, 70, 11)])
    useSaveStore.getState().addFriendship(0, -10)
    expect(useSaveStore.getState().party[0]?.friendship).toBe(60)
  })

  /**
   * 원작이 올릴 때 얹는 나머지 둘 (`Pokemon_UpdateFriendship`).
   *
   * 알을 받은 자리는 `NO_EGG_LOCATION`(0)이라 0번 맵에서만 걸리는데 거기는
   * 「수수께끼의 장소」다 — 그래서 맵 번호로 그 자리를 흉내 낸다
   */
  it('평온의방울은 1.5배, 알을 받은 자리에서는 한 칸 더', () => {
    reset([mon(387, 70)])
    useSaveStore.getState().addFriendship(0, 10, { soothing: true })
    expect(useSaveStore.getState().party[0]?.friendship).toBe(85)

    reset([mon(387, 70)])
    useSaveStore.getState().addFriendship(0, 10, { mapId: NO_EGG_LOCATION })
    expect(useSaveStore.getState().party[0]?.friendship).toBe(81)
  })

  it('보정이 겹치면 다 붙는다 — 럭셔리볼 + 알 자리 + 방울', () => {
    reset([mon(387, 70, 11)])
    // (10 + 1 + 1) × 1.5 = 18
    useSaveStore.getState().addFriendship(0, 10, { mapId: NO_EGG_LOCATION, soothing: true })
    expect(useSaveStore.getState().party[0]?.friendship).toBe(88)
  })

  it('아무것도 안 넘기면 지금 맵을 모르는 것이다 — 알 자리 보정이 안 붙는다', () => {
    reset([mon(387, 70)])
    useSaveStore.getState().addFriendship(0, 10)
    expect(useSaveStore.getState().party[0]?.friendship).toBe(80)
  })
})

/**
 * 빈 판과 쓸 만한 판 (REPAIR §180).
 *
 * 스토어가 처음 선 그대로인 판이 저장 칸에 닿으면 하던 모험이 빈 판으로 덮인다 — 리포트 없이 `/play`를 새로 연 문서가
 * 그랬다. 무엇이 빈 판이고 무엇이 아닌지를 여기서 고정한다. 칸에 실제로 안 닿는지는 `autosaveSlot.test.ts`가 잰다
 */
describe('빈 판', () => {
  const fresh = () => ({ ...createNewSave(), hydrated: false, loaded: false, pendingInit: false })

  it('스토어가 처음 선 그대로는 빈 판이다', () => {
    useSaveStore.setState(fresh())
    expect(isBlankGame(useSaveStore.getState())).toBe(true)
    expect(isBlankGame({ ...createNewSave(), loaded: false })).toBe(true)
  })

  it('리포트를 찾아봤는데 없었던 스토어 · 지운 직후의 스토어도 빈 판이다', async () => {
    useSaveStore.setState(fresh())
    const store = createStore('radiant-platinum', 'save')
    await del('report', store)
    expect(await useSaveStore.getState().loadReport()).toBe(false)
    expect(useSaveStore.getState().hydrated).toBe(true)
    expect(isBlankGame(useSaveStore.getState())).toBe(true)

    expect(await useSaveStore.getState().resetSave({ backup: false })).toBe(true)
    expect(isBlankGame(useSaveStore.getState())).toBe(true)
  })

  it('오프닝이 연 새 모험은 빈 판이 아니다 — 이름과 시작 시각이 찍힌다', () => {
    useSaveStore.setState(fresh())
    startNewGame({ name: '빛나', gender: 'girl', rivalName: '용식' })
    expect(isBlankGame(useSaveStore.getState())).toBe(false)
    // 이름을 비워 둔 판이어도 시작 시각이 있다
    useSaveStore.setState(fresh())
    startNewGame({ name: '', gender: 'boy', rivalName: '' })
    expect(isBlankGame(useSaveStore.getState())).toBe(false)
  })

  it('저장에서 부은 판은 빈 판이 아니다 — 시작 시각이 없는 옛 리포트여도', async () => {
    const old = createNewSave()
    old.trainer.name = '옛판'
    old.trainer.adventureStartedAt = null
    expect((await writeReportVerified(old)).ok).toBe(true)
    useSaveStore.setState(fresh())
    expect(await useSaveStore.getState().loadReport()).toBe(true)
    expect(isBlankGame(useSaveStore.getState())).toBe(false)
    // `loaded` 하나로도 안 걸린다 — 이름을 안 지은 옛 리포트가 그렇다
    expect(isBlankGame({ ...createNewSave(), loaded: true })).toBe(false)
  })

  it('넷 가운데 하나라도 처음 그대로가 아니면 빈 판이 아니다 — 개발 손잡이로 파티만 채운 판', () => {
    const base = { ...createNewSave(), loaded: false }
    // 파티는 마릿수만 본다 — 무엇이 들었는지는 이 판정이 알 일이 아니다
    expect(isBlankGame({ ...base, party: [{}] })).toBe(false)
    expect(isBlankGame({ ...base, trainer: { ...base.trainer, name: '빛나' } })).toBe(false)
    expect(isBlankGame({ ...base, trainer: { ...base.trainer, adventureStartedAt: 1 } })).toBe(false)
  })
})

describe('자동 저장 칸에 쓸 만한 판인가', () => {
  const game = { ...createNewSave(), loaded: true, hydrated: true, pendingInit: false }

  it('저장에서 부은 판 · 초기화가 끝난 새 모험은 쓴다', () => {
    expect(unsavableWhy(game)).toBeNull()
    const adventure = { ...game, loaded: false, trainer: { ...game.trainer, name: '빛나', adventureStartedAt: 1 } }
    expect(unsavableWhy(adventure)).toBeNull()
  })

  it('⚠️ 저장소를 찾아보기 전 · 빈 판 · 새 게임 초기화 전은 안 쓴다', () => {
    expect(unsavableWhy({ ...game, hydrated: false })).toBe('판을 아직 안 읽었다')
    expect(unsavableWhy({ ...game, loaded: false })).toBe('빈 판이다')
    expect(unsavableWhy({ ...game, pendingInit: true })).toBe('새 게임 초기화가 아직 안 끝났다')
  })

  it('찾아보기 전이 먼저다 — 그때의 스토어는 무엇이 부어질지 모른다', () => {
    expect(unsavableWhy({ ...game, hydrated: false, loaded: false, pendingInit: true })).toBe('판을 아직 안 읽었다')
  })
})
