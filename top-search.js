'use strict';

const axios = require('axios');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const API = 'https://osu.ppy.sh/api/v2';
const TOKEN_URL = 'https://osu.ppy.sh/oauth/token';
const REQUEST_GAP_MS = 2500; // 24 requests/minute from this feature, below osu!'s 60/minute guidance.
const DISCOVERY_TTL_MS = 24 * 60 * 60 * 1000;
const VISIBLE_TTL_MS = 24 * 60 * 60 * 1000;
const OTHER_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PAGE_SIZE = 50;
const VALID_LIMITS = new Set([50, 100, 200, 250, 500]);
const VALID_MODES = new Set(['osu', 'taiko', 'fruits', 'mania']);
const VALID_RANKINGS = new Set(['classic', 'combined']);
const DEFAULT_RANKING = 'classic';

function validateSelection(limit, mode, ranking) {
  if (!VALID_LIMITS.has(limit)) throw new RangeError('Filtro de puesto no válido');
  if (!VALID_MODES.has(mode)) throw new RangeError('Modo de juego no válido');
  if (!VALID_RANKINGS.has(ranking)) throw new RangeError('Tipo de clasificación no válido');
}

function isEligible(map, mode) {
  return (map.status === 'ranked' || map.status === 'loved') &&
    (map.mode === mode || (mode !== 'osu' && map.mode === 'osu'));
}

function mapTitle(beatmap, set = beatmap?.beatmapset) {
  return `${set?.artist || 'Artista desconocido'} - ${set?.title || 'Mapa desconocido'} [${beatmap?.version || 'Dificultad'}]`;
}

function getCheck(map, mode, ranking) {
  const check = map.checks?.[`${mode}:${ranking}`];
  if (check) return check;
  // The original cache contains osu!standard combined rankings in flat fields.
  if (mode === 'osu' && ranking === 'combined' && map.checkedAt) {
    return { position: map.position, score: map.score, checkedAt: map.checkedAt, playVersion: 0 };
  }
  return null;
}

function fileNamePart(value) {
  return value.trim().replace(/[\s<>:"/\\|?*\x00-\x1f]+/g, '-').replace(/[. ]+$/g, '').slice(0, 60) || 'usuario';
}

function cachePath(cacheDir, username, legacy = false) {
  const key = crypto.createHash('sha256').update(username.trim().toLowerCase()).digest('hex').slice(0, 24);
  const name = fileNamePart(username.toLowerCase());
  const filename = legacy ? `top-search-${key}.json` : `Top-Share-Progreso-${name}-${key.slice(0, 8)}.json`;
  return path.join(cacheDir, filename);
}

function loadCache(cacheDir, username) {
  for (const file of [cachePath(cacheDir, username), cachePath(cacheDir, username, true)]) {
    try {
      const value = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (value.version === 1 && value.username.toLowerCase() === username.trim().toLowerCase() &&
          value.maps && typeof value.maps === 'object') return value;
    } catch { /* Try the previous filename if the current copy is missing or unreadable. */ }
  }
  return { version: 1, username: username.trim(), userId: null, maps: {}, discoveryOffset: 0,
    discoveryComplete: false, discoveryAt: null, updatedAt: null };
}

function saveCache(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value), 'utf8');
  fs.renameSync(temporary, file);
}

function numberOrNull(value) {
  const number = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(number) ? null : number;
}

function classicOsuGrade(score) {
  if (score.passed === false || score.rank === 'F') return 'F';
  const stats = score.statistics || {};
  const great = stats.great ?? stats.count_300;
  const ok = stats.ok ?? stats.count_100 ?? 0;
  const meh = stats.meh ?? stats.count_50 ?? 0;
  const miss = stats.miss ?? stats.count_miss ?? 0;
  const total = (great ?? 0) + ok + meh + miss;
  if (![great ?? 0, ok, meh, miss].every(count => Number.isSafeInteger(count) && count >= 0) || !total) {
    return score.rank;
  }
  // Stable grades depend on judgement ratios, while lazer uses overall accuracy.
  const ratio = (great ?? 0) / total;
  const silver = ['XH', 'SH'].includes(score.rank) ||
    (Array.isArray(score.mods) && score.mods.some(mod => ['HD', 'FL', 'FI'].includes(mod?.acronym ?? mod)));
  if (ratio === 1) return silver ? 'XH' : 'X';
  if (ratio > 0.9 && meh / total <= 0.01 && !miss) return silver ? 'SH' : 'S';
  if ((ratio > 0.8 && !miss) || ratio > 0.9) return 'A';
  if ((ratio > 0.7 && !miss) || ratio > 0.8) return 'B';
  return ratio > 0.6 ? 'C' : 'D';
}

