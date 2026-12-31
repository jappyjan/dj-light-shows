import { contextBridge, ipcRenderer, webUtils } from 'electron';

const names = ['start', 'recent', 'create', 'open', 'openProject', 'openRecent', 'close', 'discard', 'reload', 'leave', 'keep', 'save', 'saveAs', 'export', 'backups', 'restore', 'reveal', 'songs', 'song', 'pickSongs', 'addFiles', 'attach', 'readSong', 'openShow', 'original', 'preview', 'known', 'marked', 'devices', 'device', 'wholeDevice', 'keepDevice', 'dropDevice', 'live', 'networkSettings'];
const events = ['menu', 'library', 'live', 'dmx'];
contextBridge.exposeInMainWorld('bridge', {
  ...Object.fromEntries(names.map((n) => [n, (...args) => ipcRenderer.invoke(n, ...args)])),
  /** Calls `go` whenever something happens. Gives back a function that stops it. */
  on: (what, go) => { if (!events.includes(what)) return () => {}; const f = (_, value) => go(value); ipcRenderer.on(what, f); return () => ipcRenderer.off(what, f); },
  /** Where a file that was dropped on the window is. */
  pathOf: (file) => webUtils.getPathForFile(file),
});
