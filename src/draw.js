// Draws the sim onto a canvas. Everything is vector, so there are no image assets.
(function (root) {
  const INK = '#2b1608', COAT = '#a8562a', DARK = '#6b3316', TAN = '#e8b06c', RED = '#ff3b3b';
  const FONT = '"Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif';
  const TAU = Math.PI * 2;

  // Two passes: a fat white silhouette first, so the sticker reads on any wallpaper, then the real thing.
  function pen(ctx, halo) {
    const P = {
      fill(path, color, lw = 3) {
        ctx.beginPath(); path(ctx); ctx.lineJoin = ctx.lineCap = 'round';
        if (halo) { ctx.strokeStyle = ctx.fillStyle = '#fff'; ctx.lineWidth = lw + 8; ctx.stroke(); ctx.fill(); }
        else { ctx.fillStyle = color; ctx.fill(); if (lw) { ctx.strokeStyle = INK; ctx.lineWidth = lw; ctx.stroke(); } }
      },
      line(path, color, w) {
        ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); path(ctx);
        ctx.strokeStyle = halo ? '#fff' : INK; ctx.lineWidth = w + (halo ? 14 : 6); ctx.stroke();
        if (!halo) { ctx.beginPath(); path(ctx); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke(); }
      },
      detail(fn) { if (!halo) fn(ctx); },
    };
    return P;
  }

  const blob = (x, y, rx, ry, a = 0) => c => c.ellipse(x, y, rx, ry, a, 0, TAU);

  // Where the leash clips on, in dog-local coordinates (facing right, ground at y = 0).
  function collarOf(v) {
    const p = pose(v), d = v.dog;
    const x = p.chest.x + 9, y = p.chest.y - 13;
    const lx = d.dir * x, ly = y + 34, c = Math.cos(d.spin), s = Math.sin(d.spin);   // spins about (0, -34), as in dog()
    return { x: d.x + lx * c - ly * s, y: d.y - d.z - 34 + lx * s + ly * c };
  }

  function pose(v) {
    const { mode, since, t, taut, dog } = v;
    const speed = Math.hypot(dog.vx, dog.vy);
    const p = { mood: 'happy', sit: 0, stretch: 0, bob: 0, run: Math.min(1, speed / 500), moving: speed > 30, lean: 0, tail: Math.sin(t * 9) * 0.35, head: { dx: 0, dy: 0, a: 0 }, tongue: false };
    if (mode === 'home') {
      p.sit = !p.moving && v.idle > 0.4 ? 1 : 0;
      if (v.idle > 20) { p.mood = 'sleep'; p.tail = -0.8; p.head.dy = 9; p.head.a = 0.18; }
      else if (v.sniff && !p.moving) { p.head.dy = 24 + Math.sin(t * 13) * 2; p.head.dx = 7; p.head.a = 0.3; }
      else p.tail = Math.sin(t * (p.moving ? 16 : 6)) * 0.4;
    } else if (mode === 'spot') {
      p.mood = 'alert'; p.tail = 0.5; p.head.dy = -7 * Math.min(1, since * 9); p.head.a = -0.1; p.stretch = -4;
    } else if (mode === 'chase') {
      p.mood = 'crazy'; p.moving = true; p.run = 1; p.tongue = true; p.stretch = 10 + taut * 16; p.lean = taut * 7;
      p.tail = Math.sin(t * 34) * 0.5; p.head.dx = taut * 5; p.head.a = -0.12 * taut; p.bob = Math.sin(t * 40) * 1.5;
    } else if (mode === 'stare') { p.mood = 'alert'; p.sit = p.moving ? 0 : 1; p.tail = Math.sin(t * 20) * 0.5; }
    else if (mode === 'mourn') { p.mood = since < 0.9 ? 'alert' : 'guilty'; p.sit = since > 0.9 ? 1 : 0; p.tail = -0.8; }
    else if (mode === 'bark') { const k = Math.max(0, Math.sin(t * 9)); p.mood = 'alert'; p.bark = k; p.head.a = -0.16 * k; p.head.dy = -4 * k; p.tail = Math.sin(t * 18) * 0.5; }
    else if (mode === 'pat') { p.mood = 'proud'; p.sit = 1; p.tail = Math.sin(t * 26) * 0.7; p.tongue = true; }
    else if (mode === 'yanked') { p.mood = 'dizzy'; p.stretch = 6; p.moving = false; p.splay = 1; p.tail = 0.9; }
    else if (mode === 'guilty') { p.mood = 'guilty'; p.sit = 1; p.tail = -0.9; p.head.dy = 7; p.head.a = 0.16; }
    else if (mode === 'proud') { p.mood = 'proud'; p.sit = since > 0.3 ? 1 : 0; p.tail = Math.sin(t * 22) * 0.6; p.head.dy = -4; p.head.a = -0.12; }
    else if (mode === 'squat') { p.mood = 'strain'; p.squat = 1; p.tail = 1.1; p.bob = Math.sin(t * 50) * 0.9; p.stretch = -10; }
    else if (mode === 'sneak') { p.mood = 'shifty'; p.tail = -0.7; }
    else if (mode.startsWith('fetch')) { p.tongue = !v.stick; p.tail = Math.sin(t * 22) * 0.6; }
    const half = 40 + p.stretch;
    p.hip = { x: -half, y: (p.sit ? -19 : p.squat ? -20 : -33) + p.bob };
    p.chest = { x: half - (p.sit ? 9 : 0), y: (p.sit ? -43 : p.squat ? -38 : -34) + p.bob + p.lean };
    return p;
  }

  function leg(P, x, y, phase, p, back, far) {
    let fx = x, fy = 0;
    if (p.splay) { fx = x + (back ? -16 : 16) + Math.sin(phase * 3) * 5; fy = y + 26; }
    else if (p.moving) { const s = 9 + p.run * 13; fx = x + Math.sin(phase) * s; fy = -Math.max(0, Math.cos(phase)) * (6 + p.run * 9); }
    else if (p.squat && back) fx = x + 13;
    else if (p.sit && back) fx = x + 17;
    const kx = (x + fx) / 2 + (back ? -5 : 4), ky = (y + fy) / 2;
    const col = far ? DARK : COAT;
    P.line(c => { c.moveTo(x, y); c.quadraticCurveTo(kx, ky, fx, fy - 5); }, col, 9);
    P.fill(blob(fx + 4, fy - 4, 8, 5), TAN, 2.5);
  }

  function dog(ctx, v, halo) {
    const p = pose(v), P = pen(ctx, halo), d = v.dog, t = v.t;
    const { hip, chest } = p;
    const ph = d.gait / 17;
    ctx.save();
    ctx.translate(d.x, d.y - d.z);
    if (d.spin) { ctx.translate(0, -34); ctx.rotate(d.spin); ctx.translate(0, 34); }
    ctx.scale(d.dir, 1);

    leg(P, hip.x + 8, hip.y + 4, ph + 2.2, p, true, true);
    leg(P, chest.x - 5, chest.y + 6, ph + 0.8, p, false, true);

    // tail
    const ta = -0.75 - p.tail, tx = hip.x - 11, ty = hip.y - 4;
    P.line(c => { c.moveTo(tx, ty); c.quadraticCurveTo(tx - 16, ty - 2, tx - Math.cos(ta) * 30, ty + Math.sin(ta) * 30); }, COAT, 6);

    // sausage
    const r = 16, mx = (hip.x + chest.x) / 2, my = (hip.y + chest.y) / 2;
    const thin = Math.max(0, p.stretch) * 0.16, arch = p.squat ? -13 : 0;
    P.fill(c => {
      c.arc(hip.x, hip.y, r, Math.PI * 0.5, Math.PI * 1.5);
      c.quadraticCurveTo(mx, my - r + thin + arch, chest.x, chest.y - r - 1);
      c.arc(chest.x, chest.y, r + 1, -Math.PI * 0.5, Math.PI * 0.5);
      c.quadraticCurveTo(mx, my + r - thin + arch * 0.6, hip.x, hip.y + r);
    }, COAT);
    P.detail(c => { c.beginPath(); c.ellipse(chest.x + 6, chest.y + 7, 8, 8, 0.3, 0, TAU); c.fillStyle = TAN; c.fill(); });

    leg(P, hip.x + 1, hip.y + 6, ph + 3.6, p, true, false);
    leg(P, chest.x + 2, chest.y + 8, ph, p, false, false);
    if (p.sit) P.fill(blob(hip.x + 4, hip.y + 5, 16, 13, -0.3), COAT);

    // neck, collar, head
    const hx = chest.x + 24 + p.head.dx, hy = chest.y - 27 + p.head.dy;
    P.line(c => { c.moveTo(chest.x + 4, chest.y - 4); c.lineTo(hx - 4, hy + 5); }, COAT, 19);
    P.line(c => { c.moveTo(chest.x + 2, chest.y - 17); c.lineTo(chest.x + 21, chest.y - 8); }, RED, 5);
    P.fill(blob(chest.x + 14, chest.y - 4, 4, 4), '#ffd23f', 2);

    ctx.save();
    ctx.translate(hx, hy); ctx.rotate(p.head.a + (p.moving ? Math.sin(ph) * 0.05 : 0));
    if (p.tongue) {
      const flap = Math.sin(t * 26) * 4;
      P.fill(c => { c.moveTo(16, 8); c.quadraticCurveTo(12, 24, -2 - p.run * 9, 21 + flap); c.quadraticCurveTo(-7 - p.run * 9, 30 + flap, 6, 30 + flap); c.quadraticCurveTo(24, 26, 24, 8); }, '#ff7f9c', 2.5);
    }
    if (p.mood === 'crazy' || p.bark > 0.4) P.fill(c => { c.moveTo(6, 6); c.lineTo(34, 7); c.quadraticCurveTo(24, 19, 8, 13); }, '#7a1530', 2.5);
    P.fill(c => {                                             // skull and long snout in one shape
      c.moveTo(-14, 4); c.bezierCurveTo(-17, -20, 10, -22, 16, -8);
      c.quadraticCurveTo(28, -7, 38, -4); c.quadraticCurveTo(44, 3, 36, 8); c.lineTo(8, 11); c.quadraticCurveTo(-10, 14, -14, 4);
    }, COAT);
    P.detail(c => { c.beginPath(); c.moveTo(14, 2); c.quadraticCurveTo(26, -3, 36, 0); c.quadraticCurveTo(40, 4, 35, 6.5); c.lineTo(14, 8.5); c.quadraticCurveTo(9, 5, 14, 2); c.fillStyle = TAN; c.fill(); });
    P.fill(blob(39, -4, 5, 4.2), '#1b0d05', 1.5);
    P.detail(c => { c.beginPath(); c.arc(37.5, -5.5, 1.3, 0, TAU); c.fillStyle = '#fff'; c.fill(); });
    P.detail(c => eye(c, p.mood, t));

    if (v.stick && v.stick.held) stick(P, 26, 11, 0.05);

    // ear: hangs when still, streams behind when running
    const lift = p.mood === 'alert' ? 0.75 : p.mood === 'crazy' ? 1.25 + Math.sin(t * 30) * 0.22 : p.splay ? 2 : p.moving ? 0.5 * p.run + Math.sin(ph) * 0.18 : p.mood === 'guilty' ? -0.12 : 0.08;
    ctx.save(); ctx.translate(-9, -8); ctx.rotate(lift);
    P.fill(c => { c.moveTo(-7, -2); c.quadraticCurveTo(-14, 26, -3, 30); c.quadraticCurveTo(10, 28, 7, -2); c.quadraticCurveTo(0, -7, -7, -2); }, DARK);
    ctx.restore();
    ctx.restore();
    ctx.restore();
  }

  function eye(c, mood, t) {
    const X = 8, Y = -7;
    const ball = (r, pr, px, py) => { c.beginPath(); c.arc(X, Y, r, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); c.beginPath(); c.arc(X + px, Y + py, pr, 0, TAU); c.fillStyle = '#120802'; c.fill(); };
    const arc = (a, b, y = 0) => { c.beginPath(); c.arc(X, Y + y, 4.5, a, b); c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(); };
    const brow = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(X + x1, Y + y1); c.lineTo(X + x2, Y + y2); c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = INK; c.stroke(); };
    if (mood === 'alert') ball(8, 2.6, 2.5, 0);
    else if (mood === 'crazy') ball(8.5, 2.2, 2 + Math.sin(t * 40), Math.cos(t * 33));
    else if (mood === 'guilty') { ball(7.5, 4.8, -1, -1.5); c.beginPath(); c.arc(X - 2.5, Y - 3.5, 1.7, 0, TAU); c.fillStyle = '#fff'; c.fill(); brow(-7, -8, 5, -13); }
    else if (mood === 'sleep') arc(0.15, Math.PI - 0.15, -2);
    else if (mood === 'proud') arc(Math.PI + 0.15, -0.15, 2);
    else if (mood === 'shifty') { ball(6.5, 3, -3, 0); brow(-7, -7, 7, -7); }
    else if (mood === 'strain') { brow(-5, -4, 3, 0); brow(3, 0, -5, 4); }
    else if (mood === 'dizzy') { brow(-4, -4, 4, 4); brow(4, -4, -4, 4); }
    else { c.beginPath(); c.ellipse(X, Y, 4, 5, 0, 0, TAU); c.fillStyle = '#120802'; c.fill(); c.beginPath(); c.arc(X + 1.5, Y - 2, 1.6, 0, TAU); c.fillStyle = '#fff'; c.fill(); }
  }

  function stick(P, x, y, a) {
    const dx = Math.cos(a) * 24, dy = Math.sin(a) * 24;
    P.line(c => { c.moveTo(x - dx, y - dy); c.lineTo(x + dx, y + dy); c.moveTo(x + dx * 0.3, y + dy * 0.3); c.lineTo(x + dx * 0.3 + 6, y - 9); }, '#9a6a3a', 5);
  }

  function squirrelBody(P, t, dead) {
    const sway = dead ? 0 : Math.sin(t * 7) * 2;
    P.fill(c => { c.moveTo(-10, -6); c.bezierCurveTo(-46, 0, -48 + sway, -44, -32 + sway, -58); c.bezierCurveTo(-18, -70, -4, -54, -14, -46); c.bezierCurveTo(-26, -42, -12, -26, -8, -20); }, '#c9772f');
    P.fill(blob(0, -17, 13, 17, 0.12), '#b5652a'); P.detail(c => { c.beginPath(); c.ellipse(5, -14, 7, 11, 0.12, 0, TAU); c.fillStyle = '#ffe3bd'; c.fill(); });
    P.fill(blob(-2, -2, 11, 4.5), '#b5652a', 2.5);
    P.fill(c => { c.moveTo(1, -46); c.lineTo(1, -58); c.lineTo(10, -48); }, '#b5652a', 2.5);
    P.fill(blob(9, -39, 13, 11), '#b5652a');
    P.fill(blob(21, -37, 2.6, 2.2), '#1b0d05', 1);
    P.detail(c => {
      c.lineCap = 'round'; c.strokeStyle = INK;
      if (dead) { c.beginPath(); c.moveTo(8, -46); c.lineTo(15, -39); c.moveTo(15, -46); c.lineTo(8, -39); c.lineWidth = 2.6; c.stroke(); return; }
      c.beginPath(); c.arc(12, -42, 3, 0, TAU); c.fillStyle = '#120802'; c.fill(); c.beginPath(); c.arc(13, -43, 1.1, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.beginPath(); c.arc(14, -35, 4, 0.2, 2); c.lineWidth = 2; c.stroke();
    });
  }

  function squirrel(ctx, v, halo) {
    const s = v.squirrel; if (!s) return;
    if (s.state === 'shot') return shotSquirrel(ctx, v, halo);
    const P = pen(ctx, halo), t = v.t, still = s.state === 'taunt' || s.state === 'sit';
    const hop = still ? Math.abs(Math.sin(t * 9)) * 5 : Math.abs(Math.sin(s.gait / 22)) * 16;
    ctx.save(); ctx.translate(s.x, s.y - hop); ctx.scale(s.dir, 1);
    squirrelBody(P, t, false);
    if (s.state !== 'flee') P.line(c => { c.moveTo(6, -24); c.lineTo(17, -28); c.moveTo(17, -8); c.lineTo(17, -86); }, '#8d6b4b', 4);
    ctx.restore();
    if (s.state !== 'flee') sign(ctx, s.x + s.dir * 17, s.y - hop - 86, s.label, halo, Math.sin(t * 8) * 0.03, v.w, 22);
  }

  // Cartoon rules: it faceplants, the sign topples, and a little ghost floats away.
  function shotSquirrel(ctx, v, halo) {
    const s = v.squirrel, k = v.t - s.shotAt, fall = Math.min(1, k * 6), fade = Math.max(0, Math.min(1, (2.3 - k) * 2.5));
    ctx.save(); ctx.globalAlpha = fade;
    ctx.save(); ctx.translate(s.x, s.y - 20 * fall - Math.sin(fall * Math.PI) * 26); ctx.scale(s.dir, 1); ctx.rotate(fall * Math.PI / 2);
    squirrelBody(pen(ctx, halo), v.t, true); ctx.restore();
    const drop = Math.min(1, k * 3);
    sign(ctx, s.x - s.side * 105 * drop, s.y - 86 + 80 * drop * drop, s.label, halo, -s.side * 0.1 * drop, v.w, 22);
    if (!halo && k < 0.22) {                                   // muzzle flash
      ctx.save(); ctx.translate(s.x, s.y - 34); ctx.rotate(s.x); ctx.scale(1 + k * 4, 1 + k * 4); ctx.beginPath();
      for (let i = 0; i < 20; i++) { const r = i % 2 ? 24 : 50, a = i / 20 * TAU; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.lineWidth = 5; ctx.strokeStyle = INK; ctx.stroke(); ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.restore();
    }
    ctx.restore();
    const g = k - 0.45;
    if (!halo && g > 0) {
      ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, g * 5) * (1 - g / 1.9)) * 0.92;
      ctx.translate(s.x + Math.sin(g * 5) * 9, s.y - 26 - g * 95); ctx.scale(s.dir, 1);
      ctx.save(); ctx.shadowColor = 'rgba(30,50,120,.7)'; ctx.shadowBlur = 9; squirrelBody(pen(ctx, true), 0, true); ctx.restore();
      ctx.fillStyle = INK; for (const x of [8, 16]) { ctx.beginPath(); ctx.ellipse(x, -40, 2.4, 3.4, 0, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(9, -70 + Math.sin(g * 8) * 1.5, 14, 4.5, 0, 0, TAU); ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 3.5; ctx.strokeStyle = '#ffd23f'; ctx.stroke();
      ctx.restore();
    }
  }

  function sign(ctx, x, y, text, halo, a, w, size = 19) {
    ctx.save(); ctx.font = `700 ${size}px ${FONT}`;
    const tw = ctx.measureText(text).width + 26, th = size + 19;
    x = Math.max(tw / 2 + 10, Math.min(w - tw / 2 - 10, x));
    ctx.translate(x, y); ctx.rotate(a);
    const P = pen(ctx, halo);
    P.fill(c => c.roundRect(-tw / 2, -th, tw, th, 7), '#fff6dd');
    P.detail(c => { c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, -th / 2 + 1); });
    ctx.restore();
  }

  function poop(ctx, v, halo) {
    const o = v.poop; if (!o) return;
    const P = pen(ctx, halo), g = Math.min(1, (v.t - o.born) * 7), left = Math.min(1, (o.until - v.t) * 2);
    ctx.save(); ctx.globalAlpha = Math.max(0, left); ctx.translate(o.x, o.y); ctx.scale(g, g);
    P.fill(blob(0, -6, 19, 8), '#6b4022'); P.fill(blob(0, -15, 13, 7), '#6b4022'); P.fill(c => { c.moveTo(-8, -20); c.quadraticCurveTo(-4, -32, 6, -34); c.quadraticCurveTo(3, -27, 8, -20); c.quadraticCurveTo(0, -15, -8, -20); }, '#6b4022');
    P.line(c => { c.moveTo(3, -30); c.lineTo(3, -56); }, '#8d6b4b', 3);
    ctx.restore();
    if (g === 1) { ctx.save(); ctx.globalAlpha = Math.max(0, left); sign(ctx, o.x + 3, o.y - 54, o.label, halo, -0.04, v.w, 20); ctx.restore(); }
  }

  // Leash rope: a small verlet chain that lives in the renderer because it is only decoration.
  class Rope {
    constructor(n = 18) { this.n = n; this.p = null; }
    step(a, b, len, floor) {
      if (!this.p) this.p = Array.from({ length: this.n }, (_, i) => { const k = i / (this.n - 1), x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k; return { x, y, px: x, py: y }; });
      const p = this.p, seg = len / (this.n - 1);
      for (const q of p) { const vx = (q.x - q.px) * 0.92, vy = (q.y - q.py) * 0.92; q.px = q.x; q.py = q.y; q.x += vx; q.y += vy + 0.55; }
      for (let k = 0; k < 24; k++) {
        p[0].x = a.x; p[0].y = a.y; p[this.n - 1].x = b.x; p[this.n - 1].y = b.y;
        for (let i = 1; i < this.n; i++) {
          const q = p[i - 1], r = p[i], dx = r.x - q.x, dy = r.y - q.y, d = Math.hypot(dx, dy) || 1;
          if (d <= seg) continue;                              // ropes pull, they don't push
          const m = (d - seg) / d / 2; q.x += dx * m; q.y += dy * m; r.x -= dx * m; r.y -= dy * m;
        }
      }
      for (const q of p) if (q.y > floor) { q.y = floor; q.px += (q.x - q.px) * 0.5; }
      p[0].x = a.x; p[0].y = a.y; p[this.n - 1].x = b.x; p[this.n - 1].y = b.y;
    }
    draw(ctx, taut, t) {
      const p = this.p; if (!p) return;
      const hum = i => taut > 0.5 ? Math.sin(t * 90 + i * 1.9) * 2.2 * Math.sin(i / (this.n - 1) * Math.PI) : 0;
      const path = () => { ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(q.x, q.y + hum(i)) : ctx.moveTo(q.x, q.y)); };
      ctx.lineCap = ctx.lineJoin = 'round';
      const e = p[this.n - 1];
      ctx.save(); ctx.beginPath(); ctx.rect(-1e4, -1e4, 2e4, 2e4); ctx.arc(e.x, e.y, 12, 0, TAU, true); ctx.clip('evenodd');
      for (const [w, c] of [[13, '#fff'], [8, INK], [4.5, RED]]) { path(); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
      ctx.restore();
      for (const [w, c] of [[12, '#fff'], [8, INK], [4.5, RED]]) { ctx.beginPath(); ctx.arc(e.x, e.y, 13, 0, TAU); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
    }
  }

  function bubble(ctx, x, y, text, w, loud) {
    const size = loud ? 44 : 23;
    ctx.save(); ctx.font = `${loud ? 900 : 700} ${size}px ${FONT}`;
    const tw = ctx.measureText(text).width;
    x = Math.max(tw / 2 + 24, Math.min(w - tw / 2 - 24, x)); y = Math.max(size + 24, y);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    if (loud) {
      ctx.translate(x, y); ctx.rotate(-0.07);
      for (const [lw, c] of [[20, '#fff'], [11, INK]]) { ctx.lineWidth = lw; ctx.strokeStyle = c; ctx.strokeText(text, 0, 0); }
      ctx.fillStyle = '#ffd23f'; ctx.fillText(text, 0, 0);
    } else {
      ctx.beginPath(); ctx.roundRect(x - tw / 2 - 15, y - 20, tw + 30, 40, 14);
      ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.fillStyle = INK; ctx.fillText(text, x, y + 1);
    }
    ctx.restore();
  }

  function ringAt(ctx, x, y, grow = 1) {
    for (const [w, c] of [[12, '#fff'], [8, INK], [4.5, RED]]) { ctx.beginPath(); ctx.arc(x, y, 13 * grow, 0, TAU); ctx.lineWidth = w; ctx.strokeStyle = c; ctx.stroke(); }
  }

  function post(ctx, v, halo) {
    const P = pen(ctx, halo), { x } = v.post, g = v.ground;
    P.fill(c => c.roundRect(x - 7, g - 76, 14, 76, 4), '#9a6a3a');
    P.fill(c => c.roundRect(x - 11, g - 82, 22, 10, 4), '#b98250');
    P.line(c => { c.moveTo(x, g - 66); c.lineTo(x - 9, g - 68); }, '#c9ced6', 3);
  }

  class Scene {
    constructor(ctx) { this.ctx = ctx; this.rope = new Rope(); this.dust = []; this.last = 0; }
    frame(v) {
      const { ctx } = this, d = v.dog, r = v.ring, halos = [true, false];
      const steps = Math.max(1, Math.min(4, Math.round((v.t - this.last) * 60))); this.last = v.t;
      const collar = collarOf(v), hidden = v.mode === 'fetch-away' || d.x < -90 || d.x > v.w + 90;
      const leashed = !v.mode.startsWith('fetch');              // it slips the collar to go and get the stick
      if (leashed) for (let i = 0; i < steps; i++) this.rope.step(collar, r, Math.max(190, Math.hypot(collar.x - r.x, collar.y - r.y)), v.ground - 3);
      else this.rope.p = null;

      if (v.mode === 'chase' && Math.floor(v.t * 24) !== this.puff) { this.puff = Math.floor(v.t * 24); this.dust.push({ x: d.x - d.dir * 44, y: d.y, vx: -d.dir * (50 + this.puff * 37 % 60), born: v.t, r: 4 + this.puff * 13 % 5 }); }
      this.dust = this.dust.filter(q => v.t - q.born < 0.45);

      ctx.fillStyle = 'rgba(0,0,0,.2)';
      if (!hidden) { ctx.beginPath(); ctx.ellipse(d.x, d.y + 1, 58 - d.z * 0.15, 7 - d.z * 0.02, 0, 0, TAU); ctx.fill(); }
      if (v.squirrel) { ctx.beginPath(); ctx.ellipse(v.squirrel.x, v.squirrel.y + 1, 22, 5, 0, 0, TAU); ctx.fill(); }
      for (const q of this.dust) { const k = (v.t - q.born) / 0.45; ctx.beginPath(); ctx.arc(q.x + q.vx * k, q.y - 12 * k, q.r * (1 + k), 0, TAU); ctx.fillStyle = `rgba(215,200,180,${0.75 * (1 - k)})`; ctx.fill(); }

      for (const halo of halos) post(ctx, v, halo);
      for (const halo of halos) { poop(ctx, v, halo); squirrel(ctx, v, halo); }
      if (v.stick && !v.stick.held) for (const halo of halos) stick(pen(ctx, halo), v.stick.x, v.stick.y - 6, 0.06);
      if (leashed) this.rope.draw(ctx, v.taut, v.t); else ringAt(ctx, r.x, r.y);
      for (const halo of halos) if (!hidden) dog(ctx, v, halo);
      if (r.where === 'loose') { ringAt(ctx, r.x, r.y, 1.1 + Math.sin(v.t * 7) * 0.12); if (v.since > 1.5 && (v.mode === 'chase' || v.mode === 'stare')) label(ctx, 'tug', r.x, r.y - 30); }

      if (v.mode === 'spot') bubble(ctx, d.x + d.dir * 70, d.y - 125 * Math.min(1, v.since * 8), '!', v.w, true);
      if (v.mode === 'home' && v.idle > 20) float(ctx, v, 'z', d.x + d.dir * 80, d.y - 62, INK);
      if (v.mode === 'pat') float(ctx, v, '\u2665', d.x + d.dir * 46, d.y - 92, '#ff4d6d');
      if (v.bubble) { if (v.bubble.who === 'squirrel') { if (v.squirrel) bubble(ctx, v.squirrel.x, v.squirrel.y - 122, v.bubble.text, v.w, true); } else if (v.bubble.who === 'ring') bubble(ctx, r.x, r.y - 62, v.bubble.text, v.w, true); else bubble(ctx, d.x + d.dir * 50, d.y - 142, v.bubble.text, v.w, false); }
    }
  }
  function label(ctx, text, x, y) {
    ctx.save(); ctx.font = `800 17px ${FONT}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.strokeText(text, x, y); ctx.fillStyle = '#fff'; ctx.fillText(text, x, y); ctx.restore();
  }
  function float(ctx, v, ch, x0, y0, color) {
    ctx.save(); ctx.font = `800 22px ${FONT}`; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) { const k = (v.t * 0.5 + i / 3) % 1, x = x0 + v.dog.dir * k * 26, y = y0 - k * 46; ctx.globalAlpha = 1 - k; ctx.strokeText(ch, x, y); ctx.fillText(ch, x, y); }
    ctx.restore();
  }
  root.DogScene = Scene;
})(window);
