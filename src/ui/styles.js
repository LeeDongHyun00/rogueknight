// UI styles: serif Korean typography, gold on dark translucent panels, safe-area aware, corner
// anchored HUD that stays clear of the touch stick (bottom-left) and buttons (bottom-right).
const f = (name) => new URL(`./fonts/${name}`, import.meta.url).href;

export const CSS = `
@font-face{font-family:"RK Myeongjo";font-weight:400;font-display:swap;src:url(${f('myeongjo-400.woff2')}) format("woff2")}
@font-face{font-family:"RK Myeongjo";font-weight:700;font-display:swap;src:url(${f('myeongjo-700.woff2')}) format("woff2")}
@font-face{font-family:"RK Myeongjo";font-weight:800;font-display:swap;src:url(${f('myeongjo-800.woff2')}) format("woff2")}
@font-face{font-family:"RK Myeongjo";font-weight:400 800;font-display:swap;src:url(${f('hanja-700.woff2')}) format("woff2");unicode-range:U+2160-2169,U+4E00-9FFF}
@font-face{font-family:"RK Garamond";font-weight:500;font-style:normal;font-display:swap;src:url(${f('garamond-500.woff2')}) format("woff2")}
@font-face{font-family:"RK Garamond";font-weight:500;font-style:italic;font-display:swap;src:url(${f('garamond-500i.woff2')}) format("woff2")}
@font-face{font-family:"RK Garamond";font-weight:700;font-style:normal;font-display:swap;src:url(${f('garamond-700.woff2')}) format("woff2")}

.rk{--gold:201,161,78;--goldL:240,214,138;--ink:9,9,14;--crim:140,26,31;--jade:111,227,192;
  --sl:env(safe-area-inset-left,0px);--sr:env(safe-area-inset-right,0px);--st:env(safe-area-inset-top,0px);--sb:env(safe-area-inset-bottom,0px);
  --pad:clamp(10px,2.2vmin,22px);
  position:absolute;inset:0;pointer-events:none;font-family:"RK Garamond","RK Myeongjo","Nanum Myeongjo","Noto Serif KR",serif;color:#f1e4c2;
  -webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;letter-spacing:.01em;font-variant-numeric:lining-nums;font-feature-settings:"lnum" 1}
.rk *{box-sizing:border-box}
/* every gameplay number uses lining, tabular figures (the 'font' shorthand would otherwise reset
   font-variant-numeric to the serif's old-style default, where 11 reads as II and 0 as o) */
.rk,.rk *{font-variant-numeric:lining-nums tabular-nums!important;font-feature-settings:"lnum" 1,"tnum" 1!important}
.rk{--hz:1}
@media (min-height:640px) and (min-width:900px){.rk{--hz:1.3}}
@media (min-height:1000px) and (min-width:1500px){.rk{--hz:1.6}}
.rk-tl,.rk-tr{zoom:var(--hz)}
.rk .ko{font-family:"RK Myeongjo","Nanum Myeongjo","Noto Serif KR",serif}
.rk .en{font-family:"RK Garamond",Georgia,serif;font-style:italic;letter-spacing:.06em}
.rk-hide{opacity:0!important;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s!important}

/* ---------- HUD ---------- */
.rk-hud{position:absolute;inset:0;transition:opacity .5s ease}
.rk-tl{position:absolute;left:calc(var(--sl) + var(--pad));top:calc(var(--st) + var(--pad));display:flex;gap:10px;align-items:flex-start}
.rk-lv{position:relative;width:46px;height:46px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-direction:column;
  background:radial-gradient(circle at 50% 38%,rgba(58,46,26,.9),rgba(var(--ink),.86) 70%);
  box-shadow:inset 0 0 0 1px rgba(var(--goldL),.75),inset 0 0 0 4px rgba(var(--ink),.6),inset 0 0 0 5px rgba(var(--gold),.35),0 2px 10px rgba(0,0,0,.55)}
.rk-lv b{font:700 19px/1 "RK Garamond",serif;color:rgb(var(--goldL));text-shadow:0 0 8px rgba(var(--gold),.5)}
.rk-lv i{font:500 8.5px/1 "RK Garamond",serif;letter-spacing:.2em;color:rgba(var(--goldL),.6);margin-top:2px;font-style:normal}
.rk-lv.up{animation:rkPulse .9s ease}
@keyframes rkPulse{0%{box-shadow:inset 0 0 0 1px rgba(var(--goldL),.75),0 0 0 0 rgba(var(--goldL),.8)}100%{box-shadow:inset 0 0 0 1px rgba(var(--goldL),.75),0 0 0 22px rgba(var(--goldL),0)}}
.rk-bars{display:flex;flex-direction:column;gap:6px;padding-top:5px;width:clamp(150px,24vw,250px)}
.rk-bar{position:relative;height:9px;background:rgba(var(--ink),.62);border-radius:1px;
  box-shadow:inset 0 0 0 1px rgba(var(--gold),.42),0 1px 6px rgba(0,0,0,.5);overflow:hidden}
.rk-bar::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.14),transparent 55%);pointer-events:none}
.rk-bar .f,.rk-bar .lag{position:absolute;left:1px;top:1px;bottom:1px;right:1px;transform-origin:0 50%;will-change:transform}
.rk-bar .lag{background:rgba(255,226,190,.55);transition:transform .5s ease .25s}
.rk-hp .f{background:linear-gradient(90deg,#5a0f14,#8c1a1f 55%,#b8322c);box-shadow:0 0 10px rgba(var(--crim),.6)}
.rk-hp.low .f{animation:rkLow 1s ease-in-out infinite}
@keyframes rkLow{50%{filter:brightness(1.5)}}
.rk-xp{height:5px}
.rk-xp .f{background:linear-gradient(90deg,#7d5f26,#c9a14e 60%,#f0d68a);box-shadow:0 0 8px rgba(var(--gold),.7)}
.rk-meta{display:flex;align-items:center;gap:8px;font-size:11px;color:rgba(var(--goldL),.9);letter-spacing:.08em;margin-top:-1px}
.rk-meta .hpn{font:600 12px/1 "RK Garamond",serif;color:#f3dcc0;min-width:56px}
.rk-dodge{display:flex;align-items:center;gap:5px}
.rk-dodge .pip{width:9px;height:9px;transform:rotate(45deg);box-shadow:inset 0 0 0 1px rgba(var(--jade),.8);background:linear-gradient(0deg,rgba(var(--jade),.85) var(--k,100%),rgba(var(--ink),.5) var(--k,100%))}
.rk-dodge.ready .pip{box-shadow:inset 0 0 0 1px rgba(var(--jade),.95),0 0 8px rgba(var(--jade),.7)}
.rk-dodge span{font-size:10px;letter-spacing:.22em;opacity:.8}
.rk-blessrow{display:flex;gap:8px;row-gap:6px;flex-wrap:wrap;max-width:clamp(150px,24vw,250px);padding-top:2px}
.rk-blessrow .s{width:19px;height:19px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:700 11px/1 "RK Myeongjo",serif;color:rgb(var(--goldL));
  background:rgba(var(--ink),.6);box-shadow:inset 0 0 0 1px rgba(var(--gold),.5);position:relative}
.rk-blessrow .s.r1{box-shadow:inset 0 0 0 1px rgba(214,90,80,.8)} .rk-blessrow .s.r2{box-shadow:inset 0 0 0 1px rgba(var(--jade),.85)}
.rk-blessrow .s sup{position:absolute;right:-5px;bottom:-4px;top:auto;min-width:11px;height:11px;padding:0 2px;border-radius:6px;display:flex;align-items:center;justify-content:center;
  font:700 8px/1 "RK Garamond",serif;color:#1a130a;background:rgb(var(--goldL));box-shadow:0 0 0 1px rgba(var(--ink),.9)}

.rk-tr{position:absolute;right:calc(var(--sr) + var(--pad));top:calc(var(--st) + var(--pad));display:flex;flex-direction:column;align-items:flex-end;gap:7px;text-align:right}
/* during the boss fight the objective is the boss bar itself: the right column steps aside */
.rk-tr{transition:opacity .6s ease}
.rk-hud.bossfight .rk-tr{opacity:0}
.rk-panel{background:linear-gradient(90deg,rgba(var(--ink),0),rgba(var(--ink),.55) 30%);padding:6px 10px 7px 26px;border-right:1px solid rgba(var(--gold),.55)}
.rk-shards{display:flex;align-items:center;gap:8px}
.rk-shards .gem{width:11px;height:15px;background:linear-gradient(160deg,#fff1c4,#e0b65c 50%,#8a6424);clip-path:polygon(50% 0,100% 45%,50% 100%,0 45%);filter:drop-shadow(0 0 5px rgba(var(--goldL),.8))}
.rk-shards b{font:700 19px/1 "RK Garamond",serif;color:rgb(var(--goldL));min-width:28px;text-shadow:0 0 10px rgba(var(--gold),.45)}
.rk-shards .lbl{font-size:11px;letter-spacing:.12em;color:rgba(var(--goldL),.88)}
.rk-shards.bump b{animation:rkBump .25s ease}
@keyframes rkBump{40%{transform:scale(1.18)}}
.rk-obj .row{display:flex;align-items:center;justify-content:flex-end;gap:8px}
.rk-obj .t{font-size:13px;letter-spacing:.08em;color:#f3e6c4}
.rk-obj .sub{font-size:11px;color:rgba(var(--goldL),.88);margin-top:3px;letter-spacing:.06em;text-shadow:0 1px 2px #000}
.rk-obj .sub.go{color:rgb(var(--goldL));text-shadow:0 0 10px rgba(var(--gold),.6)}
.rk-lan{display:flex;gap:4px}
.rk-lan i{width:9px;height:13px;display:block;background:rgba(var(--ink),.6);box-shadow:inset 0 0 0 1px rgba(var(--gold),.55);clip-path:polygon(50% 0,100% 30%,82% 30%,82% 100%,18% 100%,18% 30%,0 30%)}
.rk-lan i.on{background:linear-gradient(0deg,#c9772e,#ffd27a);box-shadow:none;filter:drop-shadow(0 0 4px rgba(255,190,90,.9))}

.rk-boss{position:absolute;left:50%;top:calc(var(--st) + var(--pad) + 2px);transform:translateX(-50%);width:min(46vw,560px);text-align:center;transition:opacity .6s ease;isolation:isolate}
.rk-boss::before{content:"";position:absolute;left:-16%;right:-16%;top:-16px;bottom:-14px;background:radial-gradient(ellipse at 50% 45%,rgba(7,5,9,.62),rgba(7,5,9,.3) 55%,rgba(7,5,9,0) 75%);z-index:-1;pointer-events:none}
.rk-boss .nm{display:flex;align-items:baseline;justify-content:center;gap:10px;margin-bottom:5px}
.rk-boss .nm .ko{font-size:17px;font-weight:700;letter-spacing:.32em;color:#f6e6bf;text-shadow:0 1px 3px #000,0 0 14px rgba(var(--crim),.7)}
.rk-boss .nm .en{font-size:13px;color:rgba(var(--goldL),.9);text-shadow:0 1px 3px #000}
.rk-boss .rk-bar{height:8px}
.rk-boss .f{background:linear-gradient(90deg,#3a0b10,#8c1a1f 40%,#c9a14e);box-shadow:0 0 12px rgba(var(--crim),.7)}
.rk-boss .notch{position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:rgba(var(--goldL),.8);z-index:2}
.rk-boss .orn{display:flex;align-items:center;gap:8px}
.rk-boss .orn::before,.rk-boss .orn::after{content:"";width:7px;height:7px;transform:rotate(45deg);box-shadow:inset 0 0 0 1px rgba(var(--goldL),.8);flex:none}
.rk-boss .orn .rk-bar{flex:1}

.rk-marker{position:absolute;left:0;top:0;width:0;height:0;transition:opacity .4s ease;will-change:transform}
.rk-marker .d{position:absolute;left:-9px;top:-9px;width:18px;height:18px;transform:rotate(45deg);box-shadow:inset 0 0 0 1.5px rgba(var(--goldL),.95),0 0 12px rgba(var(--gold),.7);background:rgba(var(--ink),.35)}
.rk-marker .d::after{content:"";position:absolute;inset:5px;background:rgb(var(--goldL))}
.rk-marker .a{position:absolute;left:-6px;top:-24px;width:12px;height:10px;background:rgba(var(--goldL),.9);clip-path:polygon(50% 0,100% 100%,0 100%);transform-origin:6px 24px}
.rk-marker .m{position:absolute;left:-40px;top:14px;width:80px;text-align:center;font:600 11px/1 "RK Garamond",serif;color:rgba(var(--goldL),.85);text-shadow:0 1px 2px #000;letter-spacing:.08em}

.rk-prompt{position:absolute;left:0;top:0;display:flex;align-items:center;gap:11px;padding:8px 18px 9px 9px;white-space:nowrap;will-change:transform;
  background:linear-gradient(180deg,rgba(28,22,14,.86),rgba(var(--ink),.86));box-shadow:inset 0 0 0 1px rgba(var(--gold),.6),0 4px 16px rgba(0,0,0,.55);
  border-radius:3px;color:#f6e8c6;transition:opacity .3s ease;text-shadow:0 1px 2px #000;transform-origin:50% 100%}
.rk-prompt::after{content:"";position:absolute;left:50%;bottom:-7px;width:12px;height:7px;transform:translateX(-50%);background:rgba(var(--gold),.7);clip-path:polygon(0 0,100% 0,50% 100%)}
.rk-prompt .k{width:26px;height:26px;flex:none;display:flex;align-items:center;justify-content:center;font:700 14px/1 "RK Garamond",serif;color:#1a130a;
  background:linear-gradient(180deg,#f6dc94,#c9a14e);border-radius:3px;box-shadow:0 0 10px rgba(var(--gold),.6)}
.rk-prompt .k.lk{background:none;box-shadow:inset 0 0 0 1px rgba(var(--gold),.7)}
.rk-prompt .k.lk::before{content:"";width:9px;height:13px;background:linear-gradient(160deg,#fff1c4,#e0b65c 50%,#8a6424);clip-path:polygon(50% 0,100% 45%,50% 100%,0 45%)}
.rk-prompt .tx{font-size:14px;letter-spacing:.12em}
.rk-prompt small{display:block;font-size:11px;color:rgba(var(--goldL),.9);margin-top:3px;letter-spacing:.05em}
.rk-prompt.locked{box-shadow:inset 0 0 0 1px rgba(var(--gold),.35),0 4px 16px rgba(0,0,0,.55)}

.rk-toast{position:absolute;left:50%;top:24%;transform:translate(-50%,0);text-align:center;transition:opacity .6s ease,transform .6s ease;white-space:nowrap;
  padding:12px 60px 10px;background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(8,5,8,.66),rgba(8,5,8,.42) 58%,rgba(8,5,8,0) 100%)}
.rk-toast .ko{font-size:clamp(20px,3.6vmin,34px);font-weight:700;letter-spacing:.34em;color:#f7e9c4;text-shadow:0 2px 6px #000,0 0 24px rgba(var(--gold),.45)}
.rk-toast .en{display:block;margin-top:6px;font-size:clamp(13px,2vmin,18px);color:rgba(var(--goldL),.92);text-shadow:0 1px 3px #000,0 0 10px rgba(0,0,0,.6)}
.rk-toast.low{top:auto;bottom:calc(var(--sb) + 33%);padding:14px 48px;background:radial-gradient(ellipse at 50% 50%,rgba(7,5,9,.6),rgba(7,5,9,.25) 60%,rgba(7,5,9,0) 74%)}
.rk-toast .rule{width:min(40vw,320px);height:1px;margin:10px auto 0;background:linear-gradient(90deg,transparent,rgba(var(--goldL),.8),transparent)}

.rk-call{position:absolute;left:50%;top:27%;transform:translate(-50%,-50%);text-align:center;opacity:0;pointer-events:none;white-space:nowrap;
  padding:12px 64px 14px;background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(8,5,8,.72),rgba(8,5,8,.5) 55%,rgba(8,5,8,0) 100%)}
.rk-call .ko{display:block;font-size:calc(30px * var(--hz));font-weight:700;letter-spacing:.42em;padding-left:.42em;color:#f6edd2;
  text-shadow:0 2px 4px #000,0 0 18px rgba(var(--gold),.7)}
.rk-call .en{display:block;margin-top:4px;font-size:calc(12px * var(--hz));letter-spacing:.3em;text-transform:uppercase;color:rgba(var(--goldL),.9);text-shadow:0 1px 3px #000}
.rk-call.jade .ko{color:#dffff2;text-shadow:0 2px 4px #000,0 0 18px rgba(70,255,190,.75),0 0 40px rgba(40,200,150,.4)}
.rk-call.jade .en{color:rgba(170,255,220,.9)}
.rk-dmg{position:absolute;left:0;top:0;font:700 calc(28px * var(--hz))/1 "RK Garamond",serif;color:#ffe9c2;letter-spacing:.01em;
  -webkit-text-stroke:3.6px rgba(26,8,2,.96);paint-order:stroke fill;
  text-shadow:0 2px 2px rgba(0,0,0,.95),0 0 6px rgba(20,6,0,.9),0 0 16px rgba(255,140,50,.35);will-change:transform,opacity;white-space:nowrap}
.rk-dmg.crit{font-size:calc(38px * var(--hz));color:#ffd469;-webkit-text-stroke:4px rgba(50,14,3,.97);
  text-shadow:0 2px 2px #000,0 0 8px rgba(30,8,0,.9),0 0 18px rgba(255,150,40,.8),0 0 34px rgba(255,90,20,.45)}
.rk-dmg.crit::before{content:"";position:absolute;left:50%;top:50%;width:150%;height:2px;transform:translate(-50%,-50%) rotate(-12deg);
  background:linear-gradient(90deg,transparent,rgba(255,220,140,.95),transparent);z-index:-1}
.rk-dmg.heavy{font-size:calc(34px * var(--hz));color:#ffbe6e;-webkit-text-stroke:4px rgba(40,10,2,.97);
  text-shadow:0 2px 2px #000,0 0 8px rgba(30,8,0,.9),0 0 16px rgba(255,120,40,.65)}
.rk-dmg.dot{font-size:calc(16px * var(--hz));color:#ffb07a;-webkit-text-stroke:2.4px rgba(26,8,2,.9)}

.rk-vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(120,8,8,.65) 100%);opacity:0;will-change:opacity}
.rk-flash{position:absolute;inset:0;background:#fff4dc;opacity:0;will-change:opacity;mix-blend-mode:screen}
.rk-desat{position:absolute;inset:0;opacity:0;-webkit-backdrop-filter:grayscale(.85) brightness(.7) contrast(1.05);backdrop-filter:grayscale(.85) brightness(.7) contrast(1.05);background:radial-gradient(ellipse at center,rgba(20,0,0,.05),rgba(10,0,0,.55))}
.rk-dvig{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse at 50% 55%,transparent 28%,rgba(8,2,4,.55) 70%,rgba(4,0,2,.92) 100%)}

/* ---------- screens (title / cards / results) ---------- */
.rk-screen{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:auto;transition:opacity .7s ease}
.rk-title{background:linear-gradient(180deg,rgba(6,7,12,.72) 0%,rgba(6,7,12,.12) 38%,rgba(6,7,12,.05) 58%,rgba(6,7,12,.78) 100%);flex-direction:column;justify-content:space-between;
  padding:calc(var(--st) + 9vh) 20px calc(var(--sb) + 7vh);cursor:pointer}
.rk-title .top{text-align:center}
/* an empty slot above the logo: the title camera places the sky's real black sun in it */
.rk-sunmark{width:clamp(80px,17vmin,170px);height:clamp(80px,17vmin,170px);margin:0 auto clamp(6px,1.2vmin,12px)}
.rk-title h1{margin:0;font-family:"RK Myeongjo",serif;font-weight:800;font-size:clamp(40px,8.6vmin,92px);letter-spacing:.24em;padding-left:.24em;line-height:1.05;
  background:linear-gradient(180deg,#fff3cf 0%,#f0d68a 38%,#c9a14e 70%,#8a6a2e 100%);-webkit-background-clip:text;background-clip:text;color:transparent;
  filter:drop-shadow(0 2px 2px rgba(0,0,0,.7)) drop-shadow(0 0 26px rgba(201,161,78,.28))}
.rk-title .sub{margin-top:clamp(8px,1.6vmin,14px);font:500 italic clamp(14px,2.5vmin,23px)/1.2 "RK Garamond",serif;letter-spacing:.34em;color:rgba(var(--goldL),.95);text-transform:uppercase;text-shadow:0 1px 3px rgba(0,0,0,.85),0 0 14px rgba(0,0,0,.5)}
.rk-rule{display:flex;align-items:center;justify-content:center;gap:10px;margin:clamp(12px,2.4vmin,22px) auto 0;width:min(70vw,420px)}
.rk-rule::before,.rk-rule::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,transparent,rgba(var(--goldL),.7))}
.rk-rule::after{background:linear-gradient(270deg,transparent,rgba(var(--goldL),.7))}
.rk-rule i{width:6px;height:6px;transform:rotate(45deg);box-shadow:inset 0 0 0 1px rgba(var(--goldL),.9)}
.rk-title .bottom{display:flex;flex-direction:column;align-items:center;gap:clamp(12px,2.4vmin,20px)}
.rk-btn{pointer-events:auto;cursor:pointer;border:0;outline:0;font:inherit;color:#f7ebcb;display:inline-flex;align-items:baseline;gap:12px;padding:13px 40px 14px;
  background:linear-gradient(180deg,rgba(40,32,20,.82),rgba(12,11,16,.88));
  box-shadow:inset 0 0 0 1px rgba(var(--goldL),.8),inset 0 0 0 4px rgba(var(--ink),.7),inset 0 0 0 5px rgba(var(--gold),.32),0 6px 24px rgba(0,0,0,.55);
  transition:transform .15s ease,box-shadow .2s ease,background .2s ease;position:relative;-webkit-tap-highlight-color:transparent}
.rk-btn .ko{font-size:clamp(17px,2.7vmin,22px);font-weight:700;letter-spacing:.3em}
.rk-btn .en{font-size:clamp(12px,1.9vmin,15px);color:rgba(var(--goldL),.7)}
.rk-btn:hover,.rk-btn.focus{background:linear-gradient(180deg,rgba(78,60,30,.88),rgba(20,16,14,.9));box-shadow:inset 0 0 0 1px rgba(255,238,190,.95),inset 0 0 0 4px rgba(var(--ink),.6),inset 0 0 0 5px rgba(var(--goldL),.5),0 0 26px rgba(var(--gold),.35)}
.rk-btn:active{transform:scale(.97)}
.rk-btn::before,.rk-btn::after{content:"";position:absolute;top:50%;width:7px;height:7px;margin-top:-3.5px;transform:rotate(45deg);background:rgba(var(--goldL),.9)}
.rk-btn::before{left:-4px} .rk-btn::after{right:-4px}
.rk-title .btn-wrap{animation:rkBreathe 3.2s ease-in-out infinite}
@keyframes rkBreathe{50%{filter:brightness(1.18)}}
.rk-hints{font-size:clamp(10px,1.6vmin,12.5px);letter-spacing:.14em;color:rgba(var(--goldL),.55);text-align:center;line-height:1.8;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 18px;max-width:min(92vw,720px)}
.rk-hints span{white-space:nowrap}
.rk-hints kbd{font:600 10px/1 "RK Garamond",serif;padding:2px 5px 3px;margin:0 2px;border:1px solid rgba(var(--gold),.45);border-radius:2px;color:rgba(var(--goldL),.8)}

.rk-cards{background:radial-gradient(ellipse at center,rgba(6,7,12,.55),rgba(6,7,12,.82));flex-direction:column;gap:clamp(12px,3vmin,30px);padding:calc(var(--st) + 14px) calc(var(--sr) + 14px) calc(var(--sb) + 14px) calc(var(--sl) + 14px)}
.rk-cards .head{text-align:center}
.rk-cards .head .ko{font-size:clamp(18px,3.3vmin,30px);font-weight:700;letter-spacing:.34em;padding-left:.34em;color:#f7e9c4;text-shadow:0 2px 6px #000}
.rk-cards .head .en{display:block;font-size:clamp(11px,1.8vmin,15px);color:rgba(var(--goldL),.65);margin-top:5px}
.rk-cards .head .lvl{display:block;font:600 11px/1 "RK Garamond";letter-spacing:.3em;color:rgba(var(--goldL),.55);margin-bottom:8px}
.rk-row{display:flex;gap:clamp(10px,2.2vmin,24px);align-items:stretch;justify-content:center}
.rk-card{pointer-events:auto;cursor:pointer;position:relative;width:clamp(190px,24vw,260px);padding:clamp(16px,3vmin,26px) 18px clamp(14px,2.4vmin,22px);text-align:center;
  background:linear-gradient(180deg,rgba(28,24,22,.9),rgba(10,10,15,.94));
  box-shadow:inset 0 0 0 1px rgba(var(--c),.75),inset 0 0 0 5px rgba(var(--ink),.8),inset 0 0 0 6px rgba(var(--c),.28),0 10px 30px rgba(0,0,0,.6);
  transition:transform .18s ease,box-shadow .2s ease;--c:var(--gold);opacity:0;transform:translateY(18px);animation:rkIn .45s ease forwards;-webkit-tap-highlight-color:transparent}
.rk-card:nth-child(2){animation-delay:.08s}.rk-card:nth-child(3){animation-delay:.16s}
@keyframes rkIn{to{opacity:1;transform:none}}
.rk-card.r1{--c:214,96,82}.rk-card.r2{--c:var(--jade)}
.rk-card.sel,.rk-card:hover{transform:translateY(-6px);box-shadow:inset 0 0 0 1.5px rgba(var(--c),1),inset 0 0 0 5px rgba(var(--ink),.7),inset 0 0 0 6px rgba(var(--c),.5),0 0 34px rgba(var(--c),.35),0 14px 34px rgba(0,0,0,.7)}
.rk-card.pick{animation:rkPick .5s ease forwards}
@keyframes rkPick{40%{transform:translateY(-10px) scale(1.04);filter:brightness(1.4)}100%{transform:translateY(-10px) scale(1.04);opacity:0}}
.rk-card.fade{transition:opacity .3s ease;opacity:0!important}
.rk-seal{width:clamp(50px,8vmin,66px);height:clamp(50px,8vmin,66px);margin:0 auto clamp(8px,1.6vmin,14px);border-radius:50%;display:flex;align-items:center;justify-content:center;
  font:800 clamp(24px,4vmin,32px)/1 "RK Myeongjo",serif;color:rgb(var(--goldL));
  background:radial-gradient(circle at 50% 40%,rgba(var(--c),.32),rgba(var(--ink),.9) 72%);box-shadow:inset 0 0 0 1px rgba(var(--c),.9),inset 0 0 0 4px rgba(var(--ink),.6),inset 0 0 0 5px rgba(var(--c),.35);text-shadow:0 0 14px rgba(var(--c),.8)}
.rk-card .rar{font:600 10px/1 "RK Garamond";letter-spacing:.34em;text-transform:uppercase;color:rgba(var(--c),.95);margin-bottom:8px}
.rk-card .nm{font-size:clamp(16px,2.6vmin,21px);font-weight:700;letter-spacing:.12em;color:#f7ebcb}
.rk-card .nmen{font-size:12px;color:rgba(var(--goldL),.6);margin-top:3px}
.rk-card .ds{margin-top:clamp(8px,1.8vmin,14px);font-size:clamp(12.5px,1.9vmin,14.5px);line-height:1.5;color:#e9dcc0;min-height:2.6em}
.rk-card .dsen{font-size:11.5px;color:rgba(233,220,192,.55);margin-top:3px}
.rk-card .pips{display:flex;justify-content:center;gap:5px;margin-top:clamp(8px,1.8vmin,14px)}
.rk-card .pips i{width:7px;height:7px;transform:rotate(45deg);box-shadow:inset 0 0 0 1px rgba(var(--c),.7)}
.rk-card .pips i.on{background:rgba(var(--c),.95)}
.rk-card .pips i.new{background:rgba(255,246,220,.95);animation:rkNew 1s ease-in-out infinite}
@keyframes rkNew{50%{opacity:.35}}
.rk-card .key{position:absolute;left:10px;top:9px;font:600 11px/1 "RK Garamond";color:rgba(var(--goldL),.45)}

.rk-results{background:radial-gradient(ellipse at center,rgba(6,7,12,.35),rgba(6,7,12,.8))}
/* victory: the eclipse breaks and light returns behind a near-opaque panel */
.rk-results.win{background:radial-gradient(ellipse at 50% 30%,rgba(255,214,140,.28),rgba(120,80,30,.18) 35%,rgba(6,7,12,.82) 75%)}
.rk-dawn{position:absolute;left:50%;top:16%;width:0;height:0;pointer-events:none}
.rk-dawn i{position:absolute;left:0;top:0;border-radius:50%;transform:translate(-50%,-50%)}
.rk-dawn .rays{width:min(150vw,1500px);height:min(150vw,1500px);border-radius:0;
  background:repeating-conic-gradient(from 0deg,rgba(255,226,160,.22) 0deg 3deg,rgba(255,226,160,0) 3deg 11deg);
  -webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.55) 18%,transparent 52%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.55) 18%,transparent 52%);
  animation:rkRays 40s linear infinite,rkDawnIn 2.4s ease forwards;opacity:0}
.rk-dawn .corona{width:clamp(80px,13vmin,130px);height:clamp(80px,13vmin,130px);
  background:radial-gradient(circle,transparent 0 40%,rgba(255,246,220,.95) 44%,rgba(255,214,140,.55) 52%,rgba(255,180,90,.12) 66%,transparent 72%);
  box-shadow:0 0 50px 18px rgba(255,214,140,.3);animation:rkDawnIn 1.8s ease forwards;opacity:0}
/* the diamond-ring glint where the light breaks through the rim */
.rk-dawn .glint{width:clamp(26px,4vmin,40px);height:clamp(26px,4vmin,40px);margin:-2.2vmin 0 0 2.6vmin;
  background:radial-gradient(circle,#fffdf6 0,rgba(255,240,200,.85) 25%,transparent 70%);animation:rkDawnIn 2.6s ease forwards;opacity:0}
.rk-dawn.off .corona,.rk-dawn.off .glint{display:none}
@keyframes rkRays{to{transform:translate(-50%,-50%) rotate(360deg)}}
@keyframes rkDawnIn{to{opacity:1}}
.rk.cap .rk-dawn .rays,.rk.cap .rk-dawn .corona,.rk.cap .rk-dawn .glint{opacity:1}
.rk-res{position:relative;width:min(92vw,520px);max-height:calc(100% - 20px);overflow:auto;padding:clamp(20px,4vmin,38px) clamp(18px,4vmin,40px) clamp(18px,3.4vmin,32px);text-align:center;
  background:linear-gradient(180deg,rgba(24,21,20,.96),rgba(9,9,14,.98));box-shadow:inset 0 0 0 1px rgba(var(--goldL),.7),inset 0 0 0 6px rgba(var(--ink),.8),inset 0 0 0 7px rgba(var(--gold),.3),0 16px 50px rgba(0,0,0,.7);
  opacity:0;transform:translateY(14px);animation:rkIn .7s ease .1s forwards}
.rk-res.def{box-shadow:inset 0 0 0 1px rgba(196,70,60,.75),inset 0 0 0 6px rgba(var(--ink),.8),inset 0 0 0 7px rgba(var(--crim),.45),0 16px 50px rgba(0,0,0,.7)}
.rk-res h2{margin:0;font-family:"RK Myeongjo",serif;font-weight:800;font-size:clamp(26px,5.4vmin,44px);letter-spacing:.3em;padding-left:.3em;color:#f7e8c0;text-shadow:0 2px 8px #000,0 0 22px rgba(var(--gold),.35)}
.rk-res.def h2{color:#efcfc4;text-shadow:0 2px 8px #000,0 0 22px rgba(var(--crim),.8)}
.rk-res .en{display:block;margin-top:6px;font-size:clamp(12px,2vmin,16px);color:rgba(var(--goldL),.65)}
.rk-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:clamp(16px,3.4vmin,28px) 0 clamp(12px,2.6vmin,20px)}
.rk-grid div{padding:8px 2px;border-top:1px solid rgba(var(--gold),.3);border-bottom:1px solid rgba(var(--gold),.3)}
.rk-grid b{display:block;font:700 clamp(18px,3.4vmin,26px)/1.1 "RK Garamond",serif;color:rgb(var(--goldL))}
.rk-grid span{display:block;margin-top:5px;font-size:11px;letter-spacing:.14em;color:rgba(233,220,192,.65)}
.rk-res .bl{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-bottom:clamp(16px,3.4vmin,26px);min-height:24px}
.rk-res .bl .s{display:flex;align-items:center;gap:6px;padding:3px 9px 3px 3px;font-size:12px;color:#eadbbb;background:rgba(var(--ink),.5);box-shadow:inset 0 0 0 1px rgba(var(--gold),.35);border-radius:14px}
.rk-res .bl .s b{width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:700 11px/1 "RK Myeongjo";color:rgb(var(--goldL));box-shadow:inset 0 0 0 1px rgba(var(--gold),.6)}
.rk-res .none{font-size:12px;color:rgba(233,220,192,.45);letter-spacing:.1em}

/* deterministic captures: no wall-clock CSS animation */
.rk.cap *,.rk.cap{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important}

/* compact layouts */
@media (max-height:520px){
  .rk-lv{width:40px;height:40px}.rk-lv b{font-size:16px}
  .rk-bars{width:clamp(140px,22vw,220px);gap:5px}
  .rk-boss{width:min(40vw,440px)}.rk-boss .nm .ko{font-size:14px}.rk-boss .nm .en{display:none}
  .rk-card{width:clamp(170px,26vw,230px);padding:14px 12px 12px}.rk-card .dsen,.rk-card .nmen{display:none}.rk-card .ds{min-height:0}
  .rk-cards{gap:10px}.rk-cards .head .en{display:none}
  .rk-title{padding-top:calc(var(--st) + 5vh);padding-bottom:calc(var(--sb) + 5vh)}
  .rk-title .rk-hints{display:none}
  .rk-grid{margin:12px 0}
}
@media (max-width:640px) and (orientation:portrait){
  .rk-boss{top:calc(var(--st) + var(--pad) + 96px);width:calc(100% - 2 * var(--pad) - var(--sl) - var(--sr))}
  .rk-boss .nm .en{display:none}
  .rk-row{flex-direction:column;align-items:center;gap:10px}
  .rk-card{width:min(88vw,380px);display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto auto auto;column-gap:14px;text-align:left;padding:14px 16px 12px}
  .rk-card .rk-seal{grid-row:1 / span 4;margin:0;align-self:center}
  .rk-card .ds{margin-top:6px;min-height:0}.rk-card .dsen{display:none}.rk-card .pips{justify-content:flex-start;margin-top:6px}
  .rk-card .key{display:none}
  .rk-grid{grid-template-columns:repeat(2,1fr)}
  .rk-bars{width:min(40vw,170px)}
  .rk-lv{width:40px;height:40px}.rk-lv b{font-size:16px}
  .rk-tl{gap:8px}
  .rk-panel{padding:5px 8px 6px 16px}
  .rk-shards .lbl{display:none}
  .rk-obj .t{font-size:12px}
  .rk-title h1{font-size:clamp(38px,12vw,64px)}
}

.rk-res.win{background:linear-gradient(180deg,rgba(40,32,22,.97),rgba(14,12,14,.985));
  box-shadow:inset 0 0 0 1px rgba(255,232,170,.9),inset 0 0 0 6px rgba(var(--ink),.8),inset 0 0 0 7px rgba(var(--gold),.55),0 0 60px rgba(255,200,110,.3),0 16px 50px rgba(0,0,0,.7)}
.rk-res.win h2{color:#fff2cf;text-shadow:0 2px 8px #000,0 0 30px rgba(255,214,140,.7)}
.rk-res.win .en{color:rgba(255,232,180,.92)}
/* finisher available: key prompt (desktop) + glowing attack button (touch) */
.rk-fin{position:absolute;left:50%;bottom:calc(var(--sb) + 15%);transform:translateX(-50%) scale(var(--hz));transform-origin:50% 100%;display:flex;align-items:center;gap:10px;
  padding:6px 16px 7px 7px;white-space:nowrap;background:linear-gradient(180deg,rgba(40,30,16,.82),rgba(var(--ink),.82));
  box-shadow:inset 0 0 0 1px rgba(255,226,150,.75),0 0 22px rgba(255,190,90,.35);border-radius:3px;transition:opacity .2s ease}
.rk-fin .k{min-width:26px;height:26px;padding:0 6px;display:flex;align-items:center;justify-content:center;font:700 14px/1 "RK Garamond",serif;color:#1a130a;
  background:linear-gradient(180deg,#fff0c0,#e0b65c);border-radius:3px;box-shadow:0 0 12px rgba(255,214,140,.8)}
.rk-fin .ko{font-size:15px;font-weight:700;letter-spacing:.24em;color:#fff1cc;text-shadow:0 0 10px rgba(255,190,90,.6)}
.rk-fin .en{font-size:12px;color:rgba(255,232,180,.9)}
.rk-fin.touch{display:none}
@keyframes rkFinGlow{50%{box-shadow:0 0 0 2px rgba(255,236,170,.95),0 0 26px 8px rgba(255,196,90,.75)}}
.rk-btn[data-action="attack"].rk-finglow{animation:rkFinGlow .7s ease-in-out infinite;box-shadow:0 0 0 2px rgba(255,236,170,.8),0 0 18px 4px rgba(255,196,90,.55)}
`;
