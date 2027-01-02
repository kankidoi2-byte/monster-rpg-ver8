/* 序章の会話画面。台本（PROLOGUE_V2_DATA）を1行ずつ演出つきで見せるだけで、
   セーブ・報酬・戦闘・操作の案内は hooks を通して進行役（prologue-v2.js）に任せる。 */
function createPrologueV2Reader(host, hooks) {
const META = PROLOGUE_V2_DATA.meta, CG = META.cg;
const root = host.shadowRoot || host.attachShadow({mode: 'open'});
root.innerHTML = `<link rel="stylesheet" href="${hooks.css}"><style>#app{visibility:hidden}</style><div id="app"><div id="screen"><div id="world">
  <div class="bg" id="bgA"></div><div class="bg" id="bgB"></div>
  <div id="tint"></div><div id="shade"></div>
  <div id="rift"></div>
  <div id="veil"></div>
  <div id="stage"><div id="worlds"></div><img id="vision" alt=""></div>
  <div id="cg"><img alt=""></div>
  <div id="fx"></div>
  <div id="redv"></div>
</div>
<div id="dark"></div>
<div id="rc"><div class="in"><b></b></div></div>
<div id="hud"><div id="eplab"><span id="eptxt"></span></div>
  <div id="tools"><button class="tb" id="bLog" type="button">ログ</button><button class="tb" id="bAuto" type="button" aria-pressed="false">オート</button><button class="tb" id="bSkip" type="button">スキップ</button><button class="tb" id="bMenu" type="button" aria-label="メニュー">≡</button></div></div>
<div id="badge">戦闘中</div>
<div id="box" class="off"><div id="name"></div><p id="msg"></p><div id="cue"></div></div>
<div id="choices"></div><div id="panel"></div>
<div id="tc"><div class="story-orbit" data-rift="0" aria-hidden="true"><i></i></div><div class="in"><div class="ac"></div><div class="no"></div><div class="tt"></div></div><div class="ld"></div></div>
<div id="ov"></div><div id="toast" role="status" aria-live="polite"></div></div></div>`;
const css = root.querySelector('link'), ready = () => { const s = root.querySelector('style'); if (s) s.remove(); if (st && ep) render(true); };
css.onload = css.onerror = ready;
const $ = s => root.querySelector(s);
const scr = $('#screen'), world = $('#world'), stage = $('#stage'), box = $('#box'), msgEl = $('#msg'), nameEl = $('#name');
const panel = $('#panel'), choicesEl = $('#choices'), ov = $('#ov'), tc = $('#tc'), fxl = $('#fx');
const PREF = 'fc-story-reader';
const prefs = {speed: 30};
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (e) {}
const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const pname = () => hooks.playerName() || '契約者';
const fill = t => String(t).replace(/\{\{playerName\}\}/g, () => pname());
const sysText = t => hooks.systemText ? hooks.systemText(t) : t;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EPS = PROLOGUE_V2_DATA.episodes;
let replay = false;
let ep = null, L = [], idx = -1, st = null, hist = [], logs = [], choices = {};
let typing = null, typedText = '', auto = false, autoT = 0, mode = 'off', wait = false, tcTimer = 0;
const fresh = () => ({bg: 'black', f: '', recall: 0, cast: [], side: {}, solo: null, disp: {}, spk: [], kind: '', par: null, mons: [], ms: {}, rift: null, style: {}, face: {}, vision: null, cg: null, worlds: 0, dark: 0, redv: 0, mute: 0, inb: null, named: true});

/* ---------- images ---------- */
const imgCache = {};
function load(src) {
  if (!imgCache[src]) imgCache[src] = new Promise(res => { const im = new Image(); im.onload = im.onerror = () => res(im); im.src = src; });
  return imgCache[src];
}
const hasFaces = id => !!(META.person[id] && META.person[id].art);
const canFace = (id, f) => !!(META.person[id] && META.person[id].art && META.person[id].art[f]);
const faceImg = (id, f) => META.person[id].art[f] || META.person[id].art.normal;
const showFace = id => { if (st && st.style[id] === 'asleep' && canFace(id, 'sleep')) return 'sleep'; const f = (st && st.face[id]) || 'normal'; return canFace(id, f) ? f : 'normal'; };   // 眠っている間は「眠り」の絵があればそれを使う
const pSrc = id => hasFaces(id) ? faceImg(id, showFace(id)) : META.person[id].src;
function assetsOf(e) {
  const s = new Set();
  for (const r of e.lines) {
    const d = r.d || {};
    if (d.bg && META.bg[d.bg[0]]) s.add(META.bg[d.bg[0]]);
    for (const id of [r.who, d.as, ...(r.who2 || []), ...(d.enter || []), ...(d.parade || [])]) if (id && META.person[id]) s.add(hasFaces(id) ? faceImg(id, 'normal') : META.person[id].src);
    if (d.face) s.add(faceImg('elna', d.face));
    for (const k in d.faces || {}) s.add(faceImg(k, d.faces[k]));
    if (r.t === 'say' && r.f && hasFaces(d.as || r.who)) s.add(faceImg(d.as || r.who, r.f));
    for (const m of d.mon || []) s.add(META.mon[m.id].src);
    if (d.vision) s.add(META.vision[d.vision].src);
    if (d.cg && CG[d.cg]) s.add(CG[d.cg]);
    if ((d.fx || []).includes('worlds')) WORLDS.forEach(w => s.add(worldSrc(w[0])));
  }
  return [...s];
}

/* ---------- background ---------- */
let bgCur = $('#bgA'), bgNext = $('#bgB'), bgKey = null;
function renderBg() {
  const key = st.bg, f = st.f || '';
  $('#tint').dataset.f = f; scr.dataset.f = f;
  if (key === bgKey) { bgCur.dataset.f = f; return; }
  bgKey = key;
  const url = META.bg[key];
  bgNext.style.backgroundImage = url ? `url(${url})` : 'none';
  bgNext.dataset.f = f;
  bgNext.classList.add('on'); bgCur.classList.remove('on');
  [bgCur, bgNext] = [bgNext, bgCur];
}

/* ---------- stage: 1+2 rule, face-aligned portraits ---------- */
const VOICE = new Set(['player', 'mob', 'unknown', 'system', 'inner', 'memory']);
function computeShow() {
  const persons = st.cast.filter(id => META.person[id]);
  const spk = st.spk.filter(id => persons.includes(id));
  if (st.par) { st.disp = {}; return [{id: st.par.ids[st.par.k], slot: 'center', st: 'neu'}]; }   // @parade：一人ずつ順番に
  let show = [];
  if (st.mons.length) {
    // モンスターがいる場面：話している人だけを出す（地の文ではモンスターだけ）
    let who = spk[0] || (persons.includes(st.focus) ? st.focus : null);
    if (!spk.length && st.focus && st.fpair && st.kind === 'narr') show = st.fpair.map((x, k) => ({id: x, slot: k ? 'right' : 'left', m: 1}));   // この行で二人そろって登場
    else if (who) {
      st.solo = who;
      const used = new Set(st.mons.map(m => m.slot));
      show = [{id: who, slot: ['left', 'right', 'center'].find(s => !used.has(s)) || 'left', m: 1}];
    }
  } else if (persons.length === 1) {
    show = [{id: persons[0], slot: 'center'}]; st.solo = persons[0];
  } else if (persons.length === 2) {
    const [a, b] = persons; let sa = st.side[a], sb = st.side[b];
    if (!sa && !sb) { sa = 'left'; sb = 'right'; }
    else if (!sb) sb = sa === 'left' ? 'right' : 'left';
    else if (!sa) sa = sb === 'left' ? 'right' : 'left';
    else if (sa === sb) sb = sa === 'left' ? 'right' : 'left';
    st.side[a] = sa; st.side[b] = sb;
    show = [{id: a, slot: sa}, {id: b, slot: sb}];
  } else if (persons.length > 2) {
    if (spk.length >= 2) show = spk.slice(0, 2).map((x, k) => ({id: x, slot: k ? 'right' : 'left'}));
    else if (!spk.length && st.fpair) show = st.fpair.map((x, k) => ({id: x, slot: k ? 'right' : 'left'}));   // 二人そろって登場する地の文
    else {
      const who = spk[0] || (persons.includes(st.focus) ? st.focus : null) || (persons.includes(st.solo) ? st.solo : null);
      if (who) { st.solo = who; show = [{id: who, slot: 'center'}]; }
    }
  }
  const disp = {};
  for (const s of show) {
    if (spk.length) s.st = spk.includes(s.id) ? 'act' : 'dim';
    else if (VOICE.has(st.kind)) s.st = 'dim';
    else s.st = (st.ent || []).includes(s.id) ? 'neu' : st.disp[s.id] || 'neu';
    disp[s.id] = s.st;
  }
  st.disp = disp;
  return show;
}
/* 終幕の空：名前、左、上（画面に対する％）、幅。王都の夜を左に、ほかの世界を右に重ねる */
const WORLDS = [['snow', 38, 5.5, 31], ['sea', 63, 7.5, 34], ['volcano', 34, 20, 28], ['village', 53, 21.5, 31], ['forest', 73, 24, 28], ['capital', 0, 7, 42]];
const worldSrc = n => META.world[n];
const els = {}, mels = {};
const SX = {left: .25, center: .5, right: .75}, MX = {left: .22, center: .5, right: .78};
const hole = (f, b) => `radial-gradient(ellipse ${f.fs * 1.7}px ${f.fs * 1.9}px at ${f.cx - b.x}px ${f.cy - f.fs * .25 - b.y}px, transparent 62%, #000 100%)`;
function setMask(el, faces, r) {
  const m = faces.length ? faces.map(f => hole(f, r)).join(',') : 'none';
  el.style.webkitMaskImage = m; el.style.maskImage = m;
}
function place(el, r, instant) {
  if (instant) el.classList.add('nt');
  Object.assign(el.style, {left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px'});
  if (instant) { void el.offsetWidth; el.classList.remove('nt'); }
}
function gone(map, key) {
  const el = map[key]; if (!el) return;
  delete map[key]; el.classList.remove('in');
  setTimeout(() => el.remove(), 420);
}
function render(instant) {
  const W = scr.clientWidth, H = scr.clientHeight, F = .056 * H;
  renderBg();
  scr.classList.toggle('recall', !!st.recall);
  scr.classList.toggle('battle', !!st.inb);
  scr.classList.toggle('redv', !!st.redv);
  scr.classList.toggle('mute', !!st.mute);
  $('#dark').classList.toggle('on', !!st.dark);
  scr.classList.toggle('vis', !!st.vision);
  const wo = $('#worlds');
  if (st.worlds && !wo.children.length) WORLDS.forEach(([n, x, y, w], q) => { const im = new Image(); im.alt = ''; im.src = worldSrc(n); if (n === 'village') im.className = 'dk'; im.style.cssText = `left:${x}cqw;top:${y}cqh;width:${w}cqw;transition-delay:${n === 'capital' ? 0 : .5 + q * .18}s`; wo.appendChild(im); });
  if (st.worlds) requestAnimationFrame(() => requestAnimationFrame(() => { if (st && st.worlds) wo.className = 'on' + (st.worlds > 1 ? ' two' : ''); })); else wo.className = '';
  const vis = $('#vision');
  if (st.vision) { if (vis.dataset.k !== st.vision) { vis.src = META.vision[st.vision].src; vis.dataset.k = st.vision; } vis.classList.add('on'); }
  else vis.classList.remove('on');
  const cgEl = $('#cg'), cgSrc = st.cg && CG[st.cg];
  if (cgSrc) { const im = cgEl.querySelector('img'); if (cgEl.dataset.k !== st.cg) { im.src = cgSrc; cgEl.dataset.k = st.cg; } cgEl.classList.add('on'); }
  else cgEl.classList.remove('on');
  renderRift(W, H);
  const show = computeShow();
  const rects = show.map(s => {
    const m = META.person[s.id];
    const cx = (s.m ? MX : SX)[s.slot] * W;
    if (m.chibi) {
      const h = m.h * H, w = h * m.ar, y = H * (1 - m.foot) - h;
      return {...s, r: {x: cx - w / 2, y, w, h, cx, cy: y + h * .37, fs: h * .09, o: '50% 40%'}};
    }
    const f = F * (m.k || 1), h = f / (m.chin - m.eye), w = h * m.ar, ey = (m.ey || .34) * H;   // ey：目の高さ（子どもは低め）　k：顔の大きさの補正
    return {...s, r: {x: cx - m.fx * w, y: ey - m.eye * h, w, h, cx, cy: ey, fs: f, o: `${m.fx * 100}% ${m.eye * 100}%`}};
  });
  const keep = new Set(rects.map(x => x.id));
  for (const id in els) if (!keep.has(id)) gone(els, id);
  rects.sort((a, b) => (a.st === 'act') - (b.st === 'act'));
  rects.forEach((x, k) => {
    let el = els[x.id];
    const fresh = !el;
    if (fresh) {
      el = document.createElement('div');
      el.className = 'pt' + (META.person[x.id].chibi ? ' chibi' : '');
      el.innerHTML = `<div class="mv"><div class="fl"><img alt="" src="${pSrc(x.id)}"></div></div>`;
      el.dataset.face = hasFaces(x.id) ? showFace(x.id) : '';
      els[x.id] = el; stage.appendChild(el);
    }
    place(el, x.r, fresh || instant);
    el.style.zIndex = 10 + k;
    el.style.transformOrigin = x.r.o;
    el.classList.toggle('act', x.st === 'act'); el.classList.toggle('dim', x.st === 'dim');
    el.dataset.st = st.style[x.id] || '';
    setMask(el, rects.slice(0, k).map(o => o.r).filter(o => Math.abs(o.cx - x.r.cx) > 1), x.r);
    if (hasFaces(x.id) && el.dataset.face !== showFace(x.id)) swapFace(el, x.id, showFace(x.id));
    if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  });
  renderMons(W, H, rects.map(x => x.r), instant);
  orbit(W, rects.filter(x => x.st === 'act'));
}
/* 話している人の真下へ、弧の上の星を動かす。裂け目が開いている場面では弧が割れる */
function orbit(W, talk) {
  const x = talk.length && W ? talk.reduce((a, t) => a + t.r.cx, 0) / talk.length / W * 100 : null;
  const r = st.rift, level = !r || r.state === 'close' ? 0 : ['medium', 'large'].includes(r.size) ? 2 : 1;
  storyOrbit(box, x, box, level);
}
function swapFace(el, id, face) {
  el.dataset.face = face;
  const fl = el.querySelector('.fl');
  const im = new Image(); im.alt = ''; im.style.opacity = 0; im.src = faceImg(id, face);
  im.onload = () => { fl.appendChild(im); requestAnimationFrame(() => { im.style.opacity = 1; setTimeout(() => { [...fl.querySelectorAll('img')].forEach(x => { if (x !== im) x.remove(); }); }, 200); }); };
  const mv = el.querySelector('.mv');
  mv.className = 'mv'; void mv.offsetWidth; mv.classList.add('f-' + face);
}
function renderMons(W, H, faces, instant) {
  const want = [], bySlot = {};
  for (const m of st.mons) (bySlot[m.slot] = bySlot[m.slot] || []).push(m);
  for (const slot in bySlot) {
    const items = [];
    for (const m of bySlot[slot]) for (let j = 0; j < m.n; j++) items.push(m);
    const order = st.mons.indexOf(bySlot[slot][0]);
    const k = items.length;
    items.forEach((m, q) => {
      const id = m.id, M = META.mon[id], own = m.x != null;   // own：台本で場所を決めたもの（@mon の @位置/大きさ）
      const off = q - (k - 1) / 2, sc = M.s * (m.k || 1) * (!own && k > 1 ? 1 - .07 * Math.abs(off) : 1);
      const h = .60 * H * sc, w = h * M.ar;
      const cx = own ? m.x / 100 * W : MX[slot] * W + off * (k > 1 ? Math.min(.17, .5 / k) : 0) * W;
      const bottom = H * (.21 + (M.lift + (m.y || 0)) / 100) + (!own && k > 1 && q % 2 ? .02 * H : 0);
      want.push({key: `${slot}:${id}:${q}`, id, r: {x: cx - w / 2, y: H - bottom - h, w, h}, z: (M.back && (!m.f || faces.length) ? 4 : 40) + order * 3 + (q % 2 ? 0 : 1), fly: M.lift > 0, back: M.back});
    });
  }
  // 人物が話している間は、背景扱いの大きなモンスター以外を隠す（重ねない）
  if (faces.length) for (let i = want.length - 1; i >= 0; i--) if (!want[i].back) want.splice(i, 1);
  const keep = new Set(want.map(x => x.key));
  for (const key in mels) if (!keep.has(key)) gone(mels, key);
  for (const x of want) {
    let el = mels[x.key];
    const fresh = !el;
    if (fresh) {
      el = document.createElement('div'); el.className = 'mn';
      el.innerHTML = `<div class="mv"><div class="fl"><img alt="" src="${META.mon[x.id].src}"></div></div>`;
      if (x.fly) el.dataset.fly = 1;
      mels[x.key] = el; stage.appendChild(el);
    }
    place(el, x.r, fresh || instant);
    el.style.zIndex = x.z;
    el.dataset.ms = st.ms[x.id] || '';
    setMask(el, x.back ? [] : faces, x.r);
    if (fresh) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in')));
  }
}
function motion(id, name) {
  const el = els[id] || Object.entries(mels).find(([k]) => k.split(':')[1] === id)?.[1];
  if (!el) return;
  const mv = el.querySelector('.mv'); mv.className = 'mv'; void mv.offsetWidth; mv.classList.add('m-' + name);
  el.classList.add('mvng'); clearTimeout(el._mvT); el._mvT = setTimeout(() => el.classList.remove('mvng'), 1600);   // 動いている間は切り抜かない
}

/* ---------- rift ---------- */
const RIFT_SVG = (() => {
  const L = [[50,0],[46,8],[49,14],[41,22],[44,30],[34,40],[38,48],[30,58],[37,66],[33,76],[42,84],[40,92],[50,100]];
  const R = [[57,90],[55,82],[64,72],[60,62],[69,52],[63,44],[67,34],[58,26],[61,18],[53,12],[55,6]];
  const pts = L.concat(R);
  const d = 'M' + pts.map(p => p.join(' ')).join(' L') + ' Z';
  const cracks = [[34,40,18,34],[30,58,14,62],[33,76,20,84],[69,52,86,47],[67,34,80,26],[64,72,82,78],[41,22,30,12],[61,18,72,9]]
    .map(c => `<path d="M${c[0]} ${c[1]} L${(c[0] + c[2]) / 2 + 2} ${(c[1] + c[3]) / 2 - 1} L${c[2]} ${c[3]}" stroke="#dfe9ff" stroke-width=".8" vector-effect="non-scaling-stroke" opacity=".55"/>`).join('');
  const inner = Array.from({length: 14}, (_, k) => `<circle cx="${42 + (k * 37) % 18}" cy="${10 + (k * 53) % 80}" r="${k % 3 ? .5 : .8}" fill="#fff" opacity="${.4 + (k % 4) * .15}"/>`).join('');
  const stars = pts.filter((p, k) => k % 2 === 0 && p[1] > 2 && p[1] < 98).map((p, k) => `<circle class="st" cx="${p[0]}" cy="${p[1]}" r="1.1" fill="#fff3c4" style="animation-delay:${k * .21}s"/>`).join('');
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><radialGradient id="rgf" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="#000"/><stop offset=".55" stop-color="#0d0626"/><stop offset=".9" stop-color="#3a1a6e"/><stop offset="1" stop-color="#8f7dff"/></radialGradient><clipPath id="rgc"><path d="${d}"/></clipPath></defs>${cracks}<path d="${d}" fill="url(#rgf)" stroke="#e8f0ff" stroke-width="1.6" vector-effect="non-scaling-stroke"/><g clip-path="url(#rgc)">${inner}</g>${stars}</svg>`;
})();
const RIFT_SIZE = {thin: [.08, .32], slim: [.21, .36], small: [.22, .26], medium: [.38, .38], large: [.74, .52]};
let riftKey = '';
function renderRift(W, H) {
  const el = $('#rift'), r = st.rift;
  if (!r) { el.className = ''; el.style.opacity = 0; riftKey = ''; return; }
  const [sw, sh] = RIFT_SIZE[r.size] || RIFT_SIZE.medium;
  Object.assign(el.style, {width: sw * W + 'px', height: sh * H + 'px', left: (r.x / 100 * W - sw * W / 2) + 'px', top: (r.y / 100 * H - sh * H / 2) + 'px', opacity: ''});
  if (!el.innerHTML) el.innerHTML = RIFT_SVG;
  const key = r.state + r.size + r.x + r.y;
  if (key !== riftKey) { riftKey = key; el.className = ''; void el.offsetWidth; el.className = r.state; }
  if (r.state === 'close') { st.rift = null; }
}

/* ---------- effects ---------- */
let persistFx = [];
function fx(name) {
  if (name === 'shake') { world.classList.remove('shake'); void world.offsetWidth; world.classList.add('shake'); return; }
  if (['redvision', 'unredvision', 'silence', 'unsilence', 'worlds', 'unworlds'].includes(name)) return;
  const el = document.createElement('div');
  if (name === 'whiteout' || name === 'blackout') {
    el.className = 'fx fx-' + (name === 'whiteout' ? 'white' : 'black'); fxl.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on')); persistFx.push(el); return;
  }
  el.className = 'fx fx-' + name;
  const parts = {sparkle: 14, whitelight: 12, redstars: 9}[name];
  if (parts) for (let k = 0; k < parts; k++) {
    const i = document.createElement('i'); i.className = 'p';
    i.style.left = (8 + Math.random() * 84) + '%';
    i.style.top = (name === 'redstars' ? 4 + Math.random() * 30 : name === 'whitelight' ? 40 + Math.random() * 30 : 14 + Math.random() * 52) + '%';
    i.style.animationDelay = (Math.random() * .9) + 's'; el.appendChild(i);
  }
  if (['shard', 'crystal', 'goldscale'].includes(name)) el.appendChild(document.createElement('i'));
  if (name === 'shadow') { const im = new Image(); im.src = faceImg('gnosis', 'normal'); el.appendChild(im); }
  fxl.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
function clearPersistFx() {
  for (const el of persistFx) { el.classList.remove('on'); setTimeout(() => el.remove(), 900); }
  persistFx = [];
}

/* ---------- text ---------- */
function say(name, text, cls) {
  box.classList.remove('off');
  box.className = cls;
  nameEl.textContent = name;
  typedText = text; msgEl.textContent = '';
  clearInterval(typing); typing = null;
  if (prefs.speed === 0 || reduced) { msgEl.textContent = text; done(); return; }
  let n = 0;
  typing = setInterval(() => { n++; if (n % 4 === 1) hooks.sound('text'); msgEl.textContent = text.slice(0, n); if (n >= text.length) done(); }, prefs.speed);
}
function done() {
  clearInterval(typing); typing = null; msgEl.textContent = typedText;
  box.classList.add('done');
  if (auto && !wait) { clearTimeout(autoT); autoT = setTimeout(() => { if (auto && !wait && mode === 'play' && !typing) next(); }, 1100 + 55 * typedText.length); }
}
const logLine = (n, t, k, id) => logs.push({n, t, k, id});
const dispText = r => fill(r.kind === 'system' ? sysText(r.text) : r.text);

/* ---------- flow ---------- */
function apply(r) {
  const d = r.d || {};
  if (r.recall && !st.recall) for (const x of d.enter || []) if (x !== 'elna') delete st.face[x];   // 回想は別の時間なので、直前の表情を持ち込まない
  if (r.t === 'scene') { Object.assign(st, {cast: [], side: {}, solo: null, disp: {}, mons: [], ms: {}, rift: null, vision: null, cg: null, worlds: 0, recall: r.recall ? 1 : 0}); }
  if (d.bg) {
    // a new place is a new scene: everyone but Elna (her @face carries on) starts from 通常 again
    if (d.bg[0] !== st.bg) for (const k in st.face) if (k !== 'elna') delete st.face[k];
    st.bg = d.bg[0]; st.f = d.bg[1];
  }
  if (d.exit) {
    if (d.exit.includes('all')) { st.cast = []; st.side = {}; st.solo = null; }
    else { st.cast = st.cast.filter(x => !d.exit.includes(x)); d.exit.forEach(x => delete st.side[x]); }
  }
  for (const x of d.enter || []) if (!st.cast.includes(x)) st.cast.push(x);
  if (d.mon) st.mons = d.mon;
  if (d.monstyle) Object.assign(st.ms, d.monstyle);
  if (d.style) for (const k in d.style) { if (d.style[k] == null) delete st.style[k]; else st.style[k] = d.style[k]; }
  if (d.face) st.face.elna = d.face;
  for (const k in d.faces || {}) st.face[k] = d.faces[k];   // @face 人:顔 …台詞のない行で顔を変える
  if (r.t === 'say') {
    // 話し手の顔。書いていない行は通常（エルナは前の顔のまま）
    const pid = d.as || r.who;
    if (pid && hasFaces(pid)) { const f = r.f || (pid === 'elna' ? '' : 'normal'); if (f) st.face[pid] = f; }
  }
  if (d.rift) st.rift = d.rift.size ? {...d.rift} : (st.rift ? {...st.rift, state: d.rift.state} : null);
  if ('vision' in d) st.vision = d.vision;
  if ('cg' in d) st.cg = d.cg;
  if (d.dark) st.dark = 1;
  if (d.reveal) st.dark = 0;
  for (const f of d.fx || []) {
    if (f === 'redvision') st.redv = 1; if (f === 'unredvision') st.redv = 0;
    if (f === 'worlds') st.worlds = st.worlds ? 2 : 1; if (f === 'unworlds') st.worlds = 0;
    if (f === 'silence') st.mute = 1; if (f === 'unsilence') st.mute = 0;
  }
  const par = (d.parade || []).filter(x => META.person[x]);
  st.par = par.length ? {ids: par, k: 0} : null;
  st.focus = null; st.ent = []; if (r.t === 'say' || d.exit || d.bg) st.fpair = null;
  if (r.t !== 'say' && d.enter) { const ent = d.enter.filter(x => META.person[x]); st.ent = ent; if (ent.length) st.focus = ent[ent.length - 1]; if (ent.length >= 2) st.fpair = ent.slice(-2); }
  let spk = [];
  if (r.t === 'say') {
    if (r.who2) spk = r.who2.slice();
    else if (!d.nopic) { const id = d.as || r.who; if (id && META.person[id]) spk = [id]; }
    for (const x of spk) if (!st.cast.includes(x)) st.cast.push(x);
  }
  st.spk = spk;
  st.kind = r.t === 'say' ? (r.kind || (spk.length ? 'char' : 'mob')) : r.t;
  if (r.t === 'op' && r.op === 'name') st.named = true;
  if (r.inb) st.inb = r.inb;
}
/* @parade：その行を読んでいるあいだ、立ち絵を順番に入れ替える（最後の人で止まる） */
let parT = 0;
function runParade(i) {
  clearTimeout(parT);
  if (!st.par || st.par.k >= st.par.ids.length - 1) return;
  parT = setTimeout(() => {
    if (mode !== 'play' || idx !== i || !st.par) return;
    {
      st.par.k++; render();
      const id = st.par.ids[st.par.k], mo = ((L[i].d || {}).motion || {})[id]; if (mo) setTimeout(() => motion(id, mo), 60);
    }
    runParade(i);
  }, 1300);
}
/* 回想の入り口と出口：入るときは画面を白くとばして、いつの話か（台本の @when）を出す。出るときは白くとばすだけ */
const rc = $('#rc'); let rcT = 0, rcGo = null;
function rcOff() { clearTimeout(rcT); rcGo = null; rc.className = ''; }
function rcIn(r, then) {
  const when = (r.d && r.d.when) || '';
  rc.querySelector('b').textContent = when; rc.className = when ? 'on' : 'on out'; wait = true; clearTimeout(autoT);
  rcGo = () => { rcOff(); wait = false; then(); };
  rcT = setTimeout(() => rcGo && rcGo(), when ? 1600 : 500);
}
function rcOut() { rc.className = 'on out'; rcT = setTimeout(() => { rc.className = 'out'; rcT = setTimeout(rcOff, 600); }, 200); }
rc.onclick = e => { e.stopPropagation(); if (rcGo) rcGo(); };
const logText = r => (r.d && r.d.when ? r.d.when + '。' : '') + dispText(r);   // 読み返しでは、いつの話かを文の頭に付ける
/* 戦闘や操作は、ゲーム本体の画面で行う。読み返しのときは飛ばし、戦闘中の台詞だけを続けて見せる */
const ACTION = new Set(['battle', 'guides', 'op']);
const inPlace = r => r.t === 'op' && (r.op === 'system' || r.op === 'action');   // この画面の中で終わる操作
function nextIndex(i) {
  for (let j = i + 1; j < L.length; j++) {
    const r = L[j];
    if (r.def) continue;
    if (r.inb && !(replay && r.t !== 'guides')) continue;
    if (replay && ACTION.has(r.t) && !inPlace(r)) continue;
    if (r.cond && choices[r.cond[0]] !== r.cond[1]) continue;
    return j;
  }
  return L.length;
}
function next() {
  if (mode !== 'play' || wait) return;
  clearTimeout(autoT);
  const j = nextIndex(idx);
  if (j >= L.length) { endEp(); return; }
  play(j);
}
function report(checkpoint) {
  const r = L[idx];
  if (ep && r && !replay && mode !== 'end') hooks.position({ep: ep.n, line: r.id, ch: choices}, checkpoint);
}
function play(i, noHist) {
  idx = i; const r = L[i], was = st.recall;
  if (!noHist) hist.push({i, snap: clone(st), logLen: logs.length});
  clearPersistFx(); hidePanel(); clearChoices(); rcOff();
  apply(r); if (!r.inb) st.inb = null;
  render(); runParade(i);
  const d = r.d || {};
  for (const f of d.fx || []) fx(f);
  if (d.motion) for (const id in d.motion) setTimeout(() => motion(id, d.motion[id]), 60);
  hooks.scene({ep: ep.n, row: r, bg: st.bg, filter: st.f, recall: !!st.recall, mons: st.mons.map(m => m.id)});
  if (st.recall && !was) { box.classList.add('off'); rcIn(r, () => show(r)); }
  else { if (was && !st.recall) rcOut(); show(r); }
  report(r.t === 'scene' || r.t === 'choice' || ACTION.has(r.t));
}
function lineName(r) {
  if (r.kind === 'player') return st.named ? pname() : '？？？';
  if (r.kind === 'memory' && r.name.startsWith('主人公')) return pname() + '（記憶）';
  return fill(r.name);
}
function show(r) {
  wait = false;
  if (r.t === 'scene' || r.t === 'narr') { say('', dispText(r), r.t); logLine('', logText(r), 'n'); return; }
  if (r.t === 'say') {
    const nm = lineName(r), t = dispText(r);
    say(nm, t, ['player', 'memory', 'inner', 'system'].includes(r.kind) ? r.kind : 'char'); logLine(nm, t, ''); return;
  }
  wait = true; clearTimeout(autoT);
  if (r.t === 'choice') return showChoice(r);
  if (r.t === 'battle') return showBattle(r);
  if (r.t === 'guides') return hooks.guides(r);
  return showOp(r);
}
function showChoice(r) {
  box.classList.add('done');
  choicesEl.innerHTML = r.opts.map((o, k) => `<button class="ch" type="button" data-k="${k}">${esc(fill(o))}</button>`).join('');
  choicesEl.querySelectorAll('.ch').forEach(b => b.onclick = e => {
    e.stopPropagation();
    if (!wait || b.classList.contains('pick')) return;
    const o = r.opts[+b.dataset.k];
    b.classList.add('pick');
    choices[r.id] = o; logLine(st.named ? pname() : '？？？', fill(o), 'c');
    setTimeout(() => { clearChoices(); wait = false; next(); }, 220);
  });
}
function clearChoices() { choicesEl.innerHTML = ''; }
function openPanel(html, clear) {
  panel.className = 'on' + (clear ? ' clear' : '');
  panel.innerHTML = html;
  const b = panel.querySelector('button,input'); if (b) setTimeout(() => b.focus({preventScroll: true}), 60);
}
function hidePanel() { panel.className = ''; panel.onclick = null; panel.innerHTML = ''; }
/* 終わった操作・戦闘の次の行へ。済んだ場所より前には戻れないようにする */
function proceed(rowId) {
  if (!ep || !L[idx] || L[idx].id !== rowId) return false;
  hidePanel(); hist = []; wait = false; mode = 'play'; render(true); next(); return true;
}
function bindRow(list) {
  panel.querySelectorAll('.gbtn').forEach((b, k) => b.onclick = e => { e.stopPropagation(); list[k][1](); });
}
const rowButtons = list => `<div class="row">${list.map(([t], k) => `<button class="gbtn${k ? ' sub' : ''}" type="button">${esc(t)}</button>`).join('')}</div>`;
/* 操作の練習が済んでいる人には、内容だけをまとめて見せる */
function showGuideCard(r, then) {
  const item = g => `<div class="g">${esc(sysText(fill(g.text)))}</div>`;
  openPanel(`<div class="wrap"><img class="mini" src="${faceImg('gnosis', 'normal')}" alt=""><div class="tag">グノーシス</div><div class="card"><h3>操作の確認</h3>${r.items.map(item).join('')}<button class="gbtn" type="button">続ける</button></div></div>`);
  panel.querySelector('.gbtn').onclick = e => { e.stopPropagation(); then(); };
}
const EMB_ICONS = (() => {
const EMB = {
  contract: '<svg class="emb" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#3fe0d8" stroke-width="1.5"/><circle cx="50" cy="50" r="34" fill="none" stroke="#3fe0d8" stroke-width=".8" stroke-dasharray="3 4"/><path d="M50 14 61 50 50 86 39 50Z M14 50 50 39 86 50 50 61Z" fill="none" stroke="#ecfffc" stroke-width="1.2"/><circle cx="50" cy="50" r="6" fill="#ecfffc"/></svg>',
  shop: '<svg class="emb" viewBox="0 0 100 100"><path d="M38 20h24v10l10 14v34a6 6 0 0 1-6 6H34a6 6 0 0 1-6-6V44l10-14Z" fill="rgba(120,200,160,.18)" stroke="#3fe0d8" stroke-width="1.5"/><path d="M28 56h44" stroke="#3fe0d8" stroke-width="1.2"/><circle cx="50" cy="68" r="6" fill="#8ff0ea"/></svg>',
  synth: '<svg class="emb" viewBox="0 0 100 100"><rect x="18" y="26" width="26" height="38" rx="3" fill="rgba(63,224,216,.12)" stroke="#3fe0d8" transform="rotate(-12 31 45)"/><rect x="56" y="26" width="26" height="38" rx="3" fill="rgba(63,224,216,.12)" stroke="#3fe0d8" transform="rotate(12 69 45)"/><rect x="37" y="40" width="26" height="40" rx="3" fill="#1b2346" stroke="#ecfffc" stroke-width="1.6"/><path d="M50 50v20M40 60h20" stroke="#ecfffc" stroke-width="1.6"/></svg>',
  link: '<svg class="emb" viewBox="0 0 100 100"><path d="M50 80C20 60 16 40 30 28c10-8 20 0 20 8 0-8 10-16 20-8 14 12 10 32-20 52Z" fill="rgba(255,150,170,.2)" stroke="#3fe0d8" stroke-width="1.6"/><path d="M24 50h52" stroke="#ecfffc" stroke-dasharray="4 4"/></svg>',
  gacha: '<svg class="emb" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#3fe0d8" stroke-width="1.5"/><path d="M50 8 58 42 92 50 58 58 50 92 42 58 8 50 42 42Z" fill="rgba(63,224,216,.18)" stroke="#ecfffc" stroke-width="1.2"/><circle cx="50" cy="50" r="10" fill="#ecfffc" opacity=".9"/></svg>',
  task: '<svg class="emb" viewBox="0 0 100 100"><rect x="22" y="18" width="56" height="64" rx="4" fill="rgba(63,224,216,.1)" stroke="#3fe0d8" stroke-width="1.5"/><path d="M34 38h32M34 50h32M34 62h20" stroke="#ecfffc" stroke-width="1.6"/></svg>'
};
  return EMB;
})();
const TASK_T = {contract: '契約', shop: 'ショップ', synth: '技合成', link: 'ココロリンク', gacha: 'アニマガチャ'};
const TASK_D = {contract: 'スライムと契約します。', shop: '道具の効果と値段を確かめます。買わずに戻っても大丈夫です。', synth: '借りた3枚の技カードを合成します。手持ちのカードは減りません。', link: 'ココロリンクの練習です。手持ちは変わりません。', gacha: 'アニマガチャを無料で1回引きます。'};
const TASK_B = {contract: '契約する', shop: 'ショップを開く', synth: '技合成へ', link: '練習する', gacha: 'ガチャへ'};
function showTaskCard(r, open, skip) {
  openPanel(`<div class="card">${EMB_ICONS[r.task] || ''}<h3 style="text-align:center">${TASK_T[r.task]}</h3><p class="body" style="text-align:center">${TASK_D[r.task]}</p>${rowButtons(skip ? [[TASK_B[r.task]], ['あとにする']] : [[TASK_B[r.task]]])}</div>`);
  bindRow([['', open], ['', skip]]);
}
function showOp(r) {
  const go = () => { hidePanel(); wait = false; next(); };
  if (r.op === 'name') return askName(go);
  if (r.op === 'action') {
    openPanel(`<div class="wrap"><p class="act-k">操作</p><button class="act-b" type="button">${esc(r.label)}</button></div>`, true);
    panel.querySelector('.act-b').onclick = e => { e.stopPropagation(); logLine('', `［${r.label}］`, 'n'); go(); };
    return;
  }
  if (r.op === 'system') {
    const t = sysText(fill(r.text));
    openPanel(`<div class="sys"><b>システム</b><p>${esc(t)}</p></div>`, true);
    logLine('システム', t, 'n');
    panel.onclick = e => { e.stopPropagation(); go(); };
    return;
  }
  hooks.task(r);
}
function askName(then) {
  openPanel(`<form class="namebox"><label for="nm">あなたの名前は？</label><input id="nm" maxlength="20" autocomplete="off" placeholder="名前を入力" value="${esc(hooks.playerName() || '')}"><p class="err" id="nerr"></p><button class="gbtn" type="submit">この名前にする</button></form>`);
  const f = panel.querySelector('form');
  f.onclick = e => e.stopPropagation();
  f.onsubmit = e => {
    e.preventDefault();
    const v = f.querySelector('input').value.trim();
    if (!v) { panel.querySelector('#nerr').textContent = '1文字以上で入力してください。'; return; }
    if (!hooks.saveName(v)) { panel.querySelector('#nerr').textContent = '名前を保存できませんでした。もう一度お試しください。'; return; }
    if (st) st.named = true; then();
  };
}
function showBattle(r) {
  box.classList.add('off');
  const foes = hooks.battleInfo(r);
  openPanel(`<div style="width:100%"><div class="bt"><div class="k">戦闘</div><div class="n">${esc(r.name)}</div><div class="d">${esc(foes)}</div></div>${rowButtons([['戦闘へ'], ['編成を見直す']])}</div>`);
  bindRow([['', () => hooks.battle(r)], ['', () => hooks.party()]]);
}
function showDefeat(r, retreat) {
  box.classList.add('off');
  openPanel(`<div class="card" style="text-align:center"><h3>${retreat ? 'いったん引いた' : '敗北'}</h3><p class="body">${retreat ? '無理はしない。道を考え直そう！' : '大丈夫、いったん戻ろう。立て直してからだ！'}</p>${rowButtons([['もう一度挑む'], ['編成を見直す'], ['話一覧へ']])}</div>`);
  bindRow([['', () => hooks.battle(r)], ['', () => hooks.party()], ['', leave]]);
}
/* episodes */
const epTitle = e => `序章 ${e.label}`;
const firstBg = e => { const r = e.lines.find(x => x.d && x.d.bg); return r ? META.bg[r.d.bg[0]] : null; };
function reset() {
  clearTimeout(autoT); clearTimeout(tcTimer); clearTimeout(parT); clearInterval(typing); typing = null;
  idx = -1; st = fresh(); hist = []; logs = []; choices = {}; wait = false;
  stage.querySelectorAll('.pt,.mn').forEach(e => e.remove()); for (const k in els) delete els[k]; for (const k in mels) delete mels[k];
  bgKey = null; riftKey = ''; clearPersistFx(); rcOff(); hidePanel(); clearChoices(); closeOv();
  box.className = 'off'; nameEl.textContent = ''; msgEl.textContent = '';
}
/* 題の弧が、そのまま台詞の枠の位置まで下りてくる */
function settle() {
  if (!reduced) box.animate([{transform: 'translateY(calc(100% - 42cqh))'}, {transform: 'none'}], {duration: 650, easing: 'ease-out'});
}
let runNo = 0, paused = false, onShown = null;
/* 画面が隠れているあいだは物語を進めない。戻ったときに続きから動かす */
const shown = () => paused ? new Promise(r => { onShown = r; }) : Promise.resolve();
async function start(n, {line = null, ch = {}, readOnly = false} = {}) {
  const e = EPS.find(x => x.n === n); if (!e) return false;
  const run = ++runNo; paused = false; onShown = null;
  replay = readOnly; ep = e; L = e.lines; reset(); auto = false; $('#bAuto').setAttribute('aria-pressed', 'false');
  if (n === 1) st.named = false;
  $('#eptxt').textContent = epTitle(e);
  mode = 'title'; render(true);
  const loading = Promise.all(assetsOf(e).map(load));
  let at = line ? L.findIndex(x => x.id === line) : -1;
  if (line && at < 0) { const no = +String(line).split('-')[1]; at = L.findIndex(x => +x.id.split('-')[1] >= no); }   // 行が無くなっていたら、すぐ後の行から
  if (at > 0) {
    tc.className = 'on'; tc.style.backgroundImage = 'none'; tc.querySelector('.ac').textContent = ''; tc.querySelector('.no').textContent = epTitle(e); tc.querySelector('.tt').textContent = 'つづきから'; tc.querySelector('.ld').textContent = '読み込み中…';
    await Promise.race([loading, sleep(8000)]); await shown();
    if (run !== runNo) return false;
    tc.className = ''; mode = 'play'; choices = {...ch}; fastTo(at); return true;
  }
  const bg = firstBg(e);
  tc.style.backgroundImage = bg ? `url("${bg}")` : 'none';
  tc.querySelector('.ac').textContent = e.act || '';
  tc.querySelector('.no').textContent = epTitle(e);
  tc.querySelector('.tt').textContent = e.title;
  tc.querySelector('.ld').textContent = '';
  tc.className = 'on show';
  hooks.scene({ep: e.n, row: null, bg: null, filter: '', recall: false, mons: []});
  let closed = false;
  const close = async () => {
    if (closed || run !== runNo) return; closed = true; clearTimeout(tcTimer);
    tc.querySelector('.ld').textContent = '読み込み中…';
    await Promise.race([loading, sleep(8000)]); await shown();
    if (run !== runNo) return;
    tc.className = 'on hide';
    setTimeout(async () => { await shown(); if (run !== runNo) return; tc.className = ''; mode = 'play'; next(); settle(); }, reduced ? 0 : 480);
  };
  tc.onclick = e2 => { e2.stopPropagation(); close(); };
  await Promise.race([loading, sleep(2600)]); await shown();
  if (run === runNo && !closed) tcTimer = setTimeout(close, 1900);
  return true;
}
function passed(r) {
  if (r.t === 'say') logLine(lineName(r), dispText(r), ''); else if (r.t === 'scene' || r.t === 'narr') logLine('', logText(r), 'n');
  else if (r.t === 'choice' && choices[r.id]) logLine(st.named ? pname() : '？？？', fill(choices[r.id]), 'c');
}
function fastTo(target) {
  let i = -1;
  for (;;) {
    const j = nextIndex(i);
    if (j >= target || j >= L.length) break;
    hist.push({i: j, snap: clone(st), logLen: logs.length});
    const r = L[j]; apply(r); if (!r.inb) st.inb = null; passed(r);
    if (ACTION.has(r.t)) hist = [];
    i = j;
  }
  idx = i; if (i >= 0 && L[target] && L[target].t === 'choice') still(L[i]);
  play(Math.min(target, L.length - 1));
}
function endEp() {
  wait = true; clearTimeout(autoT); box.classList.add('off'); render();
  const nx = EPS.find(x => x.n === ep.n + 1), done = ep;
  const finish = reward => {
    mode = 'end';
    const got = [reward && reward.coins ? `コイン +${reward.coins.toLocaleString('ja-JP')}` : '', reward && reward.exp ? `EXP +${reward.exp.toLocaleString('ja-JP')}` : ''].filter(Boolean).join('　');
    const list = nx ? [['次の話へ', () => hooks.openEpisode(nx.n)], ['話一覧へ', leave]] : [[replay ? '話一覧へ' : '拠点へ', () => replay ? leave() : hooks.home()], ...(replay ? [] : [['話一覧へ', leave]])];
    if (nx) openPanel(`<div class="card" style="text-align:center"><p class="act-k">${esc(epTitle(done))}「${esc(done.title)}」</p><h3>${replay ? 'おわり' : '完了'}</h3>${got ? `<p class="body" style="margin:0 0 4px">${got}</p>` : ''}<p class="body">次は ${esc(epTitle(nx))}「${esc(nx.title)}」</p>${rowButtons(list)}</div>`);
    else openPanel(`<div class="win"><div class="rays"></div><div class="w" style="font-size:clamp(36px,13cqw,64px)">序章 完</div><div class="s">偽りの世界と本当の愛</div>${got ? `<div class="s">${got}</div>` : ''}${rowButtons(list)}</div>`);
    bindRow(list);
  };
  if (replay) return finish(null);
  const attempt = () => hooks.complete(done.n, finish, () => {
    openPanel(`<div class="card" style="text-align:center"><h3>保存できませんでした</h3><p class="body">もう一度お試しください。ここまでの進み具合は失われません。</p>${rowButtons([['保存を再試行']])}</div>`);
    bindRow([['', attempt]]);
  });
  attempt();
}
function back() {
  if (hist.length < 2) return;
  hist.pop(); const h = hist[hist.length - 1];
  st = clone(h.snap); logs.length = h.logLen;
  closeOv(); mode = 'play'; wait = false;
  play(h.i, true);
}
/* 飛ばして選択肢に着いたとき、直前の1行を枠に出しておく */
function still(r) {
  if (!['say', 'narr', 'scene'].includes(r.t)) return;
  const t = dispText(r);
  box.className = (r.t === 'say' ? (['player', 'memory', 'inner', 'system'].includes(r.kind) ? r.kind : 'char') : r.t) + ' done';
  nameEl.textContent = r.t === 'say' ? lineName(r) : ''; typedText = t; msgEl.textContent = t;
}
function skipFwd() {
  if (rcGo) rcGo();
  if (mode !== 'play' || wait) return;
  if (typing) done();
  const idx0 = idx; let i = idx;
  for (;;) {
    const j = nextIndex(i);
    if (j >= L.length) { idx = i; render(); endEp(); return; }
    const r = L[j];
    if (r.t === 'choice' || ACTION.has(r.t)) { if (r.t === 'choice' && i !== idx0) still(L[i]); play(j); return; }
    hist.push({i: j, snap: clone(st), logLen: logs.length});
    apply(r); if (!r.inb) st.inb = null; passed(r);
    i = j; idx = j;
  }
}
/* overlays */
function closeOv() { ov.className = ''; ov.innerHTML = ''; if (mode === 'ov') mode = 'play'; }
function openLog() {
  if (!ep || !['play', 'ov'].includes(mode)) return;
  clearTimeout(autoT);
  ov.className = 'on logv';
  ov.innerHTML = `<div class="ovh"><h2>ログ</h2><div class="row"><button class="tb" type="button" id="oBack">1つ戻る</button><button class="tb" type="button" id="oClose">閉じる</button></div></div><div class="ovb">${logs.map(l => `<div class="lg ${l.k}"><div class="lt">${l.n ? `<b>${esc(l.n)}</b>` : ''}<span>${esc(l.t)}</span></div></div>`).join('') || '<p class="lg n"><span>まだ台詞がありません。</span></p>'}</div>`;
  const b = ov.querySelector('.ovb'); b.scrollTop = b.scrollHeight;
  $('#oClose').onclick = closeOv; $('#oBack').onclick = back;
  $('#oBack').disabled = hist.length < 2;
  mode = 'ov';
}
function openMenu() {
  if (!ep || !['play', 'ov'].includes(mode)) return;
  clearTimeout(autoT);
  const practice = !replay && hooks.canSkipPractice();
  ov.className = 'on';
  ov.innerHTML = `<div class="ovh"><h2>メニュー</h2><div class="row"><button class="tb" type="button" id="oClose">閉じる</button></div></div><div class="ovb">
  <div class="set"><h4>文字の速さ</h4><div class="seg">${[[50, '遅い'], [30, '普通'], [14, '速い'], [0, '瞬時']].map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${prefs.speed === v}">${t}</button>`).join('')}</div></div>
  ${ep.n > 1 ? `<div class="set"><h4>主人公の名前</h4><form class="namebox" id="mName" style="display:flex;gap:2cqw;align-items:center"><input style="flex:1" maxlength="20" autocomplete="off" aria-label="主人公の名前" value="${esc(hooks.playerName() || '')}"><button class="tb" type="submit" style="flex:none">変える</button></form></div>` : ''}
  ${practice ? '<div class="set"><h4>操作の練習</h4><p class="lg n"><span>第6話までの操作の練習を飛ばし、そこで受け取る仲間と報酬を先に受け取ります。物語はこのまま続きます。</span></p><button class="gbtn sub" type="button" id="mSkip" style="width:100%;margin:0">操作の練習を飛ばす</button></div>' : ''}
  <div class="set"><button class="gbtn sub" type="button" id="mLeave" style="width:100%;margin:0">話一覧へ戻る</button></div></div>`;
  $('#oClose').onclick = closeOv;
  ov.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
    prefs.speed = +b.dataset.v; savePrefs();
    b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  if ($('#mName')) $('#mName').onsubmit = e => { e.preventDefault(); const v = e.target.querySelector('input').value.trim(); if (v && hooks.saveName(v)) e.target.querySelector('button').textContent = '変えました'; };
  if ($('#mSkip')) $('#mSkip').onclick = () => hooks.skipPractice(ok => { if (ok) { closeOv(); if (wait && L[idx]) show(L[idx]); } });
  $('#mLeave').onclick = leave;
  mode = 'ov';
}
function leave() { report(true); stop(); hooks.leave(); }
/* 画面を離れる：文字送りと自動送りを止める。中身は残すので、戻ったら続きから見える */
function pause() { paused = true; auto = false; $('#bAuto').setAttribute('aria-pressed', 'false'); clearTimeout(autoT); clearTimeout(tcTimer); if (typing) done(); }
function stop() { runNo++; if (!ep) return; reset(); mode = 'off'; ep = null; L = []; }
scr.addEventListener('click', e => {
  if (e.target.closest('button,input,form,#ov,#rc,#tc')) return;
  if (mode !== 'play') return;
  if (typing) { done(); return; }
  if (!wait) { hooks.sound('advance'); next(); }
});
host.addEventListener('keydown', e => {
  if (e.target !== host || !['Enter', ' '].includes(e.key) || root.activeElement) return;
  e.preventDefault(); if (typing) done(); else next();
});
$('#bLog').onclick = e => { e.stopPropagation(); openLog(); };
$('#bAuto').onclick = e => { e.stopPropagation(); auto = !auto; e.currentTarget.setAttribute('aria-pressed', auto); if (auto && mode === 'play' && !typing && !wait) next(); };
$('#bSkip').onclick = e => { e.stopPropagation(); skipFwd(); };
$('#bMenu').onclick = e => { e.stopPropagation(); openMenu(); };
let rz = 0;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (st && ep && scr.clientWidth) render(true); }, 80); });
return {start, proceed, pause, stop, report, showGuideCard, showTaskCard, showDefeat,
  refresh: () => { paused = false; if (st && ep && scr.clientWidth) render(true); if (onShown) { const f = onShown; onShown = null; f(); } if (mode === 'title' && ep && !tc.classList.contains('hide') && tc.onclick && tc.classList.contains('show')) { clearTimeout(tcTimer); tcTimer = setTimeout(() => tc.onclick({stopPropagation() {}}), 1900); } },
  showRow: () => { if (ep && L[idx]) { hidePanel(); show(L[idx]); } },
  current: () => ep ? {ep: ep.n, row: L[idx] || null, replay, mode, ch: choices} : null};
}
