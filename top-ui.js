'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const dateFormat = new Intl.DateTimeFormat('es-EC', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true,
  });
  const gradeLabels = {
    XH: 'SS plateado (Hidden o Flashlight)', SSH: 'SS plateado (Hidden o Flashlight)',
    X: 'SS', SS: 'SS', SH: 'S plateado (Hidden o Flashlight)',
    S: 'S', A: 'A', B: 'B', C: 'C', D: 'D',
  };
  let working = false;
  let stopping = false;
  let refreshVersion = 0;
  let excelPath = null;
  let availableAt = 0;
  let cooldownTimer = null;

  function selection() {
    return { limit: Number(byId('topLimit').value), mode: byId('topMode').value,
      ranking: byId('topRanking').value };
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
  }

  function statusLines(lines) {
    const status = byId('topStatus');
    status.replaceChildren();
    for (const line of lines) {
      const element = document.createElement('div');
      element.className = 'top-status-line';
      element.textContent = line;
      status.appendChild(element);
    }
  }

  function updateAvailability() {
    clearTimeout(cooldownTimer);
    const remainingMs = Math.max(0, availableAt - Date.now());
    const seconds = Math.ceil(remainingMs / 1000);
    byId('topStart').disabled = working || seconds > 0;
    byId('topAvailability').textContent = working ? 'Actualización en curso' :
      seconds > 0 ? `Próxima búsqueda en ${seconds} s` : 'Listo para actualizar';
    if (seconds && !working) {
      cooldownTimer = setTimeout(updateAvailability, remainingMs - (seconds - 1) * 1000);
    }
  }

  function showExcelPath(path) {
    excelPath = path || null;
    byId('topPathRow').hidden = !excelPath;
    byId('topExcelPath').value = excelPath || '';
    byId('topOpen').disabled = working || !excelPath;
  }

  function textCell(row, value, className = '') {
    const cell = document.createElement('td');
    cell.textContent = value == null ? '—' : String(value);
    if (className) cell.className = className;
    row.appendChild(cell);
    return cell;
  }

  function gradeCell(row, grade) {
    const cell = document.createElement('td');
    const key = grade === 'SSH' ? 'XH' : grade === 'SS' ? 'X' : grade;
    if (Object.hasOwn(gradeLabels, grade)) {
      const image = document.createElement('img');
      image.className = 'rank-icon';
      image.src = `assets/icons/ranking-${key}.png`;
      image.alt = gradeLabels[grade];
      image.title = gradeLabels[grade];
      cell.appendChild(image);
    } else cell.textContent = grade || '—';
    row.appendChild(cell);
  }

  function metrics(snapshot, count = null) {
    const { limit, mode, ranking } = selection();
    const modeLabel = { osu: 'osu!standard', taiko: 'osu!taiko', fruits: 'osu!catch', mania: 'osu!mania' }[mode];
    const rankingLabel = ranking === 'classic' ? 'clásica' : 'clásica + lazer';
    return [
      `${snapshot.username} · ${modeLabel} · tabla ${rankingLabel} · Top ${limit}`,
      `${snapshot.discovered} mapas encontrados · ${snapshot.checked}/${snapshot.eligible} comprobados · ` +
        (count == null ? `${snapshot.top50} en Top 50` : `${count} puestos encontrados`),
    ];
  }

  function renderRows(rows) {
    const body = byId('topRows');
    body.replaceChildren();
    for (const item of rows) {
      const tr = document.createElement('tr');
      textCell(tr, `#${item.position}`);
      textCell(tr, item.title, 'map-name').title = item.title;
      textCell(tr, item.status[0].toUpperCase() + item.status.slice(1));
      gradeCell(tr, item.grade);
      textCell(tr, item.accuracy == null ? null : `${(item.accuracy * 100).toFixed(2)}%`);
      textCell(tr, item.count100);
      textCell(tr, item.count50);
      textCell(tr, item.misses);
      const pp = textCell(tr, item.pp == null ? null : Math.trunc(item.pp));
      if (item.pp != null) pp.title = String(item.pp);
      textCell(tr, item.plays);
      const linkCell = document.createElement('td');
      const link = document.createElement('a');
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Abrir mapa ↗';
      link.addEventListener('click', event => {
        event.preventDefault();
        void window.api.topOpenMap(item.beatmapId);
      });
      linkCell.appendChild(link);
      tr.appendChild(linkCell);
      body.appendChild(tr);
    }
    byId('topEmpty').hidden = rows.length > 0;
    byId('topExport').disabled = working || rows.length === 0;
    byId('topOpen').disabled = working || !excelPath;
  }

  function render(snapshot, message) {
    const rows = snapshot?.rows || [];
    renderRows(rows);
    if (snapshot) {
      statusLines([
        ...(message ? [message] : []),
        ...metrics(snapshot, rows.length),
        snapshot.discoveryComplete ? `Última actualización: ${formatDate(snapshot.updatedAt)}` :
          'El listado de mapas sigue incompleto.',
      ]);
    }
  }

  function setWorking(value) {
    if (value) refreshVersion++;
    working = value;
    stopping = false;
    updateAvailability();
    byId('topCancel').disabled = !value;
    byId('topLimit').disabled = value;
    byId('topMode').disabled = value;
    byId('topRanking').disabled = value;
    byId('topExport').disabled = value || byId('topRows').children.length === 0;
    byId('topOpen').disabled = value || !excelPath;
  }

  async function refresh() {
    if (working) return;
    const version = ++refreshVersion;
    const { limit, mode, ranking } = selection();
    const snapshot = await window.api.topCached(limit, mode, ranking);
    if (version === refreshVersion && !working) render(snapshot);
  }

  for (const id of ['topLimit', 'topMode', 'topRanking']) {
    byId(id).addEventListener('change', () => { showExcelPath(null); void refresh(); });
  }
  byId('topStart').addEventListener('click', async () => {
    if (working || Date.now() < availableAt) return;
    const { limit, mode, ranking } = selection();
    setWorking(true);
    statusLines(['Preparando búsqueda...', 'Puedes detener y reanudar después.']);
    try {
      const result = await window.api.topStart(limit, mode, ranking);
      availableAt = result.availableAt ?? 0;
      if (result.ok) {
        render(result, result.excelError || 'Actualización completada · partidas recientes consultadas');
        showExcelPath(result.excelPath || null);
      } else {
        render(result.cached);
        statusLines([result.error, 'El avance queda guardado; puedes reanudar después.']);
      }
    } catch (error) {
      statusLines([error.message]);
    } finally { setWorking(false); }
  });
  byId('topCancel').addEventListener('click', async () => {
    stopping = true;
    byId('topCancel').disabled = true;
    await window.api.topCancel();
    if (stopping) statusLines(['Deteniendo después de la petición actual...', 'El avance queda guardado.']);
  });
  byId('topExport').addEventListener('click', async () => {
    const { limit, mode, ranking } = selection();
    const result = await window.api.topExport(limit, mode, ranking);
    if (result.ok) {
      showExcelPath(result.path);
      statusLines(['Excel guardado. Selecciona la ruta para copiarla o abre su carpeta.']);
    } else statusLines([result.error]);
  });
  byId('topOpen').addEventListener('click', async () => {
    const result = await window.api.topOpenExcel(excelPath);
    if (!result.ok) statusLines([result.error]);
  });
  byId('topOpenFolder').addEventListener('click', async () => {
    const result = await window.api.topOpenFolder();
    if (!result.ok) statusLines([result.error]);
  });
  byId('topExcelPath').addEventListener('click', event => event.target.select());
  window.api.onTopProgress(progress => {
    if (!working) return;
    if (progress.rows) renderRows(progress.rows);
    if (stopping) return;
    const lines = metrics(progress, progress.topCount);
    if (progress.stage === 'puestos') lines.unshift(`Buscando puestos · ${progress.detail.split(':', 1)[0]}`);
    else if (progress.stage === 'mapas') lines.unshift(`Buscando mapas · ${progress.detail}`);
    else if (progress.stage === 'recientes') lines.unshift('Consultando partidas recientes...');
    else lines.unshift(progress.stage === 'completo' ? 'Búsqueda completada' : 'Preparando usuario...');
    if (progress.stage === 'puestos') lines.splice(1, 0, `Mapa actual: ${progress.detail.replace(/^\d+\/\d+: /, '')}`);
    lines.push('Puedes detener y reanudar después.');
    statusLines(lines);
  });
  window.topView = { refresh };
})();
