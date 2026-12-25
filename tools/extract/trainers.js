// 트레이너 추출 (DATA.md §2.9)
//
//   /poketool/trainer/trdata.narc   928 × 20B  분류·AI 플래그·가방·더블 여부
//   /poketool/trainer/trpoke.narc   928 × 가변  파티 1~6마리
//
// **포맷은 크기 합으로 확정했다.** trpoke 항목 크기는 trdata의 `type` 플래그와
// 파티 인원에서 정확히 계산되고, 928개 중 927개가 한 바이트도 안 틀린다(나머지
// 하나는 파티가 0인 0번 자리표시자다). 플래그 비트를 반대로 읽는 가설은 203건,
// 꼬리 2B가 없다는 가설은 531건에서 깨진다 — 그래서 이 배치가 유일하다.
'use strict'
const { openRom, openText, writeJson, LOCALES } = require('./rom')

const TRDATA_SIZE = 20
const COUNT = 928

/** trdata `type` 비트. 실측으로 정한 것이다 — 반대로 읽으면 크기가 안 맞는다 */
const HAS_MOVES = 1
const HAS_ITEM = 2

/**
 * 개체 하나의 바이트 수.
 *
 * 기본 6B(개체값·특성바이트·레벨·종족) + 도구 2B + 기술 8B + 꼬리 2B.
 * 꼬리는 볼 캡슐 씰이다 — 플래티넘에서 추가된 자리라 DP 문서를 그대로 쓰면 어긋난다
 */
function monSize(type) {
  return 6 + (type & HAS_MOVES ? 8 : 0) + (type & HAS_ITEM ? 2 : 0) + 2
}

/**
 * 종족 필드는 폼을 같이 담는다. **하위 10비트가 종족, 나머지가 폼이다.**
 *
 * 11비트로 끊는 가설도 종족값 자체는 맞게 나오지만, 그러면 트레이너 203이 데리고
 * 있는 도롱충이 두 마리가 "폼 0의 1436번"과 "폼 1의 412번"이 되어 서로 다른 종이
 * 된다. 10비트로 끊으면 같은 412번의 폼 1·2가 되고, 그게 원작이다
 */
const SPECIES_MASK = 0x3ff
const FORM_SHIFT = 10

function parseParty(buf, type, count) {
  const size = monSize(type)
  const party = []
  for (let i = 0; i < count; i++) {
    const o = i * size
    const raw = buf.readUInt16LE(o + 4)
    const mon = {
      /** 난이도 바이트 0~255. 실제 개체값은 `ivs × 31 / 255`다 */
      ivs: buf[o],
      level: buf.readUInt16LE(o + 2),
      species: raw & SPECIES_MASK,
      /** 지정된 기술. 비어 있으면 그 레벨의 레벨업 기술을 쓴다 */
      moves: [],
    }
    const form = raw >> FORM_SHIFT
    if (form) mon.form = form
    if (type & HAS_ITEM) {
      const item = buf.readUInt16LE(o + 6)
      if (item) mon.item = item
    }
    if (type & HAS_MOVES) {
      const base = o + 6 + (type & HAS_ITEM ? 2 : 0)
      mon.moves = [0, 1, 2, 3].map((j) => buf.readUInt16LE(base + j * 2)).filter((m) => m !== 0)
    }
    const seal = buf.readUInt16LE(o + size - 2)
    if (seal) mon.seal = seal
    // `ivScale`(u16)의 위 바이트다. 1878마리 중 전진의 에레키블만 0이 아니다 (2500 — `trainerParty`의 `ivScaleOf`)
    if (buf[o + 1]) mon.unknown1 = buf[o + 1]
    party.push(mon)
  }
  return party
}

// ── 상금 배수 ────────────────────────────────────────────────────────────────
// 분류마다 상금 배수가 하나씩 있고, 상금은 `마지막 포켓몬 레벨 × 4 × 배수`다.
// 이 표는 NARC이 아니라 **배틀 오버레이 안에** 통째로 박혀 있다.
//
// ⚠️ **자리가 지역판마다 다르다.** 한국판 오버레이 #16이 0x20 크고(0x35aa0 ·
// 미국판·일본판 0x35a80) 표도 그만큼 뒤에 있다. 그래서 자리를 여기 박지 않고
// **롬 자신의 게임 코드**로 supported.json에서 찾는다 — `--rom=`으로 아무 롬이나
// 줄 수 있으므로 "이 파이프라인은 미국판만 돈다"는 가정을 두면 안 된다.
// 브라우저 쪽(`src/import/platinum/trainers.ts`)과 검사 넷이 한 줄씩 같다.
const supported = require('../../src/import/platinum/supported.json')

/** 실측: 참 표의 제일 긴 0 이음이 6칸, 32바이트 밀린 창은 26칸이다 */
const MAX_ZERO_RUN = 12

