import { contextBridge, ipcRenderer } from 'electron';

const names = ['recent', 'create', 'open', 'openRecent', 'save', 'search', 'addSong', 'attachSong', 'readSong', 'openShow', 'original', 'export', 'reveal'];
contextBridge.exposeInMainWorld('api', Object.fromEntries(names.map((n) => [n, async (...args) => {
  const { ok, value, message } = await ipcRenderer.invoke(n, ...args);
  if (!ok) throw new Error(message);
  return value;
}])));
