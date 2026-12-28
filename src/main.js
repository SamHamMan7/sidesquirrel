const fs = require('fs');
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, dialog } = require('electron');
const path = require('path');
const { Sim } = require('./sim.js');
const { Brain, serve } = require('./brain.js');
const { makeJudge } = require('./judge.js');
const { AGENTS, found, connect, disconnect, connected } = require('./connect.js');

// The strip it lives in, in the dog's own units; `size` scales both the dog and the strip.
const WIDE = 1500, TALL = 330, SIZES = { Tiny: 0.45, Small: 0.6, Medium: 0.8, Large: 1 }, COMMANDS = ['squirrel', 'fetch', 'accident', 'quit'];
const argv = process.argv.slice(app.isPackaged ? 1 : 2), at = argv.findIndex(a => COMMANDS.includes(a));
const opts = { cmd: argv[at], label: at >= 0 && argv[at + 1] && !argv[at + 1].startsWith('--') ? argv[at + 1] : '', judge: !argv.includes('--no-judge') };

// Electron's default is a pop-up per error, and an error in a timer means endless pop-ups. Write it down and stop instead.
process.on('uncaughtException', e => {
  if (e.code === 'EPIPE') return;                              // the terminal it was printing to is gone
  try { console.error('[sidesquirrel] stopped by an error:', e.stack); fs.appendFileSync(path.join(app.getPath('userData'), 'error.log'), `${new Date().toISOString()} ${e.stack}\n`); } catch {}
  app.exit(1);
});

// A second `sidesquirrel ...` hands its command to the running one.
if (!app.requestSingleInstanceLock(opts)) app.exit(0);
else if (opts.cmd) { console.error('The dog is not running. Start it with: sidesquirrel'); app.exit(1); }
else start();

