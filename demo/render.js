// npm run clip [-- contact.png] : renders demo/sidesquirrel.gif without opening a window. Optionally saves a contact sheet.
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
const sheet = process.argv[2];
app.disableHardwareAcceleration();
app.setPath('userData', path.join(app.getPath('temp'), 'sidesquirrel-render-' + process.pid));
app.whenReady().then(async () => {
  // Encoding happens inside the page, so raw frames never cross processes.
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true, nodeIntegration: true, contextIsolation: false } });
  w.webContents.on('console-message', e => { if (e.level === 'error') console.log('page:', e.message); });
  const page = path.join(__dirname, 'clip.html');
  const run = s => w.webContents.executeJavaScript(s);
  // Pass 1: one palette from frames across the whole clip. Pass 2: encode, storing only pixels that changed.
  await w.loadFile(page);
  const palette = await run(`(() => {
    const { quantize } = require('gifenc'), picks = []; let n = 0;
    while (nextFrame()) if (n++ % 40 === 20) { const d = ctx.getImageData(0,0,canvas.width,canvas.height).data; for (let i = 0; i < d.length; i += 12) picks.push(d[i], d[i+1], d[i+2], 255); }
    return quantize(new Uint8ClampedArray(picks), 255);
  })()`);
  await w.loadFile(page);
  const r = await run(`(async () => {
    const { GIFEncoder, applyPalette } = require('gifenc'), fs = require('fs');
    const pal = ${JSON.stringify(palette)}, W = canvas.width, H = canvas.height, clear = pal.length; pal.push([0,0,0]);
    const real = pal.slice(0, clear), gif = GIFEncoder(), modes = []; let prev = null, n = 0, info;
    const c = document.createElement('canvas'); c.width = 4 * 480; c.height = 6 * 270; const cx = c.getContext('2d');
    while (info = nextFrame()) {
      const idx = applyPalette(ctx.getImageData(0,0,W,H).data, real), out = idx.slice();
      if (prev) for (let i = 0; i < out.length; i++) if (idx[i] === prev[i]) out[i] = clear;
      gif.writeFrame(out, W, H, { palette: n ? undefined : pal, delay: Math.round(1000 / FPS), transparent: !!prev, transparentIndex: clear, dispose: 1 });
      prev = idx;
      if (modes.at(-1)?.mode !== info.mode) modes.push(info);
      const k = Math.floor(n / (FPS * SECS) * 24); if (k !== window.lastK) { window.lastK = k; cx.drawImage(canvas, k % 4 * 480, Math.floor(k / 4) * 270, 480, 270); }
      n++;
    }
    gif.finish(); fs.writeFileSync(${JSON.stringify(path.join(__dirname, 'sidesquirrel.gif'))}, gif.bytes());
    ${sheet ? `fs.writeFileSync(${JSON.stringify(path.resolve(sheet))}, Buffer.from(c.toDataURL('image/png').split(',')[1], 'base64'));` : ''}
    return { n, mb: (gif.bytes().length / 1e6).toFixed(1), modes: modes.map(m => m.t.toFixed(1) + 's ' + m.mode + '@' + m.x + ',' + m.y).join(' | ') };
  })()`);
  console.log(r.n, 'frames', r.mb + 'MB', r.modes); app.exit(0);
}).catch(e => { console.error(e.message); app.exit(1); });
