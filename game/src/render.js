// Emberlight Vale — world rendering: chunked terrain cache, detail props,
// landmarks, water shimmer, day-night light and the sprites.
import { TILE, MAP_W, MAP_H, B, BIOME_COLORS, VIEW_W, VIEW_H } from './config.js';
import { tileHash } from './world.js';

const CHUNK = 16;            // tiles per pre-rendered chunk
const CHUNK_PX = CHUNK * TILE;
const CHUNKS_X = Math.ceil(MAP_W / CHUNK);

export class Renderer {
  constructor(world) {
    this.world = world;
    this.cache = new Map();   // chunk key -> canvas
    this.time = 0;            // seconds into the day cycle
  }

  chunk(cx, cy) {
    const key = cy * CHUNKS_X + cx;
    let c = this.cache.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = CHUNK_PX; c.height = CHUNK_PX;
    const g = c.getContext('2d');
    paintChunk(g, this.world, cx * CHUNK, cy * CHUNK);
    if (this.cache.size > 220) {
      const first = this.cache.keys().next().value;
      this.cache.delete(first);
    }
    this.cache.set(key, c);
    return c;
  }

  /** Main frame: terrain, props, landmarks, entities, particles, light. */
  drawFrame(ctx, s) {
    const { world, player, strider, quest, particles, sparks, camera } = s;
    const camX = camera.x, camY = camera.y;
    const c0x = Math.floor(camX / CHUNK_PX), c0y = Math.floor(camY / CHUNK_PX);
    const c1x = Math.floor((camX + VIEW_W) / CHUNK_PX), c1y = Math.floor((camY + VIEW_H) / CHUNK_PX);
    for (let cy = c0y; cy <= c1y; cy++) {
      for (let cx = c0x; cx <= c1x; cx++) {
        if (cx < 0 || cy < 0 || cx >= CHUNKS_X || cy >= Math.ceil(MAP_H / CHUNK)) continue;
        ctx.drawImage(this.chunk(cx, cy), cx * CHUNK_PX - camX, cy * CHUNK_PX - camY);
      }
    }
    drawWaterShimmer(ctx, world, camX, camY, s.tNow);

    // landmarks (world-anchored, screen-translated)
    for (const lm of world.landmarks) drawLandmark(ctx, lm, camX, camY, s.tNow, quest);
    // spark beacons on the route
    for (const sp of sparks) drawSparkBeacon(ctx, sp, camX, camY, s.tNow);

    // strider then player
    drawStrider(ctx, strider, camX, camY);
    drawPlayer(ctx, player, camX, camY, s.tNow);

    // particles (fireflies / dust)
    drawParticles(ctx, s, camX, camY);

    applyDayNight(ctx, this.time, camX, camY, s.tNow);
    if (this.time > 0.6) drawLanternHalo(ctx, s, camX, camY);
    drawVignette(ctx);
  }
}

/** The courier's lantern pushes back the dark: a warm halo drawn after the night tint. */
function drawLanternHalo(ctx, s, camX, camY) {
  const x = s.player.x - camX, y = s.player.y - camY - 4;
  const k = Math.min(1, (s.timeOfDay - 0.6) / 0.2);
  const g = ctx.createRadialGradient(x, y, 8, x, y, 200);
  g.addColorStop(0, `rgba(255,196,110,${0.42 * k})`);
  g.addColorStop(0.4, `rgba(255,170,80,${0.16 * k})`);
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - 200, y - 200, 400, 400);
}

/** Soft corner vignette so the frame reads like a painted scene. */
function drawVignette(ctx) {
  if (!Renderer.vg) {
    const vg = Renderer.vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.55, VIEW_W / 2, VIEW_H / 2, VIEW_H * 1.05);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(10,8,18,0.38)');
  }
  ctx.fillStyle = Renderer.vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

/* ---------------- terrain painting ---------------- */

