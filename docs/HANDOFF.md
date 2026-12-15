# Rogue Knight: handoff spec for continuing the work

Last updated 2026-12-15. All work is stopped at the user's request. Branch `claude/festive-wright-dmjmnd` is the current best (main).
Read this file first. The whole method is reproducible from it and the files it points to.

---

## 1. Goal and fixed constraints

- **Game:** a third-person 3D action roguelite with a Korean feel, playable in desktop and mobile browsers. Three.js r187 (WebGL2), Vite. Aims at AAA-level visuals.
- **Fixed design:** a knight with a white horsehair plume and a closed helmet, jade eye slit, blue-black armour, and a crimson cape with gold embroidery. Korean traditional architecture in an East Asian fantasy setting; barley field, stone lanterns, pavilions, a black sun.
- **Boss:** being rebuilt as **v2, the magpie guardian deity** (`docs/BOSS_V2.md`). The v1 boss "Guardian of the Eclipse" is still in the game until v2 is finished.
- **First deliverable, done:** walk, run and stop in the barley field with a follow camera, plus collection, levelling, the boss fight, win/lose and retry.
- **Phase-3 requirements:**
  - **Attack motion:** clothing and hands follow the swing.
  - **Characters and boss:** high-poly baked onto low-poly, PBR, `.glb`, a Blender rig, no visible facets at 1080p.
  - **Animation:** no popping or foot sliding.
  - **World:** traditional building lattices; collision error within 2 cm.
  - **Lighting:** light and darkness from the eclipse.
  - **Combat:** combo, dodge and finisher.
  - **Shared target:** 1080p at 60 fps.
- **Performance targets:**
  - Desktop 1080p at 60 fps.
  - Real mobile device at 30 fps (never measured; see §7).
- **No without approval:**
  - Paid APIs, external payments, public deployment. GitHub Pages deployment **was approved** by the user.
  - Pushes to any branch other than `claude/festive-wright-dmjmnd`.
- **Final deliverables:**
  - Real play on the claude branch.
  - Blender sources: `blender/knight.blend`, `blender/boss.blend` (v1) and the v2 sources.
  - Run screenshots (`docs/captures/`).
  - Verification report.

## 2. Working method: the Gauntlet Loop (keep it exactly as is)

1. **Split into tracks.** Each track has one builder (a subagent) and owns its own files (see the table below). Builders run in parallel, each in its own git worktree, and never touch another track's files. Interfaces are fixed in `docs/CONTRACTS.md`; contract changes are done by the lead (the main session).
2. **Builder brief.** Give the goal, the one largest gap from the last critique, secondary items in priority order, files owned, budgets and acceptance criteria. The builder commits to its worktree branch and reports the hash, the numbers and its weakest points. **No pushing.**
3. **Lead verification.** For every candidate:
   - Merge the candidate onto current main in a separate checkout (`git worktree add --detach <dir> <main>` then `git merge <cand>`). If the candidate is behind main, compare main + candidate against main.
   - Smoke test: `node tools/smoke.mjs` must stay at 58/58.
   - Track-specific QA: `npm run qa -- --only anim|collide`, `tools/perf.mjs`.
   - Capture both versions with the same scenes and settings: `tools/gauntlet/runq.sh <checkout> <out> 1280x720 <shots> [smoke]`.
     - Standard shot list: `hero_front,hero_back,walk,run,stop,turn,orbit,establish,combat,combo,boss_fight,lantern,victory,defeat`.
     - Add 1920x1080 `hd_hero_front` and `hd_hero_back` for the character track.
4. **Blind A/B.**
   - Build the packet: `node tools/ab_packet.mjs --a <cand captures> --b <best captures> --refs <reference images> --out <tmp> --key <key.json>`. Then move the packet into a directory with a random hex name.
   - X/Y are randomised independently per pair, and the packet holds no file or commit names.
   - Start the critic as a **new subagent** that sees none of the builders' process or descriptions.
     - The prompt template is `tools/critic_prompt.md`. Rubric weights per track are in §4.
     - The critic may open only the packet folder: no git, no source code.
     - Reply format: per-pair X|Y|tie plus a reason, CONFIDENCE, LARGEST_GAP (one item), SECONDARY (up to 3), RED_FLAGS.
   - Save the verdicts to a text file, then:
     - `python3 tools/gauntlet/tally.py key.json verdicts.txt` gives the candidate:best:tie counts.
     - `python3 tools/gauntlet/pairs_map.py key.json verdicts.txt` gives the winning side per pair.
