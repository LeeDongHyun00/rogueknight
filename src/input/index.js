// Input — keyboard + mouse (pointer lock), gamepad, touch (floating stick, drag look, buttons).
// Contract: docs/CONTRACTS.md. All devices write into one state object; setScript() overrides
// every device so scripted captures run through exactly the same downstream path.
//
// Actions: attack (J / LMB / pad X / touch 베기), dodge (Space, K / pad A / touch 회피),
// interact (E / pad B / touch 조사), finisher (F / RMB / pad Y / touch: hold 베기 for 0.38 s).
// RMB: finisher while the pointer is locked; unlocked, a right-drag orbits and a right-click
// (no drag) is the finisher. setHint('finisher', ready) lights the touch attack button (처단) so a
// touch player knows the long-press is available; holding attack also keeps `attack` held, so
// GAME's own hold-attack trigger sees the same hold.
import { createTouchUI, isTouchDevice } from './touchUI.js';

const ACTIONS = ['attack', 'dodge', 'interact', 'finisher'];
const FINISHER_HOLD = 0.38;    // s: touch long-press on attack emits finisher
const PAD_DEAD = 0.16;          // radial dead zone for sticks
const PAD_LOOK_PX = 1150;       // right stick full deflection = this many "mouse px" per second
const TOUCH_LOOK_SCALE = 1.45;  // touch drag px -> mouse-px equivalent
const SHIFT_TAP = 0.22;         // s: a quick Shift tap toggles run lock

function radialDead(x, y, dz) {
  const m = Math.hypot(x, y);
  if (m < dz) return { x: 0, y: 0, m: 0 };
  const n = Math.min(1, (m - dz) / (1 - dz));
  return { x: (x / m) * n, y: (y / m) * n, m: n };
}

