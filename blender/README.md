# Knight character source

| File | What it is |
| --- | --- |
| `build_knight.py` | Procedural builder: textures, meshes, armature, skin weights, materials, animation actions, `.blend` save and GLB export. Deterministic and re-runnable. |
| `knight.blend` | Editable source written by the script. |
| `textures/*.png` | Generated 1024² texture atlases (armor, cloth) and the 256×1024 plume strip. The `.blend` refers to these by relative path. |
| `../public/assets/knight.glb` | Runtime asset loaded by `src/player/character.js`. |

Blender 4.5 LTS: `/opt/blender/blender-4.5.17-linux-x64/blender`.

## Rebuild everything from the script

```
blender -b --factory-startup -P blender/build_knight.py
```

This takes about 15 s. Options go after `--`:

- `--skip-textures` reuses existing PNGs; use it if you hand-painted them.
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
2. Edit the meshes, weights, materials or actions. There are 12 actions:
   - Locomotion: `Idle`, `Walk`, `Run`, `RunStop`, `RunStopR`.
   - Combat: `Attack1`, `Attack2`, `Attack3`, `Dodge`, `Hit`, `Die`, `Sheathe`.

   Each action sits on its own muted NLA track so the exporter picks it up.
3. Re-export without rebuilding:

   ```
   blender -b blender/knight.blend -P blender/build_knight.py -- --export-only
   ```

   The export works like this:
   - It duplicates the parts, applies the non-Armature modifiers and joins them into `EXPORT_Knight_Body` and `EXPORT_Knight_Sword`.
   - It writes the GLB with embedded WEBP textures and all actions as clips, then deletes the temporary objects.
   - It prints the size, triangle count, materials and clips.

## Conventions

- **Axes and size:** metres, Z up, feet at the origin, about 1.87 m to the top of the helmet. The knight faces **−Y** in Blender (Blender's Front view), which glTF/three.js maps to **+Z**. Blender +X is the knight's left.
- **Materials (5):**
  - The armor atlas also has a blade region in its top-right corner: polished steel with a faint hamon.
  - `M_Armor`: steel, lacquer, leather and jade share one atlas, with base colour, ORM and normal maps.
  - `M_Gold`: plain metallic gold.
  - `M_Cloth`: cape, scarf, skirt and trousers share one atlas. The cape's alpha cutout makes the ragged hem.
  - `M_Plume`: alpha-clipped hair cards.
  - `M_Visor`: emissive jade. The runtime boosts its emissive intensity so it blooms.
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
    - `Attack3`: 0.80 s, two-handed overhead finisher, hit at 0.36 s.
    - `Dodge`: 0.55 s, in-place forward roll that ends in a ready stance.
    - `Hit`: 0.35 s.
    - `Die`: 1.6 s. The runtime holds its last frame.
  - `Sheathe` (0.8 s) is played by the runtime as a right-arm-only layer. Its frame 0 is the low-ready carry pose, and the sword is home at 0.48 s.
- **Cape:**
  - The outer cloth has geometric folds (`cape_fold`) and a back slit from `CAPE_SLIT_V` to the hem. Two vertex copies run along the slit: the left flap is skinned to the L columns, the right flap to R.
  - An inner lining layer sits 9 mm inside the outer cloth. The vertex colour attribute `Col` darkens it to 0.34, and the same attribute adds fold occlusion on the outer face.
  - `M_Cloth` multiplies its base colour by `Col`. Every other part carries a white `Col`, so the attribute is exported as `COLOR_0`.
  - Emblem: metallic gold satin-stitch with a dark couching outline.
- **Spring bones:** the chains carry only a light authored motion in the clips. Cape, plume, skirt and tassel motion comes from the spring simulation in `src/player/character.js` (`CHAIN_DEFS`, `COLLIDERS`).

## Budgets (current export)

| Item | Value |
| --- | --- |
| Triangles | 47.3k |
| Materials | 5 |
| Textures | 7 (largest 1024²) |
| Actions | 12 |
| GLB size | about 6.9 MB |
