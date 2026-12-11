'use strict';

(() => {
  const byId = id => document.getElementById(id);
  let working = false;
  let excelPath = null;

  function textCell(row, value, className = '') {
    const cell = document.createElement('td');
    cell.textContent = value == null ? '—' : String(value);
    if (className) cell.className = className;
    row.appendChild(cell);
    return cell;
  }

  function render(snapshot) {
    const body = byId('topRows');
    body.replaceChildren();
    const rows = snapshot?.rows || [];
    for (const item of rows) {
      const tr = document.createElement('tr');
      textCell(tr, `#${item.position}`);
      textCell(tr, item.title, 'map-name').title = item.title;
      textCell(tr, item.status);
      textCell(tr, item.grade);
      textCell(tr, item.accuracy == null ? null : `${(item.accuracy * 100).toFixed(2)}%`);
      textCell(tr, item.count100);
      textCell(tr, item.count50);
      textCell(tr, item.misses);
      textCell(tr, item.pp == null ? null : item.pp.toFixed(2));
      textCell(tr, item.plays);
      textCell(tr, item.checkedAt ? new Date(item.checkedAt).toLocaleString() : null);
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
    byId('topExport').disabled = rows.length === 0;
    byId('topOpen').disabled = !excelPath;
    if (snapshot) {
      byId('topStatus').textContent = `${snapshot.username}: ${snapshot.discovered} mapas encontrados, ` +
        `${snapshot.checked}/${snapshot.eligible} Ranked o Loved comprobados, ` +
        `${rows.length} puestos dentro del Top ${byId('topLimit').value}. ` +
        (snapshot.discoveryComplete ? '' : 'El listado de mapas sigue incompleto. ') +
        (snapshot.updatedAt ? `Última actualización: ${new Date(snapshot.updatedAt).toLocaleString()}.` : '');
    }
  }

  function setWorking(value) {
    working = value;
    byId('topStart').disabled = value;
    byId('topCancel').disabled = !value;
  }

  async function refresh() {
    const snapshot = await window.api.topCached(Number(byId('topLimit').value));
    render(snapshot);
  }

  byId('topLimit').addEventListener('change', () => { void refresh(); });
  byId('topStart').addEventListener('click', async () => {
    if (working) return;
    setWorking(true);
    byId('topStatus').textContent = 'Preparando búsqueda...';
    try {
      const result = await window.api.topStart(Number(byId('topLimit').value));
      if (result.ok) {
        excelPath = result.excelPath || excelPath;
        await refresh();
        if (excelPath) byId('topStatus').textContent += ` Excel guardado en: ${excelPath}`;
      } else {
        render(result.cached);
        byId('topStatus').textContent = result.error;
      }
    } catch (error) {
      byId('topStatus').textContent = error.message;
    } finally { setWorking(false); }
  });
  byId('topCancel').addEventListener('click', async () => {
    await window.api.topCancel();
    byId('topStatus').textContent = 'Deteniendo después de la petición actual; el avance queda guardado...';
  });
  byId('topExport').addEventListener('click', async () => {
    const result = await window.api.topExport(Number(byId('topLimit').value));
    if (result.ok) {
      excelPath = result.path;
      byId('topOpen').disabled = false;
      byId('topStatus').textContent = `Excel guardado en: ${excelPath}`;
    } else byId('topStatus').textContent = result.error;
  });
  byId('topOpen').addEventListener('click', async () => {
    const result = await window.api.topOpenExcel(excelPath);
    if (!result.ok) byId('topStatus').textContent = result.error;
  });
  window.api.onTopProgress(progress => {
    byId('topStatus').textContent = `${progress.stage}: ${progress.detail || ''} · ` +
      `${progress.discovered} mapas, ${progress.checked}/${progress.eligible} comprobados, ` +
      `${progress.top50} en Top 50. Puedes detener y reanudar después.`;
  });
  window.topView = { refresh };
})();
