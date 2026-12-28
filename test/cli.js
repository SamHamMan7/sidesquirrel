// npm run test:cli : starts and quits the real app from the command line, three times, and expects no errors.
// It quits whatever dog is running, so it only runs on GitHub's machines.
if (!process.env.CI) { console.error('This one is for GitHub: it would quit the dog you have running.'); process.exit(1); }
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const base = { win32: process.env.APPDATA, darwin: path.join(os.homedir(), 'Library', 'Application Support') }[process.platform] || path.join(os.homedir(), '.config');
const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'sidesquirrel.js'), ...args], { encoding: 'utf8', timeout: 60000 });

for (let i = 0; i < 3; i++) {
  let r = run('--no-judge'); assert.match(r.stdout, /The dog is out/, r.stderr);
  r = run('--no-judge'); assert.match(r.stdout, /already out/, r.stderr);
  assert.equal(run('squirrel').status, 0); wait(2000);
  assert.equal(run('quit').status, 0); wait(2000);
  r = run('quit'); assert.equal(r.status, 1, 'it should be gone after quit'); assert.match(r.stderr, /not running/);
}
const log = path.join(base, 'sidesquirrel', 'error.log'); assert.ok(!fs.existsSync(log), fs.existsSync(log) && fs.readFileSync(log, 'utf8'));
console.log('command line test passed on', process.platform);