function prizeSite(rom) {
  const code = rom.gameCode
  const release = supported.releases.find((r) => r.gameCode === code)
  if (!release) throw new Error(`상금 배수표: 모르는 지역판이다 (${code})`)
  return { overlay: supported.prizeOverlay, offset: Number(release.prizeOffset), count: supported.prizeCount }
}

function longestZeroRun(table) {
  let run = 0
  let max = 0
  for (const v of table) {
    run = v === 0 ? run + 1 : 0
    if (run > max) max = run
  }
  return max
}

function extractPrizeMul(rom) {
  const at = prizeSite(rom)
  const ov = rom.overlay(at.overlay)
  const table = ov.subarray(at.offset, at.offset + at.count)
  if (table.length !== at.count) {
    throw new Error(`상금 배수표가 오버레이 밖으로 나간다 (${table.length}B)`)
  }

  // 같은 바이트열이 오버레이 안에 몇 번 나오는가. 하나여야 이 자리가 유일하다
  let seek = -1
  let hits = 0
  while ((seek = ov.indexOf(table, seek + 1)) >= 0) hits++
  if (hits !== 1) throw new Error(`상금 배수표와 같은 바이트열이 ${hits}군데 있다 — 자리가 안 정해진다`)

  // 주인공 두 칸은 상금이 없다. 여기가 0이 아니면 표의 시작이 밀린 것이다
  if (table[0] !== 0 || table[1] !== 0) {
    throw new Error(`상금 배수표 앞 두 칸이 0이 아니다 (${table[0]}, ${table[1]}) — 오프셋이 밀렸다`)
  }
  // ⚠️ 앞의 두 검사는 한국판에서 **틀린 자리를 통과시켰다** — 밀린 창의 앞이 0
  // 패딩이고 안에 포인터 한 워드가 들어와 유일해졌다. 이 셋째 검사가 그것을 잡는다
  const zeros = longestZeroRun(table)
  if (zeros > MAX_ZERO_RUN) {
    throw new Error(`상금 배수표에 0이 ${zeros}칸 이어진다 (최대 ${MAX_ZERO_RUN}) — 자리가 밀렸다`)
  }
  return [...table]
}

/**
 * 트레이너 대사 색인 (`Trainer_LoadMessage`).
 *
 * `trtbl`의 멤버 0이 `{u16 트레이너, u16 종류}` 쌍 2497개고, `trtblofs`의 멤버 0이
 * 트레이너마다 그 표에서 시작하는 바이트 위치다. **쌍의 번호(offset/4)가 곧
 * 대사 뱅크의 항목 번호**다 — 그래서 표를 훑는 것만으로 글을 찾는다.
 *
 * 836명이 대사를 갖고 있고 쌍 2497개가 빠짐없이 그 안에 들어간다.
 */
function trainerMessages(rom) {
  const offsets = rom.narc('/poketool/trmsg/trtblofs.narc')[0]
  const table = rom.narc('/poketool/trmsg/trtbl.narc')[0]
  const out = []
  let used = 0
  for (let id = 0; id < COUNT; id++) {
    const messages = {}
    for (let at = offsets.readUInt16LE(id * 2); at + 4 <= table.length; at += 4) {
      if (table.readUInt16LE(at) !== id) break
      messages[table.readUInt16LE(at + 2)] = at / 4
      used++
    }
    out.push(messages)
  }
  if (used !== table.length / 4) {
    throw new Error(`대사 쌍 ${used} ≠ 표 ${table.length / 4} — 시작 위치 해석이 틀렸다`)
  }
  return out
}

