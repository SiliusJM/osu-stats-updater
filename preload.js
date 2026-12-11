'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadConfig:      ()     => ipcRenderer.invoke('load-config'),
  saveConfig:      (data) => ipcRenderer.invoke('save-config', data),
  startBot:        ()     => ipcRenderer.invoke('start-bot'),
  stopBot:         ()     => ipcRenderer.invoke('stop-bot'),
  testConnection:  ()     => ipcRenderer.invoke('test-connection'),
  topCached:       (limit) => ipcRenderer.invoke('top-cached', limit),
  topStart:        (limit) => ipcRenderer.invoke('top-start', limit),
  topCancel:       ()      => ipcRenderer.invoke('top-cancel'),
  topExport:       (limit) => ipcRenderer.invoke('top-export', limit),
  topOpenExcel:    (file)  => ipcRenderer.invoke('top-open-excel', file),
  topOpenMap:      (id)    => ipcRenderer.invoke('top-open-map', id),
  onTopProgress:   (cb)    => ipcRenderer.on('top-progress', (_, progress) => cb(progress)),
  onLog:           (cb)   => ipcRenderer.on('bot-log',        (_, msg)  => cb(msg)),
  onStopped:       (cb)   => ipcRenderer.on('bot-stopped',    (_, code) => cb(code)),
  onBotRestarted:  (cb)   => ipcRenderer.on('bot-restarted',  ()        => cb()),
});
