// 고정 타임스텝 게임 루프 (PLAN §3.4) — Gaffer on Games "Fix Your Timestep"
import { frameStats } from './frameStats'
const FIXED_DT = 1 / 60
const MAX_DELTA = 0.25 // 탭 복귀·GC 스파이크 방어 클램프

interface System {
  /** 물리·이동·판정 — 고정 스텝 */
  fixedUpdate?(dt: number): void
  /** 카메라·애니메이션 — 가변 스텝 */
  update?(delta: number, alpha: number): void
}

class GameLoop {
  private accumulator = 0
  private systems: System[] = []
  paused = false
  /** 마지막 tick의 렌더 보간 계수 (0~1) */
  alpha = 0

  // 계측
  readonly stats = { fps: 0, frameMs: 0 }
  private frames = 0
  private statWindow = 0

  register(system: System) {
    this.systems.push(system)
  }

  tick(delta: number) {
    if (this.paused) return
    // 음수 · NaN은 0으로 (카탈로그 B6) — NaN이 한 번 `accumulator`에 들면 그 뒤로 고정 스텝이 영영 안 돈다
    const d = Math.max(0, Math.min(delta, MAX_DELTA)) || 0
    // ⚠️ **자르기 **전**의 값을 센다.** `MAX_DELTA`는 탭에서 돌아왔을 때 세계가
    // 한꺼번에 앞으로 튀지 않게 막는 것이지, 「그만큼밖에 안 멎었다」는 뜻이
    // 아니다 — 자른 값을 세면 3.3초짜리 멈춤이 250ms로 적힌다 (`frameStats`)
    if (Number.isFinite(delta)) frameStats.push(delta * 1000)
    const t0 = performance.now()

    // ⚠️ 시스템 하나가 던지면 `accumulator`는 줄지 못한 채 프레임마다 쌓인다 — 예외가 풀리는
    // 순간 밀린 수백 스텝이 한꺼번에 돈다. 던지면 밀린 몫을 버리고 그대로 다시 던진다
    // (부르는 쪽이 로그를 남기고 계속 그릴지 멈출지 정한다 — `EngineDriver`)
    try {
      this.accumulator += d
      while (this.accumulator >= FIXED_DT) {
        for (const s of this.systems) s.fixedUpdate?.(FIXED_DT)
        this.accumulator -= FIXED_DT
      }
      this.alpha = this.accumulator / FIXED_DT
      for (const s of this.systems) s.update?.(d, this.alpha)
    } catch (e) {
      this.accumulator = 0
      throw e
    }

    // 통계 (250ms 창)
    this.frames++
    this.statWindow += d
    if (this.statWindow >= 0.25) {
      this.stats.fps = Math.round(this.frames / this.statWindow)
      this.frames = 0
      this.statWindow = 0
    }
    this.stats.frameMs = performance.now() - t0
  }
}

export const gameLoop = new GameLoop()