function extractTrainers(rom, text) {
  const trdata = rom.narc('/poketool/trainer/trdata.narc')
  const trpoke = rom.narc('/poketool/trainer/trpoke.narc')
  const messages = trainerMessages(rom)
  if (trdata.length !== COUNT || trpoke.length !== COUNT) {
    throw new Error(`트레이너 개수 ${trdata.length}/${trpoke.length} ≠ ${COUNT}`)
  }

  const trainers = []
  const sizeMismatch = []
  for (let id = 0; id < COUNT; id++) {
    const d = trdata[id]
    if (d.length !== TRDATA_SIZE) throw new Error(`trdata #${id} 크기 ${d.length}`)
    const type = d[0]
    const count = d[3]

    // 크기 합 검증. 여기가 어긋나면 배치 가정이 깨진 것이므로 조용히 넘어가면 안 된다.
    // NARC는 4바이트 경계로 패딩하므로 올림해서 비교한다.
    // **파싱보다 먼저 한다** — 배치가 틀리면 파싱이 버퍼 밖을 읽고 터져서
    // "왜 틀렸는지"가 안 보이는 예외로 바뀐다
    const want = (monSize(type) * count + 3) & ~3
    if (want > trpoke[id].length) {
      throw new Error(`trpoke #${id} 배치 불일치: 예상 ${want} > 실제 ${trpoke[id].length} — ` +
        '개체 크기 계산이 틀렸다')
    }
    if (want !== trpoke[id].length) sizeMismatch.push(`#${id} 예상 ${want} 실제 ${trpoke[id].length}`)

    trainers.push({
      id,
      /** 트레이너 분류. 상금 배수와 화면 표시("체육관 관장")가 이걸로 정해진다 */
      class: d[1],
      // d[2]는 디컴프가 `sprite`라 부르는 칸인데 928명 전부 0이다. 플래티넘은
      // 그림을 분류에서 고르므로 안 쓴다 — 담아 봐야 파일만 커진다
      /** 4세대 AI 비트. 실제로 쓰이는 값은 아홉 가지뿐이다 */
      ai: d.readUInt32LE(0x0c),
      /** 트레이너가 배틀 중에 쓰는 가방 도구 4칸 */
      items: [0, 2, 4, 6].map((o) => d.readUInt16LE(4 + o)).filter((v) => v !== 0),
      double: d.readUInt32LE(0x10) !== 0,
      /** 대사 종류 → `TEXT_BANK_NPC_TRAINER_MESSAGES`의 항목 번호 */
      msg: messages[id],
      party: parseParty(trpoke[id], type, count),
    })
  }

  // 0번은 파티가 0인 자리표시자인데 NARC가 4바이트를 못 줄여서 8바이트가 잡힌다
  const real = sizeMismatch.filter((m) => !m.startsWith('#0 '))
  if (real.length) throw new Error(`trpoke 크기 불일치 ${real.length}건: ${real.slice(0, 5).join(' / ')}`)

  const names = {}
  const classes = {}
  for (const loc of LOCALES) {
    // 영어 트레이너 이름 뱅크는 미국 롬에서 비어 있다 (DATA.md §2.9). 빈 배열이
    // 아니라 빈 문자열로 채워 두면 화면이 "이름 없음"으로 조용히 넘어간다
    names[loc] = text.bank('npc_trainer_names', loc)
    classes[loc] = text.bank('trainer_class_names', loc)
  }
  return { trainers, names, classes, sizeMismatch, prizeMul: extractPrizeMul(rom) }
}

function main() {
  const romPath = process.argv.find((a) => a.startsWith('--rom='))?.slice(6)
  const rom = openRom(romPath)
  const text = openText()
  const { trainers, names, classes, sizeMismatch, prizeMul } = extractTrainers(rom, text)

  const out = writeJson('trainers.json', { count: trainers.length, trainers, prizeMul })
  console.log(`trainers: ${trainers.length}명 → ${out.rel} (${out.kb}KB)`)
  console.log(`  크기 합 검증: 불일치 ${sizeMismatch.length}건 ${sizeMismatch.join(' ')}`)

  for (const loc of LOCALES) {
    const n = writeJson(`names/trainers.${loc}.json`, names[loc])
    const c = writeJson(`names/trainerClasses.${loc}.json`, classes[loc])
    const filled = names[loc].filter((s) => s && s !== '{TRNAME-9bit}').length
    console.log(`  이름/${loc}: 트레이너 ${filled}/${names[loc].length} (${n.kb}KB) · ` +
      `분류 ${classes[loc].length} (${c.kb}KB)`)
  }

  const mons = trainers.flatMap((t) => t.party)
  console.log(`  개체 ${mons.length}마리 · 레벨 ${Math.min(...mons.map((m) => m.level))}~` +
    `${Math.max(...mons.map((m) => m.level))} · 폼 지정 ${mons.filter((m) => m.form).length}마리`)

  const ai = new Map()
  for (const t of trainers) ai.set(t.ai, (ai.get(t.ai) ?? 0) + 1)
  console.log(`  AI 플래그: ${[...ai].sort((a, b) => b[1] - a[1])
    .map(([v, c]) => `0x${v.toString(16)}×${c}`).join(' ')}`)
  console.log(`  더블 배틀 ${trainers.filter((t) => t.double).length}명 · ` +
    `지정 기술 ${trainers.filter((t) => t.party.some((m) => m.moves.length)).length}명`)

  // 원작 대조 — 강석(#250)은 자철석37/강철톤38/바리톱스41이다. 어긋나면 배치가 틀렸다
  const byron = trainers[250]
  console.log(`  검증 #250 ${names.ko[250]}(${classes.ko[byron.class]}): ` +
    byron.party.map((m) => `#${m.species} L${m.level}${m.item ? ` 도구${m.item}` : ''}`).join(' / ') +
    ` | AI 0x${byron.ai.toString(16)}`)

  // 상금 대조 — 원작에서 난천은 12400엔, 강석은 4920엔을 준다
  const money = (t) => (t.party.length ? t.party[t.party.length - 1].level * 4 * prizeMul[t.class] : 0)
  console.log(`  상금 배수 ${prizeMul.length}칸 · 검증 난천 ${money(trainers[267])}엔 · ` +
    `강석 ${money(byron)}엔`)
}

if (require.main === module) main()
module.exports = { extractTrainers, extractPrizeMul, monSize, parseParty, HAS_MOVES, HAS_ITEM }