5. **Decide.**
   - **Accept only if the candidate wins more pairs than best AND smoke and QA show no functional regression.** A tie or a loss is rejected.
   - After accepting, re-run smoke (and collision QA for the world track) on the merged main, then push.
   - Record the round in `docs/rounds.json` (id, track, candidate, against, verdict, smoke/QA, accepted, gap).
6. **Send it back.** Give the critic's LARGEST_GAP, plus what the candidate won and lost per pair, as the next brief to the same builder. Rejected candidates are also restarted from current main, keeping only the parts that won.
7. **Stop** when a target is met, gains get small, or the budget runs out. Then preserve the best version and report. Always state clearly when independent judging or real-device testing was not possible.

**Operational lessons**
- Background waits should poll for a **file existing** (`until [ -f x ]`). `pgrep -f "string"` matches its own shell, so write the pattern as `'[c]lay_render.py'`.
- **Memory.** The container has 16 GB with no swap. Three Blender renders running at once caused Chrome captures and smoke tests to fail with screenshot timeouts and OOM. **Run heavy Blender jobs and web captures at different times.** If any shot in `capture.json` is marked `failed`, throw the result away and capture again.
- **Before committing a merge,** check for conflict markers with `grep -rl '^<<<<<<<'`. An earlier merge was committed with markers still in it.
- **Reference images for critics** (`refs_pack`):
  - Concept art from the user: `docs/reference/user_*.webp`.
  - Ghost of Tsushima in-game stills and frames from the reference video (`https://x.com/xikhar/status/2131710174582960467`). These were never committed (copyright). Collect them again and keep them only in a temporary folder.
  - The boss v2 critic gets only `docs/reference/user_boss_magpie_concept.webp`.
- Captures run on **SwiftShader**, a software GPU, so they show no fps. Real fps comes from the user's desktop (§7).

## 3. Tracks and file ownership

| Track | Owned files | State on main |
|---|---|---|
| CHAR (knight) | `blender/build_knight.py`, `blender/knight.blend`, `blender/textures/**`, `public/assets/knight.glb`, `src/player/character.js` | r6 accepted (R42) |
| ENV (world) | `src/world/**` | r7 accepted (R44) |
| MOVE (input, controller, camera) | `src/camera/**`, input/controller | r3 (R28 accepted; r4 and r5 rejected) |
| RENDER (post-processing, lighting) | `src/render/**` | r7 accepted (R33) |
| GAME (combat, loop, UI) | `src/game/**` (except the boss), HUD | r7 accepted (R37) |
| BOSS v2 | `blender/boss_v2/**`, later `src/game/boss/**`, `public/assets/boss.glb` | clay stage, design A chosen |
| QA tools | `tools/qa/**` | anim_qa r2 merged (pop/kink metric) |
| Lead | `docs/**`, `src/main.js`, `src/core/**` (including collide.js), `tools/smoke.mjs`, `tools/gauntlet/**`, `vite.config.js`, `.github/**` | |

## 4. Critic rubric weights per track (judging criteria)

