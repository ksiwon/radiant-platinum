// 사용자가 고른 Platinum이 우리가 아는 판인가 (IMPORT.md §5)
//
// 검증 순서가 규칙이다. 싸고 확실한 것부터 본다 — 128MB 파일을 상대로 하는
// 일이라, 아닌 것을 늦게 알수록 사용자가 오래 기다린다:
//
//   ① 크기와 최소 헤더    파일을 한 조각도 안 읽고 걸러지는 것들
//   ② 헤더·FNT·FAT 범위   0x200바이트만 읽으면 안다
//   ③ 지역판 지문         헤더 필드 셋
//   ④ 필수 엔트리         FNT를 걸어야 하니 여기부터 몇 KB
//   ⑤ 표본 NARC 엔트리 수 컨테이너 머리만 읽는다 — 통째로 펴지 않는다
//   ⑥ 만들 수 있는 언어   판정 결과를 그대로 옮긴다
//
// ⚠️ **지문과 파일 목록은 서버로 안 보낸다** (COPYRIGHT.md §2). 판정은 전부
// 이 함수 안에서 끝나고, 화면에 남는 것도 "지원됨/안 됨"과 감지한 지역판뿐이다.
// 지원되지 않는다고 해서 "잘못된 소유권"이라고 말하지 않는다 — 우리가 아는
// 판이 아닐 뿐이다 (IMPORT.md §5 끝).
import { installKo } from '../../front/words/install'
import table from './supported.json'
import { narcCount, openNds, type ByteSource, type NdsFileSystem } from './nds'

export interface Release {
  gameCode: string
  locale: string
  label: string
  fileCount: number
  messageBanks: number
  /**
   * 헤더 0x80이 적는 **실제로 쓰인 크기**. 카트리지 이미지 크기가 아니다.
   *
   * ⚠️ **꼬리를 자른 덤프를 거절하지 않으려고 있는 값이다.** 세 롬 다 이 값이
   * FAT의 최대 끝과 **정확히 같고** 그 뒤로는 0x00/0xFF밖에 없다 —
   * 곧 잘린 덤프에도 우리가 읽는 바이트는 하나도 안 빠진다
   * (미국판 104,607,804 · 한국판 102,630,460 · 일본판 105,486,528).
   *
   * 동시에 **지문이기도 하다.** 자르든 안 자르든 헤더의 이 값은 안 변하므로
   * 파일 크기보다 판을 더 잘 가른다
   */
  usedBytes: number
  /**
   * 상금 배수표가 배틀 오버레이 안에 놓인 자리 (16진 문자열).
   *
   * ⚠️ **지역판마다 다르다.** 한국판 오버레이 #16이 0x20 크고 표도 그만큼
   * 뒤에 있다. 표의 알맹이 105바이트는 세 판이 **바이트로 같다** — 옮겨진
   * 것은 자리뿐이다 (`supported.json`의 `prizeNote`)
   */
  prizeOffset: string
  /**
   * 크레딧 배치표가 오버레이 #99 안에 놓인 자리 (16진 문자열).
   *
   * ⚠️ **지역판마다 줄 수 자체가 다르다** — 미국 237 · 한국 209 · 일본 184.
   * 상금표처럼 「같은 표가 옮겨 앉은 것」이 아니라 **다른 표**다: 일본판은
   * 현지화 인원이 통째로 없어 목록이 127번째 줄부터 갈리고, 한국판은 대사
   * 뱅크가 237칸인데 뒤 28칸이 비어 있다. 미국 표를 잘라 쓰면 두 판의 줄
   * y 좌표가 어긋난다 (PARITY.md §8.12)
   */
  creditsOffset: string
  /** 그 표의 줄 수. 읽은 것과 다르면 우리가 아는 판이 아니다 */
  creditsRows: number
  /**
   * ARM9 안의 상점 표 자리.
   *
   * **재고가 아니라 자리다.** 물건 목록은 사용자의 롬에서 읽는다 (`marts.ts`)
   */
  marts: { common: MartSite; specialty: MartSite }
}

/**
 * 표 하나의 자리. **두 값을 다 적는다** — 여기가 실제로 한 번 헷갈렸다.
 *
 * 처음 받은 여섯 값은 `.nds` 파일 절대 오프셋이었는데 "ARM9 상대"로 적혀 왔고,
 * 그대로 쓰면 0x4000만큼 어긋난 자리를 읽는다. 이름 하나로 갈리는 값이라
 * 둘 다 적고 **차이를 사용자 롬의 헤더와 맞춰 본다** (`martLocator`)
 */
interface MartSite {
  /** 롬 파일 처음부터 (16진 문자열) */
  romOffset: string
  /** ARM9 이미지 시작부터 (16진 문자열). 실제로 쓰는 값은 이쪽이다 */
  arm9RelativeOffset: string
}

