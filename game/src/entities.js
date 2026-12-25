// Emberlight Vale — entities: the courier, the ember strider (rideable
// vehicle), lantern-moth particles, landmark spark beacons and NPCs.
import { TILE, MAP_W, MAP_H, B, WALK_SPEED, RIDE_SPEED, WALK_COST, RIDE_COST } from './config.js';
import { biomeAtPx, tileHash } from './world.js';

export class Player {
  constructor(world) {
    const home = world.landmarks[0];
    this.x = (home.x + 1) * TILE; this.y = (home.y + 2) * TILE;
    this.dir = 0;             // facing radians
    this.riding = false;
    this.stepPhase = 0;
    this.stepTimer = 0;
  }
  get speed() { return this.riding ? RIDE_SPEED : WALK_SPEED; }

  /** Attempt a move along (dx,dy) scaled by dt and terrain. Returns speed used. */
  move(world, dx, dy, dt) {
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      dx /= len; dy /= len;
      this.dir = Math.atan2(dy, dx);
    }
    const b = biomeAtPx(world, this.x, this.y);
    const cost = this.riding ? RIDE_COST[b] : WALK_COST[b];
    const v = this.speed * cost;
    if (v <= 0) return 0; // impassable
    const nx = this.x + dx * v * dt, ny = this.y + dy * v * dt;
    // slide along impassable edges instead of stopping dead
    if (passable(world, this.riding, nx, this.y)) this.x = nx;
    if (passable(world, this.riding, this.x, ny)) this.y = ny;
    this.x = Math.max(TILE, Math.min((MAP_W - 1) * TILE, this.x));
    this.y = Math.max(TILE, Math.min((MAP_H - 1) * TILE, this.y));
    if (len > 0) {
      this.stepPhase += v * dt * 0.05;
      this.stepTimer -= dt;
    }
    return v * dt;
  }
}

function passable(world, riding, px, py) {
  const b = biomeAtPx(world, px, py);
  const c = riding ? RIDE_COST[b] : WALK_COST[b];
  return c > 0;
}

/** The rideable vehicle parked in the village until mounted. */
export class Strider {
  constructor(world) {
    const home = world.landmarks[0];
    this.x = (home.x + 4) * TILE; this.y = (home.y + 2) * TILE;
    this.dir = -Math.PI / 2;
    this.riderHere = false;
  }
}

/** Soft glowing particles: fireflies by night, dust by day, sparks at landmarks. */
export class Particles {
  constructor(n = 260) {
    this.items = [];
    for (let i = 0; i < n; i++) {
      this.items.push({ a: Math.random() * Math.PI * 2, r: 40 + Math.random() * 380, s: 0.2 + Math.random() * 0.8, p: Math.random() * Math.PI * 2 });
    }
  }
}

/** A collected spark that follows the courier home. */
export class SparkTrail {
  constructor() { this.points = []; }
}