function paintChunk(g, world, tx0, ty0) {
  for (let ty = ty0; ty < ty0 + CHUNK; ty++) {
    for (let tx = tx0; tx < tx0 + CHUNK; tx++) {
      if (tx >= MAP_W || ty >= MAP_H) continue;
      const i = ty * MAP_W + tx;
      const b = world.biomes[i];
      const h = tileHash(tx, ty, 1, world.seed);
      const px = (tx - tx0) * TILE, py = (ty - ty0) * TILE;
      const [base, dark, light] = BIOME_COLORS[b];
      g.fillStyle = h < 0.33 ? dark : h < 0.72 ? base : light;
      g.fillRect(px, py, TILE, TILE);
      // soft per-tile mottling
      if (h > 0.85) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(px + 4, py + 4, TILE - 8, TILE - 8); }
      if (isRoad(world, tx, ty)) continue; // roads are stroked as smooth paths below
      paintDetail(g, b, px, py, tx, ty, world);
    }
  }
  strokeRoads(g, world, tx0, ty0);
}

function isRoad(world, tx, ty) {
  return world.roadSet && world.roadSet.has(ty * MAP_W + tx);
}

/** Stroke the road tiles of this chunk as one smooth path, not blocky tiles. */
function strokeRoads(g, world, tx0, ty0) {
  const pts = [];
  for (let ty = ty0; ty < ty0 + CHUNK; ty++)
    for (let tx = tx0; tx < tx0 + CHUNK; tx++)
      if (tx < MAP_W && ty < MAP_H && isRoad(world, tx, ty)) pts.push([tx, ty]);
  if (!pts.length) return;
  const set = new Set(pts.map(([x, y]) => y * MAP_W + x));
  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#a8915f'; g.lineWidth = 22;
  g.beginPath();
  for (const [x, y] of pts) {
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      if (set.has((y + dy) * MAP_W + (x + dx))) {
        g.moveTo((x - tx0) * TILE + TILE / 2, (y - ty0) * TILE + TILE / 2);
        g.lineTo((x + dx - tx0) * TILE + TILE / 2, (y + dy - ty0) * TILE + TILE / 2);
      }
    }
  }
  g.stroke();
  g.strokeStyle = '#c7ad7c'; g.lineWidth = 16; g.stroke();
  // worn wheel-track marks
  g.fillStyle = 'rgba(122,100,64,0.5)';
  for (const [x, y] of pts) {
    const h = tileHash(x, y, 6, world.seed);
    if (h > 0.4) g.fillRect((x - tx0) * TILE + 8, (y - ty0) * TILE + TILE / 2 - 1, 4, 3);
  }
  g.restore();
}

function paintDetail(g, b, px, py, tx, ty, world) {
  const h = tileHash(tx, ty, 2, world.seed);
  const h2 = tileHash(tx, ty, 3, world.seed);
  if (b === B.FOREST || b === B.PINE) {
    if (h > 0.35) drawTree(g, px + 6 + h2 * 14, py + 6 + h * 12, b === B.PINE, 10 + h2 * 8);
  } else if (b === B.GRASS || b === B.MEADOW) {
    if (h > 0.72) { // tufts and flowers
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(px + 8 + h2 * 12, py + 18); g.lineTo(px + 8 + h2 * 12, py + 12); g.stroke();
      if (h2 > 0.75) { g.fillStyle = h2 > 0.9 ? '#e2b23c' : '#d8ecf5'; g.fillRect(px + 10 + h2 * 10, py + 8, 3, 3); }
    }
    if (h < 0.05) drawTree(g, px + 10, py + 10, false, 8);
  } else if (b === B.ROCK) {
    if (h > 0.55) { g.fillStyle = '#6f6c68'; g.fillRect(px + 6 + h2 * 8, py + 8 + h * 8, 8 + h * 6, 6 + h2 * 4); }
  } else if (b === B.SAND) {
    if (h > 0.8) { g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(px + 6, py + 6, 4, 2); g.fillRect(px + 14, py + 12, 3, 2); }
  } else if (b === B.WATER || b === B.DEEP) {
    if (h > 0.7) { g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(px + 4, py + 8 + (h2 * 12 | 0), 10, 2); }
  } else if (b === B.SNOW) {
    if (h > 0.6) { g.fillStyle = 'rgba(160,180,200,0.5)'; g.fillRect(px + 8 + h2 * 10, py + 10, 6, 4); }
  }
}

