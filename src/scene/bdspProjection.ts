// BDSP 땅 · 절벽 그림을 **월드 평면에** 편다
//
// BDSP 지형 셰이더(`Delphis/Map/Standard`)는 `_MainTex_ProjS`가 켜진 재질의 그림을 메시 UV가 아니라 월드 x · z로 편다. 그런 재질의
// 메시 UV는 아무도 안 보므로 한 점에 몰려 있다(칸당 UV 0.001~0.006). 우리는 메시 UV로 그려서 풀밭 · 흙길 · 눈밭 · 절벽이 무늬 없는
// 한 색이었다 — 바깥 땅 13만 칸²과 던전 절벽이 거의 다 그랬다(감사 2026-12-25 V5의 「갈색 평면」).
//
// 축은 재질 값이 스스로 말한다. 네 방향 절벽 `…_Cliff_01_01[NSEW]`가 저마다 다른 배율을 드는데, 유니티 x · z(우리 glb는 x 부호만
// 반대)에 배율 · 오프셋을 먹이고 `_UVSwap`이면 두 축을 바꾸면 **넷 다** 오르막 쪽이 그림 위가 된다:
//
//   N(남쪽을 본다)  v = −0.5 z + 0.25     S(북쪽을 본다)  v = 0.5 z + 0.25
//   E(서쪽을 본다)  v = −0.5 X + 0.25     W(동쪽을 본다)  v = 0.5 X + 0.25     (X = 유니티 x = −glb x)
//
// 절벽은 한 칸 가서 한 칸 오르는 45도 비탈이라 층 하나가 v 0.5, 곧 그림의 바위 띠 하나다. 오프셋 0.25는 **반 칸**이다 — 원작 칸의
// 가운데가 정수 자리라(`HALF`) 비탈의 윗변이 띠의 경계(v 0 · 0.5)에 온다.
import { InstancedMesh, Mesh, type BufferAttribute, type BufferGeometry, type Material, type Object3D, Vector3 } from 'three'
import { PROJECTED, TRIMS } from './bdspProjection.gen'

/** 원작 월드는 칸 가운데가 정수다 — 우리 glb는 칸 모서리가 정수다 */
const HALF = 0.5

/**
 * 오려 낸 가장자리(`TRIMS` — 절벽의 눈 · 풀, 못가)를 제 법선 쪽으로 띄우는 높이 (칸).
 *
 * 밑의 절벽과 **같은 평면**이라(`d05r0104`의 `CliffSnow` 두 벌 — 표본 800 중 713이 거리 0.000) 삼각형 나눔이 다른 자리마다 깊이가
 * 다퉈 줄무늬가 졌다. 방의 데칼과 같이 몸을 띄운다(`roomShell`의 `DECAL_LIFT`) — 깊이 밀기만으로는 안 이긴다. 1cm는 80칸 밖의 깊이
 * 눈금(near 0.1 · 24비트에서 4mm)보다 넉넉하다
 */
const TRIM_LIFT = 0.01

/** 그 재질이 월드 평면에 펴는 것인가 */
const isProjected = (name: string): boolean => Object.hasOwn(PROJECTED, name)

/** glb 자리 (x, z)의 glTF UV (위가 0). 펴는 재질이 아니면 `null` */
export function projectedUv(name: string, x: number, z: number): [number, number] | null {
  if (!isProjected(name)) return null
  const [sx, sy, ox, oy, swap] = PROJECTED[name]!
  const a = (HALF - x) * sx + ox
  const b = (z - HALF) * sy + oy
  return swap === 1 ? [b, 1 - a] : [a, 1 - b]
}

/**
 * 가장자리 조각의 꼭짓점을 제 법선 쪽으로 `TRIM_LIFT`만큼 민다.
 *
 * ⚠️ **꼭짓점 묶음을 베낀 뒤에 민다.** glTF는 한 메시의 재질별 조각이 꼭짓점 묶음 하나를 나눠 쓴다(색인만 다르다). 그대로 밀면 밑의 땅까지 같이
 * 떴고, 가장자리 조각이 둘 셋이면 그만큼 거듭 떴다. 그래서 이웃한 두 땅 조각의 높이가 1.01과 1.03으로 갈려, 그 사이로 하늘이 하얀 줄로 보였다
 * (213번도로 관문 앞 x = 640). 지역 14벌이 다 그랬다
 */
function liftTrim(g: BufferGeometry): void {
  const nrm = g.getAttribute('normal') as BufferAttribute | undefined
  if (!nrm) return
  const pos = (g.getAttribute('position') as BufferAttribute).clone()
  g.setAttribute('position', pos)
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(i, pos.getX(i) + nrm.getX(i) * TRIM_LIFT, pos.getY(i) + nrm.getY(i) * TRIM_LIFT, pos.getZ(i) + nrm.getZ(i) * TRIM_LIFT)
  }
  pos.needsUpdate = true
  g.boundingBox = null
  g.boundingSphere = null
}

/**
 * `root` 아래 펴는 재질의 UV를 월드 x · z로 다시 쓰고 덧댄 가장자리를 띄운다. **놓기 전에** 부른다 — BDSP가 지은 자리(glb 좌표)가 기준이다.
 *
 * ⚠️ 인스턴스 메시는 자리마다 UV가 달라야 해서 못 편다 — 눈 더미 두 벌(`d05r0104` · `area009`의 `Ground_03`)뿐이고 한 칸 남짓이다.
 * 같은 기하를 두 메시가 나눠 쓰면 처음 것 자리로만 편다 (구운 파일 전부에서 0건)
 *
 * 편 재질의 오려 내기는 끈다. 굽는 쪽이 불투명 재질도 `MASK`로 싣는데(`alpha_of`), 석탄 더미(`Coal_01`)는 그림 알파의 8할이 문턱 밑이라
 * 무늬가 펴지는 순간 구멍이 난다. 한 점만 보던 때는 안 드러났다
 */
export function projectGround(root: Object3D): number {
  root.updateMatrixWorld(true)
  const done = new Set<BufferGeometry>()
  const p = new Vector3()
  let count = 0
  root.traverse((o) => {
    if (!(o instanceof Mesh) || Array.isArray(o.material)) return
    const mat = o.material as Material
    const g = o.geometry as BufferGeometry
    if (TRIMS.has(mat.name) && !done.has(g)) { done.add(g); liftTrim(g); return }
    if (o instanceof InstancedMesh || !isProjected(mat.name)) return
    const pos = g.getAttribute('position'), uv = g.getAttribute('uv') as BufferAttribute | undefined
    if (!uv || done.has(g)) return
    done.add(g)
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
      const [u, v] = projectedUv(mat.name, p.x, p.z)!
      uv.setXY(i, u, v)
    }
    uv.needsUpdate = true
    if (!mat.transparent) mat.alphaTest = 0
    count++
  })
  return count
}
