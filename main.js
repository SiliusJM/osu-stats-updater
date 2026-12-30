'use strict';

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const axios = require('axios');
const { spawn } = require('child_process');
const { createBotProcessManager, saveConfigAndRestart } = require('./bot-process-manager');
const { normalizeConfig } = require('./index');
const { createTopSearch } = require('./top-search');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const APP_ICON_PATH = path.join(__dirname, 'assets', 'icons', 'app-logo.ico');
const APP_USER_MODEL_ID = 'com.siliusjm.osustatsupdater';
const TOP_COOLDOWN_MS = 5000;
if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

let win = null;
let allowQuit = false;
let quitInProgress = false;
let topSearch = null;
let topUpdating = false;
let topAvailableAt = 0;

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

const botManager = createBotProcessManager({
  spawnProcess: () => spawn('node', [path.join(__dirname, 'index.js')], {
    cwd: __dirname, env: process.env, shell: false,
  }),
  onLog: chunk => send('bot-log', chunk),
  onStopped: code => send('bot-stopped', code),
});

function readConfig() {
  try { return normalizeConfig(JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'))); }
  catch { return normalizeConfig({}); }
}

function writeConfig(data) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(normalizeConfig(data), null, 2), 'utf8');
}

function createWindow() {
  topSearch = createTopSearch({
    cacheDir: path.join(app.getPath('userData'), 'top-search'),
    onProgress: progress => send('top-progress', progress),
  });
  win = new BrowserWindow({
    width: 1020, height: 760, minWidth: 640, minHeight: 500,
    backgroundColor: '#101722', title: 'osu! Stats Updater',
    icon: APP_ICON_PATH,
    webPreferences: { nodeIntegration: false, contextIsolation: true, preload: path.join(__dirname, 'preload.js') },
  });
  if (process.platform === 'win32') {
    win.setAppDetails({ appId: APP_USER_MODEL_ID, appIconPath: APP_ICON_PATH, appIconIndex: 0 });
  }
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.setMenuBarVisibility(false);
  win.loadFile('gui.html');
  win.on('closed', () => {
    win = null;
    topSearch.cancel();
    void botManager.shutdown();
  });
}

app.whenReady().then(createWindow);
app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  topSearch?.cancel();
  if (allowQuit) return;
  event.preventDefault();
  if (quitInProgress) return;
  quitInProgress = true;
  void botManager.shutdown().finally(() => {
    allowQuit = true;
    app.quit();
  });
});

ipcMain.handle('load-config', () => readConfig());
ipcMain.handle('app-version', () => app.getVersion());
ipcMain.handle('save-config', (_, data) => saveConfigAndRestart({
  manager: botManager,
  writeConfig: () => writeConfig(data),
  onRestarting: () => send('bot-log', '↻ Configuración guardada — reiniciando bot...\n'),
  onRestarted: () => send('bot-restarted'),
}));

ipcMain.handle('start-bot', async () => {
  if (botManager.isRunning) return { ok: false, error: 'El bot ya está corriendo' };
  const started = await botManager.start();
  return started ? { ok: true } : { ok: false, error: 'No se pudo iniciar el bot' };
});

ipcMain.handle('stop-bot', async () => {
  if (!botManager.isRunning) return { ok: false, error: 'El bot no está corriendo' };
  await botManager.stop();
  return { ok: true };
});

ipcMain.handle('test-connection', async () => {
  const cfg = readConfig();
  const results = { osu: null, se: null };
  try {
    const { data } = await axios.get('https://osu.ppy.sh/api/get_user', {
      params: { k: cfg.osuApiKey, u: cfg.username, m: { osu: 0, taiko: 1, fruits: 2, mania: 3 }[cfg.mode] }, timeout: 10000, maxRedirects: 0,
    });
    if (Array.isArray(data) && data.length > 0) results.osu = { ok: true, msg: `Usuario encontrado: ${data[0].username}` };
    else results.osu = { ok: false, msg: `Usuario "${cfg.username}" no encontrado` };
  } catch (error) {
    results.osu = { ok: false, msg: error.response ? `HTTP ${error.response.status}` : error.message };
  }
  try {
    const { data } = await axios.get(`https://api.streamelements.com/kappa/v2/bot/commands/${cfg.channelId}`, {
      headers: { Authorization: `Bearer ${cfg.streamElementsToken}`, Accept: 'application/json' }, timeout: 10000, maxRedirects: 0,
    });
    const count = Array.isArray(data) ? data.length : (data.docs?.length ?? 0);
    results.se = { ok: true, msg: `Conectado — ${count} comandos encontrados` };
  } catch (error) {
    results.se = { ok: false, msg: error.response ? `HTTP ${error.response.status}` : error.message };
  }
  return results;
});

ipcMain.handle('top-cached', (_, limit, mode, ranking) => topSearch.cached(readConfig().username, limit, mode, ranking));
ipcMain.handle('top-start', async (_, limit, mode, ranking) => {
  if (topUpdating) return { ok: false, error: 'Ya hay una búsqueda en curso' };
  if (Date.now() < topAvailableAt) {
    return { ok: false, error: 'Espera a que termine la pausa para actualizar.', availableAt: topAvailableAt };
  }
  topUpdating = true;
  const { username, osuClientId, osuClientSecret } = readConfig();
  let response;
  try {
    const result = await topSearch.run({ username, clientId: osuClientId, clientSecret: osuClientSecret, limit, mode, ranking });
    response = { ok: true, ...result };
    if (result.rows.length) {
      try { response.excelPath = await topSearch.exportExcel(username, limit, mode, ranking); }
      catch { response.excelError = 'No se pudo guardar el Excel. Si está abierto, ciérralo e intenta Guardar Excel.'; }
    }
  } catch (error) {
    response = { ok: false, error: error.message };
    try { response.cached = topSearch.cached(username, limit, mode, ranking); } catch { /* Invalid selection. */ }
  } finally {
    topAvailableAt = Math.max(Date.now() + TOP_COOLDOWN_MS, topSearch.retryAt);
    topUpdating = false;
  }
  return { ...response, availableAt: topAvailableAt };
});
ipcMain.handle('top-cancel', () => { topSearch.cancel(); return { ok: true }; });
ipcMain.handle('top-export', async (_, limit, mode, ranking) => {
  try {
    return { ok: true, path: await topSearch.exportExcel(readConfig().username, limit, mode, ranking) };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('top-open-folder', async () => {
  const dir = path.join(app.getPath('userData'), 'top-search');
  if (!fs.existsSync(dir)) return { ok: false, error: 'Todavía no hay archivos de búsqueda' };
  const error = await shell.openPath(dir);
  return error ? { ok: false, error } : { ok: true };
});
ipcMain.handle('top-open-excel', async (_, file) => {
  const dir = path.join(app.getPath('userData'), 'top-search');
  if (typeof file !== 'string' || path.dirname(file) !== dir || path.extname(file) !== '.xlsx') {
    return { ok: false, error: 'Ruta de Excel no válida' };
  }
  const error = await shell.openPath(file);
  return error ? { ok: false, error } : { ok: true };
});
ipcMain.handle('top-open-map', async (_, beatmapId) => {
  if (!Number.isSafeInteger(beatmapId) || beatmapId <= 0) return { ok: false, error: 'Mapa no válido' };
  await shell.openExternal(`https://osu.ppy.sh/beatmaps/${beatmapId}`);
  return { ok: true };
});
