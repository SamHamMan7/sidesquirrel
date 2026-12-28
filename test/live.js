// electron test/live.js <out-prefix> : the real app and window, but invisible, with a pretend cursor and click.
const { app, screen } = require('electron'), path = require('path'), fs = require('fs');
const out = process.argv[2]; process.argv = [...process.argv.slice(0, 2), '--no-judge'];
app.setPath('userData', path.join(app.getPath('appData'), 'sidesquirrel'));
let cur = { x: 400, y: 300 }, moves = 0;
app.whenReady().then(() => { screen.getCursorScreenPoint = () => ({ ...cur }); });
app.on('browser-window-created', (_, w) => {
  w.setOpacity(0); const ignores = [], real = w.setIgnoreMouseEvents.bind(w); w.setIgnoreMouseEvents = v => { ignores.push(v); real(true); };
  w.webContents.on('console-message', e => { if (['error', 'warning'].includes(e.level)) console.log('page', e.level, e.message); });
  let view; const send = w.webContents.send.bind(w.webContents); w.webContents.send = (c, v) => { if (c === 'frame') view = v; send(c, v); };
  const snap = async n => fs.writeFileSync(`${out}-${n}.png`, (await w.webContents.capturePage()).toPNG());
  const wait = ms => new Promise(r => setTimeout(r, ms));
  w.once('show', async () => {
    const a = w.getBounds(); await wait(300); const k = view.size, ring = { x: Math.round(view.ring.x * k), y: Math.round(view.ring.y * k) };
    await wait(4000); await snap('1-working');
    cur = { x: a.x + ring.x, y: a.y + ring.y }; await wait(120);
    w.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...ring }); await wait(120);
    for (let i = 0; i < 14; i++) { cur.y -= 26; cur.x += 2; await wait(16); }
    await snap('2-yank');
    w.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: ring.x, y: 50 }); cur = { x: 400, y: 300 };
    await wait(4500); 
    app.emit('second-instance', {}, [], '', { cmd: 'squirrel', label: 'rewriting it in Rust' }); await wait(3000);
    const s = { x: Math.round(view.squirrel.x * k), y: Math.round((view.squirrel.y - 35) * k) }; cur = { x: a.x + s.x, y: a.y + s.y }; await wait(40);
    w.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...s }); w.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...s });
    await wait(1000); console.log('squirrel is now', view.squirrel?.state, '| dog:', view.mode); await snap('3-shot'); console.log('window', JSON.stringify(a), 'click-through changes:', ignores.join()); app.quit();
  });
});
require('../src/main.js');
