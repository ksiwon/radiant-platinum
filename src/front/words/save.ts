// 저장을 못 읽거나 못 쓴 까닭 — 타이틀의 불러오기 · 되찾기와 리포트 화면이 적는다
export const saveKo = {
  tooBig: (size: string, limit: string) => `파일이 너무 큽니다 (${size} · 상한 ${limit})`,
  truncated: '파일이 손상됐습니다 (끝이 잘렸거나 깨졌습니다). 원본을 그대로 보관해 주세요',
  notOurs: '이 게임의 리포트 파일이 아닙니다',
  newerFile: '더 새로운 버전에서 만든 파일입니다. 그 버전에서 열어 주세요',
  unknownFormat: (found: string) => `모르는 형식입니다 (${found})`,
  damaged: '파일이 손상됐습니다. 원본을 그대로 보관해 주세요',
  unreadable: '내용을 읽을 수 없습니다. 원본을 그대로 보관해 주세요',
  newerReport: '더 새로운 버전에서 만든 리포트입니다. 그 버전에서 열어 주세요',
  olderReport: (version: string) => `너무 옛 리포트라 옮길 수 없습니다 (버전 ${version}). 원본 파일은 그대로 보관해 주세요`,
  mismatch: (why: string) => `내용이 어긋납니다 — ${why}`,
  newerBackup: (version: string) => `더 새로운 버전(${version})에서 남긴 백업입니다. 그 버전에서 열어 주세요`,
  olderBackup: (version: string) => `너무 옛 백업이라 지금 버전으로 옮길 수 없습니다 (버전 ${version})`,
  backupMismatch: (why: string) => `백업의 내용이 어긋납니다 — ${why}`,
  /** 지금 읽기 전용인 탭 (`state/writerLock`) */
  otherTab: '다른 탭에서 이미 게임이 열려 있어 이 탭에서는 저장하지 않습니다',
  staleTab: '다른 탭에서 저장한 더 최근 진행이 있어 이 탭(옛 판)에서는 저장하지 않습니다 — 새로고침해 주세요',
  /** 검증하는 쓰기가 멈춘 자리 (`state/report`) */
  badReport: (why: string) => `쓰려는 리포트가 스키마를 어긴다 — ${why}`,
  tempFailed: (why: string) => `임시 슬롯에 못 썼다 — ${why}`,
  rereadBad: (why: string) => `다시 읽은 리포트가 스키마를 어긴다 — ${why}`,
  rereadDiffers: (want: string, found: string) => `다시 읽은 리포트가 다르다 (${want} ≠ ${found})`,
  slotFailed: (why: string) => `현재 슬롯을 못 바꿨다 — ${why}`,
}