function start() {
  let win, tray, sim, area, last = 0, timer, held = false, clickable = false, skip = 0, size = SIZES.Small;
  const log = (...a) => console.log('[sidesquirrel]', ...a);
  const brain = new Brain({ judge: opts.judge ? makeJudge() : null });

  brain.on('working', () => { sim.working = true; sim.clearAlert(); });
  brain.on('drift', label => { log('squirrel:', label); sim.clearAlert(); sim.release(label); });
  brain.on('calm', () => sim.calm());
  brain.on('needs', () => sim.alert('needs you!'));
  brain.on('accident', () => sim.accident('tests failed'));
  brain.on('done', ({ big, anyWorking }) => { sim.working = anyWorking; sim.clearAlert(); if (big) sim.fetch('done!'); });
  brain.on('delivered', () => { log('your agent got the message'); sim.say('dog', 'back to work!', 2.5); });
  brain.on('trouble', e => log('could not check on the agent, trying again in 10 minutes:', e.message));

  const prefs = path.join(app.getPath('userData'), 'prefs.json');
  try { const s = JSON.parse(fs.readFileSync(prefs, 'utf8')).size; if (Object.values(SIZES).includes(s)) size = s; } catch {}
  function resize(s) { size = s; try { fs.writeFileSync(prefs, JSON.stringify({ size })); } catch (e) { log('could not save the size:', e.message); } place(); }

  const strip = () => {                                        // bottom right corner of the main screen
    const a = screen.getPrimaryDisplay().workArea, w = Math.min(Math.round(WIDE * size), a.width), h = Math.min(Math.round(TALL * size), a.height);
    return { x: a.x + a.width - w, y: a.y + a.height - h, width: w, height: h };
  };
  const local = p => ({ x: (p.x - area.x) / size, y: (p.y - area.y) / size });
  function moved() { if (win.isDestroyed()) return; const a = strip(); if (['x', 'y', 'width', 'height'].some(k => a[k] !== area[k])) place(); }
  function place() { area = strip(); win.setBounds(area); const working = sim?.working; sim = new Sim({ width: area.width, height: area.height, size }); sim.working = !!working; held = false; }

  function tick() {
    if (win.isDestroyed()) return clearInterval(timer);         // quitting: the window goes before the timer does
    const now = performance.now(), dt = (now - last) / 1000; last = now;
    const p = local(screen.getCursorScreenPoint());
    const over = sim.hit(p), want = held || !!over;
    if (want !== clickable) { clickable = want; win.setIgnoreMouseEvents(!want); }
    if (sim.quiet && !want && ++skip % 4) { last -= dt * 1000; return; }   // napping: 15 fps is plenty
    sim.step(dt, p);
    for (const e of sim.drain()) if (!e.play) {
      const shot = e.type === 'shot', told = brain.tug(shot); log(shot ? 'bang!' : 'tug!', told ? 'telling your agent at its next step' : '(no agent is working right now)');
    }
    win.webContents.send('frame', { ...sim.view(), over, size });
  }

  function run(o) {
    if (o.cmd === 'quit') return app.quit();
    if (!sim || win.isDestroyed()) return;                      // still starting, or already quitting
    if (o.cmd === 'squirrel') sim.release(o.label, true);
    else if (o.cmd === 'fetch') sim.fetch();
    else if (o.cmd === 'accident') sim.accident(o.label || undefined);
    else { win.showInactive(); sim.say('dog', 'already here!', 2.5); }
  }

  const node = process.env.SIDESQUIRREL_NODE;                  // set by bin/sidesquirrel.js; the hooks need it
  function toggleConnect(agent) {
    try {
      if (connected(agent)) { disconnect(agent); sim.say('dog', 'ok, not watching', 3); }
      else { connect(agent, node); sim.say('dog', agent === 'codex' ? 'now type /hooks in Codex and trust me' : 'watching Claude Code!', agent === 'codex' ? 12 : 3); }
    }
    catch (e) { dialog.showErrorBox('sidesquirrel', e.message); }
    menu();
  }

  function menu() {
    const m = Menu.buildFromTemplate([
      ...Object.keys(AGENTS).filter(a => found().includes(a) || connected(a)).flatMap(a => [
        { label: `Connect to ${AGENTS[a].name}`, type: 'checkbox', checked: connected(a), enabled: !!node, click: () => toggleConnect(a) },
        ...(connected(a) && !brain.heard.has(a) ? [{ label: a === 'codex' ? '    Nothing heard yet. In Codex, type /hooks and trust me' : '    Nothing heard yet. Start a new session', enabled: false }] : []),
      ]),
      { label: `Watch for squirrels (${brain.checks} checks so far)`, type: 'checkbox', checked: !!brain.judge && brain.watching, enabled: !!brain.judge, click: i => { brain.watching = i.checked; } },
      { type: 'separator' },
      { label: 'Release a pretend squirrel', click: () => run({ cmd: 'squirrel' }) },
      { label: 'Size', submenu: Object.entries(SIZES).map(([label, s]) => ({ label, type: 'radio', checked: s === size, click: () => resize(s) })) },
      { label: 'Hide', type: 'checkbox', checked: !win.isVisible(), click: i => i.checked ? win.hide() : win.showInactive() },
      { label: 'Quit', click: () => app.quit() },
    ]);
    tray.setContextMenu(m); return m;
  }
  function popup() {                                           // same menu, from the dog or the tray icon
    if (!tray || win.isDestroyed()) return;
    // The dog's window never takes focus, and on Windows its menu would then not close when you click elsewhere. The tray's does.
    const m = menu(); if (process.platform === 'win32') tray.popUpContextMenu(m, screen.getCursorScreenPoint()); else m.popup({ window: win });
  }

  app.on('second-instance', (_e, _argv, _cwd, o) => run(o));
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => clearInterval(timer));
  const HINT = 'right-click me to connect me';
  ipcMain.on('press', () => { const what = sim.grab(local(screen.getCursorScreenPoint())); held = !!what; if (what === 'dog' && !connected()) sim.say('dog', HINT, 4); });
  ipcMain.on('menu', popup);
  ipcMain.on('release', () => { held = false; sim.drop(); });

  app.whenReady().then(async () => {
    if (process.platform === 'darwin') app.dock.hide();
    area = strip();
    win = new BrowserWindow({
      ...area, transparent: true, frame: false, hasShadow: false, resizable: false, movable: false, focusable: false,
      skipTaskbar: true, show: false, fullscreenable: false,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
    });
    win.setAlwaysOnTop(true, 'floating'); win.setIgnoreMouseEvents(true);
    await win.loadFile(path.join(__dirname, 'overlay.html'));
    place(); win.showInactive(); win.setBounds(area);
    for (const e of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(e, moved);
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png'))); tray.setToolTip('sidesquirrel'); menu();
    tray.on('mouse-enter', menu);
    if (process.platform === 'win32') tray.on('click', popup);
    last = performance.now(); timer = setInterval(tick, 16); setInterval(() => brain.sweep(), 5000).unref();
    try { await serve(brain, require('./pipe.js')()); } catch (e) { log('cannot listen for your agents:', e.message); }
    if (!connected()) sim.say('dog', HINT, 12);
    log(connected() ? `watching ${Object.keys(AGENTS).filter(connected).map(a => AGENTS[a].name).join(' and ')}.` : 'running, but not connected to Claude Code or Codex yet. Run: sidesquirrel connect');
    if (opts.judge && !brain.judge) log('could not find the `claude` or `codex` command, so no squirrels. Tugging still works.');
  });
}