- **ENV:** density, composition, depth layers, architectural detail and whether it reads as Korean [35]; light, atmosphere and colour [20]; character readability [15]; animation and camera [10]; technical cleanliness (aliasing, moiré, z-fighting, floating or sunken objects, blocking objects, placeholder art) [20].
- **RENDER:** eclipse light versus darkness, falloff, shadows, materials and specular, tone mapping [40]; image cleanliness (aliasing, shimmer, ghosting, banding, noise, blown highlights, crushed blacks) [30]; character silhouette readability [15]; cinematic impression [15].
- **MOVE:** framing, follow, distance, readability of hero and threat at the same time, no camera clipping or crowding [40]; animation as seen in the motion strips [25]; HUD not covering the action [15]; cinematic impression [20].
- **CHAR:** model and materials (silhouette, armour structure, facets at 1080p, how metal, cloth and hair read, faithfulness to the design sheet) [40]; animation (weight, free hand and wrist, cape, skirt and plume follow-through and settle, no sliding or popping) [35]; cleanliness [15]; overall [10].
- **GAME:** combat readability and hit feel (hit feedback, enemy design and telegraphs, slash VFX, combo/finisher/dodge, damage numbers) [40]; HUD clarity without covering the action [25]; enemy visuals and animation [20]; overall [15].
- **BOSS v2 clay:** this is not a pairwise A/B. Use the `tools/gauntlet/clay_packet.py` packet, ranked across 9 views with labels shuffled per view. The criteria are in `docs/BOSS_V2.md` (not a toy or primitive look, close-ups hold up, real feather structure, cloth folds, Korean relief, match to the concept silhouette, how the death reads).

## 5. Current state per track, and what to do next

All unmerged candidates are saved in `docs/handoff/pending/*.patch`, as differences from each candidate's merge base. The worktrees disappear with the container. To restore one:
```bash
git checkout -b tmp origin/claude/festive-wright-dmjmnd && git apply -3 docs/handoff/pending/<name>.patch
```
Then **verify it from step 3** of §2.

| Candidate | Patch | Content | State |
|---|---|---|---|
| GAME r9 | `game_r9.patch` | ink and violet-black wraiths with a cold rim light, smoky hem, movement wisps, ink dissolve, dithered fade on occluders, telegraphs only in crimson, gold hit flash, 4-tier damage numbers, boss bar hidden after death, defeat delay. Keeps r8's lantern toast and boss damage-number placement | Builder smoke 58/58. Lead verification and blind review **not done** (captures failed on OOM) |
| RENDER r9 | `render_r9.patch` | corona rim light and corona reflection on the knight's armour, back light on the wraiths (`src/render/coronaRim.js`), lit height fog, chromatic aberration off on high, TAA kept. Removes r8's crushed blacks | Builder and lead smoke 58/58. Blind review **not done** |
| ENV r8 | `env_r8.patch` | 3 outbuildings in the mid-ground (20–60 m), lit halls on both sides of the boss arena, softer far forest, brighter path stones, matte wall-top tiles | Builder smoke 58/58, collision 134/134. Lead verification **not done**. Far silhouettes were never rebuilt as layers (open item) |
| MOVE r6 | `move_r6.patch` (only `followCam.js`) | encounter framing (hero in the lower third, threat in the opposite third, camera avoids occluders, eclipse kept in frame), boss fit computed from skinned bounds, FOV capped at 58° | Builder smoke 58/58. Lead verification **not done**. Compare main + patch against main. Known weakness: boss_fight is a dead-on shot from behind with the hero small |
| CHAR r7 (WIP) | apply `char_r7_wip_commits.patch` first, then `char_r7_wip_sources.patch` | foot IK toe-off, arm acceleration limit, sword hand-over, rebuilt layered plate armour, plume and cloth (sources only) | **Unfinished.** It stopped in the middle of the bake. Apply the sources, then rerun `blender -b --factory-startup -P blender/build_knight.py -- --bake` and the export, then verify |
| BOSS v2 A round 2 (WIP) | `boss_v2_A_round2_wip.patch` (`build_A.py`) | round 1 is on main at 55adac4. Round 2 targets: carved mask with deep eye sockets, knuckled hands, curved feather vanes, thick knots, long tail (1.5–2× the body), readable magpie in the death sequence | **Unfinished.** Apply it, rebuild, render to `bv2/A2`, then judge blind against A |

