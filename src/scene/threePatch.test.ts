// three에 얹은 우리 고침(`patches/three@…`)이 실제로 깔려 있는가
//
// 사본 묶음이 셰이더를 나눠 쓰는 고침이 빠지면 화면은 그대로이고 **이어하기만 두 배로 길어진다** — 눈으로는 안 드러난다. 판을 올리며 패치를
// 옮기다 빠뜨리면 여기서 걸린다.
//
// three는 `InstancedMesh`마다 셰이더 글을 따로 만들었다(`getMaterialCacheKey`에 메시의 `uuid`가 든다). BDSP 지역 하나에 사본 메시가
// 40~116개라 이어하기 덮개 밑의 주 스레드가 거의 그 일만 했다(REPAIR §201)
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const THREE = resolve(import.meta.dirname, '../../node_modules/three')

describe('three에 얹은 고침', () => {
  it.each(['build/three.webgpu.js', 'build/three.webgpu.nodes.js'])('%s — 사본 묶음이 셰이더를 나눠 쓴다', (file) => {
    const code = readFileSync(resolve(THREE, file), 'utf8')
    // 행렬은 그리는 메시에서 읽고, 열쇠는 메시가 아니라 자리 수다. 하나만 있으면 남의 자리에 그려지거나 나눠 쓰지 못한다
    expect(code).toContain("referenceBuffer( 'instanceMatrix.array', 'mat4', matrixCount )")
    expect(code).toContain("plain ? 'instances' + object.instanceMatrix.count : object.uuid")
    // 나눠 쓰면 살핌이(`NodeMaterialObserver`)도 하나다 — 메시마다 행렬이 바뀌었는지 안 보면 가리는 지붕이 안 걷힌다
    expect(code.match(/instanceMatrixVersion/g)?.length).toBeGreaterThanOrEqual(3)
    // 인덱스 버퍼를 묶기 전에 꼭짓점 상태를 푼다 (WebGL 2 갈래)
    expect(code).toContain('if ( bufferType === gl.ELEMENT_ARRAY_BUFFER ) this.backend.state.resetVertexState()')
  })
})
