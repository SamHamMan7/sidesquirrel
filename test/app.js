// npm run test:app [-- folder-for-screenshots]
// The real app, window, pipe and hook script, from drift to shot to blocked tool call. The window is invisible,
// the mouse is pretend, and so is Claude: a stand-in script answers the drift check.
const { app, screen, Menu, Tray } = require('electron');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const shots = process.argv.slice(2).find(a => !a.startsWith('-') && !a.endsWith('app.js'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sidesquirrel-app-')), win = process.platform === 'win32';
app.setPath('userData', path.join(dir, 'data'));               // its own lock, so a dog you have running is left alone

fs.writeFileSync(path.join(dir, 'fake.js'), `
let s = ''; process.stdin.on('data', d => s += d).on('end', () => {
  const a = process.argv.slice(2), ok = a.includes('-p') && a[a.indexOf('--model') + 1] === 'haiku' && a[a.indexOf('--tools') + 1] === '' && a[a.indexOf('--setting-sources') + 1] === '';
  if (!ok) { console.error('bad arguments ' + JSON.stringify(a)); process.exit(1); }
  require('fs').appendFileSync(require('path').join(__dirname, 'checks'), 'x');
  console.log(JSON.stringify({ off_task: /poems\\/01/.test(s) && /fix the typo/.test(s), doing: 'writing duck poems' }));
});`);
const fake = path.join(dir, win ? 'claude.cmd' : 'claude');
fs.writeFileSync(fake, win ? '@node "%~dp0fake.js" %*\r\n' : `#!/bin/sh\nexec node "${dir}/fake.js" "$@"\n`, { mode: 0o755 });
Object.assign(process.env, { SIDESQUIRREL_CLAUDE: fake, SIDESQUIRREL_PIPE: win ? `\\\\.\\pipe\\sidesquirrel-app-${process.pid}` : path.join(dir, 'sock'), CLAUDE_CONFIG_DIR: dir, CODEX_HOME: path.join(dir, 'codex'), SIDESQUIRREL_NODE: process.env.npm_node_execpath || 'node' });
delete process.env.SIDESQUIRREL_JUDGE; fs.mkdirSync(process.env.CODEX_HOME);

const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(30)) if (fn()) return; throw new Error('timed out waiting for: ' + what); };
const checks = () => { try { return fs.readFileSync(path.join(dir, 'checks'), 'utf8').length; } catch { return 0; } };
const hook = (event, extra = {}) => new Promise(r => {
  const p = spawn('node', [path.join(__dirname, '..', 'bin', 'hook.js')]); let out = '';
  p.stdout.on('data', d => out += d); p.on('close', () => r(out && JSON.parse(out).hookSpecificOutput));
  p.stdin.end(JSON.stringify({ hook_event_name: event, session_id: 'test', ...extra }));
});
const step = (file, extra) => hook('PreToolUse', { ...extra, tool_name: 'Write', tool_input: { file_path: file, content: 'x' } });

let items, menu, icon, shown = 0, closed = 0;
const build = Menu.buildFromTemplate; Menu.buildFromTemplate = t => { items = t; menu = build.call(Menu, t); menu.on('menu-will-show', () => shown++); menu.on('menu-will-close', () => closed++); return menu; };
const setMenu = Tray.prototype.setContextMenu; Tray.prototype.setContextMenu = function (m) { icon = this; return setMenu.call(this, m); };
const connectItem = (name = 'Claude Code') => items.find(i => i.label === 'Connect to ' + name);
const settings = () => fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');