**Next brief per track** (the last critic's LARGEST_GAP, in summary)
- **CHAR:**
  - Armour and cloth are too simple at 1080p: pauldrons should be layered, bevelled lamellar; the chest needs raised gold trim; the scarf and cape need to be heavy, with folds.
  - The plume is too big and covers the helmet and emblem from behind.
  - anim_qa (c) pops: shin snap on foot plant, weapon_tip pop in the combo (about 62 cm at 21.1 s), shin jitter in the dodge, tip jitter in the finisher.
  - The cape's plaid texture shows moiré.
- **ENV:**
  - The mid-ground is thin: the barley jumps straight to a band on the horizon.
  - Far forest and mountains are stair-stepped card slabs; rebuild them as layered silhouettes.
  - Crushed blacks under the barley.
  - A white sliver on the wall top (check whether r8 fixed it).
- **RENDER:**
  - Characters lack eclipse rim and reflection (what r9 tries to fix).
  - Real-GPU findings (§7): q=high combat runs at 55–65 fps; there is a 6 s hitch the first time the boss appears.
  - So for r10: profile the high-only cost that scales with the wraiths, and pre-compile or warm up the boss and arena shaders while loading.
- **MOVE:**
  - boss_fight needs an off-axis shot.
  - stop_strip: one frame of lantern intrusion.
- **GAME:**
  - Wraiths are hard to tell from the hero (what r9 tries to fix).
  - The slash arc is thin.
  - The end-of-run panel covers the scene.
- **BOSS v2:** the material gate (G2) after the clay gate, then the game gate (G3). Steps are in the pipeline section of `docs/BOSS_V2.md`.
  - Clay shared harness: `blender -b <blend> --python blender/boss_v2/clay_render.py -- --out <dir> --res 1920x1080 --samples 32`. Cycles runs on the CPU. Rendering on the user's AMD desktop needs a HIP device option added first.
  - Game gate: bones compatible with v1's 8 clips (Idle, Descend, Slam, Sweep, WingVolley, Nova, Stagger, Death), plus the magpie release in Death; the boss contract in CONTRACTS.md stays unchanged; ≤90k tris and ≤6 MB as the first target.

## 6. Key commands

```bash
npm ci && npm run dev                                  # play: http://localhost:5173 (?q=high|med|low)
node tools/smoke.mjs                                   # 58 functional checks
npm run qa -- --only anim --json out.json              # foot sliding (a), contact (b), popping (c), secondary motion (d)
npm run qa -- --only collide                           # all colliders within ±2 cm, phantom and ghost checks
node tools/capture.mjs --out <dir> --size 1280x720 --shots <csv>   # deterministic captures (?capture=1&shot=X)
node tools/perf.mjs --json docs/perf.json              # SwiftShader draw calls, triangles, step ms
node tools/perf_gpu_chrome.mjs                         # real-GPU Chrome FPS (run on the desktop)
node tools/status.mjs                                  # writes docs/status.html
```

## 7. Measurement environment and unverified items (keep stating these)

- **Cloud container:** no GPU (SwiftShader), so fps cannot be measured here. Budgets are managed instead:
  - desktop high: ≤350 draw calls, ≤2.5M tris;
  - med: ≤150 calls, ≤600k tris.
- **Real desktop GPU** (`docs/perf_desktop.md`): RX 7600, Chrome 158, 1080p, q=high.

| Scene | Avg fps | 1% low |
|---|---|---|
| run | 127 | 60–67 |
| combat | 64 | 55 |
| boss_fight | 165 (cap) | 157 |

  - The 1080p60 target is met for running and the boss fight. **The combat 1% low is below target**, and the boss has a one-time 6 s hitch.
- **Mobile real device at 30 fps: unverified.** q=med on the desktop GPU is not a mobile device.
- **GitHub Pages:**
  - `.github/workflows/pages.yml` is ready.
  - The first run failed because Pages is not enabled. The user must set Settings → Pages → Source = GitHub Actions and push again.
  - Address: https://leedonghyun00.github.io/rogueknight/ (public).
- **Desktop connection:** the DESKTOP-8OQIHUF folders could not be offered to cloud sessions (cause unknown; app update or settings suspected). A Claude Code session started on the desktop itself can run the GPU work.

## 8. Remaining for the final report

Once the candidates in §5 are verified and accepted:
- Run perf (`docs/perf.json`), smoke (`docs/smoke.json`) and `npm run qa -- --write` on the final main.
- Copy the best captures to `docs/captures/best`.
- Generate `docs/status.html`.
- Update `docs/workbench.md`.
- Write the verification report, stating the measurement environment and unverified items from §7.
- Push, then send the user the Blender sources, the captures and the report.
