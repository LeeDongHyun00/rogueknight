// Touch controls: floating left stick (left 45% of the screen), right-side drag look,
// and gold-on-dark action buttons bottom-right. DOM lives in #ui; only the buttons take
// pointer events, everything else passes through to the canvas (which owns stick/look).

const LEFT_FRACTION = 0.45;
const RUN_AT = 0.85;
const DEAD = 0.08;

export function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  try { if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true; } catch {}
  return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
}

const CSS = `
.rk-touch{position:absolute;inset:0;pointer-events:none;display:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;--g:201,161,78;--gl:240,214,138}
.rk-touch.on{display:block}
.rkt-stick{position:absolute;left:0;top:0;width:var(--d);height:var(--d);margin:calc(var(--d)/-2) 0 0 calc(var(--d)/-2);border-radius:50%;
  background:radial-gradient(circle,rgba(8,9,14,.10) 0,rgba(8,9,14,.34) 62%,rgba(8,9,14,.46) 100%);
  box-shadow:inset 0 0 0 1.5px rgba(var(--g),.55),inset 0 0 0 5px rgba(8,9,14,.22),0 0 18px rgba(0,0,0,.35);
  opacity:.26;transition:opacity .25s ease;will-change:transform}
.rkt-stick.live{opacity:1;transition:opacity .08s ease}
.rkt-stick::before{content:"";position:absolute;inset:7.5%;border-radius:50%;border:1px dashed rgba(var(--g),.28)}
.rkt-stick::after{content:"";position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:rgba(var(--g),.5)}
.rkt-stick.run{box-shadow:inset 0 0 0 1.5px rgba(var(--gl),.9),inset 0 0 0 5px rgba(8,9,14,.22),0 0 22px rgba(var(--g),.35)}
.rkt-stick.run::before{border-style:solid;border-color:rgba(var(--gl),.55)}
.rkt-knob{position:absolute;left:50%;top:50%;width:var(--k);height:var(--k);margin:calc(var(--k)/-2) 0 0 calc(var(--k)/-2);border-radius:50%;
  background:radial-gradient(circle at 42% 36%,rgba(var(--gl),.55),rgba(150,112,46,.42) 55%,rgba(40,30,14,.55) 100%);
  box-shadow:inset 0 0 0 1.5px rgba(var(--gl),.8),0 2px 8px rgba(0,0,0,.45);will-change:transform}
.rkt-stick.run .rkt-knob{box-shadow:inset 0 0 0 1.5px rgba(255,236,180,.95),0 0 14px rgba(var(--gl),.6)}
.rk-touch.off .rkt-btns,.rk-touch.off .rkt-stick{display:none}
.rkt-btns{position:absolute;right:calc(env(safe-area-inset-right,0px) + 22px);bottom:calc(env(safe-area-inset-bottom,0px) + 22px);width:0;height:0}
.rkt-btn{position:absolute;right:0;bottom:0;width:var(--s);height:var(--s);border-radius:50%;pointer-events:auto;touch-action:none;
  display:flex;align-items:center;justify-content:center;box-sizing:border-box;
  background:radial-gradient(circle at 50% 34%,rgba(52,44,30,.50),rgba(10,11,17,.62) 70%);
  box-shadow:inset 0 0 0 1.5px rgba(var(--g),.78),inset 0 0 0 5px rgba(8,9,14,.30),inset 0 0 0 6px rgba(var(--g),.22),0 3px 12px rgba(0,0,0,.45);
  -webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);transition:transform .08s ease,box-shadow .12s ease,background .12s ease;-webkit-tap-highlight-color:transparent}
.rkt-btn svg{width:46%;height:46%;stroke:rgba(var(--gl),.92);fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 1px 1px rgba(0,0,0,.6))}
.rkt-btn.down{transform:scale(.92);background:radial-gradient(circle at 50% 40%,rgba(120,92,40,.55),rgba(14,13,16,.7) 72%);
  box-shadow:inset 0 0 0 1.5px rgba(255,232,170,.95),inset 0 0 0 5px rgba(8,9,14,.25),inset 0 0 0 6px rgba(var(--gl),.4),0 0 16px rgba(var(--g),.5)}
.rkt-btn .lbl{position:absolute;bottom:-1.35em;left:50%;transform:translateX(-50%);font-size:10px;letter-spacing:.18em;color:rgba(var(--gl),.6);white-space:nowrap;text-shadow:0 1px 2px #000}
.rkt-btn.ready{box-shadow:0 0 0 1.5px rgba(var(--gl),.95),0 0 18px rgba(214,168,80,.55),inset 0 0 14px rgba(214,168,80,.25);animation:rkReady 1.1s ease-in-out infinite}
.rkt-btn.ready .lbl{color:rgba(var(--gl),.95)}
.rkt-btn.ready .lbl::after{content:" · 처단";color:#f3d08a}
@keyframes rkReady{50%{box-shadow:0 0 0 1.5px rgba(var(--gl),.6),0 0 8px rgba(214,168,80,.3),inset 0 0 8px rgba(214,168,80,.12)}}
`;

