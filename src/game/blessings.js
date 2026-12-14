// 축복 (blessings): roguelite upgrade pool with rarity tiers and stacking rules.
// Each blessing: id, rarity (0 common 상, 1 rare 희귀, 2 legendary 전설), max stacks, seal glyph,
// Korean/English names and descriptions; apply(stats, stack) mutates the run's stat block.

export const RARITY = [
  { id: 'common', ko: '일반', en: 'Common', weight: 62 },
  { id: 'rare', ko: '희귀', en: 'Rare', weight: 29 },
  { id: 'legend', ko: '전설', en: 'Legendary', weight: 9 },
];

export const BLESSINGS = [
  { id: 'edge', glyph: '刃', rarity: 0, max: 5, ko: '예리한 칼날', en: 'Keen Edge', dko: '피해 +15%', den: '+15% damage', apply: (s) => { s.dmgMul *= 1.15; } },
  { id: 'gale', glyph: '疾', rarity: 0, max: 4, ko: '질풍검', en: 'Gale Blade', dko: '공격 속도 +12%', den: '+12% attack speed', apply: (s) => { s.atkSpeed *= 1.12; } },
  { id: 'heart', glyph: '心', rarity: 0, max: 5, ko: '강철 심장', en: 'Iron Heart', dko: '최대 체력 +20, 체력 30% 회복', den: '+20 max HP, heal 30%', apply: (s, n, g) => { s.maxHp += 20; g?.heal(s.maxHp * 0.3); } },
  { id: 'wind', glyph: '風', rarity: 0, max: 3, ko: '바람걸음', en: 'Wind Step', dko: '회피 재사용 대기시간 −20%', den: '−20% dodge cooldown', apply: (s) => { s.dodgeCdMul *= 0.8; } },
  { id: 'pull', glyph: '引', rarity: 0, max: 3, ko: '빛의 인력', en: "Light's Pull", dko: '빛 조각 흡수 범위 +60%', den: '+60% shard magnet range', apply: (s) => { s.magnet *= 1.6; } },
  { id: 'fatal', glyph: '必', rarity: 0, max: 4, ko: '일격필살', en: 'Fatal Strike', dko: '치명타 확률 +10% (피해 ×1.8)', den: '+10% crit chance (×1.8)', apply: (s) => { s.crit += 0.1; } },
  { id: 'mend', glyph: '光', rarity: 0, max: 3, ko: '치유의 빛', en: 'Mending Light', dko: '빛 조각마다 체력 1 회복', den: 'Each shard heals 1 HP', apply: (s) => { s.mend += 1; } },
  { id: 'blood', glyph: '血', rarity: 1, max: 3, ko: '피의 서약', en: 'Blood Oath', dko: '적중 시 체력 2 흡수', den: 'Heal 2 HP on every hit', apply: (s) => { s.lifesteal += 2; } },
  { id: 'wave', glyph: '氣', rarity: 1, max: 3, ko: '검기', en: 'Sword Wave', dko: '세 번째 베기가 검기를 날린다', den: '3rd strike looses a crescent wave', apply: (s) => { s.wave += 1; } },
  { id: 'flame', glyph: '炎', rarity: 1, max: 3, ko: '홍염 망토', en: 'Crimson Cape Flame', dko: '주변의 적을 불태운다 (초당 8)', den: 'Burn nearby foes (8/s)', apply: (s) => { s.aura += 1; } },
  { id: 'shadow', glyph: '影', rarity: 1, max: 2, ko: '그림자 베기', en: 'Shadow Cut', dko: '구르며 지나간 적을 벤다', den: 'Dodging cuts through foes', apply: (s) => { s.shadowCut += 1; } },
  { id: 'jade', glyph: '玉', rarity: 2, max: 2, ko: '옥의 결계', en: 'Jade Ward', dko: '20초마다 공격 한 번을 막는다', den: 'Blocks one hit every 20 s', apply: (s) => { s.ward += 1; } },
  { id: 'undying', glyph: '不', rarity: 2, max: 1, ko: '불굴', en: 'Indomitable', dko: '치명상을 한 번 버틴다', den: 'Survive one lethal blow', apply: (s) => { s.indomitable += 1; } },
];

export const BLESSING_BY_ID = Object.fromEntries(BLESSINGS.map((b) => [b.id, b]));

export function baseStats() {
  return { dmgMul: 1, atkSpeed: 1, maxHp: 100, dodgeCdMul: 1, magnet: 3.4, crit: 0.05, mend: 0, lifesteal: 0, wave: 0, aura: 0, shadowCut: 0, ward: 0, indomitable: 0 };
}

// Pick 3 distinct, non-maxed blessings. Rarity rolls first (luck rises a little with level), then a
// blessing of that rarity; falls back to any rarity when a tier is exhausted.
export function rollChoices(rng, stacks, level, count = 3) {
  const out = [];
  const avail = (r) => BLESSINGS.filter((b) => (r < 0 || b.rarity === r) && (stacks[b.id] || 0) < b.max && !out.includes(b));
  const luck = Math.min(10, level * 1.2);
  for (let i = 0; i < count; i++) {
    const w0 = RARITY[0].weight - luck, w1 = RARITY[1].weight + luck * 0.65, w2 = RARITY[2].weight + luck * 0.35;
    const x = rng() * (w0 + w1 + w2);
    let r = x < w0 ? 0 : x < w0 + w1 ? 1 : 2;
    let pool = avail(r);
    while (!pool.length && r > 0) pool = avail(--r);
    if (!pool.length) pool = avail(-1);
    if (!pool.length) break;
    out.push(pool[Math.floor(rng() * pool.length)]);
  }
  return out;
}
