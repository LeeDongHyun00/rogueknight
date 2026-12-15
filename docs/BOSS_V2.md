# Boss v2 — 까치의 수호신 (Magpie Guardian of the Eclipse)

Status: **design phase (clay mockups)**. The v1 boss (`blender/boss.blend`, `public/assets/boss.glb`) stays in the
game until a v2 model passes clay review, material review and the in-game blind A/B. BOSS v1 work is stopped.

## References (concept art vs. in-game renders, kept apart)
- **Concept art (target look, not game renders):**
  - `docs/reference/user_boss_magpie_concept.webp`: the new direction. A magpie deity in layered black, ivory and crimson robes; beaked white mask; ring halo around a black sun; iridescent blue-green tail feathers; white shoulder feathers; bells and red cords; the fallen husk with a living magpie flying out.
  - `docs/reference/user_boss_eclipse_guardian.webp`: v1 concept. Black sun, gold wings, blue-black armor.
- **In-game renders of v1, the baseline to beat:** `docs/reference/boss_v1_ingame/*.jpg`. Problem: it reads as a toy, figurine or plastic, a simple low-poly model.

## Keep
Black sun; gold wings (now magpie wings with gilded metal); blue-black armor; crimson cloth; magpie symbolism.

## Story
A magpie guardian spirit bound to the eclipse. The magpie once carried good news and was sealed inside giant armor.
Real feathers and the living creature must show between the armor plates throughout the fight. On death the armor
loses its weight and collapses, and a single magpie flies out of it. Foreshadow the transformation in the design from the start.

## Quality bar: user spec (verbatim)
```
현재 보스의 실제 게임 스크린샷을 기준으로 보스 캐릭터의 모델링과 재질을 전면 재제작해.
목표는 클레르 옵스퀴르 33 원정대 수준의 회화적인 다크 판타지와 사실적인 물리 재질을 결합한 AAA급 보스 몬스터다.
현재 결과물의 가장 큰 문제는 장난감, 피규어, 플라스틱, 단순한 로우폴리 모델처럼 보인다는 점이다.
기존의 검은 해, 금빛 날개, 흑청색 갑옷, 진홍색 천, 까치의 상징성은 유지한다.

[1. 모델링 품질] 기본 도형을 조합한 흔적이 보이지 않도록 한다. 갑옷은 실제 장인이 제작한 것처럼 각 부위의 구조와 두께, 결합 관계를 설계한다.
- 흉갑의 입체적인 곡률과 중앙 능선 - 여러 장의 금속판이 겹치는 견갑 - 금속판 안쪽의 어두운 틈과 두께 - 리벳, 경첩, 가죽 연결부
- 손가락 마디별 독립적인 갑주 - 금속 가장자리의 정교한 베벨 - 비대칭적인 마모와 미세한 찌그러짐 - 한국 전통 금속 공예에서 영감을 얻은 음각과 양각
카메라를 가까이 가져가도 구조가 무너지지 않아야 한다.

[2. 금속 재질] 모든 갑옷은 물리 기반 PBR 재질로 제작한다. Base Color / Normal / Roughness / Metallic / Ambient Occlusion. 각 맵에 서로 다른 물리적 정보를 반영한다.
흑청색 갑옷: 미세한 망치질 흔적, 서로 다른 방향의 가는 긁힘, 불규칙한 표면 거칠기, 모서리에 드러나는 밝은 금속, 홈과 틈에 쌓인 산화물과 먼지, 빛의 방향에 따라 이동하는 반사광, 검푸른 금속 특유의 깊은 색 변화.
금속 전체에 동일한 노이즈를 뿌리지 않는다. 접촉과 마찰이 발생하는 위치에 따라 마모를 설계한다.

[3. 금색 장식] 밝은 노란색 테두리의 반복 사용을 제거한다. 금색은 오래된 황동, 금박, 산화된 청동을 구분하여 표현한다.
빛을 직접 받는 부분만 날카롭게 반짝이고 나머지 부분은 어둡고 깊은 금속색을 유지한다. 금색 장식에는 실제 높낮이가 있는 세공과 한국적인 구름, 매화, 보리 이삭 문양을 넣는다.

[4. 까치의 날개] 실제 까치의 해부학적 깃털 구조를 참고한다. 흰색 어깨깃, 검은색 덮깃, 청색과 녹색의 구조색, 길고 유려한 꼬리깃,
서로 다른 길이와 각도의 깃털, 깃털 중심축과 미세한 깃가지, 일부 손상되거나 갈라진 깃털. 동일한 깃털 메시를 단순 반복한 부채 형태를 피한다. 금속과 생물의 깃털이 자연스럽게 결합되어야 한다.

[5. 천과 가죽] 진홍색 천에는 실제 직조 패턴과 올의 방향, 중력에 의한 주름, 헤진 가장자리, 입체적인 금실 자수를 구현한다.
가죽에는 모공과 눌림, 접힘, 봉제선과 마찰 흔적을 표현한다. 금속, 가죽, 천, 깃털은 동일한 조명 아래에서도 재질 차이가 명확하게 보여야 한다.

[6. 조명과 렌더링] HDR 환경 반사, 부드러운 간접광, 방향성 있는 주광, 차가운 보조광, 일식에서 발생하는 따뜻한 역광, 접촉 그림자, 부위별 AO, 절제된 Bloom, 영화적인 톤 매핑, 고품질 안티앨리어싱.
갑옷의 무게와 입체감이 조명만으로도 드러나야 한다. 과도한 발광으로 부족한 모델링을 가리지 않는다.

[8. 품질 검증] 기능 개발보다 보스의 시각적 완성도를 우선한다. 먼저 서로 다른 디자인 목업 3개 이상을 제작한다.
각 후보 제출 화면: 1 정면 전신, 2 45도 전신, 3 측면과 후면, 4 투구 초근접, 5 흉갑과 견갑 확대, 6 금속과 천의 재질 확대, 7 날개의 깃털 확대, 8 실제 게임 카메라 거리, 9 사망 후 까치로 변하는 과정.
형상은 무채색 Clay Render로 먼저 심사하고 통과한 모델에 재질과 조명을 적용한다. 독립적인 비평가를 사용해 Gauntlet Loop를 진행한다.
매 반복마다 가장 큰 시각적 결함 하나를 찾아 수정하고 이전 최고안과 동일한 조건에서 비교한다.
최종적으로 Blender 원본, PBR 텍스처, 실제 웹 실행 화면을 각각 제출한다. 콘셉트 아트와 실제 게임 렌더를 명확히 구분한다.
```

