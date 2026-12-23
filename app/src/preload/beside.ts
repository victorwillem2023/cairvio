import { contextBridge, ipcRenderer } from 'electron';

/** All an app that is open in Cairvio can do there: hand over something its own menu was told. It lands in the message box, and only the person sends it. */
contextBridge.exposeInMainWorld('cairvioBeside', { tell: (said: unknown) => { ipcRenderer.send('beside-tell', said); } });
