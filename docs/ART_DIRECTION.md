# Art direction — 흑일의 기사 (Knight of the Black Sun)

Target: a Korean-themed dark-fantasy third-person action game that reads as **AAA in stills
and in motion**, rendered in a browser. Fixed design elements (do not change):
**white horsehair plume and closed helmet · jade eye slit · blue-black armor · crimson cape with
gold thread embroidery · Korean traditional architecture in an East Asian fantasy setting ·
barley field, stone lanterns (석등), pavilion (누각), black sun · the Guardian of the Eclipse (일식의 수호자).**

Reference images (user-supplied, in `docs/reference/`):
- `user_hero_turnaround.webp` — **the protagonist.** Closed rounded black helmet with a central ridge, a
  V-shaped visor slit glowing jade/teal, small gold wing ornaments on the sides, a gold ring at the crown
  holding a long white horsehair plume that falls back past the shoulders. Hammered blue-black steel,
  layered lamellar pauldrons and rows of small plates down the torso and arms, fine gold
  cloud (구름) and barley/wheat line engraving. A coarse woven crimson scarf wrapped high around the
  neck, a long ragged crimson cape. On the back of the cape: a **gold ring (eclipse) flanked by barley
  sheaves with thread lines running down**. A jade disc pendant with a red knotted tassel at the belt, a
  wide leather belt, a navy pleated skirt over dark trousers, tall black boots, articulated gauntlets.
  Slim, tall, heroic proportions (~1.85 m).
- `user_boss_eclipse_guardian.webp` — **the boss, 일식의 수호자.** Massive armored giant, huge gold blade-feather
  wings with ring mechanisms at the shoulders, black eclipse disc with gold spikes behind the head
  (halo) and a second eclipse disc set in the chest, crimson torn tabard with gold suns, clawed gold feet.
- `user_black_sun_landscape.webp` — **the world.** A black sun (totality) with a thin gold corona and a small
  diamond-ring flare at its lower right edge, high in a slate-indigo storm sky; a band of apricot/amber
  light at the horizon with god rays breaking through clouds; layered granite ridges with pines
  (Korean mountains), valleys filled with drifting fog.

External look references studied by the lead (not stored in the repo):
- **Ghost of Tsushima**: golden-hour backlight, saturated but controlled palette, strong aerial
  perspective (fog layers separating fore/mid/background), a dense ground cover that *moves* — wind
  gusts visibly rolling across the field in waves — and floating particles (leaves/petals/chaff)
  catching the light. Rows of stone lanterns along a path. Minimal HUD.
- **Reference video (Unreal third-person demo)**: low over-the-shoulder follow camera; the character sits
  slightly left of centre in the lower third; the camera lags a little behind turns and pulls back
  when running; free orbit with mouse/drag; motion blur on fast camera moves; dense layering of
  props at every distance; soft contact shadows / AO grounding every object.

## Palette (sRGB, guidance)
- Sky top `#1b2133`, storm cloud `#3a3f55`, horizon glow `#f2a65a` → `#ffd59a`, corona `#ffcf6b`.
- Barley: ripe ochre `#c9a24a`, sunlit tips `#f0d68a`, shadowed stalks `#6b5a2a`, green-gray base `#58603a`.
- Stone (granite) `#8d8a83`, wet/dark stone `#4a4a4c`. Tile roof `#3b4048`.
- 단청 pavilion: red columns `#8e2b22`, green `#2f6b55`, blue `#2b4f7a`, ochre accents.
- Knight: armor `#151b28` with spec highlights, gold `#c9a14e`, crimson `#8c1a1f` → `#5a0f14`, jade `#6fe3c0` (emissive).

## Composition
Spawn in the barley field facing a stone path lined with 석등 that leads to a 누각 on a stone terrace.
The black sun hangs in front of the default camera direction, ~12–20° above the horizon, so the
default follow camera always sees: knight (lower third) → moving barley → lanterns/path → pavilion → mountains → black sun.