function scoreDetails(score, mode, ranking) {
  if (!score || typeof score !== 'object') return null;
  const stats = score.statistics || {};
  return {
    scoreId: score.id ?? null,
    grade: (mode === 'osu' && ranking === 'classic' ? classicOsuGrade(score) : score.rank) ?? '—',
    accuracy: numberOrNull(score.accuracy),
    count100: numberOrNull(stats.ok ?? stats.count_100),
    count50: numberOrNull(stats.meh ?? stats.count_50),
    misses: numberOrNull(stats.miss ?? stats.count_miss),
    pp: numberOrNull(score.pp),
  };
}

function isInTop(check, limit) {
  return check?.score && Number.isInteger(check.position) && check.position >= 1 && check.position <= limit;
}

function rowsFromCache(cache, limit = 50, mode = 'osu', ranking = DEFAULT_RANKING) {
  validateSelection(limit, mode, ranking);
  return Object.values(cache.maps)
    .filter(map => isEligible(map, mode))
    .map(map => ({ map, check: getCheck(map, mode, ranking) }))
    .filter(({ check }) => isInTop(check, limit))
    .sort((a, b) => a.check.position - b.check.position || a.map.title.localeCompare(b.map.title, 'es'))
    .map(({ map, check }) => ({ beatmapId: map.beatmapId, title: map.title, status: map.status,
      plays: map.plays, position: check.position, checkedAt: check.checkedAt,
      url: `https://osu.ppy.sh/beatmaps/${map.beatmapId}`, ...check.score }));
}

function summary(cache, mode, ranking, limit) {
  const maps = Object.values(cache.maps);
  const eligible = maps.filter(map => isEligible(map, mode));
  let checked = 0;
  let top50 = 0;
  let topCount = 0;
  for (const map of eligible) {
    const check = getCheck(map, mode, ranking);
    if (check?.checkedAt) checked++;
    if (isInTop(check, 50)) top50++;
    if (isInTop(check, limit)) topCount++;
  }
  return { username: cache.username, userId: cache.userId, mode, ranking, discovered: maps.length,
    eligible: eligible.length, checked, top50, topCount, discoveryComplete: cache.discoveryComplete,
    updatedAt: cache.updatedAt };
}

