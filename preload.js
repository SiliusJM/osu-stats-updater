'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  appVersion:      ()     => ipcRenderer.invoke('app-version'),
  loadConfig:      ()     => ipcRenderer.invoke('load-config'),
  saveConfig:      (data) => ipcRenderer.invoke('save-config', data),
  startBot:        ()     => ipcRenderer.invoke('start-bot'),
  stopBot:         ()     => ipcRenderer.invoke('stop-bot'),
  testConnection:  ()     => ipcRenderer.invoke('test-connection'),
  topCached:       (limit, mode, ranking) => ipcRenderer.invoke('top-cached', limit, mode, ranking),
  topStart:        (limit, mode, ranking) => ipcRenderer.invoke('top-start', limit, mode, ranking),
  topCancel:       ()      => ipcRenderer.invoke('top-cancel'),
  topExport:       (limit, mode, ranking) => ipcRenderer.invoke('top-export', limit, mode, ranking),
  topOpenFolder:   ()      => ipcRenderer.invoke('top-open-folder'),
  topOpenExcel:    (file)  => ipcRenderer.invoke('top-open-excel', file),
  topOpenMap:      (id)    => ipcRenderer.invoke('top-open-map', id),
  onTopProgress:   (cb)    => ipcRenderer.on('top-progress', (_, progress) => cb(progress)),
  onLog:           (cb)   => ipcRenderer.on('bot-log',        (_, msg)  => cb(msg)),
  onStopped:       (cb)   => ipcRenderer.on('bot-stopped',    (_, code) => cb(code)),
  onBotRestarted:  (cb)   => ipcRenderer.on('bot-restarted',  ()        => cb()),
});
