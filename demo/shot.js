// electron demo/shot.js <page.html> <out.png> <w> <h> : renders a page off-screen, no window shown.
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
const [page, out] = process.argv.slice(2);
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  w.webContents.on('console-message', e => console.log('page:', e.message));
  await w.loadFile(path.resolve(page));
  const url = await w.webContents.executeJavaScript('document.querySelector("canvas").toDataURL("image/png")');
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64')); app.exit(0);
});
