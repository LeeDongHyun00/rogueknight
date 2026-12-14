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
2. Edit the meshes, weights, materials or actions. The actions are `Idle`, `Walk`, `Run`, `RunStop` and `RunStopR`. Each sits on its own muted NLA track so the exporter picks it up.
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
  - `M_Armor`: steel, lacquer, leather and jade share one atlas, with base colour, ORM and normal maps.
  - `M_Gold`: plain metallic gold.
  - `M_Cloth`: cape, scarf, skirt and trousers share one atlas. The cape's alpha cutout makes the ragged hem.
  - `M_Plume`: alpha-clipped hair cards.
  - `M_Visor`: emissive jade. The runtime boosts its emissive intensity so it blooms.
- **Bones:**
  - Humanoid set: `root`, `hips`, `spine_01-03`, `neck`, `head`, `shoulder/upperarm/forearm/hand_L/R`, `thigh/shin/foot/toe_L/R`.
  - Spring chains: `cape_{L,M,R}_01-05`, `plume_01-06`, `skirt_{FL,FR,L,R,BL,BR,B}_01-02`, `tassel_01-02`. Every chain ends in an `_end` bone.
  - Sockets: `weapon`, a child of `scabbard`. The runtime also exposes `head`.
- **Animation:**
  - 60 fps, in place, every bone keyed on every frame.
  - Walk is authored for 1.7 m/s with a 1.0 s cycle.
  - Run is authored for 5.5 m/s with a 41-frame (0.683 s) cycle.
  - Phase 0 of both cycles is the left heel strike.
  - `RunStop` plants the left foot and `RunStopR` plants the right foot. The runtime picks one from the current run phase. Both end exactly on Idle frame 0.
  - Feet are placed with analytic IK against a stance plan, so contact points do not slide at the authored speed. The runtime scales playback rate by `speed / authoredSpeed`.
- **Spring bones:** the chains carry only a light authored motion in the clips. Cape, plume, skirt and tassel motion comes from the spring simulation in `src/player/character.js` (`CHAIN_DEFS`, `COLLIDERS`).

## Budgets (current export)

| Item | Value |
| --- | --- |
| Triangles | 43.8k |
| Materials | 5 |
| Textures | 7 (largest 1024²) |
| GLB size | about 4.7 MB |