function createTopSearch({ cacheDir, http = axios, onProgress = () => {}, clock = () => Date.now(),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), gapMs = REQUEST_GAP_MS } = {}) {
  if (!cacheDir) throw new Error('Falta la carpeta de caché');
  let active = null;
  let cancelled = false;
  let lastRequestAt = 0;
  let retryAt = 0;
  let token = null;
  let tokenExpiresAt = 0;
  let credentials = null;

  async function request(method, url, options = {}) {
    if (cancelled) throw new Error('Búsqueda cancelada');
    const waitMs = Math.max(0, lastRequestAt + gapMs - clock());
    if (waitMs) await sleep(waitMs);
    if (cancelled) throw new Error('Búsqueda cancelada');
    lastRequestAt = clock();
    try {
      return await http({ method, url, timeout: 20000, maxRedirects: 0, ...options });
    } catch (error) {
      const status = error.response?.status;
      if (status === 429) {
        const header = error.response.headers?.['retry-after'];
        const time = typeof header === 'string' && /^\d+$/.test(header)
          ? clock() + Number(header) * 1000 : Date.parse(header);
        retryAt = Math.max(clock() + 60000, Number.isFinite(time) ? time : 0);
        throw new Error('osu! limitó las solicitudes (HTTP 429). Se guardó el avance.');
      }
      if (status === 403) throw new Error('osu! rechazó el acceso (HTTP 403). Se detuvo la búsqueda.');
      throw error;
    }
  }

  async function bearer() {
    if (token && clock() < tokenExpiresAt) return token;
    const { data } = await request('post', TOKEN_URL, {
      data: new URLSearchParams({ client_id: String(credentials.clientId),
        client_secret: credentials.clientSecret, grant_type: 'client_credentials', scope: 'public' }),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    });
    if (!data?.access_token) throw new Error('osu! no devolvió un token OAuth');
    token = data.access_token;
    tokenExpiresAt = clock() + Math.max(0, Number(data.expires_in || 0) - 60) * 1000;
    return token;
  }

  async function get(route, params) {
    const accessToken = await bearer();
    return request('get', `${API}${route}`, { params,
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json',
        'x-api-version': '20220705' } });
  }

  async function run({ username, clientId, clientSecret, limit = 50, mode = 'osu', ranking = DEFAULT_RANKING } = {}) {
    validateSelection(limit, mode, ranking);
    if (active) throw new Error('Ya hay una búsqueda en curso');
    if (clock() < retryAt) throw new Error('osu! limitó las solicitudes. Espera a que termine la pausa.');
    if (!username?.trim() || !clientId || !clientSecret) {
      throw new Error('Configura el usuario, OAuth Client ID y Client Secret en Configuración');
    }
    cancelled = false;
    credentials = { clientId, clientSecret };
    const file = cachePath(cacheDir, username);
    const cache = loadCache(cacheDir, username);
    let pendingScoreWrites = 0;
    function report(stage, detail = '', includeRows = false) {
      const progress = { ...summary(cache, mode, ranking, limit), stage, detail };
      if (includeRows) progress.rows = rowsFromCache(cache, limit, mode, ranking);
      onProgress(progress);
    }

    const task = (async () => {
        if (!cache.userId) {
          report('usuario');
          const { data } = await get(`/users/@${encodeURIComponent(username.trim())}/osu`);
          if (!Number.isInteger(data?.id)) throw new Error('Usuario de osu! no encontrado');
          cache.userId = data.id;
          cache.username = data.username || username.trim();
          saveCache(file, cache);
        }

        report('recientes');
        const { data: recent } = await get(`/users/${cache.userId}/scores/recent`,
          { mode, include_fails: 0, limit: PAGE_SIZE });
        if (!Array.isArray(recent)) throw new Error('Respuesta de partidas recientes no válida');
        let recentChanged = false;
        for (const score of recent) {
          const beatmap = score?.beatmap;
          const beatmapId = Number(beatmap?.id ?? score?.beatmap_id);
          const playedAt = Date.parse(score?.ended_at ?? score?.created_at);
          if (!Number.isSafeInteger(beatmapId) || beatmapId <= 0 || !Number.isFinite(playedAt)) continue;
          const old = cache.maps[beatmapId];
          if (!beatmap && !old) continue;
          if (playedAt <= (old?.recentByMode?.[mode] ?? 0)) continue;
          cache.maps[beatmapId] = {
            ...old,
            beatmapId,
            title: score.beatmapset || beatmap?.beatmapset || !old ? mapTitle(beatmap, score.beatmapset) : old.title,
            mode: beatmap?.mode || old?.mode || mode,
            status: beatmap?.status || old?.status || 'unknown',
            recentByMode: { ...old?.recentByMode, [mode]: playedAt },
          };
          recentChanged = true;
        }
        if (recentChanged) saveCache(file, cache);

        if (!cache.discoveryComplete || !cache.discoveryAt ||
            clock() - Date.parse(cache.discoveryAt) >= DISCOVERY_TTL_MS) {
          if (cache.discoveryComplete) {
            cache.discoveryOffset = 0;
            cache.discoveryComplete = false;
          }
          const seenThisPass = new Set();
          while (!cache.discoveryComplete) {
            report('mapas', `Página ${Math.floor(cache.discoveryOffset / PAGE_SIZE) + 1}`);
            const { data } = await get(`/users/${cache.userId}/beatmapsets/most_played`,
              { limit: PAGE_SIZE, offset: cache.discoveryOffset });
            if (!Array.isArray(data)) throw new Error('Respuesta de mapas no válida');
            for (const item of data) {
              const beatmap = item?.beatmap;
              const beatmapId = Number(beatmap?.id ?? item?.beatmap_id);
              if (!Number.isSafeInteger(beatmapId) || beatmapId <= 0) continue;
              if (seenThisPass.has(beatmapId)) throw new Error('La paginación de mapas repitió resultados; se detuvo para evitar un bucle');
              seenThisPass.add(beatmapId);
              const old = cache.maps[beatmapId] || {};
              const plays = Number(item.count) || 0;
              cache.maps[beatmapId] = { ...old, beatmapId,
                title: mapTitle(beatmap, item.beatmapset),
                status: beatmap?.status || old.status || 'unknown',
                mode: beatmap?.mode || old.mode || 'unknown',
                plays, playVersion: (old.playVersion || 0) +
                  (old.plays != null && plays !== old.plays ? 1 : 0) };
            }
            cache.discoveryOffset += data.length;
            cache.discoveryComplete = data.length < PAGE_SIZE;
            if (cache.discoveryComplete) cache.discoveryAt = new Date(clock()).toISOString();
            cache.updatedAt = new Date(clock()).toISOString();
            saveCache(file, cache);
          }
        }

        const candidates = Object.values(cache.maps).filter(map => isEligible(map, mode));
        const recentAt = map => map.recentByMode?.[mode] || 0;
        const due = candidates.filter(map => {
          const check = getCheck(map, mode, ranking);
          return !check?.checkedAt || (check.playVersion || 0) < (map.playVersion || 0) ||
            recentAt(map) > (check.recentAt ?? Date.parse(check.checkedAt)) ||
            (mode === 'osu' && ranking === 'classic' && isInTop(check, 500) && !check.classicGradeChecked) ||
            clock() - Date.parse(check.checkedAt) >=
              (check.position && check.position <= 500 ? VISIBLE_TTL_MS : OTHER_TTL_MS);
        }).sort((a, b) => recentAt(b) - recentAt(a));
        const mapDetail = i => `${i + 1}/${due.length}: ${due[i].title}`;
        if (due.length) report('puestos', mapDetail(0), true);
        for (let i = 0; i < due.length; i++) {
          if (cancelled) throw new Error('Búsqueda cancelada');
          const map = due[i];
          const previous = getCheck(map, mode, ranking);
          const check = { position: null, score: null, checkedAt: null, playVersion: map.playVersion || 0,
            recentAt: recentAt(map) };
          try {
            const { data } = await get(`/beatmaps/${map.beatmapId}/scores/users/${cache.userId}`,
              { mode, legacy_only: ranking === 'classic' ? 1 : 0 });
            check.position = Number.isInteger(data?.position) && data.position >= 1 ? data.position : null;
            check.score = scoreDetails(data?.score, mode, ranking);
            if (mode === 'osu' && ranking === 'classic') check.classicGradeChecked = true;
          } catch (error) {
            if (error.response?.status !== 404) throw error;
          }
          check.checkedAt = new Date(clock()).toISOString();
          map.checks ||= {};
          map.checks[`${mode}:${ranking}`] = check;
          cache.updatedAt = check.checkedAt;
          pendingScoreWrites++;
          if (pendingScoreWrites >= 20) {
            saveCache(file, cache);
            pendingScoreWrites = 0;
          }
          // Publish changes from memory before the next request or batch write.
          const rowsChanged = isInTop(previous, limit) || isInTop(check, limit);
          report('puestos', mapDetail(Math.min(i + 1, due.length - 1)), rowsChanged);
        }
        if (pendingScoreWrites) { saveCache(file, cache); pendingScoreWrites = 0; }
        report('completo');
        return { ...summary(cache, mode, ranking, limit), rows: rowsFromCache(cache, limit, mode, ranking) };
    })();
    active = task;
    try { return await task; }
    finally {
      try {
        if (pendingScoreWrites) saveCache(file, cache);
      } finally {
        credentials = null;
        token = null;
        active = null;
      }
    }
  }

  function cached(username, limit = 50, mode = 'osu', ranking = DEFAULT_RANKING) {
    validateSelection(limit, mode, ranking);
    if (!username?.trim()) return null;
    const cache = loadCache(cacheDir, username);
    return { ...summary(cache, mode, ranking, limit), rows: rowsFromCache(cache, limit, mode, ranking) };
  }

  async function exportExcel(username, limit = 50, mode = 'osu', ranking = DEFAULT_RANKING) {
    const snapshot = cached(username, limit, mode, ranking);
    if (!snapshot || !snapshot.rows.length) throw new Error('No hay resultados para exportar');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'osu! Stats Updater';
    const sheet = workbook.addWorksheet(`Top ${limit}`);
    sheet.columns = [
      { header: 'Puesto mundial', key: 'position', width: 17 },
      { header: 'Mapa', key: 'title', width: 62 },
      { header: 'Estado', key: 'status', width: 12 },
      { header: 'Rango', key: 'grade', width: 10 },
      { header: 'Accuracy %', key: 'accuracy', width: 15 },
      { header: '100', key: 'count100', width: 10 },
      { header: '50', key: 'count50', width: 10 },
      { header: 'Misses', key: 'misses', width: 10 },
      { header: 'PP', key: 'pp', width: 12 },
      { header: 'Jugadas', key: 'plays', width: 12 },
      { header: 'Comprobado', key: 'checkedAt', width: 25 },
      { header: 'Enlace del mapa', key: 'url', width: 48 },
    ];
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = `A1:L${snapshot.rows.length + 1}`;
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF533477' } };
    for (const row of snapshot.rows) {
      const excelRow = sheet.addRow({ ...row, status: row.status[0].toUpperCase() + row.status.slice(1),
        accuracy: row.accuracy == null ? null : row.accuracy * 100 });
      excelRow.getCell(12).value = { text: row.url, hyperlink: row.url };
    }
    sheet.getColumn(5).numFmt = '0.00';
    sheet.getColumn(9).numFmt = '0.00';
    const modes = { osu: 'Standard', taiko: 'Taiko', fruits: 'Catch', mania: 'Mania' };
    const table = ranking === 'classic' ? 'Clasica' : 'Clasica-y-Lazer';
    const target = path.join(cacheDir, `Top-Share-${fileNamePart(username)}-${modes[mode]}-${table}-Top-${limit}.xlsx`);
    await workbook.xlsx.writeFile(target);
    return target;
  }

  return {
    run, cached, exportExcel,
    cancel() { cancelled = true; },
    get retryAt() { return retryAt; },
    get isRunning() { return !!active; },
  };
}

module.exports = { createTopSearch, rowsFromCache, scoreDetails, cachePath, REQUEST_GAP_MS };
