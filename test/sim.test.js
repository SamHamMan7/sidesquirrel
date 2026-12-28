const test = require('node:test'), assert = require('node:assert');
const { Sim, CHASE_SECS } = require('../src/sim.js');
const DT = 1 / 60, away = { x: 5, y: 5 };
const make = () => { let n = 0; return new Sim({ width: 1600, height: 420, rng: () => (n = (n * 16807 + 11) % 2147483647) / 2147483647 }); };
const run = (s, secs, cur = () => away) => { const ev = []; for (let t = 0; t < secs; t += DT) { s.step(DT, cur(t)); ev.push(...s.drain()); assert.ok(Number.isFinite(s.dog.x + s.ring.x + s.ring.y)); } return ev; };
const tug = (s, v) => { const p = { x: s.ring.x, y: s.ring.y }; assert.equal(s.grab(p), 'ring'); const dir = Math.sign(p.x - s.dog.x) || 1; return run(s, 0.5, t => ({ x: p.x + dir * v * t * 0.7, y: p.y - v * t * 0.7 })); };

test('every size: the yank takes the same real flick, and it all still plays out', () => {
  for (const size of [0.45, 0.6, 1]) for (const [real, n] of [[600, 0], [1600, 1]]) {
    let k = 1; const s = new Sim({ width: 1500 * size, height: 330 * size, size, rng: () => (k = k * 16807 % 2147483647) / 2147483647 });
    s.release('x'); run(s, 3); const got = tug(s, real / size).filter(e => e.type === 'yank').length; assert.equal(got, n, `${size} ${real}`);
    s.drop(); if (n) { run(s, 8); assert.equal(s.mode, 'home'); }
  }
});
test('aiming at the squirrel works with the ring right next to it; letting go early in a chase keeps the leash with the dog', () => {
  const s = make(); s.release('x'); run(s, 3); const q = s.squirrel, body = { x: q.x, y: q.y - 35 };
  s.ring.x = q.x + 15; s.ring.y = s.ground - 9; assert.equal(s.hit(body), 'squirrel'); assert.equal(s.hit({ x: s.ring.x, y: s.ring.y }), 'ring');
  const e = make(); run(e, 1); const p = { ...e.ring }; e.release('x'); e.grab(p); run(e, 1.3, () => p); assert.equal(e.mode, 'chase'); e.drop(); assert.equal(e.ring.where, 'loose');
});
test('a click a moment after a running squirrel slips away still counts, a late one does not', () => {
  for (const [wait, want] of [[0.1, 'squirrel'], [0.4, null]]) {
    const s = make(); s.release('x'); run(s, 0.4); const p = { x: s.squirrel.x + 20, y: s.squirrel.y - 30 }; run(s, 0.03, () => p);
    s.squirrel.x += 400; s.squirrel.goal += 400; run(s, wait, () => p); assert.equal(s.hit(p), want);
  }
});
test('left alone it rests, and has no way to move the cursor', () => {
  const s = make(); assert.deepEqual(run(s, 30), []); assert.equal(s.mode, 'home'); assert.ok(s.quiet);
  assert.equal(s.step(DT, away), undefined);
});
test('while the agent works it wanders near its post', () => {
  const s = make(); s.working = true; let lo = 1e9, hi = 0;
  for (let i = 0; i < 1800; i++) { s.step(DT, away); lo = Math.min(lo, s.dog.x); hi = Math.max(hi, s.dog.x); }
  assert.ok(hi - lo > 60); assert.ok(lo > s.home - 200 && hi < s.post.x);
});
test('squirrel, chase, yank: reports the real distraction and goes home', () => {
  const s = make(); s.release('upgrading React'); run(s, 4); assert.equal(s.mode, 'chase'); assert.equal(s.ring.where, 'loose');
  assert.deepEqual(tug(s, 2500), [{ type: 'yank', distraction: 'upgrading React', play: false }]);
  s.drop(); run(s, 6); assert.equal(s.mode, 'home'); assert.equal(s.squirrel, null); assert.equal(s.ring.where, 'post');
});
test('a play squirrel is marked so nothing is sent to the agent', () => {
  const s = make(); s.release('', true); run(s, 3); assert.deepEqual(tug(s, 2500), [{ type: 'yank', distraction: null, play: true }]);
});
test('you can tug with no squirrel; a slow pull just walks the dog', () => {
  let s = make(); run(s, 1); assert.equal(tug(s, 2500).length, 1);
  s = make(); run(s, 1); const x = s.dog.x, p = { ...s.ring }; s.grab(p);
  assert.deepEqual(run(s, 4, t => ({ x: p.x - 200 * t, y: p.y })), []); assert.ok(s.dog.x < x - 200);
  s.drop(); run(s, 5); assert.equal(s.ring.where, 'post'); assert.ok(Math.abs(s.dog.x - s.home) < 15);
});
test('ignored, it settles down; when the agent recovers, it goes home', () => {
  const s = make(); s.release('x'); run(s, CHASE_SECS + 5); assert.equal(s.mode, 'stare');
  const x = s.dog.x; run(s, 5); assert.ok(Math.abs(s.dog.x - x) < 5);
  s.calm(); run(s, 6); assert.equal(s.mode, 'home'); assert.equal(s.squirrel, null);
});
test('shooting the squirrel: moving or sitting, by body or sign, only once', () => {
  for (const [secs, dy, fake] of [[0.6, 30, false], [3, 30, false], [CHASE_SECS + 4, 110, true]]) {
    const s = make(); s.release('upgrading React', fake); run(s, secs);
    const at = { x: s.squirrel.x, y: s.squirrel.y - dy };
    if (Math.hypot(at.x - s.ring.x, at.y - s.ring.y) < 30) at.x += 40;
    assert.equal(s.grab(at), 'squirrel'); s.drop();
    assert.deepEqual(s.drain(), [{ type: 'shot', distraction: fake ? null : 'upgrading React', play: fake }]);
    assert.notEqual(s.hit(at), 'squirrel'); s.fetch();
    run(s, 4); assert.equal(s.squirrel, null); run(s, 22); assert.equal(s.mode, 'home'); assert.equal(s.ring.where, 'post'); assert.ok(Math.abs(s.dog.x - s.home) < 20);
  }
});
test('fetch, accident, alert and pat all end at home', () => {
  const s = make(); s.fetch(); run(s, 12); assert.equal(s.mode, 'home');
  s.accident('tests failed'); run(s, 2.5); assert.equal(s.poop.label, 'tests failed'); run(s, 16); assert.equal(s.poop, null);
  s.alert(); run(s, 10); assert.equal(s.mode, 'bark'); run(s, 6); assert.equal(s.mode, 'home');
  s.alert(); run(s, 1); s.grab({ x: s.dog.x, y: s.dog.y - 30 }); assert.equal(s.mode, 'home');
  assert.equal(s.grab({ x: s.dog.x, y: s.dog.y - 30 }), 'dog'); run(s, 3); assert.equal(s.mode, 'home');
});
test('news that arrives mid-chase waits until the dog is home', () => {
  const s = make(); s.release('x'); run(s, 3); s.calm(); s.fetch('done!'); run(s, 20); assert.equal(s.mode, 'home');
  s.release('y'); run(s, 3); s.fetch(); assert.equal(s.mode, 'chase');
});
