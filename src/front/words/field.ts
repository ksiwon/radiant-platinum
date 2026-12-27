// 필드 위에 서는 앱의 안내 — 저장한 자리를 못 연 창 · 구석 안내 · 읽기 전용 탭의 띠
export const fieldKo = {
  restoreTitle: '이 자리를 열지 못했습니다',
  restoreBody: '저장해 둔 리포트는 그대로 있습니다. 다시 해 보거나 타이틀로 돌아가 주세요.',
  restoreRetry: '다시 해 보기',
  toTitle: '타이틀로',

  recovered: '그래픽 장치가 한 번 끊겼다가 다시 연결됐습니다.',
  slow: '화면이 계속 느려지고 있습니다.',
  saveFailed: '자동 저장을 쓰지 못하고 있습니다.',
  recoveredLabel: '그래픽 장치 안내',
  slowLabel: '느려짐 안내',
  saveFailedLabel: '자동 저장 실패 안내',
  refresh: '리포트를 쓰고 페이지를 새로고침하면 다시 가벼워집니다.',
  saveNow: '리포트를 써 두세요. 리포트도 못 쓰면 그 화면에서 지금 판을 백업 파일로 받을 수 있습니다.',
  autoJustNow: ' (자동 저장: 방금)',
  autoAgo: (minutes: number) => ` (자동 저장: ${String(minutes)}분 전)`,
  save: '리포트 쓰기',
  close: '닫기',

  tabLabel: '다른 탭 안내',
  otherTab: '다른 탭에서 이미 게임이 열려 있습니다.',
  otherTabNext: '이 탭에서는 저장하지 않습니다. 그 탭을 닫으면 이 탭이 이어받습니다.',
  staleTab: '다른 탭에서 더 최근 진행을 저장했습니다.',
  staleTabNext: '이 탭은 옛 판이라 저장하지 않습니다. 새로고침하면 최신 판으로 이어집니다. '
    + '이 탭에서 한 진행을 남기려면 먼저 메뉴의 리포트에서 백업 파일로 받아 두세요.',
  reload: '새로고침',
}