let cur = { x: 5, y: 5 };
app.whenReady().then(() => { screen.getCursorScreenPoint = () => ({ ...cur }); });
app.on('browser-window-created', (_, w) => {
  w.setOpacity(0); let ignoring; const real = w.setIgnoreMouseEvents.bind(w); w.setIgnoreMouseEvents = v => { ignoring = v; real(true); };
  let v; const send = w.webContents.send.bind(w.webContents); w.webContents.send = (c, x) => { if (c === 'frame') v = x; send(c, x); };
  const problems = []; w.webContents.on('console-message', e => { if (e.level === 'error') problems.push(e.message); });
  const snap = async n => shots && fs.writeFileSync(path.join(shots, n + '.png'), (await w.webContents.capturePage()).toPNG());
  const at = (x, y) => ({ x: Math.round(x * v.size), y: Math.round(y * v.size) });
  const mouse = (type, p) => w.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...p });
  const point = p => { const a = w.getBounds(); cur = { x: a.x + p.x, y: a.y + p.y }; };

  w.once('show', async () => {
    try {
      await until('first frame', () => v); assert.equal(ignoring, true, 'clicks should pass through');
      await until('the tray menu', () => items); assert.ok(connectItem().enabled); assert.equal(connectItem().checked, false);
      connectItem().click(); assert.equal(connectItem().checked, true); assert.match(settings(), /hook\.js/);
      connectItem().click(); assert.equal(connectItem().checked, false); assert.doesNotMatch(settings(), /hook\.js/);
      connectItem('Codex').click(); assert.ok(connectItem('Codex').checked && !connectItem().checked); assert.match(fs.readFileSync(path.join(process.env.CODEX_HOME, 'hooks.json'), 'utf8'), /--codex/);
      assert.ok(items.some(i => /type \/hooks/.test(i.label))); await until('the /hooks hint', () => /type \/hooks/.test(v.bubble?.text)); connectItem('Codex').click(); assert.ok(!connectItem('Codex').checked);

      let d = at(v.dog.x, v.dog.y - 30); point(d); await until('the dog to be clickable', () => v.over === 'dog' && ignoring === false, 3000);
      mouse('mouseDown', { ...d, button: 'right' }); mouse('mouseUp', { ...d, button: 'right' }); await until('the right-click menu', () => shown === 1, 5000);
      assert.equal(v.mode, 'home', 'a right-click is not a pat'); await wait(300); if (win) icon.closeContextMenu(); else menu.closePopup();
      await until('the menu to close', () => closed === 1, 5000);
      mouse('mouseDown', d); mouse('mouseUp', d); await until('a pat, with a hint to connect', () => v.mode === 'pat' && /right-click me/.test(v.bubble?.text), 3000);
      cur = { x: 5, y: 5 }; await until('the pat to end', () => v.mode === 'home');

      await hook('UserPromptSubmit', { prompt: 'fix the typo in README.md' });
      await until('the dog to notice work', () => v.mode === 'home' && !v.idle);
      for (const f of ['poems/01.md', 'poems/02.md', 'poems/03.md']) assert.equal(await step(f), '');
      await until('a squirrel', () => v.squirrel); assert.equal(v.squirrel.label, 'writing duck poems');
      await until('the chase', () => v.mode === 'chase' && v.since > 0.8); await snap('1-chase');

      let p = at(v.squirrel.x, v.squirrel.y - 35); point(p); await until('the squirrel to be clickable', () => v.over === 'squirrel' && ignoring === false, 2000);
      mouse('mouseDown', p); mouse('mouseUp', p); await until('the shot', () => v.squirrel?.state === 'shot', 2000); await wait(900); await snap('2-shot');
      let r = await step('poems/04.md'); assert.equal(r.permissionDecision, 'deny'); assert.match(r.permissionDecisionReason, /shot down.*writing duck poems.*fix the typo in README.md/);
      assert.equal(await step('README.md'), '', 'only one step is blocked');

      cur = { x: 5, y: 5 }; await until('the dog to come home', () => v.mode === 'home' && v.ring.where === 'post');
      p = at(v.ring.x, v.ring.y); point(p); await until('the ring to be clickable', () => v.over === 'ring', 2000);
      mouse('mouseDown', p); await until('a grip on the ring', () => v.ring.where === 'held', 2000);
      for (let i = 0; i < 40 && v.mode !== 'yanked'; i++) { cur.y -= 30; await wait(12); }
      assert.equal(v.mode, 'yanked'); await snap('3-yank'); mouse('mouseUp', p); cur = { x: 5, y: 5 };
      r = await step('README.md'); assert.match(r.permissionDecisionReason, /tugged your leash/);

      await hook('Notification', { notification_type: 'permission_prompt' }); await until('barking', () => v.mode === 'bark');
      await hook('Stop'); await until('a stick', () => v.stick); await snap('4-stick'); await until('rest', () => v.mode === 'home' && v.idle > 0.5, 20000);

      const shop = { session_id: 'on task' }; await hook('UserPromptSubmit', { ...shop, prompt: 'make a tiny shop: cart.js, tax.js and shop.js' });
      for (const f of ['cart.js', 'tax.js', 'shop.js']) assert.equal(await step(f, shop), '');
      await until('the second check', () => checks() === 2); await wait(1000); assert.equal(v.squirrel, null, 'no squirrel for real work');
      assert.deepEqual(problems, []); console.log('app test passed on', process.platform); app.exit(0);
    } catch (e) { console.error('app test FAILED:', e.message, JSON.stringify({ mode: v?.mode, ring: v?.ring, over: v?.over, squirrel: v?.squirrel, problems })); app.exit(1); }
  });
});
setTimeout(() => { console.error('app test FAILED: took too long'); app.exit(1); }, 75000);
process.argv.length = 2;
require('../src/main.js');
