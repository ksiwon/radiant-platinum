// 이야기 배틀이 늦게 열릴 때 (`battleStore.reopen`)
//
// 스크립트는 배틀 결과를 기다린다. 자료가 20초 넘게 안 오면 화면에 단추가 뜨는데, 그 단추가 배틀을 그냥 닫으면 결과가 없어서
// 스크립트가 영영 안 풀렸다 — 새 게임의 첫 라이벌전에서 진행이 멈췄다(여정 시험, 2026-12-26)
import 'fake-indexeddb/auto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBattleStore } from '../state/battleStore'
import { createNewSave, useSaveStore } from '../state/saveStore'
import { fieldScripts } from '../engine/script/field'
import { installNodeAssets } from '../data/romData.testkit'
import { loadMoves, loadSpecies, loadTrainers } from '../data/gameData'
import { createWild, fillPp, statsOf } from '../engine/pokemon/instance'
import { installFieldServices } from './fieldServices'

/** 자료를 받는 첫 걸음을 붙잡는다. 부를 때마다 하나씩 꺼내 쓰고, 비었으면 바로 지나간다 */
const gate = vi.hoisted(() => ({ waits: [] as Promise<void>[], calls: 0 }))
vi.mock('../engine/battle/dex/provider', async (load) => {
  const real = await load<typeof import('../engine/battle/dex/provider')>()
  return { ...real, primeBattleDex: async () => { gate.calls++; await gate.waits.shift(); await real.primeBattleDex() } }
})
vi.mock('./encounterCutIn', async (load) => ({
  ...await load<typeof import('./encounterCutIn')>(),
  cutInThenTrainerBattle: (_id: number, open: () => void) => { open(); return Promise.resolve() },
  cutInThenBattle: (_b: unknown, open: () => void) => { open(); return Promise.resolve() },
}))

/** 첫 라이벌전 — 모부기를 고른 판의 상대 (`TRAINER_RIVAL_ROUTE_201_TURTWIG`) */
const FIRST_RIVAL = 851
const TURTWIG = 387

let stop: () => void
let unassets: () => void
beforeAll(async () => {
  unassets = installNodeAssets()
  stop = installFieldServices()
  // 시한은 가짜 시계로 넘기므로 표는 먼저 받아 둔다
  await Promise.all([loadTrainers(), loadSpecies(), loadMoves()])
})
afterAll(() => { stop(); unassets() })

beforeEach(async () => {
  useBattleStore.getState().close()
  const [species, moves] = await Promise.all([loadSpecies(), loadMoves()])
  const save = createNewSave()
  const sp = species.get(TURTWIG)
  const mon = createWild({ species: sp, level: 5, rng: Math.random, otId: 1, otSecretId: 1 })
  mon.hp = statsOf(mon, sp).hp
  useSaveStore.setState({
    ...save, trainer: { ...save.trainer, id: 1, secretId: 1, name: '', gender: 'boy' }, money: 3000,
    party: [fillPp(mon, (id) => moves.byId.get(id)?.pp ?? 5)],
  })
  gate.waits = []
  gate.calls = 0
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

const store = () => useBattleStore.getState()
/** 화면의 단추가 하는 일 (`BattleScreen`의 `unstick`) */
const press = (): void => { if (store().again) store().reopen(); else store().close() }
const result = () => fieldScripts.services.battleResult?.()

/** 첫 라이벌전을 열고 자료가 20초 넘게 안 온 데까지 간다. 늦은 자료를 놓아주는 손잡이를 돌려준다 */
async function stuckRival(): Promise<() => void> {
  let release = (): void => {}
  gate.waits = [new Promise<void>((ok) => { release = ok })]
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  fieldScripts.services.startFirstBattle?.(FIRST_RIVAL)
  await vi.waitFor(() => { expect(gate.calls).toBe(1) })
  vi.advanceTimersByTime(20_001)
  vi.useRealTimers()
  expect(store().error).not.toBeNull()
  expect(store().phase).toBe('loading')
  return release
}

describe('이야기 배틀이 늦게 열릴 때', () => {
  it('단추를 누르면 같은 배틀이 다시 열리고 끝까지 간다 — 파티와 돈은 그대로다', async () => {
    const release = await stuckRival()
    const party = structuredClone(useSaveStore.getState().party)
    press()
    await vi.waitFor(() => { expect(store().phase).toBe('running') }, 20_000)
    expect(store().trainerId).toBe(FIRST_RIVAL)
    expect(store().again).toBeNull()
    expect(useSaveStore.getState().party).toEqual(party)
    expect(useSaveStore.getState().money).toBe(3000)
    expect(result(), '아직 스크립트를 안 놓아준다').toBeNull()

    for (let i = 0; i < 80 && store().phase === 'running'; i++) {
      const pick = store().actions.find((a) => a.type === 'move')
      if (!pick) break
      await store().choose(pick)
    }
    expect(store().phase).toBe('over')
    store().close()
    expect(result()).not.toBeNull()
    release()
  }, 60_000)

  it('연타해도 한 번만 다시 열고, 앞서 열던 것이 뒤늦게 와도 안 겹친다', async () => {
    const release = await stuckRival()
    for (let i = 0; i < 8; i++) press()
    await vi.waitFor(() => { expect(store().phase).toBe('running') }, 20_000)
    expect(gate.calls).toBe(2)
    const events = store().events
    const roster = store().roster
    release()
    await new Promise((ok) => setTimeout(ok, 300))
    expect(store().phase).toBe('running')
    expect(store().events).toBe(events)
    expect(store().roster).toBe(roster)
    expect(gate.calls).toBe(2)
  }, 60_000)

  it('자료를 못 받아도 전멸시키지 않고 단추에 머문다', async () => {
    const lost = Promise.reject(new Error('인터넷이 끊겼다'))
    lost.catch(() => {})
    gate.waits = [lost]
    fieldScripts.services.startFirstBattle?.(FIRST_RIVAL)
    await vi.waitFor(() => { expect(store().error).not.toBeNull() }, 20_000)
    expect(store().phase).toBe('loading')
    expect(result()).toBeNull()
    press()
    await vi.waitFor(() => { expect(store().phase).toBe('running') }, 20_000)
  }, 60_000)

  it('들판의 야생은 지금대로 닫힌다', async () => {
    let release = (): void => {}
    gate.waits = [new Promise<void>((ok) => { release = ok })]
    void store().startWild({ species: 396, level: 3 })
    await vi.waitFor(() => { expect(gate.calls).toBe(1) })
    expect(store().again).toBeNull()
    press()
    expect(store().phase).toBe('off')
    release()
  }, 60_000)
})
