// 장막 체육관의 샌드백이 주인공을 가리는 동안만 그 한 개를 옅게 한다
//
// 방 카메라는 주인공 뒤 3칸 · 위 5.5칸이라, 샌드백 바로 북쪽에 서면 샌드백과 사슬이 주인공을 통째로 덮는다(원작 카메라는 훨씬 멀다).
// 퍼즐이라 어디 매달렸는지는 보여야 해서 지우지 않고 비친다.
//
// ⚠️ **재질은 샌드백마다 따로다.** 아홉이 한 벌을 나눠 쓰면 하나를 옅게 할 때 다 옅어진다
//
// 덮개가 걷힌 뒤에 온 소품(`featureLanded`의 `propsAreLate`)도 여기서 그린다 — 0에서 시작해 옅게 나타난다(`appear`)
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Matrix4, Vector3, type BufferGeometry, type Material, type Mesh } from 'three'
import { worldState } from '../state/worldState'
import { blockedLines, worldTriangles } from './bodyLine'
import { clearsBlockers, EASE } from './PropFade'

/** 가리는 동안의 불투명도 */
const BAG_VEIL = 0.3
/** 몸으로 그은 선이 이만큼 막히면 옅어진다. 하나도 안 막혀야 돌아온다 — 경계에서 안 깜빡인다 */
const VEIL_AT = 2
/** 이보다 먼 샌드백은 안 잰다 (칸) */
const NEAR = 5
/** 겨눔점의 높이 (`bodyLine`) */
const AIM_HEIGHT = 1.2

/** 막힌 선의 수와 지금 상태로 옅게 할지 정한다 */
export function veiled(was: boolean, blocked: number): boolean {
  return was ? blocked > 0 : blocked >= VEIL_AT
}

const eye = new Vector3()
const aim = new Vector3()
const at = new Vector3()

/** 옅기를 재질에 적는다. `was`는 원래 재질이다 */
export function applyVeil(own: readonly Material[], was: readonly Material[], shown: number): void {
  own.forEach((m, i) => {
    const from = was[i]!
    m.opacity = from.opacity * shown
    m.alphaTest = from.alphaTest * shown
    const blend = from.transparent || shown < 1
    if (m.transparent === blend) return
    // 깊이는 계속 쓴다 — 사슬과 몸통이 서로 겹쳐 비치지 않고, 윤곽선이 남아 어디 있는지 보인다
    m.transparent = blend
    m.needsUpdate = true
  })
}

/** 한 프레임 뒤의 옅기 */
export function easeVeil(shown: number, want: number, dt: number): number {
  const next = want + (shown - want) * (1 - EASE) ** (Math.min(dt, 0.1) * 60)
  return Math.abs(next - want) < 0.005 ? want : next
}

export function BagFade({ name, geometry, materials, veils = true, appear = false }: {
  name: string, geometry: BufferGeometry, materials: readonly Material[],
  /** 주인공을 가리면 옅어지는가 */ veils?: boolean,
  /** 0에서 시작해 나타나는가 */ appear?: boolean,
}) {
  const mesh = useRef<Mesh>(null)
  const own = useMemo(() => {
    const made = materials.map((m) => m.clone())
    if (appear) applyVeil(made, materials, 0)
    return made
  }, [materials, appear])
  useEffect(() => () => { for (const m of own) m.dispose() }, [own])
  const tris = useMemo(() => worldTriangles(geometry, new Matrix4()), [geometry])
  const veil = useRef(false)
  const shown = useRef(appear ? 0 : 1)

  useFrame(({ camera }, dt) => {
    const node = mesh.current
    if (node === null) return
    const p = worldState.player.position
    node.getWorldPosition(at)
    let blocked = 0
    if (veils && clearsBlockers() && Math.hypot(at.x - p.x, at.z - p.z) < NEAR) {
      // 샌드백은 돌지 않는다 — 눈과 몸을 샌드백 자리로 옮겨 잰다
      camera.getWorldPosition(eye).sub(at)
      blocked = blockedLines(tris, eye, aim.set(p.x, p.y + AIM_HEIGHT, p.z).sub(at))
    }
    veil.current = veiled(veil.current, blocked)
    const want = veil.current ? BAG_VEIL : 1
    if (shown.current === want) return
    shown.current = easeVeil(shown.current, want, dt)
    applyVeil(own, materials, shown.current)
  })

  return <mesh ref={mesh} name={name} geometry={geometry} material={own} castShadow receiveShadow />
}
