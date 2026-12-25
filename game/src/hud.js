// Emberlight Vale — HUD: quest tracker, compass, minimap, toasts, title and
// end screens. All drawn on the one canvas; no DOM overlays.
import { VIEW_W, VIEW_H, MAP_W, MAP_H, BIOME_COLORS } from './config.js';

export class Hud {
  constructor() {
    this.toast = null; this.toastT = 0;
    this.mapOpen = false;
  }
  say(text) { this.toast = text; this.toastT = 3.2; }

  update(dt) { if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.toast = null; } }

  draw(ctx, s) {
    drawQuestPanel(ctx, s);
    drawCompass(ctx, s);
    drawTimeAndSpeed(ctx, s);
    if (this.mapOpen) drawBigMap(ctx, s);
    if (this.toast) drawToast(ctx, this.toast, this.toastT);
    if (s.quest.done && s.winTimer > 0) drawWinBanner(ctx, s.winTimer);
  }
}

function panel(ctx, x, y, w, h, a = 0.72) {
  ctx.fillStyle = `rgba(12,16,24,${a})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,110,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawQuestPanel(ctx, s) {
  panel(ctx, 12, 12, 330, 92);
  ctx.fillStyle = '#ffcf8a';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText('TASK — ' + s.quest.name, 26, 36);
  ctx.fillStyle = '#f2f2ee';
  ctx.font = '14px Georgia, serif';
  wrapText(ctx, s.quest.objective(), 26, 58, 300, 17);
  ctx.fillStyle = '#9fb7c9';
  ctx.font = '12px Georgia, serif';
  const d = Math.round(s.quest.distanceToGoal(s.player.x, s.player.y) / 32);
  ctx.fillText(`Route: ${s.quest.delivered.length}/5 sparks · goal ~${d} paces ${compassWord(s, s.quest.currentLandmark())}`, 26, 92);
}

function compassWord(s, lm) {
  if (!lm) return '';
  const dx = lm.x * 32 - s.player.x, dy = lm.y * 32 - s.player.y;
  const dir = Math.abs(dx) > Math.abs(dy) * 1.6 ? (dx > 0 ? 'east' : 'west')
    : Math.abs(dy) > Math.abs(dx) * 1.6 ? (dy > 0 ? 'south' : 'north')
    : (dx > 0 ? (dy > 0 ? 'south-east' : 'north-east') : (dy > 0 ? 'south-west' : 'north-west'));
  return `(${dir})`;
}

function drawCompass(ctx, s) {
  // a small compass rose on the right pointing to the current goal
  const cx = VIEW_W - 56, cy = 64, r = 34;
  panel(ctx, cx - r - 8, cy - r - 8, r * 2 + 16, r * 2 + 16);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#9fb7c9'; ctx.font = '11px Georgia, serif';
  ctx.fillText('N', -4, -r + 2); ctx.fillText('S', -4, r + 8);
  ctx.fillText('W', -r - 2, 4); ctx.fillText('E', r - 8, 4);
  const lm = s.quest.currentLandmark();
  if (lm) {
    const ang = Math.atan2(lm.y * 32 - s.player.y, lm.x * 32 - s.player.x);
    ctx.rotate(ang);
    ctx.strokeStyle = '#ffb45e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(r - 6, 0); ctx.stroke();
    ctx.fillStyle = '#ffb45e';
    ctx.beginPath(); ctx.moveTo(r - 2, 0); ctx.lineTo(r - 12, -5); ctx.lineTo(r - 12, 5); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawTimeAndSpeed(ctx, s) {
  panel(ctx, VIEW_W - 250, VIEW_H - 46, 238, 34, 0.6);
  ctx.fillStyle = '#f2f2ee'; ctx.font = '13px Georgia, serif';
  const phase = s.timeOfDay < 0.5 ? 'Day' : 'Night';
  const icon = s.timeOfDay > 0.6 ? '\u263D' : '\u2600';
  ctx.fillText(`${icon} ${phase} · ${s.onFoot ? 'On foot' : 'Ember Strider'} · ${s.fps} fps`, VIEW_W - 236, VIEW_H - 24);
}

function drawToast(ctx, text, t) {
  const a = Math.min(1, t / 0.5);
  ctx.save(); ctx.globalAlpha = a;
  const w = 560;
  panel(ctx, (VIEW_W - w) / 2, VIEW_H - 150, w, 58, 0.85);
  ctx.fillStyle = '#ffe3ae'; ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, VIEW_W / 2, VIEW_H - 114);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawWinBanner(ctx, t) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, t);
  ctx.fillStyle = 'rgba(20,14,8,0.55)';
  ctx.fillRect(0, 60, VIEW_W, 120);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('The Great Lantern of Hearthfall burns again.', VIEW_W / 2, 108);
  ctx.font = '17px Georgia, serif';
  ctx.fillStyle = '#f2f2ee';
  ctx.fillText('Five sparks carried across the vale. Press M to study the map; the vale is yours.', VIEW_W / 2, 140);
  ctx.restore();
  ctx.textAlign = 'left';
}

/* ---------------- maps ---------------- */

export function paintMiniMap(ctx, s, x, y, size, full = false) {
  const world = s.world;
  const scale = size / MAP_W;
  ctx.save();
  panel(ctx, x - 6, y - 6, size + 12, size + 12, full ? 0.88 : 0.7);
  // terrain: sample every tile as 1px (cheap cached canvas)
  let mini = world.miniCanvas;
  if (!mini) {
    mini = world.miniCanvas = document.createElement('canvas');
    mini.width = MAP_W; mini.height = MAP_H;
    const g = mini.getContext('2d');
    for (let ty = 0; ty < MAP_H; ty++)
      for (let tx = 0; tx < MAP_W; tx++) {
        g.fillStyle = BIOME_COLORS[world.biomes[ty * MAP_W + tx]][0];
        g.fillRect(tx, ty, 1, 1);
      }
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(mini, x, y, size, size);
  ctx.imageSmoothingEnabled = true;
  // roads
  ctx.fillStyle = 'rgba(214,186,130,0.9)';
  if (world.roadSet) for (const i of world.roadSet) ctx.fillRect(x + (i % MAP_W) * scale, y + ((i / MAP_W) | 0) * scale, Math.max(1, scale), Math.max(1, scale));
  // landmarks
  ctx.font = '12px Georgia, serif';
  for (const lm of world.landmarks) {
    const lx = x + lm.x * scale, ly = y + lm.y * scale;
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(lx, ly, full ? 4 : 3, 0, 7); ctx.fill();
    if (full) {
      ctx.fillStyle = '#ffe9c2';
      ctx.fillText(lm.name, lx + 7, ly + 4);
    }
  }
  // route line to current goal
  const goal = s.quest.currentLandmark();
  if (goal) {
    ctx.strokeStyle = 'rgba(255,180,94,0.85)'; ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x + (s.player.x / 32) * scale, y + (s.player.y / 32) * scale);
    ctx.lineTo(x + goal.x * scale, y + goal.y * scale);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // player dot
  const px = x + (s.player.x / 32) * scale, py = y + (s.player.y / 32) * scale;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(px, py, full ? 5 : 4, 0, 7); ctx.fill();
  ctx.strokeStyle = '#20303a'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
}

function drawBigMap(ctx, s) {
  const size = 480;
  const x = (VIEW_W - size) / 2, y = 90;
  paintMiniMap(ctx, s, x, y, size, true);
  ctx.fillStyle = '#ffcf8a'; ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('Emberlight Vale — waypoint map (M to close)', x, y - 16);
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(' ');
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW) { ctx.fillText(line, x, y); line = w; y += lh; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, y);
}

/* ---------------- title screen ---------------- */

export function drawTitle(ctx, s) {
  // dusk vale backdrop
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#1a1630'); g.addColorStop(0.55, '#4a2238'); g.addColorStop(1, '#20181a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // distant ridge silhouettes
  ctx.fillStyle = '#150f22';
  ctx.beginPath(); ctx.moveTo(0, 470);
  for (let x = 0; x <= VIEW_W; x += 40) ctx.lineTo(x, 470 - 60 * Math.abs(Math.sin(x / 130 + 2)) - 20 * Math.sin(x / 40));
  ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.fill();
  // fireflies
  for (let i = 0; i < 40; i++) {
    const fx = (i * 137 + s.tNow * (10 + (i % 5) * 6)) % VIEW_W;
    const fy = 300 + (i * 71) % 380 + Math.sin(s.tNow + i) * 14;
    ctx.fillStyle = `rgba(200,255,150,${0.25 + 0.3 * Math.sin(s.tNow * 2 + i)})`;
    ctx.fillRect(fx, fy, 3, 3);
  }
  // the great lantern motif
  ctx.fillStyle = '#2f2418'; ctx.fillRect(VIEW_W / 2 - 9, 176, 18, 74);
  ctx.fillStyle = `rgba(255,214,130,${0.8 + 0.2 * Math.sin(s.tNow * 5)})`;
  ctx.fillRect(VIEW_W / 2 - 11, 182, 22, 34);
  ctx.fillStyle = 'rgba(255,190,90,0.18)';
  ctx.beginPath(); ctx.arc(VIEW_W / 2, 200, 90, 0, 7); ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 58px Georgia, serif';
  ctx.fillText('EMBERLIGHT VALE', VIEW_W / 2, 130);
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillStyle = '#e8e0d0';
  ctx.fillText('The Great Lantern has gone dark. Carry its five sparks around the vale.', VIEW_W / 2, 306);

  ctx.font = '16px Georgia, serif';
  ctx.fillStyle = '#cfe3d8';
  const lines = [
    'WASD / arrows — walk or drive      E — mount or leave the Ember Strider',
    'M — waypoint map      Space — sprint      Esc — pause',
  ];
  lines.forEach((l, i) => ctx.fillText(l, VIEW_W / 2, 420 + i * 26));
  ctx.fillStyle = `rgba(255,220,160,${0.6 + 0.4 * Math.sin(s.tNow * 3)})`;
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Press Enter to light the lantern', VIEW_W / 2, 540);
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = '#8fa3b5';
  ctx.fillText('An original open-world courier tale · keyboard + mouse · runs fully offline', VIEW_W / 2, 690);
  ctx.textAlign = 'left';
}

export function drawPaused(ctx, s) {
  ctx.fillStyle = 'rgba(8,10,16,0.6)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a'; ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('Paused', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '15px Georgia, serif'; ctx.fillStyle = '#cfd8e2';
  ctx.fillText('Esc to resume · Enter to restart the round', VIEW_W / 2, VIEW_H / 2 + 24);
  ctx.textAlign = 'left';
}
