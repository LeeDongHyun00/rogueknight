# Desktop performance — real GPU (2026-12-15)

Measured on a real desktop GPU in desktop Chrome. These numbers are not the SwiftShader figures from `tools/perf.mjs`.
Build measured: commit `7dcfed6`, served by `npm run dev` (Vite dev server, not a production build).

## Machine

| | |
|---|---|
| GPU | AMD Radeon RX 7600 (8 GB), driver 32.0.31019.2002 |
| WebGL renderer | `ANGLE (AMD, AMD Radeon RX 7600 (0x00007480) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| CPU | AMD Ryzen 5 7500F, 6 cores |
| RAM | 32 GB |
| OS | Windows 11 Home |
| Browser | Google Chrome 158 (desktop, hardware acceleration on) |
| Display | 1920x1080 @ 165 Hz. Chrome is vsync-locked, so 165 fps is the ceiling and frame times step by about 6.06 ms |

## Method

`tools/perf_gpu_chrome.mjs` starts the installed Chrome, drives it over CDP and sets the viewport to 1920x1080 at DPR 1
(drawing buffer 1920x1080). It loads `?shot=<scene>&q=<tier>`, waits for `__game.ready` plus 10 s of warm-up, then
records every requestAnimationFrame delta for 20 s.
- **Avg FPS** = frames ÷ elapsed time.
- **1% low** = 1000 ÷ the mean of the slowest 1% of frame times.
- The run does not use `capture=1`: that flag stops the render loop, so it cannot measure FPS.

Scenes (from `src/dev/scenarios.js` and `gameScenarios.js`):
- `run`: free run through the barley field.
- `combat`: a 3-hit combo into a pack of wraiths.
- `boss_fight`: the boss descends into the arena (v1 boss).

## Results — q=high (desktop target), 3 passes each

| Scene | Avg FPS (passes) | 1% low (passes) | Avg frame time | p50 / p99 frame | Draw calls | Triangles |
|---|---|---|---|---|---|---|
| run | 126.7 / 126.9 / 126.9 | 61.4 / 67.3 / 60.5 | 7.9 ms | 6.1 / 12.2 ms | 114 | 1.56 M |
| combat | 64.0 / 63.6 / 67.3 | 54.6 / 54.6 / 54.6 | 15.6 ms | 12.2–18.1 / 18.3 ms | 142 | 1.62 M |
| boss_fight | 113.4\* / 164.9 / 164.9 | 3.4\* / 156.6 / 156.7 | 6.1 ms | 6.1 / 6.2 ms | 144 | 1.75 M |

\* First boss_fight pass: one **6.2 s freeze** inside the measurement window, with every other frame at 165 fps. It did not
come back in passes 2 and 3. A one-time shader or pipeline compile, or a D3D shader-cache fill on first use, is the likely
cause. A cold-cache player would see this, so it needs checking. A single run at the start of the session also stalled
for about 9 s right after `ready`.

## Results — q=med (rough mobile proxy; this is not a real mobile device)

Same desktop GPU at 1920x1080 and DPR 1, with only the quality tier lowered. A phone has a far weaker GPU, so these numbers
say nothing about real mobile FPS. They only show how much lighter med is.

| Scene | Avg FPS | 1% low | Avg frame time | Draw calls | Triangles |
|---|---|---|---|---|---|
| run | 165.0 (vsync cap) | 161.3 | 6.1 ms | 95 | 0.55 M |
| combat | 165.0 (vsync cap) | 161.3 | 6.1 ms | 119 | 0.60 M |
| boss_fight | 164.9 (vsync cap) | 156.6 | 6.1 ms | 122 | 0.74 M |

## Findings

1. **Combat on q=high is the bottleneck:** a steady 55–65 fps, with frames at 12–18 ms, against 127 fps when running.
   The same scene on q=med stays at the 165 Hz cap, so the cost comes from a high-tier feature that scales with the
   wraiths, their effects or post-processing. The triangle count only rises from 1.56 M to 1.62 M, so geometry is not the
   cause. Profile the wraith materials, trails and the post passes that only q=high runs.
2. **The run scene has periodic 12–18 ms spikes** (1% low of about 60–67 fps).
3. **First-time boss_fight hitch of about 6 s.** The cause needs to be found: pre-compile the boss and arena materials
   when the game loads, or warm them before the boss spawns.

## Not done: boss v2 GPU clay renders (step 1)

- `blender/boss_v2/{A,B,C}/boss_*.blend` do not exist on the branch yet. Only `clay_render.py` is there.
- Blender is not installed on this machine.
- The GPU is AMD, so Cycles has no CUDA or OptiX. The GPU backend here would be **HIP**, set with
  `cycles.device='GPU'` and `compute_device_type='HIP'`.
- `clay_render.py` hard-codes `scn.cycles.device = 'CPU'` (line 92) and needs a device switch before it can render on a GPU.
