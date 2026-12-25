// Emberlight Vale — the task: relight the Great Lantern by carrying its five
// sparks around the vale. This is the game's route and win condition.
import { ROUTE, LANDMARKS } from './world.js';

export class Quest {
  constructor() {
    this.name = 'The Five-Spark Round';
    this.desc = 'Carry the Great Lantern\u2019s last five sparks to the far shrines of the vale, then bring the lit lantern home to Hearthfall.';
    this.stage = 0;              // index into ROUTE
    this.delivered = [];         // landmark ids done
    this.done = false;
  }

  currentLandmark() {
    if (this.done) return LANDMARKS.find((l) => l.id === 'hearthfall');
    return LANDMARKS.find((l) => l.id === ROUTE[this.stage]);
  }

  /** Handle the player standing on landmark id; returns 'deliver' | 'finish' | null. */
  touchLandmark(id) {
    if (!this.done && id === ROUTE[this.stage]) {
      this.delivered.push(id);
      this.stage++;
      if (this.stage >= ROUTE.length) return 'final-leg'; // go home
      return 'deliver';
    }
    if (this.stage >= ROUTE.length && !this.done && id === 'hearthfall') {
      this.done = true;
      return 'finish';
    }
    return null;
  }

  /** Human-readable objective for the HUD. */
  objective() {
    if (this.done) return 'The Great Lantern burns again. Wander the vale as you please.';
    if (this.stage >= ROUTE.length) return 'Carry the lit lantern home to Hearthfall Village.';
    const lm = this.currentLandmark();
    return `Deliver spark ${this.stage + 1} of 5 to ${lm.name}.`;
  }

  /** Distance in px from player to current goal. */
  distanceToGoal(px, py) {
    const lm = this.currentLandmark();
    if (!lm) return 0;
    return Math.hypot(lm.x - px, lm.y - py);
  }

  serialize() { return { stage: this.stage, delivered: this.delivered.slice(), done: this.done }; }
  static from(s) {
    const q = new Quest();
    if (s) { q.stage = s.stage | 0; q.delivered = (s.delivered || []).slice(); q.done = !!s.done; }
    return q;
  }
}
