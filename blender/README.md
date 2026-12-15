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

# Boss source: 일식의 수호자 (Guardian of the Eclipse)

| File | What it is |
| --- | --- |
| `build_boss.py` | Stage 1: low-poly parts, atlas UVs, high-poly source, rig, skin weights and 8 actions, saved to `boss.blend`. It is also a library imported by `bake_boss.py`. |
| `bake_boss.py` | Stage 2: design maps, Cycles bake from high to low, PBR compose, GLB export and meshopt compression. |
| `boss.blend` | Editable source. It contains three collections: `Boss_Parts`, `Boss_HighPoly` and `Boss_Rig`. |
| `textures/boss_<mat>_{basecolor,orm,normal}.webp` | Baked 2048² PBR maps for `armor`, `gold`, `feather` and `cloth`. |
| `textures/boss_<mat>_height.png` | 16-bit height map that drives the high-poly Displace modifiers. |
| `textures/boss_glow*` | Emissive swatch strip for the halo, eyes and chest rim. |
| `../public/assets/boss.glb` | Runtime asset loaded by `src/game/boss/index.js`, which uses the MeshoptDecoder. |

## Rebuild

```
blender -b --factory-startup -P blender/build_boss.py   # ~3 min: model, UVs, high-poly, rig, actions -> boss.blend
blender -b blender/boss.blend -P blender/bake_boss.py    # design + bake + compose + export
```

`bake_boss.py` options go after `--`:

- `--only gold,armor` re-bakes only some materials.
- `--export-only` re-exports the GLB and nothing else.
- `--ao-samples 16`
- `--quality 88`: WEBP quality.
- `--no-meshopt`

Cost: the bake runs on CPU with 3 threads. Armor and gold bake in 2 batches of parts (`--batches N` changes that), merged per UV island, so the peak is about 6.8 GB RAM. All four atlases take 12 to 20 minutes, depending on machine load.

## How the bake works

- **Low-poly (`Boss_Parts`):**
  - One object per part. L-side and centre parts are modelled, and the R twins are mirrored copies that share the L UV islands.
  - Each material has one unique 2048² atlas:
    - Revolved and swept surfaces (tori, bands, rings, tubes) get unrolled metric strip UVs, cut into chunks of 1.2 m or less.
    - Everything else is smart-projected.
    - Islands are then rescaled to uniform texel density (face attribute `fw` shrinks hidden inner shells) and packed.
  - Feathers and down use fixed shared slots (`FEATHER_SLOTS`). One representative per slot is baked (face attribute `bk=1`).
- **Design maps:** `compute_design` rasterises each atlas into world position, normal and design UV. From that it builds albedo, roughness, metallic and height. Engraved spirals, sun bursts, 운문 cloud motifs, ring and bead borders and plate noise are 3D surface decals, so motifs stay continuous across UV seams.
  - The low-pass part of the height map goes to the high-poly Displace modifier.
  - The high-pass rest is layered onto the baked normal as micro-detail.
- **High-poly (`Boss_HighPoly`, never exported):** `HP_<part>` is a copy of the low-poly part with these live modifiers:
  - Bevel: 8 mm, 2 segments, 40° angle limit (plate edges).
  - Subdivision: render level chosen per part for about 2–3.5 cm edges.
  - Displace: the height map through `UVMap`, ±2 cm (engraving, filigree, lame overlaps, feather barbs).
  - Rivets are HP-only objects (`HP_<part>_Rivets`).
  - The collection is viewport-disabled so the file opens fast. Enable it to inspect or edit.
- **Bake:**
  - Cycles CPU, selected to active, extrusion 3.5 cm, max ray 12 cm.
  - Tangent-space normal at 2 spp. AO at 16 spp, 0.9 m distance, with every high-poly part as an occluder.
  - The bake target is a temporary join of the material's `bk=1` faces.
- **Compose:**
  - `normal` = baked normal + micro-detail (UDN blend).
  - `orm` = (AO, roughness, metallic). glTF uses it as both occlusionTexture and metallicRoughnessTexture.
  - `basecolor` = albedo with a light AO cavity tint.
  - The down slot of the feather atlas keeps a procedural normal and a light AO, because the puffs in a cluster interpenetrate.
  - Cloth maps and the feather colour/ORM maps are box-downsampled to 1024² to stay inside the 6 MB budget.
- **Export:**
  - Copies of all parts are joined into `Guardian`, keeping `UVMap` only, with MikkTSpace tangents. Every face is a tri or quad, so the tangents match the bake.
  - The armature and actions are added, and textures are written as WEBP.
  - Then `npx @gltf-transform/cli meshopt` runs with `--level medium --quantize-texcoord 14`.

Pose parity: `node blender/boss_parity.mjs --ref <reference.glb>` (for example `git show <rev>:public/assets/boss.glb > /tmp/ref.glb`) compares every clip of a reference build at 9 times:
- Bone world transforms.
- Skinned motion of vertices paired on the same surface at rest.
- Front, side and top silhouette masks.

It fails when bones differ, when the paired skin motion p99 exceeds 5 cm, or when a silhouette XOR exceeds the rest-pose XOR by 5 %. Run it after any change to parts, weights or `mirror_lp`. R twins are mirrored copies of the finished L mesh, and their vertex groups (stored on the mesh) are renamed in place to the R bones.

To edit: change a low-poly part or the script, then re-run both stages. To hand-edit the high-poly, enable `Boss_HighPoly`, adjust its modifiers or add detail objects (set the custom props `mat`, `side`, `lp`, `hp_level` like the existing ones), then run `bake_boss.py`.

## Boss budgets (current export)

| Item | Value |
| --- | --- |
| Triangles | 89.1k (armor 28.8k, gold 33.5k, feather 18.5k, cloth 4.7k, glow 3.7k) |
| Materials | 5 (armor, gold, feather, cloth, glow) |
| Textures | 15 WEBP: 2048² for armor and gold (all maps) and the feather normal; 1024² for cloth and the feather colour/ORM |
| Actions | 8: Idle, Descend, Slam, Sweep, WingVolley, Nova, Stagger, Death |
| GLB size | 5.5 MB, meshopt + quantized |