## Pipeline (lead plan)
1. **Clay gate (G1):** three independent builders each make a different design, A, B and C (below), as Blender high-poly
   sculpt or hard-surface sources. Each submits the 9 views as neutral grey clay renders under identical lighting and cameras.
   A fresh blind critic ranks them against the concept art (labels shuffled). Then: loop on the winner (plus the runner-up if close), one largest gap per
   iteration, re-rendered under the same cameras and compared with the previous best.
2. **Material gate (G2):** PBR on the winning shape: high to low bake, with Base Color, Normal, Roughness, Metallic and AO as separate maps.
   Lit turntables in a fixed Blender look-dev scene (warm eclipse backlight, cool fill, HDR environment). Blind A/B against the previous best.
3. **Game gate (G3):** rig with v1's bone-compatible clip set (Idle, Descend, Slam, Sweep, WingVolley, Nova, Stagger,
   Death), plus a magpie release in Death. Export `.glb` (≤90k tris lowpoly, ≤6 MB first target; budget revisited if the look needs it, with perf measured).
   Then the in-game blind A/B against v1 (boss_fight, victory and the boss preview views), smoke 58/58, contract unchanged.

## Design directions for the clay gate (revised: owner feedback "the mockups look like the previous boss")
The boss **is the character in `user_boss_magpie_concept.webp`**, not an armored winged guardian like v1.
- **Required identity for every design:**
  - a tall, slender magpie deity in a white beaked mask, with a plum-blossom hairpin, bells and red cords;
  - a black feathered neck and body, with a white scapular feather mantle;
  - a black outer robe with gold-embroidered borders, over an ivory pleated under-robe, with crimson sheer sashes and tassels;
  - long black clawed hands with gold talons, and bird legs with talons;
  - a long iridescent tail on the ground;
  - a thin gold ring halo framing a black-sun disc.
- **v1 keywords, reinterpreted:**
  - black sun = the halo disc;
  - gold = the embroidery, the ring and the talons;
  - blue-black = the iridescent feathers and the lacquered fittings;
  - crimson = the sashes.
- **Armor:** an accent only. No plated knight body and no fan of gold-feather wings.
- **The three variations:**
  - **A, faithful:** the closest 3D translation of the concept image.
  - **B, ceremonial guardian:** the "sealed" story told through ritual fittings: a lacquered lamellar cuirass or gorget showing under the open robe, plus bracers and a breast ornament. Still robe-dominant.
  - **C, creature:** the bird shows through. Sleeves and outer robe become real wing feathers, with more plumage and exposed scaled legs.
- **Death:** the robe and mask collapse into an empty husk, and a living magpie flies out, as in the concept.

## Decision
After clay gate G1 (blind ranking B > A > C > v1: B won the close-ups, A the silhouette and the death), the owner chose **A (faithful)**.
B and C are retired. Each A revision is now judged blind against the previous best A under the same cameras.
