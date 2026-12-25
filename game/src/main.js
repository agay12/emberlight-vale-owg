// Emberlight Vale — the main loop: state, physics, quest touches, save/load,
// title flow and a headless screenshot autopilot (?shot=<name>).
import { VIEW_W, VIEW_H, TILE, DAY_LENGTH, WALK_SPEED } from './config.js';
import { generateWorld } from './world.js';
import { Player, Strider, Particles } from './entities.js';
import { Quest } from './quest.js';
import { Renderer } from './render.js';
import { Hud, paintMiniMap, drawTitle, drawPaused } from './hud.js';
import { Input } from './input.js';
import { AudioBus } from './audio.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
// Surface any load-time or runtime error in the title so a headless capture can assert the game
// boots clean; harmless in normal play.
addEventListener('error', (e) => { document.title = 'JSERR: ' + (e.message ?? 'unknown'); });
const input = new Input(canvas);
const audio = new AudioBus();

const SAVE_KEY = 'emberlight-vale-save-v1';
const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') ?? 20261224) | 0;

function buildState() {
  const world = generateWorld(SEED);
  // index the road tiles for rendering + the minimap
  world.roadSet = new Set();
  for (const path of world.roads) for (const [x, y] of path) world.roadSet.add(y * 200 + x);
  const quest = new Quest();
  const player = new Player(world);
  const strider = new Strider(world);
  return {
    world, quest, player, strider,
    renderer: new Renderer(world),
    hud: new Hud(),
    particles: new Particles(),
    sparks: world.landmarks.slice(1).map((lm, i) => ({ x: lm.x * TILE, y: lm.y * TILE, phase: i * 1.3 })),
    camera: { x: 0, y: 0 },
    tNow: 0, timeOfDay: 0.18, fps: 60,
    onFoot: true, mode: 'title', winTimer: 0,
    paused: false,
  };
}

const s = buildState();

// ---- save / load (localStorage, graceful when storage is unavailable) ----
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      quest: s.quest.serialize(), x: s.player.x, y: s.player.y, tod: s.timeOfDay,
    }));
  } catch { /* storage unavailable: play on without persistence */ }
}
function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    if (d && typeof d.x === 'number') {
      s.quest = Quest.from(d.quest);
      s.player.x = d.x; s.player.y = d.y;
      s.timeOfDay = d.tod ?? 0.18;
      return true;
    }
  } catch { /* corrupt or blocked save: start fresh */ }
  return false;
}
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

function startGame(resume) {
  s.mode = 'play';
  if (resume) load();
  audio.startAmbient();
  s.hud.say(resume ? 'The lantern remembers you. On with the round.' : 'Take spark one to The Lumen Spire. Find the Ember Strider in the village first.');
}

function mountToggle() {
  if (s.onFoot) {
    // mount when close to the parked strider
    const d = Math.hypot(s.player.x - s.strider.x, s.player.y - s.strider.y);
    if (d < 70) {
      s.onFoot = false;
      s.strider.x = -9999; // it becomes the player
      s.player.riding = true;
      audio.chime(330, 0.2, 'square');
      s.hud.say('Aboard the Ember Strider — roads are its friend. E to dismount.');
    }
  } else {
    s.onFoot = true;
    s.player.riding = false;
    s.strider.x = s.player.x; s.strider.y = s.player.y;
    s.hud.say('Dismounted. On foot through the deep wood is slower but sure.');
  }
}

/* ---------------- update ---------------- */

let saveTimer = 0;
function update(dt) {
  s.tNow += dt;
  s.timeOfDay = (s.timeOfDay + dt / DAY_LENGTH) % 1;
  s.renderer.time = s.timeOfDay;
  if (s.mode !== 'play') {
    if (input.pressed('enter')) startGame(true);
    return;
  }
  if (input.pressed('escape')) s.paused = !s.paused;
  if (input.pressed('m')) { s.hud.mapOpen = !s.hud.mapOpen; audio.chime(520, 0.12); }
  if (input.pressed('r')) { clearSave(); Object.assign(s, buildState()); startGame(false); return; }
  if (s.paused) return;

  if (input.pressed('e')) mountToggle();

  const sprint = input.down(' ') ? 1.45 : 1;
  let dx = 0, dy = 0;
  if (input.down('w', 'arrowup')) dy -= 1;
  if (input.down('s', 'arrowdown')) dy += 1;
  if (input.down('a', 'arrowleft')) dx -= 1;
  if (input.down('d', 'arrowright')) dx += 1;
  const speedMul = s.onFoot ? sprint : 1;
  const moved = s.player.move(s.world, dx * speedMul, dy * speedMul, dt);

  if (s.onFoot && moved > 0 && s.player.stepTimer <= 0) {
    audio.step();
    s.player.stepTimer = sprint > 1 ? 0.22 : 0.34;
  }
  audio.setEngine(!s.onFoot);
  if (!s.onFoot) s.strider.x = s.player.x, s.strider.y = s.player.y;

  // quest touches: standing within a landmark's radius
  for (const lm of s.world.landmarks) {
    const d = Math.hypot(lm.x * TILE + 16 - s.player.x, lm.y * TILE + 16 - s.player.y);
    if (d < 90) {
      const res = s.quest.touchLandmark(lm.id);
      if (res === 'deliver') { audio.chime(660, 0.35); s.hud.say(`A spark kindles at ${lm.name}! Next: the route shown on your map (M).`); }
      else if (res === 'final-leg') { audio.chime(880, 0.5); s.hud.say('All five sparks ride with you — home to Hearthfall!'); }
      else if (res === 'finish') { audio.chime(1040, 0.9); s.winTimer = 6; save(); s.hud.say('The Great Lantern burns again. The vale is bright.'); }
    }
  }
  if (s.quest.done) s.winTimer = Math.max(0, s.winTimer - dt);

  saveTimer -= dt;
  if (saveTimer <= 0) { save(); saveTimer = 4; }

  // camera follows with a soft look-ahead
  const lookX = s.onFoot ? 0 : Math.cos(s.player.dir) * 120;
  const lookY = s.onFoot ? 0 : Math.sin(s.player.dir) * 120;
  s.camera.x += ((s.player.x - VIEW_W / 2 + lookX) - s.camera.x) * Math.min(1, dt * 5);
  s.camera.y += ((s.player.y - VIEW_H / 2 + lookY) - s.camera.y) * Math.min(1, dt * 5);
  s.camera.x = Math.max(0, Math.min(200 * TILE - VIEW_W, s.camera.x));
  s.camera.y = Math.max(0, Math.min(200 * TILE - VIEW_H, s.camera.y));

  s.hud.update(dt);
  // night ambience cue
  audio.night(s.timeOfDay > 0.6);
}

