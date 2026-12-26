// 늦게 서는 먼 지역을 조금씩 내보인다
//
// 새 지역이 붙으면 그 재질 수백 벌이 한 프레임에 처음 그려지고, three가 그 자리에서 셰이더 글을 다 만든다. 파이프라인은 비동기로 굽지만
// (`asyncPipelines`) 글을 만드는 일은 주 스레드 몫이라 그 한 프레임이 2~3.5초였다(이어하기 덮개가 걷힌 바로 뒤 · 걷다가 새 지역이 걸릴 때).
// 가까운 것부터 몇 벌씩 켜서 그 일을 여러 프레임에 나눈다. 먼 지역은 안개 속이라 차례로 서도 눈에 띄지 않는다.
//
// ⚠️ **발밑 지역에는 쓰지 않는다.** 그것이 설 때까지 원작 땅이 같이 서 있어서(`bdspShowing`), 조금씩 켜면 두 층이 겹쳐 보이는 동안이 길다
import { InstancedMesh, Mesh, Vector3, type Object3D } from 'three'

/** 한 프레임에 쓰려는 시간(ms). 앞 프레임이 이보다 길었으면 적게, 짧았으면 많이 켠다 */
const AIM_MS = 40
const MOST = 12
/**
 * 다 켜기까지의 상한(ms). ⚠️ 몫만 줄이면 느린 기계에서 끝이 안 난다 — 초당 7장인 화면에서 한 장에 한 벌씩 켜면 수백 벌이 1분을
 * 넘게 덜 선 채로 남았다. 남은 시간에 맞춰 몫의 바닥을 올린다
 */
const END_MS = 5_000

export interface Reveal {
  /** 아직 안 켠 수 */
  left(): number
  /** 앞 프레임이 `ms` 걸렸다 — 다음 몫을 켠다 */
  step(ms: number): void
  /** 남은 것을 다 켠다 — 떼어 쥐기 전에 부른다(`holdField`) */
  finish(): void
}

/** `root` 아래 보이는 메시를 다 끄고, `x · z`에서 가까운 차례로 켤 손잡이를 돌려준다. `keep`(판 표식)은 안 건드린다 */
export function revealGradually(root: Object3D, x: number, z: number, keep: readonly Object3D[] = []): Reveal {
  root.updateMatrixWorld(true)
  const at = new Vector3()
  const queue: { mesh: Mesh, far: number }[] = []
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !o.visible || keep.includes(o)) return
    let ball = o.geometry.boundingSphere
    if (o instanceof InstancedMesh) {
      if (o.boundingSphere === null) o.computeBoundingSphere()
      ball = o.boundingSphere
    } else if (ball === null) { o.geometry.computeBoundingSphere(); ball = o.geometry.boundingSphere }
    if (ball === null) return
    at.copy(ball.center).applyMatrix4(o.matrixWorld)
    queue.push({ mesh: o, far: Math.hypot(at.x - x, at.z - z) - ball.radius })
  })
  queue.sort((a, b) => a.far - b.far)
  for (const q of queue) q.mesh.visible = false
  let next = 0
  let share = 1
  let spent = 0
  const show = (n: number): void => {
    for (const end = Math.min(queue.length, next + n); next < end; next++) queue[next]!.mesh.visible = true
  }
  return {
    left: () => queue.length - next,
    step(ms) {
      share = Math.max(1, Math.min(MOST, ms > AIM_MS ? Math.floor(share / 2) : share + 1))
      spent += ms
      const left = queue.length - next
      show(Math.max(share, spent >= END_MS ? left : Math.ceil(left * ms / (END_MS - spent + ms))))
    },
    finish() { show(queue.length) },
  }
}
