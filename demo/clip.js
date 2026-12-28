// A scripted take: fake desktop and cursor, real dog. nextFrame() advances one frame.
const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
const W = 960, H = 540, FPS = 20, SECS = 16, STRIP = 420, TOP = H - STRIP;
let seed = 7; const rng = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const mouse = { x: 800, y: 190 };
const sim = new DogSim.Sim({ width: W, height: STRIP, rng }); sim.working = true;
const scene = new DogScene(ctx);
const AGENT = [
  [0, '> fix the login bug', '#fff'], [0.6, '● Read src/login.ts', '#9fb0c6'], [1.6, '● Edit src/session.ts', '#9fb0c6'],
  [2.8, '● Write AuthFactory.ts', '#ff8a7a'], [4.0, '● Write AbstractAuthFactory.ts', '#ff8a7a'], [5.2, '● Write AuthFactoryFactory.ts', '#ff8a7a'],
];
const EMAIL = 'Hi team,\n\nQuick update on this week. The\nlogin fix is on its way, my agent is\non it right now and it is definitely\nnot doing anything weird.';
let t = 0, phase = 'type', yankAt = null, typed = 0, second = false, shotAt = null, from = null, phaseAt = 0;
const next = p => { phase = p; phaseAt = t; from = { ...mouse }; };
const ease = k => k < 0 ? 0 : k > 1 ? 1 : k * k * (3 - 2 * k);
function person(dt) {
  if (phase === 'type') { typed += dt * 21; if (t > 6.3) next('reach'); }
  else if (phase === 'reach') {                                // the ring moves, so keep re-aiming at it
    const k = ease((t - phaseAt) / 0.75); mouse.x = from.x + (sim.ring.x - from.x) * k; mouse.y = from.y + (sim.ring.y + TOP - from.y) * k;
    if (k === 1 && sim.grab({ x: mouse.x, y: mouse.y - TOP }) === 'ring') next('hold');
  } else if (phase === 'hold') { if (t - phaseAt > 0.45) next('pull'); }
  else if (phase === 'pull') { const s = Math.sign(from.x - sim.dog.x) || 1; mouse.x = Math.min(W - 70, Math.max(70, mouse.x + s * 1150 * dt)); mouse.y -= 900 * dt; if (sim.mode === 'yanked') { yankAt = t; next('after'); } }
  else if (phase === 'after') { if (t - phaseAt > 1) { sim.drop(); next('back'); } }
  else if (phase === 'back') { const k = ease((t - phaseAt) / 0.8); mouse.x = from.x + (800 - from.x) * k; mouse.y = from.y + (190 - from.y) * k; if (k === 1) typed += dt * 21; if (sim.mode === 'chase' && sim.since > 1.1) next('aim'); }
  else if (phase === 'aim') {
    const s = sim.squirrel, k = ease((t - phaseAt) / 0.7); mouse.x = from.x + (s.x - from.x) * k; mouse.y = from.y + (s.y - 36 + TOP - from.y) * k;
    if (t - phaseAt > 0.95 && sim.grab({ x: mouse.x, y: mouse.y - TOP }) === 'squirrel') { shotAt = t; next('shot'); }
  }
}
function win(x, y, w, h, bg, bar, title, ink) {
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.roundRect(x + 5, y + 9, w, h, 12); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip(); ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); ctx.fillStyle = bar; ctx.fillRect(x, y, w, 30); ctx.restore();
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.beginPath(); ctx.arc(x + 18 + i * 17, y + 15, 5, 0, 7); ctx.fillStyle = c; ctx.fill(); });
  ctx.font = '600 14px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = ink; ctx.fillText(title, x + w / 2, y + 15);
}
function desktop() {
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#4f8df5'); g.addColorStop(1, '#7cc6a4'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  win(30, 24, 420, 330, '#161b26', '#232a38', 'my AI agent', '#9fb0c6');
  ctx.font = '17px Consolas, Menlo, monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; let y = 82;
  const out = [], add = (s, c) => out.push([s, c]);
  for (const [a, s, c] of AGENT) if (t > a && !(yankAt !== null && a > yankAt)) add(s, c);
  if (yankAt !== null) { if (t > yankAt + 0.2) add('✗ Blocked: leash tugged', '#ffd23f'); if (t > yankAt + 1.2) add('● Right. The login bug.', '#9fb0c6'); if (t > yankAt + 2.2) add('● Edit src/session.ts', '#9fb0c6'); if (t > yankAt + 3.2) add("● Writing SUMMARY.md", '#ff8a7a'); if (shotAt !== null && t > shotAt + 0.3) add('✗ Blocked: squirrel shot', '#ffd23f'); if (shotAt !== null && t > shotAt + 1.3) add('● Fixed. Done.', '#7ee29a'); }
  for (const [s, c] of out.slice(-10)) { ctx.fillStyle = c; ctx.fillText(s, 50, y); y += 27; }
  win(490, 24, 440, 330, '#ffffff', '#eceff4', 'me, writing an email', '#5b6472');
  ctx.font = '18px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#28303c';
  const lines = EMAIL.slice(0, Math.floor(typed)).split('\n'); lines.forEach((s, i) => ctx.fillText(s, 514, 90 + i * 29));
  if (t % 1 < 0.55) { const s = lines.at(-1); ctx.fillRect(514 + ctx.measureText(s).width + 1, 74 + (lines.length - 1) * 29, 2, 20); }
}
function pointer() {
  if (phase === 'aim' || (phase === 'shot' && t - phaseAt < 0.8)) {
    ctx.save(); ctx.translate(mouse.x, mouse.y); ctx.beginPath(); ctx.arc(0, 0, 17, 0, 7); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x * 9, y * 9); ctx.lineTo(x * 26, y * 26); }
    ctx.lineWidth = 6; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#111'; ctx.stroke(); ctx.restore(); return;
  }
  ctx.save(); ctx.translate(mouse.x, mouse.y); ctx.scale(1.5, 1.5); ctx.beginPath();
  [[0, 0], [0, 17], [4, 13.2], [6.8, 19.5], [9.6, 18.3], [6.8, 12.2], [12, 12]].forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke(); ctx.restore();
}
window.nextFrame = () => {
  if (t >= SECS) return null;
  for (let i = 0; i < 4; i++) {
    const dt = 1 / FPS / 4; t += dt;
    if (t > 2.9 && t < 2.92) sim.release('inventing AuthFactory');
    if (yankAt !== null && !second && t > yankAt + 3.2) { second = true; sim.release('writing SUMMARY.md'); }
    person(dt); sim.step(dt, { x: mouse.x, y: mouse.y - TOP }); sim.drain();
  }
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); desktop();
  ctx.translate(0, TOP); scene.frame(sim.view()); ctx.translate(0, -TOP); pointer();
  return { t, mode: sim.mode + '/' + phase, x: Math.round(mouse.x), y: Math.round(mouse.y) };
};
