// 소리 뭉치를 첫 화면 밖에서 연다 (PLAN §10.4)
//
// ⚠️ **`music`을 정적으로 잡으면 첫 화면이 커진다.** `music`은 sseq·swar·렌더
// 워커까지 끌고 오고, 그 뭉치가 gzip 11.1kB다. 그런데 소리는 사용자가 화면을
// 한 번 건드리기 전에는 브라우저가 아예 안 내보낸다 — 첫 페인트에 있어야 할
// 이유가 없다.
//
// ⚠️ **그래도 늦으면 안 된다.** 커서를 처음 움직일 때 452KB를 기다리게 하지
// 않으려고 타이틀이 뜨자마자 `warmMenu()`로 미리 편다. 그때 이 뭉치도 같이
// 들어오므로, 실제로 소리를 낼 때는 이미 와 있다.
//
// ⚠️ **이 파일은 `music`을 정적 import 하지 않는다.** 하면 여기 있는 의미가
// 통째로 사라진다 — `app/initialChunk.test.ts`가 그것을 센다.

type Music = typeof import('./music')['music']
type Sfx = typeof import('./sfx')['SFX']

let chunk: Promise<{ music: Music, SFX: Sfx }> | null = null

/** 한 번만 연다. 두 번째부터는 같은 약속을 돌려준다 */
function open(): Promise<{ music: Music, SFX: Sfx }> {
  chunk ??= Promise.all([import('./music'), import('./sfx')])
    .then(([m, s]) => ({ music: m.music, SFX: s.SFX }))
  return chunk
}

/** 마지막으로 들어온 마스터 음량(0~1). 아직 아무도 안 걸었으면 null */
let pendingVolume: number | null = null
/** 음량을 받을 자리 — `music`이 읽힐 때 스스로 건다 (`onMasterVolume`) */
let volumeSink: ((v: number) => void) | null = null

/**
 * 마스터 음량(0~1)을 건다 — 설정의 「음량」 (`state/optionsStore`).
 *
 * ⚠️ **이것 때문에 뭉치를 열지 않는다.** 설정 스토어는 타이틀이 정적으로 닿고 켤 때
 * 이 함수를 부른다 — 여기서 열면 소리 뭉치가 첫 화면에 끌려 들어온다. 아직 안
 * 읽혔으면 적어만 두고, `music`이 읽히는 순간 그 값을 가져간다.
 *
 * ⚠️ **`open()`을 기다려 걸면 안 된다.** 필드(`MusicDirector`)는 `music`을 정적으로
 * 잡으므로 이 파일의 `open()`을 한 번도 안 거치고 소리가 날 수 있다 — 그러면 설정을
 * 바꿔도 소리 쪽에 닿지 않는다. 그래서 `music`이 받을 자리를 여기 건다
 */
export function setMasterVolume(v: number): void {
  pendingVolume = v
  volumeSink?.(v)
}

/**
 * `music`이 읽힐 때 부른다 — 지금 값을 곧바로 한 번 받고, 그 뒤로 바뀔 때마다 받는다.
 * `music.wake()`는 들고 있던 값으로 마스터를 세우므로 깨기 전에 온 값도 먹는다
 */
export function onMasterVolume(sink: (v: number) => void): void {
  volumeSink = sink
  if (pendingVolume !== null) sink(pendingVolume)
}

/** 메뉴 커서 소리. 아직 안 왔으면 이번 한 번은 조용히 지나간다 */
export function menuBeep(): void {
  void open().then((a) => a.music.playEffect(a.SFX.MENU)).catch(() => { /* 소리는 필수가 아니다 */ })
}

/**
 * 이름으로 효과음 하나를 낸다 (`SFX`의 키). 메뉴가 `menuBeep`과 다른 소리를 낼 때 쓴다 —
 * 시작 메뉴의 커서 이동(`SELECT78`)과 여는 소리(`WIN_OPEN`)
 */
export function playMenuSfx(name: keyof Sfx): void {
  void open().then((a) => a.music.playEffect(a.SFX[name])).catch(() => { /* 소리는 필수가 아니다 */ })
}

/** 메뉴 소리를 미리 편다. 깨어나기 전이면 줄을 서고 첫 입력 때 받는다 */
export function warmMenu(): void {
  void open().then((a) => a.music.prewarm([a.SFX.MENU])).catch(() => { /* 위와 같다 */ })
}

/** 곡 하나를 튼다. 아직 안 깨어났으면 `music`이 번호만 적어 두었다가 깨울 때 튼다 */
export function playSong(id: number): void {
  void open().then((a) => a.music.play(id)).catch(() => { /* 위와 같다 */ })
}
