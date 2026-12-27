import { describe, expect, it } from 'vitest'
import { CLEAR, COVER } from './seeThrough'

/** `names`를 이름으로 단 판들에 그릴 때 셰이더가 내는 칸 수 */
function outputs(names: readonly string[]): number {
  const node = CLEAR as unknown as { setup(builder: unknown): unknown, members: unknown[] }
  node.setup({
    renderer: { getRenderTarget: () => ({ textures: names.map((name) => ({ name })) }) },
    getOutputType: () => 'vec4',
    getNodeProperties: () => ({}),
  })
  return node.members.filter((m) => m !== undefined).length
}

describe('깊이를 안 쓰는 면의 출력', () => {
  it('장면 패스에는 색과 덮은 정도를 적는다', () => { expect(outputs(['output', COVER])).toBe(2) })
  it('거울 바닥처럼 이름 없는 판에도 색을 적는다', () => { expect(outputs([''])).toBe(1) })
  it('윤곽 없는 후처리의 판에도 색을 적는다', () => { expect(outputs(['output'])).toBe(1) })
})
