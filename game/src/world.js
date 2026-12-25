// Emberlight Vale — the world: procedural terrain, named landmarks, settlements and roads.
import { MAP_W, MAP_H, B, TILE } from './config.js';
import { fbm, hash2 } from './noise.js';

export const LANDMARKS = [
  { id: 'hearthfall', name: 'Hearthfall Village', kind: 'town', x: 100, y: 150, blurb: 'Home of the Great Lantern.' },
  { id: 'spire',      name: 'The Lumen Spire',    kind: 'tower', x: 48,  y: 42,  blurb: 'An old light tower on the high moor.' },
  { id: 'moonwell',   name: 'Moonwell Shrine',    kind: 'shrine', x: 158, y: 60,  blurb: 'A ring of quiet water and carved stones.' },
  { id: 'beacon',     name: 'Ember Beacon',       kind: 'beacon', x: 168, y: 142, blurb: 'A cliff-fire that once guided carts home.' },
  { id: 'wayfarer',   name: "Wayfarer's Stones",  kind: 'stones', x: 38,  y: 138, blurb: 'Standing stones marked with travel runes.' },
  { id: 'cinderroot', name: 'Cinderroot Deepwood', kind: 'grove', x: 104, y: 88,  blurb: 'A dark old wood where lantern-moths gather.' },
];

// The route: the lantern's five sparks, in visiting order.
export const ROUTE = ['spire', 'moonwell', 'cinderroot', 'beacon', 'wayfarer'];

/** Generate the full world for a seed. Returns {biomes, height, landmarks, roads}. */
export function generateWorld(seed) {
  const n = MAP_W * MAP_H;
  const biomes = new Uint8Array(n);
  const height = new Float32Array(n);

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const i = y * MAP_W + x;
      // Continental shape: radial falloff from map centre makes coasts + a central vale.
      const dx = (x / MAP_W - 0.5) * 2, dy = (y / MAP_H - 0.5) * 2;
      const d = Math.sqrt(dx * dx + dy * dy);
      const base = fbm(x / 34, y / 34, seed, 5);
      const ridged = 1 - Math.abs(fbm(x / 60, y / 60, seed + 77, 3) * 2 - 1);
      let h = base * 0.85 + ridged * 0.15 - Math.pow(d, 2.6) * 0.55;
      height[i] = h;
      // moisture decides grass vs forest vs meadow
      const wet = fbm(x / 44, y / 44, seed + 303, 3);
      let b;
      if (h < 0.14) b = B.DEEP;
      else if (h < 0.21) b = B.WATER;
      else if (h < 0.245) b = B.SAND;
      else if (h < 0.62) {
        if (wet > 0.62) b = B.FOREST;
        else if (wet > 0.52) b = B.PINE;
        else if (wet > 0.40) b = B.MEADOW;
        else b = B.GRASS;
      }
      else if (h < 0.72) b = B.ROCK;
      else b = B.SNOW;
      biomes[i] = b;
    }
  }

  // Carve the landmarks into suitable ground and keep a flat hearth around the village.
  for (const lm of LANDMARKS) stampClearing(biomes, lm, seed);
  stampVillage(biomes, LANDMARKS[0], seed);

  // Roads: winding walkable paths from the village to each landmark.
  const roads = [];
  for (const lm of LANDMARKS.slice(1)) {
    const path = carveRoad(biomes, LANDMARKS[0], lm);
    roads.push(path);
  }
  // A ring road joining the far landmarks so driving feels connected.
  roads.push(carveRoad(biomes, LANDMARKS[1], LANDMARKS[2]));
  roads.push(carveRoad(biomes, LANDMARKS[2], LANDMARKS[3]));
  roads.push(carveRoad(biomes, LANDMARKS[3], LANDMARKS[4]));
  roads.push(carveRoad(biomes, LANDMARKS[4], LANDMARKS[1]));

  return { biomes, height, landmarks: LANDMARKS, roads, seed };
}

/** Flatten a biome clearing at a landmark so it is visible and standable. */
function stampClearing(biomes, lm, seed) {
  const r = lm.kind === 'grove' ? 9 : 6;
  for (let y = lm.y - r; y <= lm.y + r; y++) {
    for (let x = lm.x - r; x <= lm.x + r; x++) {
      if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
      const dist = Math.hypot(x - lm.x, y - lm.y);
      if (dist <= r) {
        const wantRock = (lm.kind === 'tower' || lm.kind === 'beacon') && dist > 2;
        biomes[y * MAP_W + x] = wantRock ? B.ROCK : (lm.kind === 'grove' ? B.PINE : B.MEADOW);
      }
    }
  }
}

/** Stamp the village: meadow floor, well plaza, hut ring. */
function stampVillage(biomes, v, seed) {
  for (let y = v.y - 10; y <= v.y + 10; y++) {
    for (let x = v.x - 10; x <= v.x + 10; x++) {
      if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
      biomes[y * MAP_W + x] = B.MEADOW;
    }
  }
  // plaza
  for (let y = v.y - 3; y <= v.y + 3; y++)
    for (let x = v.x - 3; x <= v.x + 3; x++) biomes[y * MAP_W + x] = B.SAND;
}

/** Walkable-carve a winding road between two points, preferring easy terrain. */
function carveRoad(biomes, a, b) {
  const path = [];
  let x = a.x, y = a.y;
  let guard = 0;
  while ((x !== b.x || y !== b.y) && guard++ < 4000) {
    path.push([x, y]);
    const i = y * MAP_W + x;
    // step toward target with slight sine wander for a natural curve
    const t = Math.atan2(b.y - y, b.x - x);
    const wobble = Math.sin(guard / 9) * 0.7;
    const ang = t + wobble * 0.35;
    let nx = x + Math.round(Math.cos(ang)), ny = y + Math.round(Math.sin(ang));
    if (Math.abs(nx - x) + Math.abs(ny - y) === 0) { // straight fallback
      nx = x + Math.sign(b.x - x) || x; ny = y + Math.sign(b.y - y);
    }
    // never step into deep water: nudge along the shore
    const ni = ny * MAP_W + nx;
    if (biomes[ni] === B.DEEP) {
      if (biomes[y * MAP_W + nx] !== B.DEEP) ny = y;
      else nx = x;
    }
    if (biomes[ny * MAP_W + nx] === B.DEEP) break;
    x = Math.max(1, Math.min(MAP_W - 2, nx));
    y = Math.max(1, Math.min(MAP_H - 2, ny));
    biomes[y * MAP_W + x] = B.SAND; // road tile
  }
  path.push([b.x, b.y]);
  return path;
}

/** Terrain at a world-pixel position. */
export function biomeAtPx(world, px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return B.DEEP;
  return world.biomes[ty * MAP_W + tx];
}

/** Deterministic scatter property for a tile (used for trees, rocks, flowers). */
export function tileHash(x, y, k, seed) { return hash2(x * 3 + k, y * 5 + k * 7, seed + 999); }
