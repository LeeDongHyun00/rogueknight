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

## Tracks
| Track | Builder owns | Status | Current best | Rounds |
|---|---|---|---|---|
| CHAR — knight model, rig, anims (Blender) | `blender/**`, `public/assets/knight.glb`, `src/player/character.js` | – | stub capsule | 0 |
| ENV — barley field, architecture, sky, black sun | `src/world/**`, `public/assets/env/**` | – | stub plane | 0 |
| MOVE — input, controller, follow camera | `src/input/**`, `src/player/controller.js`, `src/camera/**` | – | stub | 0 |
| RENDER — post, grading, quality tiers, perf HUD | `src/render/**` | – | direct render | 0 |

## Rounds
_(appended below)_