function drawTree(g, x, y, pine, size) {
  if (pine) {
    g.fillStyle = '#4a3826'; g.fillRect(x - 1, y + size - 2, 3, 6);
    g.fillStyle = '#1f4d33';
    g.beginPath();
    g.moveTo(x, y - size); g.lineTo(x + size * 0.7, y + size * 0.6); g.lineTo(x - size * 0.7, y + size * 0.6);
    g.closePath(); g.fill();
    g.fillStyle = '#2c6644';
    g.beginPath();
    g.moveTo(x, y - size * 0.55); g.lineTo(x + size * 0.45, y + size * 0.35); g.lineTo(x - size * 0.45, y + size * 0.35);
    g.closePath(); g.fill();
  } else {
    g.fillStyle = '#5a4128'; g.fillRect(x - 2, y, 4, size * 0.7);
    g.fillStyle = '#2e6b33';
    g.beginPath(); g.arc(x, y - size * 0.35, size * 0.85, 0, 7); g.fill();
    g.fillStyle = '#3d8442';
    g.beginPath(); g.arc(x - size * 0.3, y - size * 0.5, size * 0.5, 0, 7); g.fill();
  }
}

/* ---------------- water + light ---------------- */

function drawWaterShimmer(ctx, world, camX, camY, t) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  const t0x = Math.floor(camX / TILE), t0y = Math.floor(camY / TILE);
  for (let ty = t0y; ty < t0y + VIEW_H / TILE + 2; ty++) {
    for (let tx = t0x; tx < t0x + VIEW_W / TILE + 2; tx++) {
      if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) continue;
      const i = ty * MAP_W + tx;
      const b = world.biomes[i];
      if (b !== B.WATER && b !== B.DEEP) continue;
      const h = tileHash(tx, ty, 5, world.seed + 5);
      const phase = (t * 1.4 + h * 7) % 3;
      if (phase < 1.1) {
        const sx = tx * TILE - camX + 4, sy = ty * TILE - camY + 10 + (h * 14 | 0);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 12, sy); ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function applyDayNight(ctx, timeOfDay, camX, camY, t) {
  // timeOfDay in [0,1): 0 dawn, 0.25 noon, 0.5 dusk, 0.75 midnight
  let overlay = null, alpha = 0;
  if (timeOfDay < 0.08) { overlay = '#2a1a3e'; alpha = 0.28 - timeOfDay * 3.5; }        // dawn
  else if (timeOfDay < 0.18) { overlay = '#3d1f0e'; alpha = 0.10; }                     // sunrise warmth
  else if (timeOfDay > 0.92) { overlay = '#2a1a3e'; alpha = 0.28 - (1 - timeOfDay) * 3.5; }
  else if (timeOfDay > 0.62 && timeOfDay <= 0.92) {
    const k = (timeOfDay - 0.62) / 0.30;
    overlay = k > 0.75 ? '#0c1030' : '#1c1440';
    alpha = Math.min(0.72, 0.15 + k * 0.6);
  }
  if (overlay && alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(0.6, alpha));
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.restore();
  }
}

/* ---------------- sprites ---------------- */

function drawPlayer(ctx, p, camX, camY, t) {
  const sit = p.riding ? 13 : 0; // sit up on the strider so the vehicle shows beneath
  const x = p.x - camX, y = p.y - camY - sit;
  const bob = Math.sin(p.stepPhase * 2) * 2;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y + 10, 9, 4, 0, 0, 7); ctx.fill();
  // cloak
  ctx.fillStyle = '#8e3b2f';
  ctx.beginPath(); ctx.ellipse(x, y - 2 + bob * 0.3, 8, 11, 0, 0, 7); ctx.fill();
  // head + hood
  ctx.fillStyle = '#e8c39a';
  ctx.beginPath(); ctx.arc(x, y - 12 + bob, 5.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#5d3a20';
  ctx.beginPath(); ctx.arc(x, y - 14 + bob, 5.5, Math.PI, 0); ctx.fill();
  // lantern in hand — glows warm
  const lx = x + Math.cos(p.dir) * 10, ly = y + Math.sin(p.dir) * 6 + 2;
  ctx.fillStyle = '#3b2f22'; ctx.fillRect(lx - 3, ly - 4, 6, 9);
  const flick = 0.75 + 0.25 * Math.sin(t * 9);
  ctx.fillStyle = `rgba(255,196,90,${flick})`;
  ctx.fillRect(lx - 2, ly - 3, 4, 7);
  ctx.fillStyle = `rgba(255,214,130,${0.25 * flick})`;
  ctx.beginPath(); ctx.arc(lx, ly, 16, 0, 7); ctx.fill();
}

