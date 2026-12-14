# Knight character source

| File | What it is |
| --- | --- |
| `build_knight.py` | Procedural builder: textures, meshes, armature, skin weights, materials, animation actions, `.blend` save and GLB export. Deterministic and re-runnable. |
| `knight.blend` | Editable source written by the script. |
| `textures/*.png` | Generated 1024² *source* atlases (armor, cloth: base colour, ORM, normal, height) and the 256×1024 plume strip (base colour, ORM, normal). The `.blend` refers to these by relative path. |
| `textures/baked/*.png` | Baked game textures, one set per material on unique UVs: `M_Armor` and `M_Cloth` 2048² (ORM 1024²), `M_Gold` 1024², `M_Visor` 256². Base colour (cloth alpha in A), ORM (R = baked AO, G = roughness, B = metal) and tangent-space normal. Written by `--bake`. |
| `../public/assets/knight.glb` | Runtime asset loaded by `src/player/character.js`. |

Blender 4.5 LTS: `/opt/blender/blender-4.5.17-linux-x64/blender`.

## Rebuild everything from the script

```
blender -b --factory-startup -P blender/build_knight.py
```

This takes about 45 s without baking. Options go after `--`:

- `--bake` also runs the high-poly bake (Cycles CPU, about 7 min on 4 cores) and rewrites `textures/baked/`. Run it after any change to geometry, UVs or source textures: the game UVs are regenerated on every export, so stale bakes no longer line up.
- `--skip-textures` reuses existing source PNGs; use it if you hand-painted them.
- `--no-export` saves the `.blend` only.
- `--preview DIR` renders Cycles stills. Related options:
  - `--views front,back,side,face`
  - `--pose Run:12`
  - `--res 900`
  - `--samples 24`

A full rebuild overwrites `knight.blend`. If you edit by hand, use the next workflow instead.

## Edit by hand, then re-export

1. Open `blender/knight.blend`. Everything is in the `Knight` collection:
   - Each part is its own object (`Helmet`, `Plume`, `Cape`, `Pauldrons`, `Boot_Shaft` and so on), skinned to the armature object `Knight_Rig` with an Armature modifier.
   - Symmetric parts are modelled on +X, which is the knight's left. They use a live Mirror modifier with vertex-group mirroring.
   - Smooth parts keep a live Subdivision modifier.
2. Edit the meshes, weights, materials or actions. There are 13 actions:
   - Locomotion: `Idle`, `Walk`, `Run`, `RunStop`, `RunStopR`.
   - Combat: `Attack1`, `Attack2`, `Attack3`, `Finisher`, `Dodge`, `Hit`, `Die`, `Sheathe`.

   Each action sits on its own muted NLA track so the exporter picks it up.
3. Re-export without rebuilding:

   ```
   blender -b blender/knight.blend -P blender/build_knight.py -- --export-only
   ```

   Add `--bake` if you changed geometry (the game UVs are regenerated, so the bake must be redone).

   The export works like this:
   - It duplicates the parts, applies the non-Armature modifiers and joins them into `EXPORT_Knight_Body` and `EXPORT_Knight_Sword`.
   - It gives the joined meshes a unique `UVBake` layout (Smart UV Project per material, one 0–1 atlas per material; hair cards keep their strand UVs).
   - With `--bake` it bakes the high-poly onto that layout (see below).
   - It swaps in the baked game materials (`GAME_M_*` in the `.blend`, exported under the runtime names `M_*`), keeps only `UVBake`, and exports tangents.
     If `textures/baked/` is missing it falls back to the tiled source materials.
   - It writes the GLB with embedded WEBP textures and all actions as clips, then deletes the temporary objects.
   - It runs glTF-Transform `optimize` (meshopt geometry compression + quantization; `--no-optimize` skips it). The runtime registers `MeshoptDecoder`.
   - It prints the size, triangle count, materials and clips.

## High-poly source and bake

- Collection `HighPoly` (hidden, never exported) holds `HP_<part>` copies of every opaque part with live modifiers: bevelled hard edges (metal), +2 subdivision levels, `HP_Engrave` displacement from `textures/armor_height.png` (hammered dents, engraved trim and cloud scrolls, lamellar rows and lacing), `HP_Hammer` Voronoi dimples on metal, `HP_Wrinkles` on cloth, plus `HP_Rivets` (real rivet domes snapped onto the lamellar plates). Sculpt or edit these freely.
- `--bake` merges the high-poly per material (Cycles syncs the scene once per source object), then bakes selected-to-active per material with its own cage distance (`BAKE_SETS`; cloth uses a short ray so the cape lining never sees the outer layer): tangent normal, AO (16 samples, 9 cm), and base colour / roughness / metal / alpha through temporary emission rewiring of the source materials. Empty atlas space is filled by pull-push so mip-mapping never bleeds black into seams.
- The source materials' own normal maps are part of the high-poly shading, so the baked normal carries both the geometric detail and the hammered / woven micro-detail.

## Conventions

