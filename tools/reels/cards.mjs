// 트레일러의 글 카드 — `docs/orders/REELS_20261003.md`의 A · F 큐
//
// 카드마다 HTML 한 장을 띄우고 `draw(t)`(t는 카드 안의 초)를 프레임마다 불러 찍는다. 프레임이 서로 기대지 않게 모든 움직임을
// **시각의 함수**로 쓴다 — 터널의 빛줄기도 매 프레임 「지금까지 얼마나 나아갔나」를 처음부터 적분해 그린다.
import { readFileSync } from 'node:fs'
import { extname, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../..')
/** 그림은 data URI로 넣는다 — `setContent`의 빈 문서(about:blank)에서는 file:// 그림이 막힌다 */
const url = (p) => `data:image/${extname(p).slice(1)};base64,${readFileSync(resolve(ROOT, p)).toString('base64')}`

/** 연표 (일본 첫 발매 해) — 문서 「연표」 */
export const LINEUP = [
  ['적·녹', 1996], ['청', 1996], ['피카츄', 1998], ['금·은', 1999], ['크리스탈', 2000], ['루비·사파이어', 2002],
  ['파이어레드·리프그린', 2004], ['에메랄드', 2004], ['다이아몬드·펄', 2006], ['플래티넘', 2008], ['하트골드·소울실버', 2009],
  ['블랙·화이트', 2010], ['블랙2·화이트2', 2012], ['X·Y', 2013], ['오메가루비·알파사파이어', 2014], ['썬·문', 2016],
  ['울트라썬·울트라문', 2017], ['레츠고! 피카츄·레츠고! 이브이', 2018], ['소드·실드', 2019],
  ['브릴리언트 다이아몬드·샤이닝 펄', 2021], ['LEGENDS 아르세우스', 2022], ['스칼렛·바이올렛', 2022], ['LEGENDS Z-A', 2025],
]
export const PLATINUM = LINEUP.findIndex(([n]) => n === '플래티넘')

/** 카드 길이(초) */
export const CARD_SECONDS = {
  disclaimer: 3.0,
  tunnel: 13.8, // A2 11초 + A3 감기 2초 + A4 섬광 0.8초
  tagline3: 3.109, // 문구 세 줄을 한 화면에 — 곡 한 마디(박마다 한 줄)
  rewind: 3.107, // 오프닝 곡 한 마디(B_OTH001 80.27BPM · 4/4). Z-A 한 박(0.777) + 감기 1.9 + 섬광 0.43
  announce: 4.661, // 윈드·웨이브(2027 공식 발표) 세 박(2.331) + 감기 1.9 + 섬광 0.43 — 곡 한 마디 반
  sink: 0.7,
  tagline: 6.5,
  white: 0.3,
  wordmark: 6.0, // 로고 1.6초 → 팬 프로젝트 안내
  promo: 5.0,
}

/**
 * 카드 페이지 — `window.draw(t)`를 내놓는다. `short`면 연표를 더 빨리 돈다(쇼츠)
 */
export function cardPage(kind, W, H, opts = {}) {
  // ⚠️ 카드마다 스크립트를 함수로 감싼다 — `setContent`는 같은 창을 다시 쓰므로, 맨 위의 `const W`가 둘째 카드에서
  // 「이미 선언됐다」로 터지고 앞 카드의 `draw`가 그대로 남는다(연표가 통째로 까맣게 나왔다)
  return page(kind, W, H, opts).replace(/<script>/g, '<script>(()=>{').replace(/<\/script>/g, '})()</script>')
}

function page(kind, W, H, { short = false } = {}) {
  const portrait = H > W
  const u = Math.min(W, H) / 1080 // 글자 크기 단위 — 짧은 변 기준
  const head = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<style>
html,body{margin:0;width:${W}px;height:${H}px;background:#000;overflow:hidden}
body{font-family:Pretendard,'Malgun Gothic',sans-serif;color:#fff}
canvas{position:absolute;inset:0}
.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.silver{background:linear-gradient(180deg,#ffffff 0%,#dfe8f5 38%,#9fb0c8 52%,#eef3fb 70%,#c2cfe0 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
</style><body>`
  const common = `const W=${W},H=${H},U=${u},PORTRAIT=${portrait};
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const ease=(x)=>{x=clamp(x);return x*x*(3-2*x)};
const easeOut=(x)=>1-Math.pow(1-clamp(x),3);`

  // 쇼츠는 고지를 터널 위 `caption`으로 얹으니 이 카드에서는 빛점만 쓴다
  if (kind === 'disclaimer') {
    return `${head}<div class="c"><div id="m" style="font-size:${30 * u}px;font-weight:500;color:#8d929c;letter-spacing:${1 * u}px">본 게임은 팬 게임이며, 수익을 창출하지 않습니다.</div></div>
<canvas id="cv" width="${W}" height="${H}"></canvas><script>${common}
const m=document.getElementById('m'),g=document.getElementById('cv').getContext('2d');
window.draw=(t)=>{m.style.opacity=(${short ? 0 : 1}*ease(t/0.5)*(1-ease((t-2.5)/0.5))).toFixed(3);
g.clearRect(0,0,W,H);const k=ease((t-2.6)/0.4);if(k>0){const r=(6+40*k)*U;const gr=g.createRadialGradient(W/2,H/2,0,W/2,H/2,r);
gr.addColorStop(0,'rgba(220,235,255,'+k+')');gr.addColorStop(1,'rgba(120,170,255,0)');g.fillStyle=gr;g.fillRect(0,0,W,H)}}</script>`
  }

  if (kind === 'tunnel' || kind === 'rewind' || kind === 'announce') {
    // `announce`는 연표의 맨 끝에 공식 발표된 신작(포켓몬스터 윈드·웨이브 · 2027 · 2026-02-27 포켓몬 프레젠트)을 한 칸 더 얹고 거기서 시작한다
    const ww = kind === 'announce'
    const LU = ww ? [...LINEUP, ['포켓몬스터\n윈드・웨이브', '2027 · 공식 발표']] : LINEUP
    // 칸 길이 — 앞 넷 0.8 · 가운데 0.45 · 뒤 여섯 0.3 · 플래티넘 0.9, 합을 A2 길이로 맞춘다
    const raw = LU.map((_, i) => (i === PLATINUM ? 0.9 : i < 4 ? 0.8 : i >= LU.length - 6 ? 0.3 : 0.45))
    // 쇼츠는 끝 섬광을 0.3초로 줄인다 — 0.8초면 흰 화면이 1초 넘게 섰다
    // `rewind`는 앞으로 도는 연표를 통째로 덜어 낸다 — 가장 새 작품(Z-A)이 한 박 서고, 곧장 플래티넘으로 감긴다.
    // 곡 한 마디(3.109초)를 박 단위로 쓴다: 1박 Z-A · 2~3박 감기 · 4박 플래티넘이 빛을 먹고 섬광 → 큰 박
    const rw = kind !== 'tunnel'
    const A2 = ww ? 2.331 : rw ? 0.777 : short ? 6.843 : 11.0
    const sum = raw.reduce((a, b) => a + b, 0)
    let slots = rw ? raw.map((_, i) => (i === raw.length - 1 ? A2 : 0)) : raw.map((d) => (d * A2) / sum)
    // 본편은 플래티넘이 오프닝 곡의 피리(B_OTH001 5.857초 · 영상 8.67초)와 같이 뜬다 — 터널은 영상 3.0초에 서므로 칸 머리를
    // 터널 5.64초에 두고, 앞 칸들은 늘이고 뒤 칸들은 줄여 A2를 지킨다
    // 쇼츠는 곡이 터널 머리에서 피리로 열린다 — 플래티넘은 피리 다음 마디의 첫 박(9.066초 · 터널 3.209초)에 둔다
    const P_AT = short ? 3.209 : 5.64
    if (!rw && P_AT !== null) {
      const before = slots.slice(0, PLATINUM).reduce((a, b) => a + b, 0)
      const after = A2 - before
      slots = slots.map((d, i) => (i < PLATINUM ? (d * P_AT) / before : (d * (A2 - P_AT)) / after))
    }
    return `${head}<canvas id="cv" width="${W}" height="${H}"></canvas>
<div class="c" id="box"><div id="tt" class="silver" style="font-weight:800;white-space:nowrap"></div>
<div id="yy" class="silver" style="font-weight:600;margin-top:${18 * u}px;letter-spacing:${8 * u}px"></div></div>
<div id="wash" style="position:absolute;inset:0;background:#fff;opacity:0"></div>
<script>${common}
const L=${JSON.stringify(LU)},P=${PLATINUM},WW=${String(ww)},SL=${JSON.stringify(slots)},A2=${A2},REW=${rw ? 1.9 : short ? 1.0 : 2.0},FL=${rw ? 0.43 : short ? 0.3 : 0.8};
const starts=[];{let a=0;for(const d of SL){starts.push(a);a+=d}}
const g=document.getElementById('cv').getContext('2d'),tt=document.getElementById('tt'),yy=document.getElementById('yy'),box=document.getElementById('box'),wash=document.getElementById('wash');
// 빛줄기 — 각도 · 깊이를 씨앗으로 정해 두고, 나아간 거리 s만큼 깊이를 줄인다
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const N=520,ST=[];for(let i=0;i<N;i++)ST.push({a:rnd()*Math.PI*2,z:rnd(),w:0.4+rnd()*1.6,h:0.55+rnd()*0.45,c:rnd()});
const speed=(t)=>t<A2?0.55+0.6*(t/A2):t<A2+REW?-2.6*Math.sin(Math.PI*(t-A2)/REW)-0.1:0.4+5*((t-A2-REW)/FL);
const travel=(t)=>{let s=0;const dt=1/240;for(let x=0;x<t;x+=dt)s+=speed(x)*dt;return s};
const R=Math.hypot(W,H)/2;
function streaks(t,glow){const s=travel(t),v=speed(t);g.fillStyle='#000';g.fillRect(0,0,W,H);
const bg=g.createRadialGradient(W/2,H/2,0,W/2,H/2,R);bg.addColorStop(0,'rgba(40,90,190,'+(0.35+0.4*glow)+')');bg.addColorStop(0.35,'rgba(10,30,80,0.5)');bg.addColorStop(1,'#000');
g.fillStyle=bg;g.fillRect(0,0,W,H);g.globalCompositeOperation='lighter';
for(const p of ST){let z=((p.z-s*0.35)%1+1)%1;z=0.02+z*0.98;const len=clamp(Math.abs(v)*0.05,0.008,0.25);
const r0=R*0.06/z,r1=R*0.06/Math.min(1,z+len);if(r1>R*1.3)continue;const al=clamp((1-z)*1.4)*p.h;
const hue=p.c<0.8?'150,195,255':'235,245,255';g.strokeStyle='rgba('+hue+','+al.toFixed(3)+')';g.lineWidth=p.w*U*(1.2-z);
g.beginPath();g.moveTo(W/2+Math.cos(p.a)*r1,H/2+Math.sin(p.a)*r1);g.lineTo(W/2+Math.cos(p.a)*r0,H/2+Math.sin(p.a)*r0);g.stroke()}
g.globalCompositeOperation='source-over'}
function show(i,k,dir,extra){// k: 칸 안의 진행 0~1, dir: 1 앞으로 · -1 감기
const [n,y]=L[i];const fs=(PORTRAIT?124:136)*U;
tt.innerHTML=String(n).split('\\n').join('<br>');tt.style.lineHeight='1.18';yy.textContent=String(y);tt.style.fontSize=fs+'px';
// 긴 제목은 화면 폭에 맞춰 줄인다 — 글자 수로 단계를 나누면 세로 화면에서 「브릴리언트 다이아몬드·샤이닝 펄」이 손톱만 해졌다
const ww=tt.scrollWidth,room=W*(PORTRAIT?0.9:0.8);if(ww>room)tt.style.fontSize=(fs*room/ww)+'px';yy.style.fontSize=(PORTRAIT?44:52)*U+'px';
let sc,al;if(dir>0&&WW){// 발표 칸 — 첫 프레임부터 제목이 보이고(0.3) 곧장 또렷해진 뒤 천천히 다가온다. 검은 터널만 먼저 서면 첫 순간이 비어 보인다
const a=easeOut(k/0.1);sc=0.78+0.22*a+0.1*k;al=0.3+0.7*a}else if(dir>0){const a=easeOut(k/0.35),b=ease((k-0.8)/0.2);sc=0.25+0.75*a+2.2*b;al=a*(1-b)}else{sc=1.6-0.6*easeOut(k);al=1-Math.abs(k-0.5)*1.6}
sc*=1+(extra||0)*0.06;box.style.transform='scale('+sc.toFixed(4)+')';box.style.opacity=clamp(al).toFixed(3);
const gl=(i===P?1:0.35)+(extra||0)*2;box.style.filter='drop-shadow(0 0 '+(10*gl*U)+'px rgba(140,190,255,0.9)) drop-shadow(0 0 '+(36*gl*U)+'px rgba(90,140,255,'+(0.4+0.3*(extra||0))+'))'}
window.draw=(t)=>{wash.style.opacity=0;
if(t<A2){streaks(t,0);let i=starts.findIndex((a,j)=>t>=a&&t<a+SL[j]);if(i<0)i=L.length-1;
// 플래티넘은 처음 지날 때도 한 박자 머문다 — 칸 안에서 사라지는 끝을 늦춘다
let k=(t-starts[i])/SL[i];if(i===L.length-1)k=Math.min(k,WW?1:0.6);show(i,k,1,i===P?0.3:0);return}
if(t<A2+REW){streaks(t,0.2);const x=(t-A2)/REW;const span=L.length-1-P;const f=(L.length-1)-span*easeOut(x*1.08);
const i=Math.max(P,Math.round(f));
// 플래티넘에 닿으면 그 자리에 선 채로 빛만 차오른다 — 칸 안 진행으로 밝기를 매기니 닿고 · 어두워지고 · 다시 밝아져 두 번 번쩍였다
if(i===P){show(P,0.5,-1,ease((x-0.6)/0.4)*0.5);return}show(i,(f-Math.floor(f)),-1,0);return}
const x=(t-A2-REW)/FL;streaks(t,0.6+x);show(P,0.5,-1,0.5+x*6);wash.style.opacity=ease(x*1.15).toFixed(3)}</script>`
  }

  if (kind === 'sink') {
    return `${head}<div id="w" style="position:absolute;inset:0;background:#fff"></div><script>${common}
const w=document.getElementById('w');window.draw=(t)=>{w.style.opacity=(1-ease(t/0.7)).toFixed(3)}</script>`
  }

  if (kind === 'white') return `${head}<div style="position:absolute;inset:0;background:#fff"></div><script>window.draw=()=>{}</script>`

  if (kind === 'tagline3') {
    // 세 줄을 **한 화면에 쌓는다** — 「그때 그 찬란함을」(1박) · 「실제 크기로, 빛나의 눈에서」(2박) · 「다시 한번」(3박)이 박마다 떠오르고
    // 앞 줄은 지우지 않고 남긴다. 4박에 빛줄기가 터지며 흰 화면으로 — 큰 박에 방 컷이 선다. 곡 한 마디 = 3.109초(80.27BPM · 4/4)
    const BEAT = 0.777
    // 세 줄은 **같은 크기 · 가운데 정렬**이고(사용자 · 2026-10-26), 박마다 화면 한가운데에서 작은 점으로 터져 제 자리까지 화악 퍼진다 —
    // 퍼지는 동안 가운데에서 빛 고리가 번진다. 크기는 가장 긴 줄(「실제 크기로, 빛나의 눈에서」)이 폭에 들어가는 만큼으로 셋을 같이 줄인다
    const lines = ['그때 그 찬란함을', '실제 크기로, 빛나의 눈에서', '다시 한 번']
    return `${head}<canvas id="cv" width="${W}" height="${H}"></canvas>
<div class="c" id="st" style="gap:${58 * u}px">${lines.map((l, i) => `<div id="l${String(i)}" style="opacity:0;white-space:nowrap;text-align:center;font-size:${84 * u}px;font-weight:700;letter-spacing:${3 * u}px;color:#e4f0ff;text-shadow:0 0 ${18 * u}px rgba(150,200,255,0.9),0 0 ${60 * u}px rgba(90,150,255,0.6)">${l}</div>`).join('')}</div>
<div id="wash" style="position:absolute;inset:0;background:#fff;opacity:0"></div>
<script>${common}
const BEAT=${String(BEAT)},g=document.getElementById('cv').getContext('2d'),wash=document.getElementById('wash'),st=document.getElementById('st');
const ls=[0,1,2].map((i)=>document.getElementById('l'+i));
const burst=(x)=>1-Math.pow(1-clamp(x),4);
let ready=false,oy=[0,0,0];
// 글꼴이 선 뒤 첫 프레임에서 한 번 — 셋을 같은 크기로 맞추고, 화면 가운데에서 각 줄까지의 거리를 잰다
function fit(){let k=1;for(const e of ls)k=Math.min(k,W*0.9/e.scrollWidth);
for(const e of ls)e.style.fontSize=(parseFloat(e.style.fontSize)*k)+'px';
oy=ls.map((e)=>{const r=e.getBoundingClientRect();return r.top+r.height/2-H/2});ready=true}
window.draw=(t)=>{if(!ready)fit();const z=ease((t-3*BEAT)/BEAT),D=BEAT*4;
for(let i=0;i<3;i++){const x=(t-i*BEAT)/0.55,a=burst(x);
ls[i].style.opacity=clamp(x*3.5).toFixed(3);ls[i].style.filter='blur('+((1-a)*16*U).toFixed(2)+'px)';
ls[i].style.transform='translateY('+(-oy[i]*(1-a)).toFixed(2)+'px) scale('+(0.12+0.88*a).toFixed(4)+')'}
g.clearRect(0,0,W,H);g.globalCompositeOperation='lighter';
for(let i=0;i<3;i++){const x=(t-i*BEAT)/0.55;if(x>0&&x<1){const r=Math.hypot(W,H)*0.5*burst(x),al=(1-x)*(1-x);
let gr=g.createRadialGradient(W/2,H/2,r*0.6,W/2,H/2,r);gr.addColorStop(0,'rgba(150,200,255,0)');gr.addColorStop(0.88,'rgba(190,225,255,'+(0.55*al).toFixed(3)+')');gr.addColorStop(1,'rgba(120,170,255,0)');g.fillStyle=gr;g.fillRect(0,0,W,H);
gr=g.createRadialGradient(W/2,H/2,0,W/2,H/2,260*U);gr.addColorStop(0,'rgba(235,245,255,'+(0.9*al).toFixed(3)+')');gr.addColorStop(1,'rgba(150,200,255,0)');g.fillStyle=gr;g.fillRect(0,0,W,H)}}
if(z>0){for(let i=0;i<40;i++){const an=i/40*Math.PI*2+0.3,r=Math.hypot(W,H)*z;
const gr=g.createLinearGradient(W/2,H/2,W/2+Math.cos(an)*r,H/2+Math.sin(an)*r);gr.addColorStop(0,'rgba(200,225,255,'+(0.5*z)+')');gr.addColorStop(1,'rgba(120,170,255,0)');
g.strokeStyle=gr;g.lineWidth=(2+(i%3)*2)*U;g.beginPath();g.moveTo(W/2,H/2);g.lineTo(W/2+Math.cos(an)*r,H/2+Math.sin(an)*r);g.stroke()}}
g.globalCompositeOperation='source-over';
wash.style.opacity=Math.max(1-ease(t/0.45),ease((t-(D-0.4))/0.4)).toFixed(3);st.style.transform='scale('+(1+0.02*t/D+0.1*z*z).toFixed(4)+')'}</script>`
  }

  if (kind === 'tagline') {
    // 세 박자 — 「그때 그 찬란함을」 → 「실제 크기로, 빛나의 눈에서」 → 「다시 한번」 (사용자 · 2026-10-04).
    // 줄마다 흐릿하게 떠올라 또렷해지며 느리게 다가오고, 다음 줄이 오면 앞 줄은 빛으로 흩어진다. 마지막 줄만 빛줄기를 내며 확대된다
    const D = portrait ? 4.8 : 6.5
    const lines = ['그때 그 찬란함을', portrait ? '실제 크기로,<br>빛나의 눈에서' : '실제 크기로, 빛나의 눈에서', '다시 한번']
    const cuts = [0, 0.29, 0.66, 1].map((f) => f * D)
    const size = (portrait ? 96 : 84) * u
    return `${head}<canvas id="cv" width="${W}" height="${H}"></canvas>
${lines.map((l, i) => `<div class="c" id="b${String(i)}" style="opacity:0"><div id="t${String(i)}" style="font-size:${size}px;font-weight:700;line-height:1.35;letter-spacing:${4 * u}px;color:#d6e8ff">${l}</div></div>`).join('')}
<div id="wash" style="position:absolute;inset:0;background:#fff;opacity:0"></div>
<script>${common}
const D=${String(D)},C=${JSON.stringify(cuts)};
const g=document.getElementById('cv').getContext('2d'),wash=document.getElementById('wash');
const bs=[0,1,2].map((i)=>document.getElementById('b'+i)),ts=[0,1,2].map((i)=>document.getElementById('t'+i));
window.draw=(t)=>{const z=ease((t-(D-0.5))/0.5);
for(let i=0;i<3;i++){const s0=C[i],s1=C[i+1],len=s1-s0,u=(t-s0)/len,last=i===2;
const a=ease(u/(last?0.45:0.5))*(last?1:1-ease((u-0.82)/0.18));
const blur=(1-ease(u/(last?0.45:0.5)))*14+(last?0:ease((u-0.82)/0.18)*10);
bs[i].style.opacity=(t<s0||(!last&&t>s1))?'0':a.toFixed(3);bs[i].style.filter='blur('+(blur*U).toFixed(2)+'px)';
bs[i].style.transform='scale('+(0.94+0.05*clamp(u)+(last?0.25*z*z:0)+(last?0:0.06*ease((u-0.82)/0.18))).toFixed(4)+')';
ts[i].style.textShadow='0 0 '+(18*U)+'px rgba(150,200,255,0.9),0 0 '+(60*U)+'px rgba(90,150,255,'+(0.5+(last?0.5*z:0))+')'}
g.clearRect(0,0,W,H);if(z>0){g.globalCompositeOperation='lighter';for(let i=0;i<40;i++){const an=i/40*Math.PI*2+0.3,r=Math.hypot(W,H)*z;
const gr=g.createLinearGradient(W/2,H/2,W/2+Math.cos(an)*r,H/2+Math.sin(an)*r);gr.addColorStop(0,'rgba(200,225,255,'+(0.5*z)+')');gr.addColorStop(1,'rgba(120,170,255,0)');
g.strokeStyle=gr;g.lineWidth=(2+(i%3)*2)*U;g.beginPath();g.moveTo(W/2,H/2);g.lineTo(W/2+Math.cos(an)*r,H/2+Math.sin(an)*r);g.stroke()}g.globalCompositeOperation='source-over'}
wash.style.opacity=ease((t-(D-0.25))/0.25).toFixed(3)}</script>`
  }

  if (kind === 'wordmark') {
    // 그림이 화면을 꽉 채운 채로 시작해 조금씩 다가간다 — 작게 띄우면 둘레 검은 여백이 보였다.
    // 세로는 가로 그림을 꽉 채우면 로고가 잘리므로 같은 그림을 흐리게 깔아 채우고 로고 그림은 폭에 맞춘다.
    // 로고가 한 번 빛난 뒤 **같은 화면에** 팬 프로젝트 안내 · 주소 · 롬 고지가 들어온다(사용자 · 2026-10-07 — 따로 두니 글 카드만
    // 이어졌다). 가로는 로고 아래가 좁아 그림을 위로 조금 올리고 아래를 어둡게 깐다. 세로는 로고 띠 아래 빈 자리에 놓는다
    const img = url('public/assets/radiant-platinum-intro.webp')
    const fill = `position:absolute;inset:0;background:url('${img}') center/cover`
    const band = (W * 941) / 1672
    const front = portrait
      ? `<div id="bg" style="${fill};filter:blur(${24 * u}px) brightness(0.55);transform:scale(1.15)"></div>
<div id="lg" style="position:absolute;left:0;right:0;top:${H * 0.42 - band / 2}px;height:${band}px;background:url('${img}') center/cover;overflow:hidden">`
      : `<div id="lg" style="${fill};overflow:hidden">`
    const notice = '플레이하려면 본인이 가진 포켓몬스터 플래티넘의 원본 롬과 브릴리언트 다이아몬드·샤이닝 펄의 원본 게임 데이터가 필요합니다. 어느 것도 제공하지 않습니다.'
    const text = portrait
      ? `<div id="tx" style="position:absolute;left:${60 * u}px;right:${60 * u}px;top:${H * 0.42 + band / 2 + 70 * u}px;text-align:center;opacity:0">
<div style="font-size:${54 * u}px;font-weight:700;color:#eef3ff">팬 프로젝트 · 브라우저에서 바로 플레이</div>
<div style="font-size:${52 * u}px;font-weight:600;color:#9cc4ff;margin-top:${24 * u}px;letter-spacing:${2 * u}px">radiant.siwon.it.kr</div>
<div style="font-size:${29 * u}px;color:#a3abbb;margin-top:${44 * u}px;line-height:1.65">${notice}</div></div>`
      : `<div id="sh" style="position:absolute;left:0;right:0;bottom:0;height:34%;background:linear-gradient(rgba(0,0,0,0),rgba(0,0,0,0.85) 45%);opacity:0"></div>
<div id="tx" style="position:absolute;left:0;right:0;bottom:${44 * u}px;text-align:center;opacity:0">
<div style="font-size:${46 * u}px;font-weight:700;color:#eef3ff">팬 프로젝트 · 브라우저에서 바로 플레이 <span style="color:#9cc4ff;font-weight:600;margin-left:${18 * u}px;letter-spacing:${2 * u}px">radiant.siwon.it.kr</span></div>
<div style="font-size:${23 * u}px;color:#a3abbb;margin-top:${16 * u}px">${notice}</div></div>`
    return `${head}<div id="all" style="position:absolute;inset:0;overflow:hidden">${front}
<div id="sw" style="position:absolute;top:-30%;bottom:-30%;width:22%;transform:skewX(-18deg);background:linear-gradient(90deg,rgba(255,255,255,0) 0%,rgba(255,255,255,0.55) 50%,rgba(255,255,255,0) 100%);mix-blend-mode:screen"></div></div>${text}</div>
<script>${common}
const all=document.getElementById('all'),lg=document.getElementById('lg'),sw=document.getElementById('sw'),tx=document.getElementById('tx'),sh=document.getElementById('sh');
// 0~1.6초 로고 · 빛 · 1.6~2.2초 글이 들어온다 · 5.5초부터 빠진다 (6.0초)
window.draw=(t)=>{all.style.opacity=(ease(t/0.6)*(1-ease((t-5.5)/0.5))).toFixed(3);const k=ease((t-1.6)/0.6);
lg.style.transform=${portrait ? "'scale('+(1+0.06*t/6).toFixed(4)+')'" : "'translateY('+(-9*k).toFixed(3)+'%) scale('+(1+0.06*t/6).toFixed(4)+')'"};
tx.style.opacity=k.toFixed(3);if(sh)sh.style.opacity=k.toFixed(3);
const x=(t-0.5)/1.0;sw.style.left=(-40+170*clamp(x))+'%';sw.style.opacity=(x>0&&x<1)?1:0}</script>`
  }


  if (kind === 'promo') {
    const shot = (img, name, what, link) => `<div style="display:flex;flex-direction:column;align-items:center;margin:${portrait ? `${28 * u}px 0` : `0 ${30 * u}px`}">
<div style="width:${portrait ? 820 : 720}px;height:${(portrait ? 820 : 720) * 9 / 16}px;background:url('${url(img)}') center/cover;border-radius:${14 * u}px;box-shadow:0 0 ${40 * u}px rgba(110,160,255,0.35)"></div>
<div style="font-size:${40 * u}px;font-weight:700;margin-top:${22 * u}px;color:#eef3ff">${name}</div>
<div style="font-size:${30 * u}px;font-weight:500;color:#c9d3e6;margin-top:${8 * u}px">${what}</div>
<div style="font-size:${28 * u}px;color:#9cc4ff;margin-top:${6 * u}px">${link}</div></div>`
    return `${head}<div class="c" id="box">
<div style="font-size:${30 * u}px;color:#8b93a3;letter-spacing:${3 * u}px">만든 사람의 다른 작업</div>
<div style="font-size:${56 * u}px;font-weight:700;color:#eef3ff;margin:${10 * u}px 0 ${portrait ? 40 : 54}px">siwon.it.kr</div>
<div style="display:flex;flex-direction:${portrait ? 'column' : 'row'}">
${shot('../games-post/radiant-platinum/work/assets/pokerhythm.png', 'PokeRhythm', '포켓몬 리듬 게임', 'pokerhythm.siwon.it.kr')}
${shot('../games-post/radiant-platinum/work/assets/pokemon-aegis.png', 'Pokemon Aegis', '포켓몬 타워 디펜스 × TFT', 'aegis.siwon.it.kr')}</div></div>
<script>${common}const b=document.getElementById('box');window.draw=(t)=>{b.style.opacity=(ease(t/0.6)*(1-ease((t-4.3)/0.7))).toFixed(3)}</script>`
  }
  throw new Error(`모르는 카드: ${kind}`)
}
