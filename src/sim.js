// The dog, as plain state. No DOM, no Electron: runs in Node (app, tests) and in a page (demo clip).
// It reads the cursor so you can grab the leash. It never moves it.
(function (root) {
  const LEASH = 190;          // px of leash
  const YANK_SPEED = 800;     // pull the ring away from the dog this fast (real px/s) to yank
  const GHOST_SECS = 2.4;     // how long a shot squirrel stays around
  const CHASE_SECS = 12;      // then it sits and stares at the squirrel instead, so it isn't distracting forever

  const DISTRACTIONS = [
    'refactoring auth.ts', 'renaming every variable', 'rewriting it in Rust', 'adding a 4th logger',
    'upgrading React', 'a "quick" cleanup', 'writing SUMMARY_FINAL_v3.md', 'redesigning the button',
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hypot = Math.hypot;

  class Sim {
    constructor({ width, height, size = 1, rng = Math.random }) {
      this.w = width / size; this.h = height / size; this.size = size; this.rng = rng; this.ground = this.h - 10;
      this.post = { x: this.w - 90, y: this.ground - 64 };
      this.home = this.post.x - 150;
      this.t = 0; this.idle = 0; this.working = false; this.taut = 0; this.sniff = false;
      this.dog = { x: this.home, y: this.ground, z: 0, vx: 0, vy: 0, dir: -1, gait: 0, spin: 0 };
      this.ring = { x: this.post.x, y: this.post.y, vy: 0, where: 'post' };
      this.hand = null; this.flick = 0; this.aimedAt = { t: -1, x: 0, y: 0 };
      this.squirrel = null; this.poop = null; this.stick = null; this.bubble = null; this.queue = null; this.shots = 0;
      this.events = []; this.roam = { x: this.home, wait: 0 };
      this.go('home');
    }

    go(mode) { this.mode = mode; this.since = 0; }
    say(who, text, secs) { this.bubble = { who, text, until: this.t + secs }; }
    get chasing() { return ['spot', 'chase', 'stare'].includes(this.mode); }
    collar() { return { x: this.dog.x + this.dog.dir * 49, y: this.dog.y - this.dog.z - 47 }; }
    // Things that need the dog at home wait for it; only the newest one is kept.
    whenHome(fn) { if (this.mode === 'home' && this.ring.where !== 'loose') fn(); else this.queue = fn; }

    release(label, fake = false) {
      if (this.chasing) { if (label) this.squirrel.label = String(label).slice(0, 44); return; }
      if (this.mode === 'yanked') return;
      label = String(label || this.pick(DISTRACTIONS)).slice(0, 44);
      this.squirrel = { x: -60, y: this.ground, dir: 1, label, fake, state: 'enter', gait: 0, goal: clamp(this.dog.x - this.w * 0.42, 130, this.w - 160) };
      this.stick = null; this.bubble = null;
      this.go('spot');
    }
    pick(list) { return list[Math.floor(this.rng() * list.length) % list.length]; }

    calm() {                                                   // the agent got back on track by itself
      if (!this.chasing) return;
      this.squirrel.state = 'flee';
      this.go('guilty');
    }
    shoot() {
      const s = this.squirrel;
      this.events.push({ type: 'shot', distraction: s.fake ? null : s.label, play: s.fake });
      this.aimedAt.t = -1; s.state = 'shot'; s.shotAt = this.t; s.side = Math.sign(this.dog.x - s.x) || 1; this.shots++;
      this.go('mourn'); this.say('squirrel', 'BANG!', 0.7);
    }
    fetch(text = 'done!') { this.whenHome(() => { this.stick = null; this.fetchText = text; this.go('fetch-out'); }); }
    accident(label = 'tests failed') { this.whenHome(() => { this.poopLabel = String(label).slice(0, 44); this.go('squat'); }); }
    alert(text = 'needs you!') { this.whenHome(() => { this.alertText = text; this.go('bark'); }); }
    clearAlert() { if (this.mode === 'bark') { this.bubble = null; this.go('home'); } }

    // What is under the cursor? The window only takes clicks over these.
    hit(p) {
      const near = Math.max(0, 1 / this.size - 1) * 14;        // small dogs get a bigger margin for error
      const toRing = hypot(p.x - this.ring.x, p.y - this.ring.y), ring = toRing < 30 + near, s = this.squirrel;
      // It runs, so a click still counts just after it has slipped out from under the cursor.
      const lately = s && this.t - this.aimedAt.t < 0.15 && hypot(p.x - this.aimedAt.x, p.y - this.aimedAt.y) < 25;
      if (this.onSquirrel(p, near) || lately) { if (!ring || lately || hypot(p.x - s.x, s.y - p.y - 35) < toRing) return 'squirrel'; }   // the leash often trails right past it
      if (ring) return 'ring';
      if (Math.abs(p.x - this.dog.x) < 72 && p.y > this.dog.y - 82 && p.y < this.dog.y + 4) return 'dog';
      return null;
    }
    onSquirrel(p, near = 0) {                                  // the body, or the sign it carries
      const s = this.squirrel; if (!s || s.state === 'flee' || s.state === 'shot') return false;
      const up = s.y - p.y, dx = Math.abs(p.x - s.x);
      return (dx < 52 + near && up > -8 - near && up < 84) || (dx < 20 + s.label.length * 6 && up >= 84 && up < 134);
    }
    grab(p) {
      const what = this.hit(p);
      if (what === 'ring' && this.mode !== 'yanked') { this.ring.where = 'held'; this.hand = { x: p.x, y: p.y }; this.flick = 0; }
      else if (what === 'squirrel') this.shoot();
      else if (what === 'dog' && this.mode === 'bark') this.clearAlert();
      else if (what === 'dog' && this.mode === 'home') this.go('pat');
      return what;
    }
    drop() { if (this.ring.where === 'held') { this.ring.where = this.mode === 'chase' || this.mode === 'stare' || (this.mode !== 'yanked' && this.dog.x < this.home - 200) ? 'loose' : 'post'; this.ring.vy = 0; } }

    yank() {
      const s = this.squirrel, real = s && s.state !== 'flee' && s.state !== 'shot';
      this.events.push({ type: 'yank', distraction: real && !s.fake ? s.label : null, play: !!(real && s.fake) });
      if (real) s.state = 'flee';
      this.from = this.dog.x; this.flick = 0; this.queue = null;
      if (this.mode.startsWith('fetch')) this.stick = null;
      this.go('yanked'); this.say('ring', 'BAD DOG!', 1.2);
    }

    runTo(tx, speed, dt) {
      const d = this.dog, dx = tx - d.x, want = Math.sign(dx) * Math.min(speed, Math.abs(dx) * 6);
      d.vx += (want - d.vx) * (1 - Math.exp(-9 * dt));
      d.x += d.vx * dt;
      if (Math.abs(d.vx) > 25) d.dir = Math.sign(d.vx);
      return Math.abs(tx - d.x);
    }

    step(dt, cursor) {
      dt = clamp(dt, 0.001, 0.05);
      this.t += dt; this.since += dt;
      const d = this.dog, x0 = d.x;
      if (this.bubble && this.t > this.bubble.until) this.bubble = null;
      if (this.poop && this.t > this.poop.until) this.poop = null;
      if (this.stick && this.stick.until && this.t > this.stick.until) this.stick = null;
      this.idle = this.mode === 'home' && !this.working ? this.idle + dt : 0;
      this.sniff = false;

      if (this.mode === 'home') {
        if (this.ring.where === 'loose' && d.x > this.home - 60) this.ring.where = 'post';
        const far = this.ring.where === 'loose';
        if (this.queue && !far) { const q = this.queue; this.queue = null; q(); }
        else if (this.working && !far) {
          if (this.runTo(this.roam.x, 170, dt) < 14 && (this.roam.wait -= dt) < 0) this.roam = { x: this.home - this.rng() * 190 + 15, wait: 0.8 + this.rng() * 2.2 };
          this.sniff = Math.abs(d.vx) < 30;
        } else if (this.runTo(this.home, 300, dt) < 10) { d.vx = 0; d.dir = -1; }
      } else if (this.mode === 'spot') {
        d.vx = 0; d.dir = Math.sign(this.squirrel.x - d.x) || -1;
        if (this.since > 1.1) { if (this.ring.where === 'post') { this.ring.where = 'loose'; this.ring.vy = 0; } this.go('chase'); }
      } else if (this.mode === 'chase') {
        this.runTo(this.squirrel.x - this.squirrel.dir * -20, 640, dt);
        if (this.since > CHASE_SECS && this.ring.where !== 'held') { this.squirrel.state = 'sit'; this.go('stare'); }
      } else if (this.mode === 'stare') {
        const s = this.squirrel, side = d.x < s.x ? -1 : 1;
        if (this.runTo(clamp(s.x + side * 175, 80, this.w - 80), 420, dt) < 20) { d.vx = 0; d.dir = -side; s.dir = side; }
      } else if (this.mode === 'yanked') {
        const p = clamp(this.since / 0.7, 0, 1);
        d.x = this.from + (this.home - this.from) * (1 - (1 - p) * (1 - p));
        d.z = Math.sin(p * Math.PI) * 150; d.spin = -d.dir * p * Math.PI * 2;
        if (p === 1) { d.z = d.spin = d.vx = 0; d.dir = -1; this.ring.where = 'post'; this.go('guilty'); this.say('dog', 'ok ok. sorry.', 2); }
      } else if (this.mode === 'guilty') { d.vx = 0; if (this.since > 2.2) this.go('home'); }
      else if (this.mode === 'mourn') {                        // skids to a stop beside it, then looks
        const s = this.squirrel;
        if (s && Math.abs(d.x - s.x) < 250 && this.since < 0.8) this.runTo(clamp(s.x + s.side * 165, 70, this.w - 70), 700, dt); else d.vx = 0;
        if (s) d.dir = -s.side; if (this.since > GHOST_SECS) this.go('home'); }
      else if (this.mode === 'pat') { d.vx = 0; if (this.since > 1.6) this.go('home'); }
      else if (this.mode === 'bark') {                         // nothing tells us you approved, so it can't bark forever
        d.vx = 0; d.dir = -1; this.bubble = { who: 'dog', text: this.alertText, until: this.t + 0.1 };
        if (this.since > 15) this.clearAlert();
      }
      else if (this.mode === 'fetch-out') { if (this.runTo(this.w + 110, 700, dt) < 40) this.go('fetch-away'); }
      else if (this.mode === 'fetch-away') { if (this.since > 0.6) { this.stick = { held: true }; this.go('fetch-back'); } }
      else if (this.mode === 'fetch-back') {
        if (this.runTo(this.home, 600, dt) < 14) { d.vx = 0; this.stick = { held: false, x: d.x - 66, y: d.y + 1, until: this.t + 8 }; this.go('proud'); this.say('dog', this.fetchText, 3); }
      } else if (this.mode === 'proud') { d.vx = 0; if (this.since > 3) this.go('home'); }
      else if (this.mode === 'squat') {
        d.vx = 0;
        if (this.since > 1.6) { this.poop = { x: d.x - d.dir * 46, y: d.y + 1, label: this.poopLabel, born: this.t, until: this.t + 14 }; this.go('sneak'); }
      } else if (this.mode === 'sneak') { this.runTo(this.home - 190, 150, dt); if (this.since > 1.6) this.go('home'); }

      this.stepRing(dt, cursor);
      this.stepSquirrel(dt);
      if (this.onSquirrel(cursor)) this.aimedAt = { t: this.t, x: cursor.x, y: cursor.y };
      const moved = Math.abs(d.x - x0);
      d.gait += this.mode === 'chase' ? Math.max(moved, 700 * dt) : moved;
    }

    stepRing(dt, cursor) {
      const r = this.ring, d = this.dog, c = this.collar();
      this.taut = 0;
      if (r.where === 'held') {
        const vx = (cursor.x - this.hand.x) / dt, vy = (cursor.y - this.hand.y) / dt;
        this.hand = { x: cursor.x, y: cursor.y }; r.x = cursor.x; r.y = cursor.y;
        if (this.mode === 'yanked') return;
        const dx = r.x - c.x, dy = r.y - c.y, dist = hypot(dx, dy) || 1;
        this.flick += ((vx * dx + vy * dy) / dist - this.flick) * (1 - Math.exp(-dt / 0.035));
        if (dist > 90 && this.flick * this.size > YANK_SPEED) return this.yank();
        if (dist > LEASH) {                                    // dog digs in, but follows if you walk off with it
          const over = Math.min(dist - LEASH, Math.abs(dx));
          d.x = clamp(d.x + Math.sign(dx) * over, 60, this.w - 60);
          if (!this.chasing && Math.abs(dx) > LEASH * 0.9) d.dir = Math.sign(dx);
        }
        this.taut = clamp((dist - LEASH + 40) / 40, 0, 1);
      } else if (r.where === 'loose') {                        // dragging along the floor behind the dog
        r.vy += 1500 * dt; r.y = Math.min(this.ground - 9, r.y + r.vy * dt); if (r.y >= this.ground - 9) r.vy = 0;
        const reach = LEASH * 0.86, dx = r.x - c.x;
        if (Math.abs(dx) > reach) r.x = c.x + Math.sign(dx) * reach;
      } else { r.x = this.post.x; r.y = this.post.y; }
    }

    stepSquirrel(dt) {
      const s = this.squirrel; if (!s) return;
      const run = (tx, v) => { const dx = tx - s.x, m = Math.min(v * dt, Math.abs(dx)); s.x += Math.sign(dx) * m; s.gait += m; if (Math.abs(dx) > 4) s.dir = Math.sign(dx); return Math.abs(dx) - m; };
      if (s.state === 'enter' && run(s.goal, 760) < 2) { s.state = 'taunt'; s.dir = Math.sign(this.dog.x - s.x) || 1; }
      else if (s.state === 'taunt' && Math.abs(this.dog.x - s.x) < 150) {
        const side = s.x < this.w / 2 ? 1 : -1;                // nearly caught: jump past the dog to the other side
        s.goal = clamp(this.w / 2 + side * this.w * (0.15 + this.rng() * 0.2), 130, this.w - 200); s.state = 'enter';
      } else if (s.state === 'flee' && run(-140, 1300) < 2) this.squirrel = null;
      else if (s.state === 'shot' && this.t - s.shotAt > GHOST_SECS) this.squirrel = null;
    }

    drain() { const e = this.events; this.events = []; return e; }
    get quiet() { return this.mode === 'home' && !this.working && !this.squirrel && !this.bubble && !this.stick && !this.poop && this.ring.where === 'post' && Math.abs(this.dog.vx) < 5; }
    view() {
      const { t, mode, since, dog, ring, post, squirrel, poop, stick, bubble, taut, w, h, ground, idle, sniff } = this;
      return { t, mode, since, dog, ring, post, squirrel, poop, stick, bubble, taut, w, h, ground, idle, sniff };
    }
  }
  const api = { Sim, LEASH, CHASE_SECS };
  if (typeof window === 'undefined') module.exports = api; else root.DogSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
