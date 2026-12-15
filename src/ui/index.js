// Game UI (DOM in #ui): HUD, title, blessing cards, results, toasts, damage numbers, marker.
// All updates are change-driven (cached values) so the per-frame cost is a few style writes.
import { CSS } from './styles.js';
import { RARITY } from '../game/blessings.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createUI(game) {
  const { ctx } = game;
  const { THREE } = ctx;
  if (!document.getElementById('rk-ui-css')) { const st = document.createElement('style'); st.id = 'rk-ui-css'; st.textContent = CSS; document.head.appendChild(st); }
  const host = document.getElementById('ui') || document.body;
  const root = h('div', ctx.capture ? 'rk cap' : 'rk');
  // the touch UI lives in #ui too; keep ours underneath it so its buttons stay on top
  host.insertBefore(root, host.firstChild);

  // ---------------- HUD
  const hud = h('div', 'rk-hud rk-hide');
  const vig = h('div', 'rk-vig'), flashEl = h('div', 'rk-flash'), desat = h('div', 'rk-desat'), dvig = h('div', 'rk-dvig');
  root.append(desat, dvig, vig, hud, flashEl);
  const isTouchDev = (navigator.maxTouchPoints || 0) > 0 || matchMedia('(pointer: coarse)').matches;
  const tl = h('div', 'rk-tl');
  const lv = h('div', 'rk-lv', '<b>1</b><i>LV</i>');
  const bars = h('div', 'rk-bars');
  const hpBar = h('div', 'rk-bar rk-hp', '<div class="lag"></div><div class="f"></div>');
  const xpBar = h('div', 'rk-bar rk-xp', '<div class="f"></div>');
  const meta = h('div', 'rk-meta', '<span class="hpn">100 / 100</span><span class="rk-dodge ready"><i class="pip"></i><span class="ko">회피</span></span>');
  const blessRow = h('div', 'rk-blessrow');
  bars.append(hpBar, xpBar, meta, blessRow);
  tl.append(lv, bars);
  const tr = h('div', 'rk-tr');
  const shardsEl = h('div', 'rk-panel rk-shards', '<span class="lbl ko">빛 조각</span><i class="gem"></i><b>0</b>');
  const obj = h('div', 'rk-panel rk-obj', '<div class="row"><span class="t ko">석등 0/3</span><span class="rk-lan"><i></i><i></i><i></i></span></div><div class="sub ko"></div>');
  tr.append(shardsEl, obj);
  const boss = h('div', 'rk-boss rk-hide', '<div class="nm"><span class="ko">일식의 수호자</span><span class="en">Guardian of the Eclipse</span></div><div class="orn"><div class="rk-bar"><div class="lag"></div><div class="f"></div><i class="notch"></i></div></div>');
  const marker = h('div', 'rk-marker rk-hide', '<i class="a"></i><i class="d"></i><span class="m"></span>');
  const prompt = h('div', 'rk-prompt ko rk-hide');
  const toastEl = h('div', 'rk-toast rk-hide');
  const fin = h('div', 'rk-fin rk-hide', '<span class="k">J</span><span class="ko">처단</span><span class="en">Finisher</span>');
  const callEl = h('div', 'rk-call');
  hud.append(tl, tr, boss, marker, prompt, toastEl, fin, callEl);
  let atkBtn = null;
  const dmgLayer = h('div', '');
  hud.append(dmgLayer);
  const q = (el, s) => el.querySelector(s);
  const hpF = q(hpBar, '.f'), hpLag = q(hpBar, '.lag'), xpF = q(xpBar, '.f'), hpN = q(meta, '.hpn'), dodgeEl = q(meta, '.rk-dodge'), pip = q(meta, '.pip');
  const lvB = q(lv, 'b'), shardB = q(shardsEl, 'b'), objT = q(obj, '.t'), objSub = q(obj, '.sub'), lanI = obj.querySelectorAll('.rk-lan i');
  const bossF = q(boss, '.f'), bossLag = q(boss, '.lag'), markerA = q(marker, '.a'), markerM = q(marker, '.m');

  // ---------------- damage numbers (pooled)
  const nums = [];
  for (let i = 0; i < 14; i++) { const e = h('div', 'rk-dmg'); e.style.opacity = '0'; dmgLayer.appendChild(e); nums.push({ e, t: 9, x: 0, y: 0, z: 0, dx: 0, tg: null, ox: 0, oy: 0, oz: 0, lift: 0, ls: 0, big: 0 }); }
  let numI = 0;
  const v3 = new THREE.Vector3();

  // ---------------- screens
  let screen = null;
  const isTouch = isTouchDev;
  function clearScreen() { if (screen) { const s = screen; s.classList.add('rk-hide'); setTimeout(() => s.remove(), 700); screen = null; } }

  function showTitle(onStart) {
    clearScreen();
    const s = h('div', 'rk-screen rk-title');
    s.innerHTML = `
      <div class="top"><div class="rk-sunmark"></div><h1 class="ko">흑일의 기사</h1><div class="sub">Knight of the Black Sun</div><div class="rk-rule"><i></i></div></div>
      <div class="bottom"><div class="btn-wrap"><button class="rk-btn focus"><span class="ko">시작하기</span><span class="en">Start</span></button></div>
      <div class="rk-hints ko">${isTouch ? '<span>왼쪽 · 이동</span><span>오른쪽 · 시점</span><span>버튼 · 베기 / 회피</span>' : '<span><kbd>WASD</kbd> 이동</span><span><kbd>Shift</kbd> 달리기</span><span><kbd>J</kbd> <kbd>클릭</kbd> 베기</span><span><kbd>Space</kbd> 회피</span><span><kbd>E</kbd> 석등</span>'}</div></div>`;
    const go = (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); onStart(); };
    s.addEventListener('pointerdown', go);
    root.appendChild(s); screen = s;
  }

  let cardState = null;
  function showCards(choices, stacks, level, onPick) {
    clearScreen();
    const s = h('div', 'rk-screen rk-cards');
    const head = h('div', 'head', `<span class="lvl">LEVEL ${level}</span><span class="ko">축복을 선택하라</span><span class="en">Choose a blessing</span>`);
    const row = h('div', 'rk-row');
    const cards = choices.map((b, i) => {
      const n = stacks[b.id] || 0;
      let pips = '';
      for (let k = 0; k < b.max; k++) pips += `<i class="${k < n ? 'on' : k === n ? 'new' : ''}"></i>`;
      const c = h('div', `rk-card r${b.rarity}`, `<span class="key">${i + 1}</span><div class="rk-seal">${b.glyph}</div><div class="rar ko">${RARITY[b.rarity].ko} · ${RARITY[b.rarity].en}</div>
        <div class="nm ko">${b.ko}</div><div class="nmen en">${b.en}</div><div class="ds ko">${b.dko}</div><div class="dsen en">${b.den}</div><div class="pips">${pips}</div>`);
      c.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); pick(i); });
      c.addEventListener('pointerenter', () => select(i));
      row.appendChild(c);
      return c;
    });
    s.append(head, row);
    root.appendChild(s); screen = s;
    cardState = { cards, sel: -1, onPick, openT: 0, done: false };
    function select(i) { if (!cardState) return; cardState.sel = i; cards.forEach((c, k) => c.classList.toggle('sel', k === i)); }
    function pick(i) {
      if (!cardState || cardState.done || cardState.openT < 0.45) return;
      cardState.done = true;
      cards.forEach((c, k) => c.classList.add(k === i ? 'pick' : 'fade'));
      const cb = cardState.onPick;
      cardState.pickIndex = i;
      if (ctx.capture) cb(i); else setTimeout(() => cb(i), 380);
    }
    cardState.select = select; cardState.pick = pick;
  }
  // keyboard for cards (1/2/3, arrows + Enter) and title (Enter / Space)
  addEventListener('keydown', (e) => {
    if (cardState && !cardState.done) {
      if (e.code === 'Digit1' || e.code === 'Numpad1') cardState.pick(0);
      else if (e.code === 'Digit2' || e.code === 'Numpad2') cardState.pick(1);
      else if (e.code === 'Digit3' || e.code === 'Numpad3') cardState.pick(2);
      else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp' || e.code === 'KeyA') cardState.select(Math.max(0, cardState.sel - 1));
      else if (e.code === 'ArrowRight' || e.code === 'ArrowDown' || e.code === 'KeyD') cardState.select(Math.min(cardState.cards.length - 1, cardState.sel + 1));
      else if ((e.code === 'Enter' || e.code === 'Space') && cardState.sel >= 0) cardState.pick(cardState.sel);
    } else if (titleCb && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyJ')) { const cb = titleCb; titleCb = null; cb(); }
    else if (retryCb && (e.code === 'Enter' || e.code === 'KeyR')) { const cb = retryCb; retryCb = null; cb(); }
  });
  let titleCb = null, retryCb = null;

  // victory light returns FROM the eclipse: the rays and the corona sit on the sky's black sun
  let dawnEl = null;
  const sunV = new ctx.THREE.Vector3();
  function placeDawn() {
    if (!dawnEl || !dawnEl.isConnected) { dawnEl = null; return; }
    const W = game.world, cam = ctx.camera;
    let x = 50, y = 16, onSky = false;
    if (W && W.sunDirection) {
      sunV.copy(W.sunDirection).normalize().multiplyScalar(1000).add(cam.position).project(cam);
      if (sunV.z < 1 && Math.abs(sunV.x) < 1.1 && Math.abs(sunV.y) < 1.1) { x = (sunV.x * 0.5 + 0.5) * 100; y = (-sunV.y * 0.5 + 0.5) * 100; onSky = true; }
    }
    dawnEl.style.left = x.toFixed(2) + '%'; dawnEl.style.top = y.toFixed(2) + '%';
    dawnEl.classList.toggle('off', !onSky);
  }
  function showResults(kind, data, onRetry) {
    clearScreen();
    const s = h('div', 'rk-screen rk-results');
    const win = kind === 'victory';
    const bl = data.blessings.length
      ? data.blessings.map((b) => `<span class="s"><b>${b.glyph}</b><span class="ko">${b.ko}${b.n > 1 ? ` ${'Ⅰ Ⅱ Ⅲ Ⅳ Ⅴ'.split(' ')[b.n - 1]}` : ''}</span></span>`).join('')
      : '<span class="none ko">받은 축복 없음</span>';
    s.classList.toggle('win', win);
    s.innerHTML = `${win ? '<div class="rk-dawn"><i class="rays"></i><i class="corona"></i><i class="glint"></i></div>' : ''}<div class="rk-res ${win ? 'win' : 'def'}">
      <h2 class="ko">${win ? '일식이 걷혔다' : '쓰러졌다'}</h2><span class="en">${win ? 'The eclipse is broken · light returns' : 'You have fallen'}</span>
      <div class="rk-grid"><div><b>${fmtTime(data.time)}</b><span class="ko">시간</span></div><div><b>${data.kills}</b><span class="ko">처치</span></div><div><b>${data.shards}</b><span class="ko">빛 조각</span></div><div><b>${data.level}</b><span class="ko">레벨</span></div></div>
      <div class="bl">${bl}</div>
      <button class="rk-btn focus"><span class="ko">${win ? '새 여정' : '다시 도전'}</span><span class="en">${win ? 'New run' : 'Retry'}</span></button></div>`;
    q(s, '.rk-btn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); const cb = retryCb; retryCb = null; cb?.(); });
    root.appendChild(s); screen = s;
    dawnEl = win ? q(s, '.rk-dawn') : null;
    placeDawn();
    hud.style.opacity = '0.3';
    retryCb = onRetry;
  }

  const easeOutQ = (t) => 1 - (1 - Math.min(1, t)) * (1 - Math.min(1, t));
  // ---------------- toast / flash / vignette
  let toastT = 0, flashA = 0, flashDecay = 3, vigA = 0, callT = -1, deathT = 0;
  function toast(ko, en, dur = 2.6, low = false) {
    toastEl.innerHTML = `<span class="ko">${ko}</span>${en ? `<span class="en">${en}</span>` : ''}<div class="rule"></div>`;
    toastEl.classList.toggle('low', !!low);
    toastEl.classList.remove('rk-hide'); toastT = dur;
  }
  // short centre callout (perfect dodge / execution): pops in, drifts up, fades (CSS animation)
  function callout(ko, en, kind = '') {
    callEl.innerHTML = `<span class="ko">${ko}</span>${en ? `<span class="en">${en}</span>` : ''}`;
    callEl.className = `rk-call ${kind}`;
    callT = 0;
  }
  function flash(strength = 0.6, decay = 3, color = '#fff4dc') { flashA = Math.max(flashA, strength); flashDecay = decay; flashEl.style.background = color; }

  // ---------------- cached HUD state
  const C = {};
  const set = (k, v, fn) => { if (C[k] !== v) { C[k] = v; fn(v); } };
  let lagHp = 1, lagBoss = 1, shownLevel = 1, bossLayoutT = 0;
  let blessKey = '';

  function setState(s) {
    const showHud = game.visible && (s === 'playing' || s === 'boss' || s === 'upgrade' || s === 'victory' || s === 'defeat');
    hud.classList.toggle('rk-hide', !showHud);
    hud.style.opacity = s === 'upgrade' ? '0.35' : '';
    if (s !== 'upgrade') cardState = null;
    if (s === 'playing' || s === 'boss') clearScreen();
    if (s !== 'title') titleCb = null;
  }

  function update(dt) {
    const st = game.state;
    const run = game.run, cb = game.combat.st, stats = game.stats;
    if (cardState) {
      cardState.openT += dt;
      // gamepad / stick navigation via the shared input state
      const mx = game.input.move?.x || 0;
      const edge = mx > 0.6 ? 1 : mx < -0.6 ? -1 : 0;
      if (edge && edge !== cardState.lastEdge) cardState.select(clamp(cardState.sel + edge, 0, cardState.cards.length - 1));
      cardState.lastEdge = edge;
      const pr = game.input.pressed;
      if (pr && (pr.has('dodge') || pr.has('attack') || pr.has('interact')) && cardState.sel >= 0 && game.input.device === 'gamepad') cardState.pick(cardState.sel);
    }
    if (titleCb && game.input.pressed && game.input.device === 'gamepad' && (game.input.pressed.has('dodge') || game.input.pressed.has('attack'))) { const f = titleCb; titleCb = null; f(); }
    if (retryCb && game.input.pressed && game.input.device === 'gamepad' && game.input.pressed.has('dodge')) { const f = retryCb; retryCb = null; f(); }

    // HP
    const hpK = Math.max(0, cb.hp) / stats.maxHp;
    set('hp', Math.round(hpK * 1000), () => { hpF.style.transform = `scaleX(${hpK})`; hpBar.classList.toggle('low', hpK < 0.3); });
    // damage trail: drains faster the larger the gap, and snaps away on death
    lagHp = hpK <= 0 || st === 'defeat' ? hpK : Math.max(hpK, lagHp - dt * (0.6 + 2.5 * (lagHp - hpK))); if (lagHp < hpK) lagHp = hpK;
    set('hpLag', Math.round(lagHp * 500), () => { hpLag.style.transform = `scaleX(${lagHp})`; });
    set('hpN', `${Math.ceil(Math.max(0, cb.hp))} / ${stats.maxHp}`, (v) => { hpN.textContent = v; });
    const xpK = run.xp / Math.max(1, game.xpNeed());
    set('xp', Math.round(xpK * 500), () => { xpF.style.transform = `scaleX(${Math.min(1, xpK)})`; });
    set('lv', run.level, (v) => { lvB.textContent = v; if (v > shownLevel) { lv.classList.remove('up'); void lv.offsetWidth; lv.classList.add('up'); } shownLevel = v; });
    const dk = game.combat.dodgeReady;
    set('dodge', Math.round(dk * 20), () => { pip.style.setProperty('--k', `${Math.round(dk * 100)}%`); dodgeEl.classList.toggle('ready', dk >= 1); });
    set('shards', run.shardsTotal, (v) => { shardB.textContent = v; shardsEl.classList.remove('bump'); void shardsEl.offsetWidth; shardsEl.classList.add('bump'); });
    const keyB = run.blessings.map((b) => b.id + (game.stacks[b.id] || 0)).join(',');
    if (keyB !== blessKey) {
      blessKey = keyB;
      blessRow.innerHTML = run.blessings.map((b) => `<span class="s r${b.rarity}">${b.glyph}${game.stacks[b.id] > 1 ? `<sup>${game.stacks[b.id]}</sup>` : ''}</span>`).join('');
    }

    // objective
    const L = game.lanterns;
    const lit = L.litCount();
    let objText, sub, go = false;
    if (st === 'boss' || game.bossStarted) {
      objText = '일식의 수호자'; sub = game.bossFightOn ? '수호자를 쓰러뜨려라' : '누각 앞으로 가라'; go = !game.bossFightOn;
    } else {
      objText = `석등 ${lit}/3`;
      const need = L.required();
      if (run.shardsTotal >= need) { sub = L.channeling ? '빛을 모으는 중…' : '석등을 밝혀라'; go = true; }
      else sub = `빛 조각 ${run.shardsTotal} / ${need}`;
    }
    set('objT', objText, (v) => { objT.textContent = v; });
    set('objS', sub, (v) => { objSub.textContent = v; });
    set('objGo', go, (v) => objSub.classList.toggle('go', v));
    set('lan', lit, (v) => lanI.forEach((e, i) => e.classList.toggle('on', i < v)));

    // lantern prompt badge, anchored above the lantern's roof (never over the knight)
    const ch = L.channeling;
    const pv = ch ? 1 : L.nearLocked ? 2 : 0;
    set('prompt', pv, (v) => {
      prompt.classList.toggle('rk-hide', v === 0);
      prompt.classList.toggle('locked', v === 2);
      if (v === 1) prompt.innerHTML = `<span class="k">E</span><span class="tx">석등에 빛을 모으는 중<small class="en">hold E to light faster</small></span>`;
      if (v === 2) prompt.innerHTML = `<span class="k lk"></span><span class="tx">빛 조각이 부족하다<small class="en">gather more light shards · ${run.shardsTotal} / ${L.required()}</small></span>`;
    });
    if (pv === 2) set('promptN', run.shardsTotal, () => { const sm = prompt.querySelector('small'); if (sm) sm.textContent = `gather more light shards · ${run.shardsTotal} / ${L.required()}`; });
    if (pv) {
      let pl = null;
      for (const l of L.list) if (!l.lit && l.near) { pl = l; break; }
      if (pl) {
        v3.set(pl.pos.x, pl.pos.y + 3.05, pl.pos.z).project(ctx.camera);
        const ok = v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
        // keep the badge clear of the corner HUD and the touch controls
        const sx = clamp((v3.x * 0.5 + 0.5) * innerWidth, innerWidth * 0.26, innerWidth * 0.74), sy = clamp((-v3.y * 0.5 + 0.5) * innerHeight, innerHeight * 0.24, innerHeight * 0.6);
        prompt.style.transform = ok ? `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-100%) scale(var(--hz))` : `translate3d(${(innerWidth / 2).toFixed(1)}px,${(innerHeight * 0.3).toFixed(1)}px,0) translate(-50%,-100%) scale(var(--hz))`;
      }
    }

    // finisher available: key prompt on desktop, glowing attack button on touch
    const finOn = !!(game.combat && game.combat.finisherReady) && (st === 'playing' || st === 'boss');
    set('fin', finOn, (v) => {
      const touch = game.input.device === 'touch' || (isTouchDev && game.input.device !== 'keyboard' && game.input.device !== 'gamepad');
      fin.classList.toggle('rk-hide', !v || touch);
      if (!atkBtn || !atkBtn.isConnected) atkBtn = document.querySelector('.rk-btn[data-action="attack"]');
      if (atkBtn) atkBtn.classList.toggle('rk-finglow', v);
      if (v) q(fin, '.k').textContent = game.input.device === 'gamepad' ? 'X' : 'J';
    });

    // boss bar
    const B = game.bossActiveOrDying();
    const showBoss = !!B && game.bossFightOn;
    set('bossOn', showBoss, (v) => { boss.classList.toggle('rk-hide', !v); hud.classList.toggle('bossfight', v); bossLayoutT = 0; });
    if (showBoss) {
      // keep the boss bar clear of the knight's bars at every HUD scale: it spans the free space to
      // the right of the top-left block (the objective column is hidden during the fight)
      bossLayoutT -= dt;
      if (bossLayoutT <= 0) {
        bossLayoutT = 0.5;
        const W = innerWidth, portrait = W < 640 && innerHeight > W;
        if (portrait) { boss.style.left = ''; boss.style.width = ''; boss.style.transform = ''; }
        else {
          const tlR = tl.getBoundingClientRect().right, pad = Math.max(12, W * 0.022);
          const left = tlR + Math.max(24, W * 0.03), right = W - pad;
          const w = Math.min(620, right - left);
          boss.style.width = `${Math.max(160, w).toFixed(0)}px`;
          boss.style.left = `${(left + (right - left - w) / 2).toFixed(0)}px`;
          boss.style.transform = 'none';
        }
      }
      const k = Math.max(0, B.hp) / Math.max(1, B.maxHp);
      set('bossHp', Math.round(k * 1000), () => { bossF.style.transform = `scaleX(${k})`; });
      lagBoss = k <= 0 || st === 'victory' ? k : Math.max(k, lagBoss - dt * (0.35 + 2 * (lagBoss - k)));
      set('bossLag', Math.round(lagBoss * 500), () => { bossLag.style.transform = `scaleX(${lagBoss})`; });
    } else lagBoss = 1;

    // direction marker
    const tgt = game.markerTarget();
    if (tgt && (st === 'playing' || st === 'boss')) {
      const cam = ctx.camera;
      const W = innerWidth, H = innerHeight;
      v3.set(tgt.x, tgt.y + 2.6, tgt.z).project(cam);
      const behind = v3.z > 1;
      let x = v3.x, y = v3.y;
      if (behind) { x = -x; y = -y; }
      const onScreen = !behind && Math.abs(x) < 0.86 && Math.abs(y) < 0.8;
      let sx, sy, ang = 0;
      if (onScreen) { sx = (x * 0.5 + 0.5) * W; sy = (-y * 0.5 + 0.5) * H; }
      else {
        // clamp to an inset ellipse around the screen centre
        const a = Math.atan2(-y * H, x * W) ;
        const rx = W * 0.42, ry = H * 0.36;
        sx = W / 2 + Math.cos(a) * rx; sy = H / 2 + Math.sin(a) * ry;
        ang = a + Math.PI / 2;
      }
      const p = game.player.position;
      const dist = Math.round(Math.hypot(tgt.x - p.x, tgt.z - p.z));
      const hideNear = dist < 4;
      marker.classList.toggle('rk-hide', hideNear);
      marker.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0)`;
      markerA.style.display = onScreen ? 'none' : '';
      markerA.style.transform = `rotate(${ang.toFixed(3)}rad)`;
      set('mdist', dist, (v) => { markerM.textContent = `${v}m`; });
    } else marker.classList.add('rk-hide');

    // damage numbers
    for (const n of nums) {
      if (n.t > 1) continue;
      n.t += dt * 1.55; // ~0.65 s
      // pinned to the struck enemy (follows its knockback); a short rise, then fade
      if (n.tg && n.tg.alive !== false) { n.x = n.tg.x + n.ox; n.y = n.tg.y + n.oy; n.z = n.tg.z + n.oz; }
      v3.set(n.x, n.y + easeOutQ(n.t) * 0.32, n.z).project(ctx.camera);
      if (v3.z > 1 || n.t > 1) { n.e.style.opacity = '0'; continue; }
      // a newer hit on the same target pushes the older numbers up a row (eased, never overprinting)
      n.ls += (n.lift - n.ls) * Math.min(1, dt * 18);
      const sx = (v3.x * 0.5 + 0.5) * innerWidth + n.dx * 8, sy = (-v3.y * 0.5 + 0.5) * innerHeight - n.ls * (n.big ? 38 : 31);
      // pop: overshoot then settle, then a gentle shrink as it fades
      const sc = n.t < 0.07 ? 0.6 + n.t * 13 : n.t < 0.2 ? 1.5 - (n.t - 0.07) * 3.85 : 1 - Math.max(0, n.t - 0.7) * 0.4;
      n.e.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) translate(-50%,-50%) scale(${sc.toFixed(2)})`;
      n.e.style.opacity = String(Math.min(1, n.t * 14, (1 - n.t) * 3).toFixed(2));
    }

    if (dawnEl) placeDawn();
    // toast, flash, damage vignette
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.add('rk-hide'); }
    // callout animation on sim time (deterministic in captures): pop in, hold, drift up, fade
    if (callT >= 0) {
      callT += dt;
      const k = callT / 1.05;
      if (k >= 1) { callT = -1; callEl.style.opacity = '0'; }
      else {
        const sc = k < 0.14 ? 1.35 - 0.35 * (k / 0.14) : 1;
        const op = k < 0.14 ? k / 0.14 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        const ty = k < 0.14 ? -50 : -50 - (k - 0.14) * 35;
        callEl.style.opacity = op.toFixed(3);
        callEl.style.transform = `translate(-50%,${ty.toFixed(1)}%) scale(${sc.toFixed(3)})`;
      }
    }
    if (flashA > 0.001) { flashA = Math.max(0, flashA - dt * flashDecay); flashEl.style.opacity = flashA.toFixed(3); }
    const lowHp = hpK < 0.3 && st !== 'defeat' && (st === 'playing' || st === 'boss') ? 0.25 + 0.12 * Math.sin(ctx.time * 5) : 0;
    vigA = Math.max(lowHp, vigA - dt * 1.6);
    set('vig', Math.round(vigA * 100), () => { vig.style.opacity = vigA.toFixed(2); });
    // death beat (sim time): the world drains of colour and the edges close in over ~1.5 s
    deathT = st === 'defeat' ? deathT + dt : 0;
    const dkk = deathT > 0 ? Math.min(1, deathT / 1.4) : 0, dke = 1 - (1 - dkk) * (1 - dkk) * (1 - dkk); // fast drain, slow settle
    set('death', Math.round(dke * 100), () => { desat.style.opacity = dke.toFixed(2); dvig.style.opacity = dke.toFixed(2); });
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  return {
    root,
    setState, update, toast, flash, callout,
    clearToast() { toastT = 0; toastEl.classList.add('rk-hide'); },
    hurtPulse(k = 0.7) { vigA = Math.max(vigA, k); },
    damageNumber(x, y, z, amount, crit, dot, target = null, heavy = false) {
      const n = nums[numI]; numI = (numI + 1) % nums.length;
      n.x = x; n.y = y; n.z = z; n.t = 0; n.dx = ((numI * 7919) % 13) / 13 - 0.5;
      n.tg = target; if (target) { n.ox = x - target.x; n.oy = y - target.y; n.oz = z - target.z; }
      // stack numbers on the same enemy: the new one pops at the impact, older ones step up a row;
      // anything pushed past the third row hurries its fade
      n.lift = 0; n.ls = 0; n.big = crit ? 1 : 0;
      if (target) for (const o of nums) if (o !== n && o.t < 1 && o.tg === target) {
        o.lift += 1; if (crit) o.big = 1;
        if (o.lift >= 3) o.t = Math.max(o.t, 0.78);
      }
      n.e.className = `rk-dmg${crit ? ' crit' : heavy ? ' heavy' : ''}${dot ? ' dot' : ''}`;
      n.e.textContent = String(Math.round(amount));
    },
    showTitle(onStart) { titleCb = onStart; showTitle(() => { if (titleCb) { const f = titleCb; titleCb = null; f(); } }); },
    showCards, showResults, clearScreen,
    get cards() { return cardState; },
    pickCard(i) { if (cardState) { cardState.openT = 9; cardState.pick(i); } },
    retry() { if (retryCb) { const f = retryCb; retryCb = null; f(); } },
    setVisible(v) { root.style.display = v ? '' : 'none'; },
  };
}