export const SUPPORTED = table as unknown as {
  contractVersion: number
  title: string
  makerCode: string
  /** 자르지 않은 카트리지 이미지 크기. **요구값이 아니라 상한이다** */
  sizeBytes: number
  /** 상금 배수표가 든 배틀 오버레이 번호. 세 판이 같다 */
  prizeOverlay: number
  /** 상금 배수표의 칸 수 = 트레이너 분류 수. 세 판이 같다 */
  prizeCount: number
  /** 크레딧 배치표가 든 오버레이 번호. 세 판이 같다 */
  creditsOverlay: number
  requiredFiles: string[]
  sampleCounts: Record<string, number>
  martCounts: { common: number; specialty: number }
  releases: Release[]
}

/**
 * 파일을 한 조각도 안 읽고 걸러 낼 **최소 크기.**
 *
 * ⚠️ **`sizeBytes`로 거르면 안 된다.** NDS 덤프는 꼬리 패딩을 자르는 것이
 * 흔한데, 잘린 롬은 정확히 128MB가 아니라서 「크기가 다릅니다」로 튕겼다 —
 * 실제로는 우리가 읽는 바이트가 하나도 안 빠진 멀쩡한 덤프다. 제일 작은
 * 지역판(한국판)의 `usedBytes`보다 작으면 어느 판으로도 성립할 수 없다
 */
const MIN_BYTES = Math.min(...SUPPORTED.releases.map((r) => r.usedBytes))

/** 상금 배수표가 놓인 자리 한 벌 */
export interface PrizeSite {
  /** 배틀 오버레이 번호 */
  overlay: number
  /** 그 오버레이 안의 바이트 자리 */
  offset: number
  /** 칸 수 = 트레이너 분류 수 */
  count: number
}

/** 상금 배수표의 자리. 지역판마다 다르다 (`trainers.ts`가 읽는다) */
export function prizeLocator(release: Release): PrizeSite {
  return {
    overlay: SUPPORTED.prizeOverlay,
    offset: hexAt(release.prizeOffset, release.gameCode, 'prizeOffset'),
    count: SUPPORTED.prizeCount,
  }
}

/** 크레딧 배치표가 놓인 자리 한 벌 */
export interface CreditsSite {
  /** 오버레이 번호 */
  overlay: number
  /** 그 오버레이 안의 바이트 자리 */
  offset: number
  /** 줄 수. 지역판마다 다르다 */
  rows: number
}

/**
 * 크레딧 배치표의 자리 (`credits.ts`가 읽는다).
 *
 * ⚠️ **상금표와 달리 알맹이가 판마다 다르다.** 상금표는 105바이트가 세 판에
 * 바이트로 같고 옮겨진 것이 자리뿐이라 「자리만 고르면」 되는데, 이 표는
 * **줄 수부터 다르다**. 그래서 자리와 줄 수를 같이 든다
 */
export function creditsLocator(release: Release): CreditsSite {
  return {
    overlay: SUPPORTED.creditsOverlay,
    offset: hexAt(release.creditsOffset, release.gameCode, 'creditsOffset'),
    rows: release.creditsRows,
  }
}

/**
 * 표 자리를 수로 바꾸고 **사용자 롬의 헤더와 맞춰 본다.**
 *
 * `romOffset − arm9RelativeOffset`은 정의상 헤더 0x20의 `arm9RomOffset`이다.
 * 안 맞으면 우리 표가 틀렸거나(둘 중 하나만 고쳐 씀) 이 롬의 ARM9가 우리가
 * 아는 자리에 없는 것이다. 어느 쪽이든 그 자리를 읽으면 안 된다 — 던진다.
 *
 * `arm9RomOffset`을 안 주면 그 대조를 건너뛴다 (표 자체를 재는 시험용)
 */
export function martLocator(
  release: Release,
  arm9RomOffset?: number,
): { common: number; specialty: number } {
  const at = (site: MartSite, what: string): number => {
    const rom = hexAt(site.romOffset, release.gameCode, `${what}.romOffset`)
    const rel = hexAt(site.arm9RelativeOffset, release.gameCode, `${what}.arm9RelativeOffset`)
    if (rom <= rel) {
      throw new Error(`${release.gameCode} ${what}: romOffset이 arm9RelativeOffset보다 앞이다`)
    }
    if (arm9RomOffset !== undefined && rom - rel !== arm9RomOffset) {
      throw new Error(
        `${release.gameCode} ${what}: 표의 차 0x${(rom - rel).toString(16)}가 `
        + `이 롬의 arm9RomOffset 0x${arm9RomOffset.toString(16)}와 다르다`,
      )
    }
    return rel
  }
  return { common: at(release.marts.common, 'common'), specialty: at(release.marts.specialty, 'specialty') }
}

