# Workbench — 흑일의 기사 (Knight of the Black Sun)

Living log of the Gauntlet loop. Updated by the project lead after every round.

## Loop rules
1. Each task = one **builder** (owns a disjoint file set, works in its own git worktree) + a **fresh-context critic**.
2. Critics never see builder transcripts, reports or code. They receive an anonymized packet:
   `pairs/NN_<view>_X|Y.png` (candidate vs current best, X/Y mapped randomly per pair, pair order shuffled)
   and `target_look/ref_NN` (reference images, shuffled, renamed — sources hidden).
3. The critic picks a winner per pair + overall, and names **the single largest quality gap**.
4. Candidate replaces current best only if it **wins the blind A/B** *and* `tools/smoke.mjs` shows **no functional regression**.
5. The largest gap goes back to the responsible builder as the next round's brief.
6. Stop a track when: target met, improvement becomes marginal (critic split/tie), or budget reached.

## Measurement environment (honest limits)
- Container: 4 vCPU, no GPU. WebGL2 via **SwiftShader** (CPU rasterizer) in headless Chromium.
- Empty-scene 1080p on SwiftShader = ~23 fps, so **FPS here cannot verify 1080p60 or mobile 30fps**.
- Tracked instead: JS CPU ms/frame (`step`), draw calls, triangles, and quality-tier budgets.
  Desktop budget: ≤ 350 draw calls, ≤ 2.5 M tris. Mobile (`q=med`): ≤ 150 calls, ≤ 600 k tris, DPR ≤ 1.
- **Real-device verification (desktop GPU, phones) has not been possible in this environment.**

## Phase-3 acceptance criteria (user spec, 2026-12-14)
Measured by lead-owned QA tools (`tools/qa/*`) — builders may run them but never edit them.

| Area | Requirement | Measure / threshold |
|---|---|---|
| Attack motion | cape, skirt, plume and both hands react to every swing (follow-through, off-hand counter-balance) | blind A/B on combo/finisher strips; QA: cloth/hand bones show lag-and-settle after each swing (non-zero secondary motion, no frozen limb) |
| Character & boss assets | low-poly game mesh + **high-poly detail baked** (normal + AO) from a high-poly source kept in the `.blend`; PBR (baseColor / ORM / normal); Blender-rigged; glTF `.glb` optimized | bake reproducible from `blender/*.py`; glb: meshopt geometry, webp textures ≤2048², knight ≤60k tris, boss ≤90k tris, ≤6 MB each |
| No faceting at 1080p | smooth shading on curved forms, enough silhouette segments | 1920×1080 close-up captures (hero_front/back, boss close) judged blind; QA: no hard-edge normal splits on curved parts flagged by critic |
| Animation | no popping (튐), no foot sliding | QA `anim_qa`: per-stance foot drift ≤ 2 cm; sole height at contact within 2 cm of terrain; per-bone second-difference spikes ≤ threshold across walk/run/stop/turn/attack/dodge/finisher transitions |
| Background | barley field + traditional building **lattice (창살)**; collision error ≤ 2 cm | QA `collide_qa`: capsule-to-real-triangle gap at rest within ±2 cm for every collider, 16 approach directions |
| Lighting | eclipse light and darkness — corona rim light, deep night shadows, hero as brightest subject | blind A/B |
| Combat | combo, dodge, **finisher** | smoke self-test covers each; blind A/B on combat strips |
| Common | 1080p 60 fps | budgets (≤350 calls, ≤2.5M tris at 1080p) + CPU step ms; **real-GPU 60 fps not verifiable here** (see limits) |

## Tracks
| Track | Builder owns | Status | Current best | Rounds |
|---|---|---|---|---|
| CHAR — knight model, rig, anims (Blender) | `blender/**`, `public/assets/knight.glb`, `src/player/character.js` | – | stub capsule | 0 |
| ENV — barley field, architecture, sky, black sun | `src/world/**`, `public/assets/env/**` | – | stub plane | 0 |
| MOVE — input, controller, follow camera | `src/input/**`, `src/player/controller.js`, `src/camera/**` | – | stub | 0 |
| RENDER — post, grading, quality tiers, perf HUD | `src/render/**` | – | direct render | 0 |

## Rounds
_(appended below)_
