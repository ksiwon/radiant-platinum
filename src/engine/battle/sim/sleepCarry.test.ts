// 잠든 채 배틀이 끝나면 남은 턴이 다음 배틀로 이어진다.
//
// ⚠️ 한동안 결과에 그 수가 없어 배틀 전의 0이 리포트에 남았다 — 다음 배틀은 0을 1로 올려 받고 첫 행동에서 0으로 만들어
// **재워 둔 포켓몬이 반드시 깼다.** 야생에 네 번 들어가 네 번 다 첫 행동에 깼다.
import { describe, expect, it } from 'vitest'
import type { PokemonInstance } from '../../pokemon/instance'
import { applyResults, partyKey } from '../aftermath'
import type { BattleEvent } from '../events'
import { BattleController } from './controller'
import { movesById, rng, spawn } from './fixtures.testkit'

/** 우리는 잠꾸러기(튼튼한 하마돈), 상대는 약한 꼬렛이다 */
async function fight(mon: PokemonInstance, seed: number) {
  const mine = { ...spawn(450, 60, 1, partyKey(0)), mon }
  const { controller } = await BattleController.start({
    player: { name: '나', team: [mine] },
    foe: { name: '야생', team: [spawn(19, 3, 2, 'p2-0')] },
    seed: [seed, 2, 3, 4], random: rng(seed), basePp: (m) => movesById.get(m)?.pp ?? 5,
  })
  return controller
}
const sleeper = (statusTurns: number): PokemonInstance => ({ ...spawn(450, 60, 1).mon, status: 'slp', statusTurns })
const woke = (events: readonly BattleEvent[]): boolean => events.some((e) => e.kind === 'curestatus')

describe('잠든 턴은 배틀을 넘어 이어진다', () => {
  it('한 턴 자고 나온 뒤 남은 수가 하나 줄어 있다', async () => {
    const controller = await fight(sleeper(4), 1)
    const step = await controller.choose(controller.actions.find((a) => a.type === 'move')!)
    expect(woke(step.events)).toBe(false)
    const [after] = applyResults([sleeper(4)], controller.results())
    expect(after).toMatchObject({ status: 'slp', statusTurns: 3 })
  })

  it('그 값으로 연 다음 배틀은 첫 행동에 안 깨고, 센 만큼 자고 깬다', async () => {
    let mon = sleeper(4)
    const seen: boolean[] = []
    // 배틀마다 한 번씩만 행동하고 리포트에 되돌린다
    for (let i = 0; i < 4; i++) {
      const controller = await fight(mon, i + 1)
      const step = await controller.choose(controller.actions.find((a) => a.type === 'move')!)
      seen.push(woke(step.events))
      mon = applyResults([mon], controller.results())[0]!
    }
    expect(seen).toEqual([false, false, false, true])
    expect(mon).toMatchObject({ status: 'ok', statusTurns: 0 })
  })

  it('배틀 안에서 처음 잠들어도 남은 수가 실린다', async () => {
    const mine = spawn(450, 60, 1, partyKey(0))
    // 버섯포자 — 100% 맞는다
    const spore = spawn(286, 60, 3, 'p2-0')
    spore.mon.moves = [{ move: 147, pp: 15, ppUps: 0 }]
    const { controller } = await BattleController.start({
      player: { name: '나', team: [mine] }, foe: { name: '야생', team: [spore] },
      seed: [5, 6, 7, 8], random: rng(3), basePp: (m) => movesById.get(m)?.pp ?? 5,
    })
    await controller.choose(controller.actions.find((a) => a.type === 'move')!)
    const [r] = controller.results()
    expect(r!.status).toBe('slp')
    expect(r!.sleepTurns).toBeGreaterThanOrEqual(1)
    expect(applyResults([mine.mon], [r!])[0]!.statusTurns).toBe(r!.sleepTurns)
  })
})