/* ---------------- render ---------------- */

let last = performance.now();
let fpsAcc = 0, fpsN = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) { s.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }

  update(dt);
  input.endFrame();

  if (s.mode === 'title') {
    drawTitle(ctx, s);
  } else {
    s.renderer.drawFrame(ctx, s);
    // minimap in the corner
    paintMiniMap(ctx, s, VIEW_W - 208, 118, 186);
    s.hud.draw(ctx, s);
    if (s.paused) drawPaused(ctx, s);
  }
  if (typeof window.__shotTick === 'function') window.__shotTick(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------------- screenshot autopilot ----------------
 * ?shot=<name>&seed=<n> stages a beautiful, truthful game state so a
 * headless capture shows the world as it plays. The game state is real:
 * the player really is there, the quest really is at that stage.
 */
function syncCamera() {
  s.camera.x = Math.max(0, Math.min(200 * TILE - VIEW_W, s.player.x - VIEW_W / 2));
  s.camera.y = Math.max(0, Math.min(200 * TILE - VIEW_H, s.player.y - VIEW_H / 2));
}
const shot = params.get('shot');
if (shot) {
  const place = (tx, ty) => { s.player.x = tx * TILE; s.player.y = ty * TILE; };
  if (shot === 'cover') {
    s.mode = 'play';
    s.timeOfDay = 0.2;                       // golden late afternoon
    place(100, 146);                          // at the Great Lantern plaza
    s.quest.stage = 1; s.quest.delivered = ['spire'];
    s.onFoot = true;
    s.hud.say('Spark one lit at the Spire — four to go. The vale glows warm.');
  } else if (shot === 'drive') {
    s.mode = 'play';
    s.timeOfDay = 0.3;
    s.quest.stage = 2; s.quest.delivered = ['spire', 'moonwell'];
    // stage the parked Ember Strider beside the courier on an open road tile
    let rt = null;
    outer: for (let ty = 90; ty < 140; ty++) for (let tx = 110; tx < 160; tx++)
      if (s.world.roadSet.has(ty * 200 + tx)) { rt = [tx, ty]; break outer; }
    if (rt) place(rt[0], rt[1]);
    s.onFoot = true; s.player.riding = false;
    s.player.dir = 0;
    s.strider.x = s.player.x + 44; s.strider.y = s.player.y - 6; s.strider.dir = -1.2;
    s.hud.say('The Ember Strider waits at the roadside \u2014 press E to mount and take the high road.');
  } else if (shot === 'map') {
    s.mode = 'play';
    s.timeOfDay = 0.25;
    s.onFoot = false; s.player.riding = true;
    s.quest.stage = 3; s.quest.delivered = ['spire', 'moonwell', 'cinderroot'];
    place(150, 128);
    s.hud.mapOpen = true;
  } else if (shot === 'night') {
    s.mode = 'play';
    s.timeOfDay = 0.72;                       // lantern-moth night
    place(107, 92);                           // beside the Mother Cedar in Cinderroot
    s.quest.stage = 3; s.quest.delivered = ['spire', 'moonwell', 'cinderroot'];
    s.hud.say('Lantern-moths rise in Cinderroot. The Grove spark is lit.');
  }
  if (params.has('stage')) s.mode = 'title';
  syncCamera();
  // signal readiness for the capture harness after a settle delay
  window.__shotReady = false;
  setTimeout(() => {
    window.__shotReady = true;
    document.title = JSON.stringify({ cx: Math.round(s.camera.x), cy: Math.round(s.camera.y), px: Math.round(s.player.x), py: Math.round(s.player.y) });
  }, 900);
}
