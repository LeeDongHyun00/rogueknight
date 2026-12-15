// World layout + look constants shared by every world sub-module.
// Coordinates: the player spawns in the barley at +Z and looks toward -Z, where the stone path,
// the lanterns, the plaza (boss arena), the pavilion terrace, the far ridges and the black sun line up.
import * as THREE from 'three';

const deg = Math.PI / 180;

// Black sun: in front of the spawn view (-Z), slightly right of centre, low in the sky.
export const SUN_ELEV = 14.0 * deg;
export const SUN_AZ = 7 * deg; // + = to the right of the spawn view (toward +X)
export const SUN_DIR = new THREE.Vector3(Math.sin(SUN_AZ) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), -Math.cos(SUN_AZ) * Math.cos(SUN_ELEV)).normalize();
export const SUN_ANG_RADIUS = 0.04; // radians (stylised, ~2.3 deg)

// Wind blows away from the spawn camera and slightly right, so gust bands roll "into" the view.
export const WIND_DIR = new THREE.Vector2(0.42, -0.9).normalize();
export const GUST_SPEED = 5.0; // m/s the gust pattern travels

export const TERRAIN_SIZE = 640; // metres across (square, centred on origin)

export const SPAWN = { x: -4.3, z: 34 };
export const SPAWN_YAW = Math.PI; // facing -Z

export const PLAZA = { x: 0, z: -62, r: 18, paveR: 20.5 };
export const TERRACE = { x0: -15, x1: 15, z0: -100, z1: -80, h: 1.6 };
// 11 treads of 0.31 m, 12 risers of 0.133 m (real stair proportions; every riser < 15 cm)
export const STEPS = { x0: -3.6, x1: 3.6, z0: -80, z1: -75.4, n: 11 }; // tread 0.418 m > player radius: a body never spans two risers
export const PAVILION = { cx: 0, cz: -90, floorH: 0.12, hx: 9, hz: 5, colsX: [-8, -4, 0, 4, 8], colsZ: [-4, 0, 4] };

// Path centre line: gentle S-curve that straightens into the plaza.
export const PATH_Z0 = 95; // starts behind the spawn
export const PATH_Z1 = PLAZA.z + PLAZA.r - 1; // ends on the plaza edge
export const PATH_HALF = 1.55;
export function pathX(z) {
  const k = THREE.MathUtils.clamp((z - PATH_Z1) / 22, 0, 1);
  return (1.7 * Math.sin(z * 0.043 + 0.5) + 0.6 * Math.sin(z * 0.11)) * k;
}

export const BOUNDS = { minX: -120, maxX: 120, minZ: -140, maxZ: 120 };

// Lantern rows along the path (pairs), plus 4 around the plaza.
export const LANTERN_ZS = [23, 11, -1, -13, -25, -36];
export const LANTERN_OFFSET = 2.75;

// Palette (sRGB hex from docs/ART_DIRECTION.md); converted to linear where used.
export const PAL = {
  skyTop: 0x1b2133,
  storm: 0x3a3f55,
  horizon: 0xf2a65a,
  horizonHot: 0xffd59a,
  corona: 0xffcf6b,
  barleyRipe: 0xc9a24a,
  barleyTip: 0xf0d68a,
  barleyShadow: 0x6b5a2a,
  barleyBase: 0x58603a,
  granite: 0x8d8a83,
  graniteDark: 0x4a4a4c,
  tile: 0x3b4048,
  red: 0x8e2b22,
  green: 0x2f6b55,
  blue: 0x2b4f7a,
};

export function lin(hex, mul = 1) {
  const c = new THREE.Color(hex);
  return [c.r * mul, c.g * mul, c.b * mul];
}
export function glslVec3(a) {
  return `vec3(${a.map((v) => v.toFixed(5)).join(', ')})`;
}

// Korean hall proportions (5 x 2 bays + open front 툇간, 1 m 기단, deep 팔작 roof with strongly upswept eaves);
// pats = [door lattice, transom lattice] per front bay (0 띠살, 1 빗살, 2 완자살, 3 정자살)
const HALL = { nx: 5, bay: 3.3, nz: 2, dbay: 3.0, toe: 1.5, margin: 1.6, P: 1.0, steps: 5, colH: 3.6, eave: 2.1, lift: 1.2, ridge: 4.2 };

// Secondary structures that keep every view direction inhabited (see structures.js).
export const SITES = {
  hongsal: { z: 58 }, // 홍살문 red arrow gate across the path behind the spawn
  iljumun: { z: 90 }, // 일주문 roofed gate where the path begins
  jeongja: { x: 46, z: 116, r: 7, rot: -0.55 }, // 정자 small pavilion on the knoll behind the spawn (right)
  village: { x: -62, z: 182, r: 34 },
  // temple precinct across the path (mid-ground depth plane): front wall with a 솟을삼문 the path runs
  // through, side walls back toward the plaza, two halls flanking the path facing it
  precinct: { z: -6, x0: -27, x1: 27, zBack: -42.81, GW: 3.6 }, // side walls meet the plaza court's walls (x = ±27)
  hallL: { x: -19.5, z: -24, rot: Math.PI / 2, ...HALL, glow: 1.25, pats: [[1, 2], [0, 3], [2, 2], [0, 3], [1, 2]] },
  hallR: { x: 20.5, z: -30.5, rot: -Math.PI / 2, ...HALL, glow: 1.2, pats: [[0, 2], [3, 3], [1, 2], [3, 3], [0, 2]] },
  // low wall corner right of the path near the spawn (mid-ground depth, below the camera line)
  // open 정자 in the mid-ground left of the path (~19 m off it), lamp-lit, inside a low giwa-capped wall corner
  midJeongja: { x: -13.5, z: 9, rot: Math.PI / 2, wall: { x: -20, z0: 16, x1: -13, z1: -5.69 } },
  frameWall: { x: 6.8, z: 12.5, ax: 4.5, az: 18.19 }, // wall run beside the path down to the precinct front wall
  // walled compound behind the spawn (seen in the front / orbit views)
  hallB: { x: 25, z: 80, rot: Math.PI, wx: 13.5, wz: 11, ...HALL, glow: 1.1, pats: [[2, 2], [0, 3], [1, 2], [0, 3], [2, 2]] },
  // far rooflines beyond the play area: [x, z, rot, A, B]
  farRoofs: [[-70, -178, 0.2, 7, 4.5], [-38, -198, -0.1, 9, 5.5], [-50, -190, 0.05, 5, 3.5], [55, -186, 0.15, 8, 5], [92, -162, -0.4, 6, 4], [-16, -222, 0, 10, 6], [146, -84, 1.3, 7, 4.5], [-146, -64, -1.4, 7, 4.5], [-108, -152, 0.5, 6, 4], [-150, 20, -1.5, 6, 4]],
};
