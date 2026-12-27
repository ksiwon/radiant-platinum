// 3D가 멈춘 창 (`ui/screens/RendererTrouble`)
//
// ⚠️ **단추 이름을 글자 그대로 가리키는 줄이 있다.** 단추 글을 바꾸면 그 줄도 같이 바꾼다 — `words.test`가 맞댄다
export const troubleKo = {
  init: {
    title: '3D를 시작할 수 없습니다',
    maybe: {
      api: '이 브라우저나 기계가 WebGPU·WebGL2를 못 엽니다',
      busy: '다른 프로그램이 GPU를 크게 쓰고 있습니다',
      driver: '그래픽 드라이버가 오래됐습니다',
    },
    next: {
      setting: '브라우저 설정의 「시스템」에서 그래픽 가속(하드웨어 가속)을 켜 주세요. '
        + 'Chrome은 주소창에 chrome://settings/system, Edge는 edge://settings/system',
      driver: '그래픽 드라이버를 최신으로 갱신해 주세요',
      browser: '최신 Chrome이나 Edge로 열어 주세요',
      restart: '브라우저 창을 모두 닫고 완전히 다시 켜 주세요',
    },
  },
  lost: {
    title: '그래픽 장치와의 연결이 끊겼습니다',
    maybe: {
      driver: '드라이버가 갱신되거나 다시 시작됐습니다',
      sleep: '절전으로 전환되었다가 돌아왔습니다',
      reset: '다른 프로그램이 GPU를 초기화했습니다',
    },
    next: {
      close: 'GPU를 크게 쓰는 다른 프로그램(게임·영상 편집 등)을 닫아 주세요',
      retry: '「3D 다시 세우기」를 눌러 주세요',
      restart: '계속되면 브라우저 창을 모두 닫고 다시 켜 주세요',
    },
  },
  scene: {
    title: '화면을 그리다 멈췄습니다',
    maybe: {
      piece: '이 장면의 자료 한 조각이 깨졌거나 아직 안 만들어졌습니다',
      version: '설치된 에셋과 앱의 판이 어긋났습니다',
    },
    // ⚠️ **설치 화면으로 가는 길은 타이틀에 늘 서 있지 않다.** 뒤에서 훑은 검사가 어긋난 에셋을 찾았을 때만
    // 「어긋난 에셋 다시 만들기」가 선다 (`TitleScreen`) — 그 단추 이름을 글자 그대로 가리킨다
    next: {
      repair: '「마지막 리포트로 돌아가기」 뒤 타이틀에 「어긋난 에셋 다시 만들기」가 보이면, '
        + '그것으로 그 그룹을 다시 만들어 주세요',
      reopen: '앱을 막 갱신했다면 창을 닫고 다시 열어 주세요. 설치한 자료와 앱의 판이 다를 수 있습니다',
    },
  },
  timeout: {
    title: '3D를 다시 세우지 못했습니다',
    maybe: {
      noFrame: '새 그래픽 장치는 열렸지만 첫 화면이 나오지 않았습니다',
      unstable: '장치가 계속 불안정한 상태일 수 있습니다',
    },
    next: {
      close: 'GPU를 크게 쓰는 다른 프로그램(게임·영상 편집 등)을 닫아 주세요',
      retry: '「3D 다시 세우기」를 눌러 주세요',
      restart: '계속되면 브라우저 창을 모두 닫고 다시 켜 주세요',
    },
  },
  /** 원문 칸의 이름 — 누가 준 말인지를 적는다 */
  browserSaid: '브라우저 메시지',
  errorSaid: '오류 메시지',
  api: '그래픽 API',
  backend: '렌더러',
  timedOut: '시간 초과',
  timedOutValue: (seconds: number) => `${String(seconds)}초 안에 첫 화면이 나오지 않았습니다`,
  raw: '오류 원문',

  recoveringTitle: '3D를 다시 세우는 중입니다',
  recoveringBody: '잠시만 기다려 주세요. 조작은 화면이 준비될 때까지 멈춰 둡니다. 오래 걸리면 마지막 리포트로 돌아갈 수 있습니다.',
  kept: '리포트와 자동 저장은 그대로 있습니다. 지금 상태는 저장되지 않았습니다.',
  maybeHead: '가능한 원인 (확정된 것이 아닙니다)',
  nextHead: '다음에 해 볼 것',
  observed: '지금 관찰된 것',
  copy: '복사',
  copied: '복사했습니다',
  changeSettings: '설정을 바꾸고 다시 켜 주세요.',
  rebuild: '3D 다시 세우기',
  stopWaiting: '기다리지 않기',
  toTitle: '타이틀로',
  toReport: '마지막 리포트로 돌아가기',
}