export function createInput(domElement, ctx = {}) {
  const s = {
    move: { x: 0, y: 0 }, run: false, look: { dx: 0, dy: 0 },
    attack: false, dodge: false, interact: false, finisher: false, pressed: new Set(), hints: {},
    device: 'keyboard', pointerLocked: false,
  };

  // ---------- accumulators written by DOM events ----------
  const keys = new Set();
  const lookAcc = { dx: 0, dy: 0 };
  const pendingPress = new Set();   // edge presses that happened since last update
  const held = { attack: false, dodge: false, interact: false, finisher: false }; // non-keyboard held flags (mouse, touch buttons)
  let mouseAttack = false, mouseFinisher = false, touchAttackT = -1;
  let shiftHeldT = -1, runLock = false, idleT = 0;
  let script = null, scriptT = 0;
  const prevScript = { attack: false, dodge: false, interact: false, finisher: false };
  const listeners = [];
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); listeners.push([el, ev, fn, opt]); };

  // ---------- keyboard ----------
  const KEY_ACTION = { KeyJ: 'attack', Space: 'dodge', KeyK: 'dodge', KeyE: 'interact', KeyF: 'finisher' };
  const isTyping = (e) => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  on(window, 'keydown', (e) => {
    if (isTyping(e)) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    s.device = 'keyboard';
    const a = KEY_ACTION[e.code];
    if (a) pendingPress.add(a);
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && shiftHeldT < 0) shiftHeldT = 0;
  });
  on(window, 'keyup', (e) => {
    keys.delete(e.code);
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !keys.has('ShiftLeft') && !keys.has('ShiftRight')) {
      if (shiftHeldT >= 0 && shiftHeldT < SHIFT_TAP) runLock = !runLock;
      shiftHeldT = -1;
    }
  });
  on(window, 'blur', () => { keys.clear(); mouseAttack = false; mouseFinisher = false; touchAttackT = -1; shiftHeldT = -1; for (const a of ACTIONS) held[a] = false; });

  // ---------- mouse + pointer lock ----------
  const canLock = !!(domElement && domElement.requestPointerLock) && !ctx.capture;
  let dragLook = null; // fallback drag look when pointer lock is unavailable or not engaged (right button)
  if (domElement) {
    domElement.style.touchAction = 'none';
    on(domElement, 'contextmenu', (e) => e.preventDefault());
    on(domElement, 'pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      s.device = 'keyboard';
      const locked = document.pointerLockElement === domElement;
      if (e.button === 0) {
        if (locked || !canLock) { mouseAttack = true; pendingPress.add('attack'); }
        else { try { const p = domElement.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { domElement.requestPointerLock(); } catch {} }); } catch { try { domElement.requestPointerLock(); } catch {} } }
      } else if (e.button === 2) {
        if (locked) { mouseFinisher = true; pendingPress.add('finisher'); }
        else dragLook = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
      }
    });
  }
  on(window, 'pointerup', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (e.button === 0) mouseAttack = false;
    if (e.button === 2) mouseFinisher = false;
    if (dragLook && e.pointerId === dragLook.id && e.button === 2) {
      if (dragLook.moved < 6) pendingPress.add('finisher'); // a right-click, not an orbit drag
      dragLook = null;
    }
  });
  on(window, 'mousemove', (e) => {
    if (document.pointerLockElement === domElement) {
      // Some browsers emit a huge spike right after locking; drop obviously bogus deltas.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      lookAcc.dx += e.movementX; lookAcc.dy += e.movementY;
    } else if (dragLook) {
      lookAcc.dx += e.clientX - dragLook.x; lookAcc.dy += e.clientY - dragLook.y;
      dragLook.moved += Math.abs(e.clientX - dragLook.x) + Math.abs(e.clientY - dragLook.y);
      dragLook.x = e.clientX; dragLook.y = e.clientY;
    }
  });
  on(document, 'pointerlockchange', () => { s.pointerLocked = document.pointerLockElement === domElement; if (!s.pointerLocked) mouseAttack = mouseFinisher = false; });

  // ---------- touch ----------
  const touch = createTouchUI({
    domElement, ctx,
    onLook: (dx, dy) => { lookAcc.dx += dx * TOUCH_LOOK_SCALE; lookAcc.dy += dy * TOUCH_LOOK_SCALE; },
    onButton: (name, down) => { held[name] = down; if (down) pendingPress.add(name); if (name === 'attack') touchAttackT = down ? 0 : -1; },
    onActivity: () => { s.device = 'touch'; },
    listen: on,
  });
  if (isTouchDevice() && !ctx.capture) touch.show(true);
  // menus (title, upgrade cards, results) take their own taps: hide the stick and buttons there
  if (ctx.events && ctx.events.on) {
    ctx.events.on('game:state', (d) => { const st = d && d.state; touch.setSuppressed?.(!!st && st !== 'playing' && st !== 'boss'); });
  }

  // ---------- gamepad ----------
  const padPrev = { attack: false, dodge: false, interact: false, finisher: false };
  function readPad() {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads || []) {
      if (!p || !p.connected) continue;
      const ax = p.axes || [], b = p.buttons || [];
      const bv = (i) => (b[i] ? (typeof b[i] === 'object' ? (b[i].pressed ? Math.max(b[i].value, 1) : b[i].value) : b[i]) : 0);
      const l = radialDead(ax[0] || 0, ax[1] || 0, PAD_DEAD);
      const r = radialDead(ax[2] || 0, ax[3] || 0, PAD_DEAD);
      // standard mapping: 0 A/cross, 1 B/circle, 2 X/square, 3 Y/triangle
      const act = { attack: bv(2) > 0.5, dodge: bv(0) > 0.5, interact: bv(1) > 0.5, finisher: bv(3) > 0.5 };
      const any = l.m > 0 || r.m > 0 || act.attack || act.dodge || act.interact || act.finisher || bv(7) > 0.3 || bv(5) > 0.5;
      return { move: { x: l.x, y: -l.y }, lookX: r.x * r.m, lookY: r.y * r.m, run: bv(7) > 0.3 || bv(5) > 0.5, act, any };
    }
    return null;
  }

  // ---------- per-frame ----------
  s.update = (dt) => {
    s.pressed.clear();
    if (script) {
      scriptT += dt;
      const o = script(scriptT) || {};
      const m = o.move || { x: 0, y: 0 };
      s.move.x = m.x || 0; s.move.y = m.y || 0;
      s.run = !!o.run;
      const lk = o.look || {};
      s.look.dx = lk.dx || 0; s.look.dy = lk.dy || 0;
      for (const a of ACTIONS) {
        const v = !!o[a];
        if (v && !prevScript[a]) s.pressed.add(a);
        prevScript[a] = v; s[a] = v;
      }
      if (o.pressed) for (const a of o.pressed) s.pressed.add(a);
      pendingPress.clear(); lookAcc.dx = lookAcc.dy = 0;
      return;
    }

    if (shiftHeldT >= 0) shiftHeldT += dt;

    // keyboard
    let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    let my = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const km = Math.hypot(mx, my); if (km > 1) { mx /= km; my /= km; }
    const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    let run = shift;
    let lx = lookAcc.dx, ly = lookAcc.dy;
    lookAcc.dx = lookAcc.dy = 0;
    const act = {
      attack: keys.has('KeyJ') || mouseAttack || held.attack,
      dodge: keys.has('Space') || keys.has('KeyK') || held.dodge,
      interact: keys.has('KeyE') || held.interact,
      finisher: keys.has('KeyF') || mouseFinisher || held.finisher,
    };
    // touch: a long-press on attack is the finisher (attack stays held throughout)
    if (touchAttackT >= 0) {
      const t0 = touchAttackT; touchAttackT += dt;
      if (t0 < FINISHER_HOLD && touchAttackT >= FINISHER_HOLD) pendingPress.add('finisher');
      if (touchAttackT >= FINISHER_HOLD) act.finisher = true;
    }

    // touch stick
    const ts = touch.stick();
    if (ts.active) { mx = ts.x; my = ts.y; run = run || ts.run; }

    // gamepad (adds to / overrides keyboard when deflected)
    const pad = readPad();
    if (pad) {
      if (pad.any) s.device = 'gamepad';
      if (Math.hypot(pad.move.x, pad.move.y) > 0) { mx = pad.move.x; my = pad.move.y; }
      run = run || pad.run;
      lx += pad.lookX * PAD_LOOK_PX * dt; ly += pad.lookY * PAD_LOOK_PX * 0.75 * dt;
      for (const a of ACTIONS) {
        if (pad.act[a] && !padPrev[a]) pendingPress.add(a);
        padPrev[a] = pad.act[a];
        act[a] = act[a] || pad.act[a];
      }
    }

    // run lock (Shift tap) — released when the player stops pushing for a moment
    const moving = Math.hypot(mx, my) > 0.1;
    idleT = moving ? 0 : idleT + dt;
    if (idleT > 0.3) runLock = false;
    run = run || (runLock && moving);

    s.move.x = mx; s.move.y = my;
    s.run = run;
    s.look.dx = lx; s.look.dy = ly;
    for (const a of ACTIONS) s[a] = act[a];
    for (const a of pendingPress) s.pressed.add(a);
    pendingPress.clear();
    s.runLock = runLock;
  };

  s.endFrame = () => { s.look.dx = 0; s.look.dy = 0; s.pressed.clear(); };

  s.setScript = (fn) => {
    script = fn || null; scriptT = 0;
    for (const a of ACTIONS) prevScript[a] = false;
    if (script) touch.reset();
  };

  // setHint('finisher', true|false): GAME signals the finisher is ready (touch attack button glows, 처단)
  s.setHint = (name, on) => { s.hints[name] = !!on; touch.setHint?.(name, !!on); };

  s.touchUI = touch;
  s.dispose = () => { for (const [el, ev, fn, opt] of listeners) el.removeEventListener(ev, fn, opt); touch.dispose(); };
  return s;
}