const ICONS = {
  // sword: blade, crossguard, grip
  attack: '<svg viewBox="0 0 32 32"><path d="M24.5 4.5 27.5 4.5 27.5 7.5 13 22 10 19Z"/><path d="M8 17.5 14.5 24"/><path d="M11.2 20.8 6 26"/><circle cx="5" cy="27" r="1.2"/></svg>',
  // dodge: motion arcs + arrow
  dodge: '<svg viewBox="0 0 32 32"><path d="M6 21c3-9 11-13 20-11"/><path d="M22 6.5 26.5 10 23 14.5"/><path d="M5 26.5h7"/><path d="M8 23h3"/></svg>',
  // interact: seal/diamond with a point (examine / take)
  interact: '<svg viewBox="0 0 32 32"><path d="M16 4 28 16 16 28 4 16Z"/><circle cx="16" cy="16" r="3.2"/></svg>',
};

export function createTouchUI({ domElement, onLook, onButton, onActivity, listen }) {
  const host = (typeof document !== 'undefined' && document.getElementById('ui')) || document.body;
  if (!document.getElementById('rk-touch-css')) {
    const st = document.createElement('style'); st.id = 'rk-touch-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  const root = document.createElement('div'); root.className = 'rk-touch';
  const stickEl = document.createElement('div'); stickEl.className = 'rkt-stick';
  const knob = document.createElement('div'); knob.className = 'rkt-knob'; stickEl.appendChild(knob);
  const btnWrap = document.createElement('div'); btnWrap.className = 'rkt-btns';
  root.append(stickEl, btnWrap);
  host.appendChild(root);

  // ----- layout -----
  let R = 56, ghost = { x: 120, y: 400 };
  const btns = {};
  const BTN_DEF = [
    { name: 'attack', label: '베기', size: 1.0, aria: '공격' },
    { name: 'dodge', label: '회피', size: 0.76, aria: '회피' },
    { name: 'interact', label: '조사', size: 0.64, aria: '상호작용' },
  ];
  for (const d of BTN_DEF) {
    const b = document.createElement('div');
    b.className = 'rkt-btn'; b.setAttribute('role', 'button'); b.setAttribute('aria-label', d.aria); b.dataset.action = d.name;
    b.innerHTML = ICONS[d.name] + `<span class="lbl">${d.label}</span>`;
    btnWrap.appendChild(b);
    btns[d.name] = { el: b, def: d, ids: new Set() };
  }
  function layout() {
    const w = innerWidth, h = innerHeight, m = Math.min(w, h);
    const k = Math.max(0.78, Math.min(1.2, m / 400));
    R = Math.round(Math.max(46, Math.min(72, m * 0.13)));
    root.style.setProperty('--d', `${R * 2}px`);
    root.style.setProperty('--k', `${Math.round(R * 0.86)}px`);
    const A = Math.round(80 * k);
    const place = (name, size, right, bottom) => {
      const s = Math.round(A * size); const el = btns[name].el;
      el.style.setProperty('--s', `${s}px`);
      el.style.right = `${Math.round(right)}px`; el.style.bottom = `${Math.round(bottom)}px`;
    };
    // attack in the corner, dodge to its left (thumb rolls left), interact above-left on the arc
    place('attack', 1.0, 0, 0);
    const I = A * 0.64, gap = 16 * k;
    place('dodge', 0.76, A + gap, A * 0.08);
    const ang = 0.36; // radians above-left along an arc around attack's centre
    const rr = A / 2 + I / 2 + gap * 1.2;
    const cx = A / 2 + Math.cos(Math.PI / 2 - ang) * rr, cy = A / 2 + Math.sin(Math.PI / 2 - ang) * rr;
    place('interact', 0.64, cx - I / 2, cy - I / 2 + 6 * k);
    ghost = { x: Math.max(R + 24, w * 0.16), y: h - Math.max(R + 34, h * 0.24) };
    if (!stick.active) placeStick(ghost.x, ghost.y, 0, 0);
  }

  // ----- stick + look state -----
  const stick = { active: false, id: null, bx: 0, by: 0, x: 0, y: 0, m: 0 };
  let look = null; // { id, x, y }
  function placeStick(bx, by, kx, ky) {
    stickEl.style.transform = `translate(${bx}px,${by}px)`;
    knob.style.transform = `translate(${kx}px,${ky}px)`;
  }
  let visible = false;
  function show(v) { visible = v; root.classList.toggle('on', v); if (v) layout(); }

  const isTouchPtr = (e) => e.pointerType === 'touch' || e.pointerType === 'pen';
  function down(e) {
    if (root.classList.contains('off')) return;
    if (!isTouchPtr(e)) return;
    if (!visible) show(true);
    onActivity?.();
    e.preventDefault();
    try { domElement.setPointerCapture(e.pointerId); } catch {}
    const x = e.clientX, y = e.clientY;
    if (x < innerWidth * LEFT_FRACTION && !stick.active) {
      Object.assign(stick, { active: true, id: e.pointerId, bx: x, by: y, x: 0, y: 0, m: 0 });
      stickEl.classList.add('live');
      placeStick(x, y, 0, 0);
    } else if (!look) {
      look = { id: e.pointerId, x, y };
    }
  }
  function move(e) {
    if (stick.active && e.pointerId === stick.id) {
      let dx = e.clientX - stick.bx, dy = e.clientY - stick.by;
      let d = Math.hypot(dx, dy);
      // floating base: trail the thumb if it drags well past the rim
      const lim = R * 1.25;
      if (d > lim) { const f = (d - lim) / d; stick.bx += dx * f; stick.by += dy * f; dx = e.clientX - stick.bx; dy = e.clientY - stick.by; d = lim; }
      const raw = d / R, mag = Math.min(1, raw);
      const n = mag < DEAD ? 0 : (mag - DEAD) / (1 - DEAD);
      stick.x = d > 0 ? (dx / d) * n : 0; stick.y = d > 0 ? (-dy / d) * n : 0; stick.m = raw;
      const kd = Math.min(d, R);
      placeStick(stick.bx, stick.by, d > 0 ? (dx / d) * kd : 0, d > 0 ? (dy / d) * kd : 0);
      stickEl.classList.toggle('run', raw > RUN_AT);
    } else if (look && e.pointerId === look.id) {
      onLook(e.clientX - look.x, e.clientY - look.y);
      look.x = e.clientX; look.y = e.clientY;
    }
  }
  function up(e) {
    if (stick.active && e.pointerId === stick.id) {
      Object.assign(stick, { active: false, id: null, x: 0, y: 0, m: 0 });
      stickEl.classList.remove('live', 'run');
      placeStick(ghost.x, ghost.y, 0, 0);
    }
    if (look && e.pointerId === look.id) look = null;
  }
  if (domElement) {
    listen(domElement, 'pointerdown', down);
    listen(domElement, 'pointermove', move);
    listen(domElement, 'pointerup', up);
    listen(domElement, 'pointercancel', up);
    listen(domElement, 'lostpointercapture', up);
  }
  listen(window, 'resize', () => visible && layout());

  // ----- buttons -----
  for (const name in btns) {
    const b = btns[name];
    const press = (e) => {
      e.preventDefault(); e.stopPropagation();
      try { b.el.setPointerCapture(e.pointerId); } catch {}
      onActivity?.();
      if (b.ids.size === 0) { b.el.classList.add('down'); onButton(name, true); }
      b.ids.add(e.pointerId);
    };
    const release = (e) => {
      if (!b.ids.has(e.pointerId)) return;
      b.ids.delete(e.pointerId);
      if (b.ids.size === 0) { b.el.classList.remove('down'); onButton(name, false); }
    };
    listen(b.el, 'pointerdown', press);
    listen(b.el, 'pointerup', release);
    listen(b.el, 'pointercancel', release);
    listen(b.el, 'lostpointercapture', release);
    listen(b.el, 'contextmenu', (e) => e.preventDefault());
    listen(b.el, 'touchstart', (e) => e.preventDefault(), { passive: false });
  }

  return {
    el: root,
    show,
    get visible() { return visible; },
    stick: () => ({ active: stick.active, x: stick.x, y: stick.y, run: stick.m > RUN_AT, mag: stick.m }),
    setSuppressed(on) {
      root.classList.toggle('off', !!on);
      if (on) { up({ pointerId: stick.id }); look = null; for (const name in btns) { const b = btns[name]; if (b.ids.size) { b.ids.clear(); b.el.classList.remove('down'); onButton(name, false); } } }
    },
    setHint(name, on) {
      if (name === 'finisher' && btns.attack) btns.attack.el.classList.toggle('ready', !!on);
    },
    reset() {
      up({ pointerId: stick.id }); look = null;
      for (const name in btns) { const b = btns[name]; if (b.ids.size) { b.ids.clear(); b.el.classList.remove('down'); onButton(name, false); } }
    },
    dispose() { root.remove(); },
  };
}
