// 설치 화면
export const installKo = {
  title: '에셋 설치',
  unofficial: '비공식 팬 프로젝트 · 비영리',
  lead: '게임 파일 하나와 폴더 하나를 고르면 이 브라우저가 변환해서 설치합니다. ',
  leadBoot: '끝나면 바로 게임이 열립니다.',
  leadTitle: '끝나면 타이틀로 돌아갑니다.',
  keyboard: '이 게임은 키보드로 조작합니다. 터치 화면만으로는 걷거나 대사를 넘길 수 없습니다. '
    + '키보드가 있는 기기(노트북 · PC)에서 설치해 주세요.',
  // ⚠️ **이 네 사실은 어느 언어에서도 다 남는다** (IMPORT.md §4) — 서버로 안 보낸다 · 다시 안 고른다 ·
  // 브라우저 · 기기 · 주소마다 따로다 · 사이트 데이터를 지우면 사라진다
  factLocal: '고른 파일과 파일 이름은 서버로 보내지 않습니다. 변환도 이 브라우저 안에서 합니다.',
  factOnce: '설치가 끝나면 다음부터는 파일을 다시 고르지 않아도 됩니다.',
  factHere: '설치본은 이 브라우저에만 있습니다. 다른 브라우저나 기기, 다른 주소에서는 다시 설치해야 합니다.',
  factWipe: '사이트 데이터를 지우면 설치본과 리포트가 함께 사라집니다. 리포트는 타이틀에서 파일로 받아 둘 수 있습니다.',
  memoryHead: '고른 파일을 기억하는 방식',
  memoryBody: '다시 변환할 때 또 묻지 않도록, 지난번에 고른 파일과 폴더를 이 브라우저가 기억합니다. '
    + '다시 읽을 때는 권한을 한 번 더 묻습니다. '
    + '「고른 파일·폴더 기억 지우기」나 「전부 지우고 처음부터」로 지울 수 있습니다.',
  disclaimer: '비공식·비제휴 팬 프로젝트입니다. 관련 상표와 저작물은 각 권리자의 것이며, '
    + '직접 가진 게임 파일을 쓰는 무료·비영리 방식이어도 권리자의 허가를 뜻하지는 않습니다. '
    + '적법하게 보유한 게임 데이터만 고르세요. 서버는 원본도 변환 결과도 받거나 저장하지 않습니다.',

  /** 왜 떴는지의 덧붙임 (`import/ui/bootDetail`) */
  why: {
    gone: (at: string) => `이 브라우저에 설치한 날: ${at}`,
    blocked: '이 창에서는 브라우저 저장소를 열 수 없습니다 — 사생활 보호(시크릿) 창이면 일반 창에서 열어 주세요.',
    invalid: '설치 기록이 손상되어 처음부터 다시 설치합니다. 리포트는 그대로입니다.',
    outdated: (n: number, names: string) => `만드는 방식이 바뀐 ${String(n)}가지만 다시 만들면 됩니다: ${names}`,
    added: (n: number, names: string) => `새로 생긴 ${String(n)}가지만 더 만들면 됩니다: ${names}`,
    stopped: '지난번 설치가 중간에 멈췄습니다.',
    unverified: '지난번 설치가 마지막 확인을 끝내지 못했습니다.',
    partial: '지난번 설치에서 일부를 만들지 못했습니다.',
  },

  /** 왜 이 화면이 떴는가 (`app/boot`의 `InstallReason`) */
  reason: {
    outdated: '게임이 새 버전으로 바뀌어 일부 자료만 다시 만듭니다. 나머지 설치본과 리포트는 그대로입니다.',
    gone: '전에 설치한 기록은 있지만, 설치본이 이 브라우저에서 지워졌습니다. '
      + '저장 공간이 모자라면 브라우저가 스스로 지울 수 있습니다. 다시 설치해야 합니다.',
    partial: '지난 설치가 끝나지 않았습니다. 끝난 것은 그대로 두고 이어서 합니다.',
    invalid: '설치 기록을 읽지 못했습니다. 다시 만듭니다.',
    unsupported: '이 브라우저에서는 설치본을 둘 곳이 없습니다.',
    none: '아직 설치하지 않았습니다.',
  },
  /** 설치본이 사라진 사람에게 리포트의 사정을 (`app/boot`의 `gone`) */
  reportKept: '리포트는 이 브라우저에 그대로 있습니다. 다시 설치하면 이어서 할 수 있습니다.',
  reportGone: '리포트도 이 브라우저에 남아 있지 않습니다. 받아 둔 세이브 파일(.rpsave)이 있으면 '
    + '설치한 뒤 타이틀의 「세이브 파일 불러오기」로 이어서 할 수 있습니다.',
  remembered: '지난번에 고른 파일과 폴더를 기억하고 있습니다. 다시 찾지 말고 아래의 「지난번 그대로」를 누르세요.',
  /** 표시도 기록도 없으면 알 수 없으므로 물어 온 사람에게만 까닭을 펼친다 */
  beforeHead: '전에 설치했는데 이 화면이 나오나요?',
  before: {
    where: '다른 브라우저나 프로필, 시크릿 창, 다른 주소로 열었을 수 있습니다. 설치본은 저마다 따로입니다. '
      + '전에 쓰던 브라우저와 주소로 열면 그대로 있습니다.',
    cleared: '사이트 데이터를 지웠거나, 브라우저를 닫을 때 지우도록 설정했거나, 정리 프로그램이 지웠을 수 있습니다. '
      + '그러면 다시 설치해야 합니다.',
    space: '저장 공간이 모자라면 브라우저가 설치본을 지울 수 있습니다. 공간을 비운 뒤 다시 설치하세요.',
    save: '받아 둔 세이브 파일(.rpsave)이 있으면 설치한 뒤 타이틀의 「세이브 파일 불러오기」로 이어서 할 수 있습니다.',
  },
  /** 준비물 칸이 스크롤될 때 아래에 남은 것 */
  below: '아래에 더 있습니다',
  details: '자세히',
  cannotMake: (n: number, names: string) => `이 버전은 게임에 필요한 것 ${String(n)}가지를 아직 만들 수 없습니다. `
    + `설치를 마쳐도 게임을 시작할 수 없습니다.\n${names}`,

  // 환경
  env: '환경 확인',
  envOk: '이 브라우저에서 설치할 수 있습니다',
  envBad: '이 브라우저에서는 설치할 수 없습니다',
  insecure: '안전한 연결이 아닙니다. https 주소로 열어 주세요.',
  noOpfs: '이 브라우저는 설치본을 둘 저장 공간을 주지 않습니다. 시크릿 창이 아닌 Chrome·Edge 최신판에서 열어 주세요.',
  noWorker: '백그라운드에서 변환할 수 없습니다. Chrome·Edge 최신판에서 열어 주세요.',
  noPicker: '이 브라우저에서는 이어서 설치할 때 폴더를 한 번 더 골라야 합니다.',
  noGpu: '이 브라우저에서는 3D 그래픽을 열 수 없습니다. 설치는 되지만 게임 화면이 뜨지 않습니다. '
    + '설치 전에 브라우저 설정에서 하드웨어 가속을 켜고, 그래픽 드라이버를 최신으로 맞춰 주세요.',
  softGpu: '그래픽 카드 대신 소프트웨어로 그리고 있어 게임이 매우 느립니다. '
    + '설치 전에 브라우저 설정에서 하드웨어 가속을 켜 주세요.',

  // ① ②
  ready: '준비됨',
  notYet: '아직 없음',
  romHead: '① Platinum 파일 (.nds)',
  romNote: '직접 가진 것 · 영어, 한국어, 일본어판',
  romPick: '이 기기에서 파일 고르기',
  romBusy: '확인하는 중…',
  romType: 'DS 롬',
  again: (name: string) => `지난번 그대로 (${name})`,
  romLocale: (name: string) => `\n설치될 언어: ${name}`,
  localeName: { ko: '한국어', en: '영어(Beta)', ja: '일본어(Beta)' },
  dirHead: '② AssetAssistant 폴더',
  dirNote: 'BDSP에서 이미 추출한 것 · 위쪽 폴더를 골라도 됩니다',
  dirPick: '이 기기에서 폴더 고르기',
  dirBusy: '살펴보는 중…',
  dirRefuse: '파일을 구하거나 추출하는 방법, 키와 복호화는 안내하지 않습니다. 키를 요구하지도 않습니다.',
  dirMakes: '이 폴더로 만드는 것',
  dirFound: (root: string, files: string, size: string) => `찾았습니다: ${root}\n파일 ${files}개 · ${size}`,
  dirChosen: '고른 폴더',
  help: {
    label: 'AssetAssistant 폴더 설명',
    body: 'BDSP(브릴리언트 다이아몬드 · 샤이닝 펄)의 에셋이 들어 있는 폴더입니다. '
      + '사람과 포켓몬의 3D 모델과 동작, 배틀 무대가 여기서 나옵니다.\n'
      + '게임을 풀면 romfs 안 이 자리에 생깁니다:',
    this_: '이것을 고릅니다',
    characters: '사람 · 포켓몬 · 소품',
    pokemon: '종 · 폼별 모델',
    environments: '배틀 무대',
    above: 'romfs · Data · StreamingAssets 중 위쪽 폴더를 골라도 앱이 아래에서 AssetAssistant를 찾아 내려갑니다.',
    refuse: '파일을 구하는 방법, 콘솔 개조, 키 획득, 복호화는 안내하지 않습니다. '
      + '원본 게임 파일이나 키를 요구하지도 않습니다.',
  },

  /** Platinum 파일을 못 받는 까닭 (`import/platinum/validate`) */
  rom: {
    supported: (release: string) => `${release} — 지원됩니다`,
    /** 롬 표(`supported.json`)의 이름 그대로 — 표지에 적힌 제목이다 */
    release: { ko: '포켓몬스터 Pt 기라티나 (한국어)', en: 'Pokémon Platinum (영어)', ja: 'ポケットモンスター プラチナ (일본어)' },
    tooSmall: (size: string, min: string) => `너무 작습니다 (${size} · 적어도 ${min}).`,
    tooBig: (size: string, max: string) => `너무 큽니다 (${size} · 최대 ${max}).`,
    badTable: '헤더나 파일시스템 표가 깨져 있습니다.',
    truncated: (size: string, used: string) => `파일이 ${size}인데 헤더는 ${used}를 쓴다고 적혀 있습니다.`,
    otherGame: '다른 게임입니다.',
    otherGameDetail: (title: string) => `고른 파일의 게임 이름: ${title}`,
    noOverlays: '오버레이 표가 없습니다.',
    otherRegion: (code: string) => `아직 지원하지 않는 지역판입니다 (${code}).`,
    otherSize: (release: string, size: string, need: string) => `${release}의 크기와 다릅니다 (${size} · 필요 ${need}).`,
    otherCount: (found: number, need: number) => `파일 수가 다릅니다 (${String(found)} · 필요 ${String(need)}).`,
    revision: '리비전이 다르거나 손댄 롬일 수 있습니다.',
    missing: (n: number) => `있어야 할 파일이 ${String(n)}개 없습니다.`,
    sampleUnreadable: '게임 데이터 일부를 읽지 못했습니다.',
    sampleCount: '게임 데이터 일부의 개수가 맞지 않습니다.',
    sampleDetail: (path: string, got: number, need: number) => `${path} — ${String(got)}개 · 필요 ${String(need)}개`,
    banks: '대사 데이터의 개수가 맞지 않습니다.',
    banksDetail: (got: string, release: string, need: number) => `대사 뱅크 ${got}개 · ${release}는 ${String(need)}개`,
    /** 할 일. 까닭 뒤에 붙는다 */
    next: {
      size: '다른 파일을 선택해 주세요.',
      truncated: '덤프가 중간에 끊겼을 수 있습니다.',
      header: 'Pokémon Platinum의 .nds 파일이 필요합니다.',
      release: '지원하는 지역판인지 확인해 주세요.',
      files: '이 앱이 지원하는 판의 파일과 다릅니다.',
      samples: '이 앱이 지원하는 판의 파일과 다릅니다.',
    },
    step: {
      size: '파일 크기 확인',
      truncated: '잘림 확인',
      header: '헤더 확인',
      release: '지역판 확인',
      files: '필수 파일 확인',
      samples: '내용 표본 확인',
    },
  },
  /** AssetAssistant 폴더를 못 받는 까닭 (`import/bdsp/scan`) */
  dir: {
    noRoot: '이 폴더 아래에서 AssetAssistant를 못 찾았습니다. 이미 추출된 지원 폴더가 필요합니다. '
      + 'AssetAssistant 폴더 자체를 골라도 되고, 그 위 아무 폴더를 골라도 됩니다.',
    missing: (n: number, names: string) => `필요한 묶음이 ${String(n)}개 없습니다 — ${names}`,
    empty: (names: string) => `색인은 있는데 번들이 없는 묶음이 있습니다: ${names}. 추출이 중간에 끊겼을 수 있습니다.`,
    thin: (names: string) => `표본 종의 번들이 모자랍니다 — ${names}. 포켓몬 번들이 빠진 추출로 보입니다.`,
  },

  // ③
  spaceHead: '③ 저장 공간',
  spaceNote: '변환한 파일과 작업에 쓰는 여유를 더한 크기',
  spaceBusy: '저장 공간을 재는 중…',
  space: (free: string, total: string, need: string) => `여유 ${free} / 전체 ${total} · 필요 ${need}`,
  spaceLess: ' (이미 설치된 것은 뺐습니다)',
  spaceShort: (more: string) => `\n${more}가 더 필요합니다. 디스크를 비우고 다시 재 주세요. `
    + '시크릿 창은 쓸 수 있는 공간이 작으니 일반 창에서 열어 주세요.',
  persistOn: '\n브라우저가 설치본을 지우지 않도록 보호: 켜짐',
  persistOff: '\n브라우저가 설치본을 지우지 않도록 보호: 안 켜짐 (브라우저가 정합니다)',
  spaceUnknown: '이 브라우저는 저장 공간을 알려 주지 않아 설치를 시작할 수 없습니다. '
    + '데스크톱 Chrome·Edge 최신판의 일반 창에서 열어 주세요.',
  measure: '다시 재기',

  // ④
  runHead: '④ 설치',
  start: '설치 시작',
  running: '변환하는 중…',
  stop: '취소',
  cancel: '그만두기',
  reinstall: '에셋 다시 설치 (리포트는 남습니다)',
  reinstallConfirm: '정말 처음부터 다시 만듭니다',
  reinstallBody: '변환한 파일과 설치 기록을 지우고 처음부터 다시 만듭니다. 리포트는 남습니다. '
    + '깨진 것만 고치려면 「설치 시작」을 누르세요 (멀쩡한 것은 건너뜁니다).',
  forget: '고른 파일·폴더 기억 지우기',
  recheck: '설치 상태 다시 확인',
  toTitle: '타이틀로 돌아가기',
  wipe: '전부 지우고 처음부터 (리포트도 사라집니다)',
  wipeConfirm: '정말 전부 지웁니다',
  wipeSaveFirst: '먼저 리포트를 파일로 받기',
  wipeBody: '이 사이트가 이 브라우저에 남긴 에셋, 설치 기록, 설정, 리포트를 전부 지웁니다.\n'
    + '하던 모험이 있으면 먼저 리포트를 파일로 받아 두세요.\n'
    + '에셋만 다시 만들 거라면 「에셋 다시 설치」를 쓰세요. 지운 뒤에는 화면이 새로 열립니다.',
  needs: (list: string) => `설치를 시작하려면 필요한 것: ${list}`,
  needRom: 'Platinum 파일',
  needDir: 'AssetAssistant 폴더',
  needMeasuring: '저장 공간 재는 중',
  needUnmeasurable: '저장 공간을 잴 수 없음',
  needSpace: '저장 공간 부족',
  needBrowser: '브라우저 지원',
  preparing: '준비하는 중',
  checking: '이미 만든 것 확인 중',
  verifying: '마지막 확인 중',
  making: (name: string, at: number, total: number) => `만드는 중: ${name} (${String(at)}/${String(total)})`,
  soFar: (size: string) => `지금까지 ${size}`,
  cancelled: '취소했습니다. 다시 누르면 남은 것부터 이어서 합니다.',
  stillNeeds: (n: number, names: string) => `만든 것은 설치됐지만 게임을 시작하려면 ${String(n)}가지가 더 필요합니다:\n${names}`,
  notMade: (n: number, names: string) => `\n\n못 만든 것 ${String(n)}가지: ${names}`,
  andMore: (n: number) => ` … 외 ${String(n)}가지`,
  diagnostics: '진단 정보',
  blockedHead: '아직 만들지 못하는 것',
  blockedCount: (n: number) => `${String(n)}가지`,
  rechecked: (why: string) => `다시 확인했습니다. 아직 게임을 열 수 없습니다. ${why}`,

  /** 설치 기록에 쌓이는 줄 */
  log: {
    rom: (step: string) => `Platinum 확인: ${step}`,
    romFailed: (why: string) => `Platinum 확인 실패: ${why}`,
    dirFailed: (why: string) => `폴더 확인 실패: ${why}`,
    romCancelled: '파일 선택을 취소했습니다',
    dirCancelled: '폴더 선택을 취소했습니다',
    romDenied: 'Platinum 파일 읽기 권한을 못 받았습니다',
    dirDenied: 'BDSP 폴더 읽기 권한을 못 받았습니다',
    romGone: '지난번 Platinum 파일이 그 자리에 없습니다. 다시 골라 주세요',
    started: '설치를 시작합니다. 탭을 닫거나 취소해도 다음에 이어서 합니다',
    persisted: '브라우저가 설치본을 지우지 않도록 보호를 켰습니다. 사이트 데이터를 지우기 전에는 설치본이 남습니다',
    notPersisted: '브라우저가 설치본 보호를 켜 주지 않았습니다. 공간이 모자라면 브라우저가 설치본을 지울 수 있으니 '
      + '리포트는 .rpsave 파일로 따로 내보내 두세요',
    skipped: (n: number) => `이미 만든 것 ${String(n)}가지는 건너뜁니다`,
    rebuilt: (n: number, names: string) => `깨진 것 ${String(n)}가지는 다시 만듭니다: ${names}`,
    groupFailed: (name: string) => `못 만든 것: ${name} (건너뛰고 계속합니다)`,
    done: '설치를 마쳤습니다',
    partly: '일부만 설치되었습니다. 다시 누르면 남은 것부터 합니다',
    cancelled: '설치를 취소했습니다',
    clearedGoing: '에셋과 설치 기록을 지웠습니다 (리포트는 그대로입니다). 처음부터 다시 만듭니다',
    cleared: '에셋과 설치 기록을 지웠습니다 (리포트는 그대로입니다). 파일과 폴더를 고른 뒤 「설치 시작」을 누르세요',
    clearFailed: (why: string) => `지우지 못했습니다: ${why}`,
    exportNone: '받을 리포트가 없습니다',
    exported: (file: string) => `리포트를 파일로 받았습니다: ${file}`,
    exportedRaw: ' (이 버전이 못 읽는 리포트라 원본 그대로 담았습니다)',
    downloadBlocked: '브라우저가 다운로드를 막았습니다. 한 번 더 눌러 주세요',
    exportFailed: '리포트를 못 읽었습니다',
    wiping: '브라우저에 남은 것을 지우는 중…',
    noKeyboard: '키보드가 없으면 설치해도 플레이할 수 없습니다. 그래도 설치하려면 「설치 시작」을 한 번 더 누르세요',
    forgot: '고른 파일·폴더 기억을 지웠습니다. 다음에는 다시 골라야 합니다',
  },

  /** 예외를 사람 말로 (`import/ui/installErrors`) */
  error: {
    quota: '저장 공간이 모자라 멈췄습니다. 끝난 것은 남아 있습니다. 디스크를 비운 뒤 다시 누르면 이어서 합니다.',
    quotaShort: (more: string) => `저장 공간이 모자라 멈췄습니다 (${more}가 더 필요합니다). 끝난 것은 남아 있습니다. `
      + '디스크를 비운 뒤 다시 누르면 이어서 합니다.',
    unreadable: '브라우저가 고른 파일이나 폴더를 더 읽지 못합니다. 파일과 폴더를 다시 골라 주세요.',
    stoppedInstall: '변환 작업이 멈췄습니다. 탭을 새로 고친 뒤 다시 누르면 끝난 데부터 이어서 합니다.',
    stoppedRead: '변환 작업이 멈췄습니다. 탭을 새로 고친 뒤 다시 골라 주세요.',
    unknownInstall: '알 수 없는 문제로 멈췄습니다. 다시 누르면 끝난 것은 건너뛰고 이어서 합니다.',
    unknownRead: '파일을 읽다가 알 수 없는 문제로 멈췄습니다. 다시 골라 주세요.',
  },

  /** 「전부 지우기」의 결과 한 줄 (`import/install/wipe`) */
  wiped: {
    assets: '에셋과 설치 기록',
    reports: (n: number) => `리포트 ${String(n)}벌`,
    caches: (n: number) => `캐시 ${String(n)}개`,
    workers: (n: number) => `워커 ${String(n)}개`,
    settings: '설정',
    cache: '캐시',
    done: (list: string) => `${list}을 지웠습니다`,
    nothing: '지울 것이 없었습니다',
    failed: (done: string, list: string) => `${done}. 못 지운 것: ${list}`,
  },
}