- **Axes and size:** metres, Z up, feet at the origin, about 1.87 m to the top of the helmet. The knight faces **−Y** in Blender (Blender's Front view), which glTF/three.js maps to **+Z**. Blender +X is the knight's left.
- **Materials (5), each with base colour + ORM + normal in the GLB:**
  - `M_Armor`: steel, lacquer, leather and jade (source atlas also has the blade region: polished steel with a faint hamon).
  - `M_Gold`: metallic gold trim, wings, crown collar, fittings.
  - `M_Cloth`: cape, scarf, skirt and trousers. The baked alpha makes the ragged hem.
  - `M_Plume`: alpha-clipped horsehair cards (generated strand normal + ORM, not baked).
  - `M_Visor`: emissive jade. The runtime boosts its emissive intensity so it blooms.
- **Plume:** 330 tapered strand cards with uniformly random twist (volume from every view) clamped in the gold crown collar, rising ~9 cm, arcing back and falling to the shoulder blades; core clumps plus looser outer wisps. Bones `plume_01-06`.
- **Bones:**
  - Humanoid set: `root`, `hips`, `spine_01-03`, `neck`, `head`, `shoulder/upperarm/forearm/hand_L/R`, `thigh/shin/foot/toe_L/R`.
  - Spring chains: `cape_{LL,L,R,RR}_01-05`, `plume_01-06`, `skirt_{FL,FR,L,R,BL,BR,B}_01-02`, `tassel_01-02`. Every chain ends in an `_end` bone.
  - Weapon bones:
    - `weapon` is parented to `root`. It is the sword itself, origin at the guard, and it is keyed with location and rotation in every action. Combat clips move it between the scabbard and the right hand.
    - `grip_R` is a non-deform child of `hand_R`. Its rest pose equals the sword held in the hand, and the runtime snaps `weapon` to it while the sword is drawn.
    - `weapon_tip` is a non-deform child of `weapon`, at the blade tip (0.68 m).
  - The runtime exposes `sockets.weapon`, which is local +Y from the guard toward the tip, `sockets.weaponLength` and `head`.
- **Animation:**
  - 60 fps, in place, every bone keyed on every frame.
  - Walk is authored for 1.7 m/s with a 1.0 s cycle.
  - Run is authored for 5.5 m/s with a 41-frame (0.683 s) cycle.
  - Phase 0 of both cycles is the left heel strike.
  - `RunStop` plants the left foot and `RunStopR` plants the right foot. The runtime picks one from the current run phase. Both end exactly on Idle frame 0.
  - Feet are placed with analytic IK against a stance plan, so contact points do not slide at the authored speed. The runtime scales playback rate by `speed / authoredSpeed`.
- **Combat clips:**
  - The clips are built with parameter poses in `combat_specs()`, using arm IK on a grip frame for one- and two-handed holds. `ATTACK_HIT` and `ATTACK_T` hold the hit times and durations.
  - Durations and hit frames:
    - `Attack1`: 0.70 s, draw-cut. The sword leaves the scabbard at 0.13 s and the hit is at 0.28 s.
    - `Attack2`: 0.617 s, return cut, hit at 0.25 s.
    - `Attack3`: 0.80 s, two-handed overhead cut, hit at 0.36 s.
    - `Finisher`: 1.20 s, wind-up, stepping two-handed overhead blow, hit at 0.60 s, follow-through and recovery.
    - `Dodge`: 0.55 s, in-place forward roll that ends in a ready stance.
    - `Hit`: 0.35 s.
    - `Die`: 1.6 s. The runtime holds its last frame.
  - `Sheathe` (0.8 s) is played by the runtime as a right-arm-only layer. Its frame 0 is the low-ready carry pose, and the sword is home at 0.48 s.
- **Cape:**
  - The outer cloth has geometric folds (`cape_fold`) and a back slit from `CAPE_SLIT_V` to the hem. Two vertex copies run along the slit: the left flap is skinned to the L columns, the right flap to R.
  - An inner lining layer sits 8 mm inside the outer cloth, offset along the true surface normal (outer normals face out, lining normals face in). The vertex colour attribute `Col` darkens it to 0.34, and the same attribute adds fold occlusion on the outer face.
  - The source `M_Cloth` multiplies its base colour by `Col`; the bake carries that into the baked base colour, so the GLB has no `COLOR_0`.
  - The weave is an irregular hand-loomed crimson (yarn-lot tone drift, warp streaks, slubs), no plaid.
- **Scarf:** one crumpled band wound ~2.6 times around the neck as a spiral, sagging at the front, with a drape over the shoulders and a loose end on the chest.
  - Emblem: metallic gold satin-stitch with a dark couching outline.
- **Spring bones:** the chains carry only a light authored motion in the clips. Cape, plume, skirt and tassel motion comes from the spring simulation in `src/player/character.js` (`CHAIN_DEFS`, `COLLIDERS`).

## Budgets (current export)

| Item | Value |
| --- | --- |
| Triangles | 49.1k |
| Materials | 5 |
| Textures | 15 embedded WEBP (largest 2048²) |
| Actions | 13 |
| GLB size | about 5.3 MB (meshopt + quantized) |
