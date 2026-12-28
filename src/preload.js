const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('dog', {
  onFrame: fn => ipcRenderer.on('frame', (_, v) => fn(v)),
  press: () => ipcRenderer.send('press'), release: () => ipcRenderer.send('release'), menu: () => ipcRenderer.send('menu'),
});