/** 16진 문자열 하나. 못 읽으면 던진다 — 조용히 0이 되면 엉뚱한 자리를 읽는다 */
function hexAt(s: string, gameCode: string, what: string): number {
  const n = Number(s)
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${gameCode} ${what} 자리가 이상하다: ${s}`)
  return n
}

type ValidationStep =
  | 'size' | 'truncated' | 'header' | 'release' | 'files' | 'samples'

export type Validation =
  | {
      ok: true
      release: Release
      /** 이 롬으로 만들 수 있는 언어. **하나뿐이다** (IMPORT.md §5) */
      locales: string[]
      fs: NdsFileSystem
      /** 화면에 보여 줄 실측 — 파일 수, 오버레이 수, 표본 엔트리 수 */
      measured: { files: number; overlays: number; samples: Record<string, number> }
    }
  | { ok: false; step: ValidationStep; fault: RomFault; why: string; detail?: string }

/**
 * 못 받는 까닭. **문장이 아니라 잰 값이다** — 검사는 Worker에서 돌아 화면의 언어를 모른다.
 * `why`·`detail`은 같은 값으로 만든 한국어 글이다 (시험과 기록이 읽는다)
 */
type RomFault =
  | { kind: 'tooSmall' | 'tooBig'; size: string; limit: string }
  | { kind: 'badTable' | 'noOverlays' }
  | { kind: 'truncated'; size: string; used: string }
  | { kind: 'otherGame'; title: string }
  | { kind: 'otherRegion'; code: string }
  | { kind: 'otherSize'; locale: string; size: string; need: string }
  | { kind: 'otherCount'; found: number; need: number }
  | { kind: 'missing'; paths: readonly string[] }
  | { kind: 'sampleUnreadable'; path: string }
  | { kind: 'sampleCount'; path: string; got: number; need: number }
  | { kind: 'banks'; got: string; locale: string; need: number }

type RomWords = typeof installKo.rom

/** 판의 이름. 롬 표의 이름(`release.label`)과 같은 글이다 */
function releaseName(locale: string, t: RomWords): string {
  return (t.release as Readonly<Record<string, string>>)[locale] ?? locale
}

/** 까닭 하나를 화면 문장과 접힌 「자세히」로 */
export function romFaultSaid(fault: RomFault, t: RomWords = installKo.rom): { why: string; detail?: string } {
  switch (fault.kind) {
    case 'tooSmall': return { why: t.tooSmall(fault.size, fault.limit) }
    case 'tooBig': return { why: t.tooBig(fault.size, fault.limit) }
    case 'badTable': return { why: t.badTable }
    case 'noOverlays': return { why: t.noOverlays }
    case 'truncated': return { why: t.truncated(fault.size, fault.used) }
    case 'otherGame': return { why: t.otherGame, detail: t.otherGameDetail(fault.title) }
    case 'otherRegion': return { why: t.otherRegion(fault.code) }
    case 'otherSize':
      return { why: t.otherSize(releaseName(fault.locale, t), fault.size, fault.need), detail: t.revision }
    case 'otherCount': return { why: t.otherCount(fault.found, fault.need), detail: t.revision }
    case 'missing': return { why: t.missing(fault.paths.length), detail: fault.paths.slice(0, 5).join(' · ') }
    // 화면에는 한 문장만 간다. 경로와 숫자는 접힌 「자세히」로 (`detail`)
    case 'sampleUnreadable': return { why: t.sampleUnreadable, detail: fault.path }
    case 'sampleCount': return { why: t.sampleCount, detail: t.sampleDetail(fault.path, fault.got, fault.need) }
    case 'banks':
      return { why: t.banks, detail: t.banksDetail(fault.got, releaseName(fault.locale, t), fault.need) }
  }
}

const failed = (step: ValidationStep, fault: RomFault): Validation =>
  ({ ok: false, step, fault, ...romFaultSaid(fault) })

/** 사람이 읽을 안내. 다음에 무엇을 하라는 것까지 적는다 */
export function explain(
  v: { ok: true; release: Release } | Extract<Validation, { ok: false }>, t: RomWords = installKo.rom,
): string {
  if (v.ok) return t.supported(releaseName(v.release.locale, t))
  // ⚠️ **잘린 파일에 "다른 파일을 고르라"고 하면 안 된다.** 파일은 맞는데 뒤가 잘려 있는 것이므로, 사용자가 할 일은 파일을
  // 바꾸는 것이 아니라 **덤프를 다시 뜨는 것**이다.
  // ⚠️ **계약 판 번호를 안 적는다.** 「지원 계약 3판과 다릅니다」는 우리 쪽 장부의 말이라 사람에게는 아무 뜻이 없다.
  // 숫자와 경로는 `detail`(접힌 「자세히」)에 있다
  return `${romFaultSaid(v.fault, t).why} ${t.next[v.step]}`
}

/**
 * 파일 하나를 검증한다.
 *
 * `onStep`은 진행 표시용이다. 128MB를 상대로 하는 일이라 "지금 무엇을 보고
 * 있는지"가 안 보이면 멈춘 것처럼 느껴진다
 */
export async function validatePlatinum(
  src: ByteSource,
  onStep?: (step: ValidationStep) => void,
): Promise<Validation> {
  onStep?.('size')
  // ① 크기. **범위로 본다** — 위는 자르지 않은 카트리지 이미지, 아래는 제일
  // 작은 지역판이 실제로 쓰는 크기다. 꼬리를 자른 덤프가 이 사이에 들어온다.
  // 진짜 판정은 헤더 0x80과 맞대는 ②·③이 한다
  if (src.size < MIN_BYTES) {
    return failed('size', { kind: 'tooSmall', size: mb(src.size), limit: mb(MIN_BYTES) })
  }
  if (src.size > SUPPORTED.sizeBytes) {
    return failed('size', { kind: 'tooBig', size: mb(src.size), limit: mb(SUPPORTED.sizeBytes) })
  }

  onStep?.('header')
  const fs = await openNds(src)
  // ② 헤더·FNT·FAT가 파일 안에 있는가
  if (!fs) return failed('header', { kind: 'badTable' })
  // 헤더가 스스로 적은 "쓰인 크기"보다 파일이 짧으면 **정말로 잘린 것**이다.
  // 꼬리 패딩을 자른 덤프는 여기를 지나고, 중간에 끊긴 덤프는 여기서 선다
  if (src.size < fs.header.usedRomSize) {
    return failed('truncated', { kind: 'truncated', size: mb(src.size), used: mb(fs.header.usedRomSize) })
  }
  if (fs.header.title !== SUPPORTED.title || fs.header.makerCode !== SUPPORTED.makerCode) {
    return failed('header', { kind: 'otherGame', title: fs.header.title })
  }
  if (fs.overlays === 0) {
    return failed('header', { kind: 'noOverlays' })
  }

  onStep?.('release')
  // ③ 지역판 지문
  const release = SUPPORTED.releases.find((r) => r.gameCode === fs.header.gameCode)
  if (!release) {
    return failed('release', { kind: 'otherRegion', code: fs.header.gameCode })
  }
  // ⚠️ **파일 크기가 아니라 헤더가 적은 크기로 판을 가른다.** 자른 덤프도
  // 안 자른 덤프도 이 값은 같으므로, 예전의 "정확히 128MB" 검사가 하던 일을
  // 여기가 **더 좁게** 이어받는다 — 128MB짜리는 온 세상 DS 롬이 다 그렇지만
  // 이 값은 이 판 하나를 가리킨다
  if (fs.header.usedRomSize !== release.usedBytes) {
    return failed('release', {
      kind: 'otherSize', locale: release.locale, size: mb(fs.header.usedRomSize), need: mb(release.usedBytes),
    })
  }
  if (fs.files.size !== release.fileCount) {
    return failed('release', { kind: 'otherCount', found: fs.files.size, need: release.fileCount })
  }

  onStep?.('files')
  // ④ 필수 엔트리
  const missing = SUPPORTED.requiredFiles.filter((p) => !fs.files.has(p))
  if (missing.length > 0) {
    return failed('files', { kind: 'missing', paths: missing })
  }

  onStep?.('samples')
  // ⑤ 표본 NARC. **통째로 안 편다** — 머리의 카운트만 본다
  const samples: Record<string, number> = {}
  for (const [path, want] of Object.entries(SUPPORTED.sampleCounts)) {
    const bytes = await fs.read(path)
    const got = bytes ? narcCount(bytes) : null
    if (got === null) {
      return failed('samples', { kind: 'sampleUnreadable', path })
    }
    samples[path] = got
    if (got !== want) return failed('samples', { kind: 'sampleCount', path, got, need: want })
  }
  // 지역판마다 다른 것 하나 — 대사 뱅크 수 (DATA.md §4.2.1)
  const msg = await fs.read('/msgdata/pl_msg.narc')
  const banks = msg ? narcCount(msg) : null
  if (banks !== release.messageBanks) {
    return failed('samples', { kind: 'banks', got: String(banks), locale: release.locale, need: release.messageBanks })
  }
  samples['/msgdata/pl_msg.narc'] = banks

  return {
    ok: true,
    release,
    // ⑥ **이 롬으로 만들 수 있는 언어는 하나다.** 개발 모드에 세 벌이 있다는
    // 이유로 공개판이 세 언어를 기본 제공해서는 안 된다 (IMPORT.md §5)
    locales: [release.locale],
    fs,
    measured: { files: fs.files.size, overlays: fs.overlays, samples },
  }
}

const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(0)}MB`