function drawStrider(ctx, v, camX, camY) {
  const x = v.x - camX, y = v.y - camY;
  if (v.x < 0) return; // carried by the player
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(v.dir + Math.PI / 2);
  ctx.scale(1.35, 1.35);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(0, 4, 16, 8, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#b45a2a';
  ctx.beginPath(); ctx.ellipse(0, 0, 10, 16, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#7d3a17';
  ctx.fillRect(-9, 8, 18, 4);
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(-11, -6, 4, 14); ctx.fillRect(7, -6, 4, 14); // legs
  ctx.fillStyle = '#e8a13c';
  ctx.beginPath(); ctx.arc(0, -14, 5, 0, 7); ctx.fill(); // head lamp
  ctx.fillStyle = 'rgba(255,180,80,0.3)';
  ctx.beginPath(); ctx.arc(0, -14, 12, 0, 7); ctx.fill();
  // seat rug
  ctx.fillStyle = '#d8c49a';
  ctx.fillRect(-5, -4, 10, 10);
  ctx.restore();
}

function drawSparkBeacon(ctx, sp, camX, camY, t) {
  const x = sp.x - camX, y = sp.y - camY;
  const pulse = 0.6 + 0.4 * Math.sin(t * 3 + sp.phase);
  ctx.fillStyle = `rgba(255,180,80,${0.20 * pulse})`;
  ctx.beginPath(); ctx.arc(x, y, 34, 0, 7); ctx.fill();
  ctx.fillStyle = `rgba(255,220,150,${pulse})`;
  ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill();
}

function drawLandmark(ctx, lm, camX, camY, t, quest) {
  const x = lm.x * TILE - camX, y = lm.y * TILE - camY;
  if (x < -260 || y < -260 || x > VIEW_W + 260 || y > VIEW_H + 260) return;
  ctx.save();
  if (lm.kind === 'town') drawTown(ctx, x, y, t);
  else if (lm.kind === 'tower') drawTower(ctx, x, y, t);
  else if (lm.kind === 'shrine') drawShrine(ctx, x, y, t);
  else if (lm.kind === 'beacon') drawBeacon(ctx, x, y, t);
  else if (lm.kind === 'stones') drawStones(ctx, x, y, t);
  else if (lm.kind === 'grove') drawGrove(ctx, x, y, t);
  ctx.restore();
}

function lanternGlow(ctx, x, y, r, t, base = 0.22) {
  const flick = base + base * 0.3 * Math.sin(t * 7 + x);
  ctx.fillStyle = `rgba(255,190,90,${flick})`;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}

function drawTown(ctx, x, y, t) {
  lanternGlow(ctx, x, y - 34, 60, t, 0.16);
  // huts around a plaza
  const huts = [[-70, -40], [60, -46], [-78, 34], [66, 30], [0, 62]];
  for (const [hx, hy] of huts) {
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x + hx - 16, y + hy - 14, 32, 24);
    ctx.fillStyle = '#5c3a26';
    ctx.beginPath(); ctx.moveTo(x + hx - 20, y + hy - 14); ctx.lineTo(x + hx, y + hy - 30); ctx.lineTo(x + hx + 20, y + hy - 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(255,180,90,${0.5 + 0.2 * Math.sin(t * 5 + hx)})`;
    ctx.fillRect(x + hx + 6, y + hy - 6, 7, 8);
  }
  // the Great Lantern itself
  ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x - 5, y - 44, 10, 46);
  ctx.fillStyle = '#2f2418'; ctx.fillRect(x - 12, y + 0, 24, 6);
  ctx.fillStyle = `rgba(255,210,120,${0.75 + 0.25 * Math.sin(t * 6)})`;
  ctx.fillRect(x - 6, y - 40, 12, 20);
}

function drawTower(ctx, x, y, t) {
  lanternGlow(ctx, x, y - 60, 54, t, 0.13);
  ctx.fillStyle = '#8d8a86'; ctx.fillRect(x - 14, y - 70, 28, 74);
  ctx.fillStyle = '#75726e'; ctx.fillRect(x - 14, y - 70, 10, 74);
  ctx.fillStyle = '#5d5a56'; ctx.fillRect(x - 20, y - 78, 40, 10);
  ctx.fillStyle = `rgba(255,220,140,${0.8 + 0.2 * Math.sin(t * 4)})`;
  ctx.fillRect(x - 7, y - 74, 14, 8);
}

function drawShrine(ctx, x, y, t) {
  ctx.fillStyle = '#3a83a3';
  ctx.beginPath(); ctx.arc(x, y, 26, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, 26, 0, 7); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + t * 0.05;
    ctx.fillStyle = '#b8b4ae';
    ctx.fillRect(x + Math.cos(a) * 34 - 4, y + Math.sin(a) * 34 - 12, 8, 24);
  }
  ctx.fillStyle = `rgba(190,225,255,${0.5 + 0.3 * Math.sin(t * 2)})`;
  ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill();
}

function drawBeacon(ctx, x, y, t) {
  lanternGlow(ctx, x, y - 16, 46, t, 0.18);
  ctx.fillStyle = '#6f6c68'; ctx.fillRect(x - 12, y - 6, 24, 12);
  ctx.fillStyle = `rgba(255,140,50,${0.85 + 0.15 * Math.sin(t * 8)})`;
  ctx.beginPath(); ctx.moveTo(x - 10, y - 6); ctx.lineTo(x, y - 26); ctx.lineTo(x + 10, y - 6); ctx.closePath(); ctx.fill();
}

function drawStones(ctx, x, y, t) {
  const mons = [[-36, 0], [36, 4], [-14, -26], [18, -22], [0, 18]];
  for (const [mx, my] of mons) {
    ctx.fillStyle = '#9a968f';
    ctx.fillRect(x + mx - 5, y + my - 20, 10, 30);
    ctx.fillStyle = 'rgba(120,200,190,0.6)';
    ctx.fillRect(x + mx - 3, y + my - 14, 6, 3);
    ctx.fillRect(x + mx - 3, y + my - 8, 6, 3);
  }
}

function drawGrove(ctx, x, y, t) {
  // the Mother Cedar: one huge glowing tree
  lanternGlow(ctx, x, y - 40, 80, t, 0.10);
  ctx.fillStyle = '#4a3520'; ctx.fillRect(x - 9, y - 46, 18, 50);
  ctx.fillStyle = '#1f4d33';
  ctx.beginPath(); ctx.arc(x, y - 66, 34, 0, 7); ctx.fill();
  ctx.fillStyle = '#2c6644';
  ctx.beginPath(); ctx.arc(x - 16, y - 74, 18, 0, 7); ctx.arc(x + 18, y - 70, 16, 0, 7); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const px = x + Math.sin(t * 1.5 + i * 2) * 30, py = y - 40 + Math.cos(t + i) * 22;
    ctx.fillStyle = `rgba(180,255,190,${0.5 + 0.4 * Math.sin(t * 4 + i)})`;
    ctx.fillRect(px, py, 3, 3);
  }
}

/* ---------------- particles ---------------- */

function drawParticles(ctx, s, camX, camY) {
  const night = s.timeOfDay > 0.6;
  ctx.save();
  for (const p of s.particles.items) {
    const wx = s.player.x + Math.cos(p.a + s.tNow * p.s * 0.2) * p.r;
    const wy = s.player.y + Math.sin(p.a * 1.7 + s.tNow * p.s * 0.23) * p.r * 0.6;
    const x = wx - camX, y = wy - camY;
    if (x < -10 || y < -10 || x > VIEW_W + 10 || y > VIEW_H + 10) continue;
    const tw = 0.5 + 0.5 * Math.sin(s.tNow * 3 * p.s + p.p);
    if (night) {
      ctx.fillStyle = `rgba(190,255,140,${0.5 * tw})`;
      ctx.fillRect(x, y, 3, 3);
    } else {
      ctx.fillStyle = `rgba(255,235,180,${0.18 * tw})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.restore();
}
