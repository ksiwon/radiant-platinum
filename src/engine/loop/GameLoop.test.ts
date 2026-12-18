// 시스템 하나가 던져도 밀린 스텝이 안 쌓인다 (`GameLoop.tick`의 방어선)
//
// `gameLoop`는 모듈의 싱글턴이라 등록이 다른 시험에 새지 않게, 이 파일에서는 시스템 둘만 등록하고
// 던질지 말지를 깃발로 켜고 끈다 (시험 파일마다 모듈이 따로 만들어진다)
import { describe, expect, it } from 'vitest'
import { gameLoop } from './GameLoop'

const flags = { throwFixed: false, throwUpdate: false }
const seen = { fixed: 0, update: 0 }

// 던지는 쪽이 먼저 등록돼서 같은 스텝에서 뒤 시스템보다 앞에 돈다
gameLoop.register({
  fixedUpdate() { if (flags.throwFixed) throw new Error('고정 스텝이 터졌다') },
  update() { if (flags.throwUpdate) throw new Error('가변 스텝이 터졌다') },
})
gameLoop.register({
  fixedUpdate() { seen.fixed++ },
  update() { seen.update++ },
})

describe('GameLoop.tick', () => {
  it('던지는 fixedUpdate는 그대로 올라오고, 풀린 뒤에 밀린 스텝이 한꺼번에 안 돈다', () => {
    flags.throwFixed = true
    for (let i = 0; i < 100; i++) expect(() => { gameLoop.tick(1 / 60) }).toThrow('고정 스텝이 터졌다')
    flags.throwFixed = false
    seen.fixed = 0
    gameLoop.tick(1 / 60)
    // 던진 100프레임이 쌓였다면 여기서 수백 번 돌았을 것이다
    expect(seen.fixed).toBe(1)
  })

  it('던지는 update도 밀린 몫을 버린다', () => {
    flags.throwUpdate = true
    expect(() => { gameLoop.tick(0.2) }).toThrow('가변 스텝이 터졌다')
    flags.throwUpdate = false
    seen.fixed = 0
    gameLoop.tick(1 / 60)
    expect(seen.fixed).toBe(1)
  })

  it('안 던지면 지금처럼 돈다 — 한 프레임에 쌓인 만큼의 스텝', () => {
    seen.fixed = 0
    seen.update = 0
    gameLoop.tick(3 / 60 + 0.0001)
    expect(seen.fixed).toBe(3)
    expect(seen.update).toBe(1)
  })

  it('NaN · 음수 시간은 0으로 친다 — 한 번 들어와도 그 뒤 스텝이 그대로 돈다 (카탈로그 B6)', () => {
    gameLoop.tick(Number.NaN)
    gameLoop.tick(-5)
    seen.fixed = 0
    gameLoop.tick(2 / 60 + 0.0001)
    expect(seen.fixed).toBe(2)
  })
})
