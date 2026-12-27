// 타이틀과 그 확인 창
/** 확인 창에 적는 판 하나 — `이름 · 시간` */
type Line = string

export const titleKo = {
  /** 이름을 안 지은 판 */
  noName: '이름 없음',
  unofficial: '비공식 팬 프로젝트 · 비영리',
  // ⚠️ **다섯 가지가 다 남는다** (COPYRIGHT.md §11): 비공식 · 비제휴 / 상표는 권리자의 것 / 직접 가진 파일이 허가를
  // 뜻하지 않는다 / 적법 보유분만 / 서버는 안 받고 안 저장한다. 어느 언어에서도 하나를 빼지 않는다
  disclaimer: '비공식·비제휴 팬 프로젝트입니다. 관련 상표와 저작물은 각 권리자의 것이며, '
    + '직접 가진 게임 파일을 쓰는 무료·비영리 방식이어도 권리자의 허가를 뜻하지는 않습니다.',
  disclaimerData: '적법하게 보유한 게임 데이터만 고르세요. 서버는 원본도 변환 결과도 받거나 저장하지 않습니다.',

  toolbar: '타이틀',
  newGame: '시작',
  continue_: '이어하기',
  saveFile: '세이브 파일',
  exportShort: '내보내기',
  export_: '세이브 파일 내보내기',
  importShort: '불러오기',
  import_: '세이브 파일 불러오기',
  more: '더보기',
  repair: '어긋난 에셋 다시 만들기',
  restore: '백업에서 되찾기',
  news: '새 소식',
  patchNotes: '패치노트',
  openPatchNotes: (version: string) => `v${version} 패치노트 열기`,
  keys: '←→ 고르기 · Z 결정',

  player: '주인공',
  playtime: '플레이 시간',
  dex: '포켓몬 도감',
  dexCount: (n: number) => `${String(n)}마리`,
  badges: '가지고 있는 배지',
  badgeCount: (n: number) => `${String(n)}개`,

  cancel: '그만두기',
  storageDead: '브라우저 저장소를 읽지 못했습니다. 탭을 닫았다가 다시 열어 주세요',

  // 줄 2 — 이어하기 칸의 사정
  statusUnreadable: '저장된 리포트를 이 버전이 못 읽습니다',
  statusAutoOnly: '리포트는 없지만 자동 저장이 있습니다. 「이어하기」로 자동 저장에서 이어합니다',
  statusAutoStuck: '리포트는 없고, 남아 있는 자동 저장은 이 버전이 못 읽습니다',
  statusBackup: '이어할 리포트가 없습니다. 「백업에서 되찾기」로 지우기 직전에 남겨 둔 한 벌을 열어 보거나, '
    + '「세이브 파일 불러오기」로 갖고 있는 세이브 파일을 불러오세요',
  statusNone: '이어할 리포트가 없습니다. 「시작」으로 새 모험을 열거나, '
    + '「세이브 파일 불러오기」로 갖고 있는 세이브 파일을 불러오세요',

  // 「시작」 — 무엇이 지워지는지를 있는 그대로 적는다 (`newConfirmText`)
  newReport: (held: Line) => `하던 모험이 있습니다: ${held}\n`
    + '처음부터 시작하면 지금 리포트가 지워집니다. 지우기 전에 세이브 파일로 받아 둡니다.',
  newAlsoAuto: (time: string) => `\n리포트보다 최근인 자동 저장(${time})도 같이 지워집니다.`,
  newAlsoAutoStuck: '\n리포트보다 최근인 자동 저장도 같이 지워집니다.',
  newAuto: (held: Line) => `하던 모험의 자동 저장이 있습니다: ${held}\n`
    + '처음부터 시작하면 그 자동 저장이 지워집니다. 지우기 전에 세이브 파일로 받아 둡니다.',
  newStuckAuto: '이 버전이 못 읽는 자동 저장이 있습니다\n'
    + '처음부터 시작하면 그 자동 저장이 지워집니다. 지우기 전에 원본을 세이브 파일로 받아 둡니다.',
  newStuckBoth: '이 버전이 못 읽는 리포트와 자동 저장이 있습니다\n'
    + '처음부터 시작하면 그 리포트와 자동 저장이 지워집니다. 지우기 전에 원본을 세이브 파일로 받아 둡니다.',
  newStuckReport: '이 버전이 못 읽는 리포트가 있습니다\n'
    + '처음부터 시작하면 그 리포트가 지워집니다. 지우기 전에 원본을 세이브 파일로 받아 둡니다.',
  newConfirm: '처음부터 시작하기',

  // 「이어하기」 — 리포트와 더 최근인 자동 저장이 함께 있을 때
  continueAuto: '자동 저장에서 이어하기',
  continueReport: '리포트에서 이어하기',
  autoNewer: (held: Line) => `리포트보다 최근인 자동 저장이 있습니다: ${held}`,
  autoNewerStuck: '리포트보다 최근인 자동 저장이 있지만 이 버전이 못 읽습니다',
  autoOverwrite: '리포트에서 이어하면 다음 자동 저장 때 그 자동 저장이 덮입니다.',
  reportUnreadable: '리포트를 읽지 못했습니다. 「세이브 파일 불러오기」로 갖고 있는 세이브 파일을 불러오거나, '
    + '「백업에서 되찾기」가 보이면 그것을 써 주세요',
  autoUnreadable: '자동 저장을 읽지 못했습니다',

  // 내보내기
  exportNone: '받을 리포트가 없습니다',
  exported: (file: string) => `리포트를 파일로 받았습니다: ${file}`,
  exportedRaw: '\n(이 버전이 못 읽는 리포트라 원본 그대로 담았습니다)',
  downloadBlocked: '브라우저가 다운로드를 막았습니다. 한 번 더 눌러 주세요',
  unreadableReport: (why: string) => `저장된 리포트를 이 버전이 못 읽습니다: ${why}\n`
    + '「세이브 파일 내보내기」로 원본을 파일에 담아 두세요. 지우지 않습니다.',
  unreadableHasBackup: '\n지우기 직전에 남겨 둔 백업이 있습니다. 「백업에서 되찾기」로 열 수 있습니다.',
  storedNewer: '더 새로운 버전에서 만든 리포트입니다',
  storedOlder: '너무 옛 버전이라 옮길 수 없습니다',
  storedMismatch: '내용이 어긋납니다',

  // 불러오기
  fileUnreadable: '파일을 읽지 못했습니다',
  importSaved: (when: string) => `저장 ${when}\n`,
  unknownTime: '알 수 없음',
  importMigrated: '옛 버전에서 만든 리포트라 지금 버전으로 옮겨서 불러옵니다\n',
  importOtherLocale: '다른 지역판 롬으로 설치한 곳에서 만든 리포트입니다. 이름과 글은 이 설치본의 언어로 보입니다',
  importOtherData: '지금 설치된 것과 다른 버전의 게임 파일로 만든 리포트입니다',
  importKeeps: '지금 리포트는 불러오기 전에 세이브 파일로 먼저 받습니다.',
  importConfirm: '이 리포트로 이어하기',
  importFailed: (why: string) => `불러오지 못했습니다: ${why}\n지금 리포트는 그대로입니다`,
  importedNoFile: '불러왔습니다. 다만 덮기 전 리포트는 다운로드가 막혔습니다\n',
  importedSlotted: '그 리포트는 「백업에서 되찾기」에 남겨 두었습니다\n',
  startWithContinue: '「이어하기」로 시작하세요',

  // 되찾기
  backupUnreadable: (why: string) => `남겨 둔 백업을 이 버전이 못 읽습니다: ${why}\n`
    + '지금 리포트에는 쓰지 않습니다. 원본을 파일로 받아 두세요.',
  backupFile: '백업을 파일로 받기',
  backupHeld: (held: Line) => `되찾을 백업: ${held}`,
  backupBadges: (n: number) => `배지 ${String(n)}개`,
  backupDex: (n: number) => `도감 ${String(n)}마리`,
  backupMigrated: '옛 버전에서 만든 백업이라 지금 버전으로 옮겨서 되찾습니다\n',
  backupOverwrites: (held: Line) => `지금 리포트(${held})가 덮입니다. 덮기 전에 세이브 파일로 받습니다.\n`,
  backupNoReport: '지금은 이어할 리포트가 없어 덮을 것이 없습니다.\n',
  backupLocal: '이 백업은 이 브라우저 안에 있습니다. 사이트 데이터를 지우면 같이 사라집니다.',
  backupConfirm: '이 백업으로 되찾기',
  backupNone: '받을 백업이 없습니다',
  backupExported: (file: string) => `백업을 파일로 받았습니다: ${file}`,
  backupExportedRaw: '\n(이 버전이 못 읽는 백업이라 원본 그대로 담았습니다)',
  restoreFailed: (why: string) => `되찾지 못했습니다: ${why}\n지금 리포트와 백업 둘 다 그대로입니다`,
  restoredNoFile: '백업으로 되돌렸습니다. 다만 브라우저가 다운로드를 막아 되돌리기 전 리포트를 파일로 받지 못했습니다\n',

  // 어긋난 에셋
  rechecking: '설치본을 다시 확인하고 있습니다. 문제가 없으면 이 알림이 사라집니다',
  brokenFiles: (n: number) => `설치본에서 파일 ${String(n)}개가 맞지 않습니다`,
  brokenNext: '\n「어긋난 에셋 다시 만들기」로 그 부분만 다시 만듭니다. 리포트는 그대로입니다',
  repaired: '어긋난 에셋을 다시 만들었습니다',
}
