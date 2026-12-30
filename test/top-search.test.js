'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ExcelJS = require('exceljs');
const { createTopSearch, cachePath, scoreDetails } = require('../top-search');

function item(id, status = 'ranked', mode = 'osu') {
  return { count: 3, beatmap: { id, status, mode, version: `Dif ${id}` },
    beatmapset: { artist: 'Artista', title: `Canción ${id}` } };
}

function response(data) { return { data }; }

function fakeHttp(calls, { rank1 = 12, rank2 = 77, failMap2 = false } = {}) {
  return async options => {
    calls.push({ url: options.url, params: options.params, maxRedirects: options.maxRedirects });
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'private-token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) return response([]);
    if (options.url.includes('/users/@')) return response({ id: 42, username: 'Silu Six' });
    if (options.url.includes('/most_played')) return response([item(1), item(2, 'loved'), item(3, 'pending'), item(4, 'ranked', 'taiko')]);
    if (options.url.includes('/beatmaps/1/')) return response({ position: rank1, score: {
      id: 123, rank: 'S', accuracy: 0.9865, pp: 234.56,
      statistics: { ok: 12, meh: 3, miss: 1 },
    } });
    if (options.url.includes('/beatmaps/2/')) {
      if (failMap2) throw Object.assign(new Error('rate limit'), { response: { status: 429 } });
      return response({ position: rank2, score: { id: 456, rank: 'A', accuracy: 0.9,
        pp: null, statistics: { ok: 20, meh: 5, miss: 4 } } });
    }
    throw new Error(`Unexpected request: ${options.url}`);
  };
}

test('fetches ranked and loved osu maps, caches results, filters positions, and writes Excel', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  let now = Date.parse('2026-12-11T12:00:00Z');
  const search = createTopSearch({ cacheDir: dir, http: fakeHttp(calls), clock: () => now, gapMs: 0 });
  const args = { username: 'Silu Six', clientId: 'client-id', clientSecret: 'private-secret' };
  const first = await search.run(args);
  assert.equal(first.mode, 'osu');
  assert.equal(first.ranking, 'classic');
  assert.deepEqual({ discovered: first.discovered, eligible: first.eligible, checked: first.checked, top50: first.top50 },
    { discovered: 4, eligible: 2, checked: 2, top50: 1 });
  assert.equal(first.rows[0].title, 'Artista - Canción 1 [Dif 1]');
  assert.equal(first.rows[0].accuracy, 0.9865);
  assert.equal(first.rows[0].count100, 12);
  assert.equal(first.rows[0].count50, 3);
  assert.equal(first.rows[0].misses, 1);
  assert.equal(first.rows[0].url, 'https://osu.ppy.sh/beatmaps/1');
  assert.equal(search.cached('Silu Six', 100).rows.length, 2);
  assert.deepEqual(calls.filter(call => call.url.includes('/scores/users/')).map(call => call.params),
    [{ mode: 'osu', legacy_only: 1 }, { mode: 'osu', legacy_only: 1 }]);
  assert.ok(calls.every(call => call.maxRedirects === 0));
  assert.ok(!fs.readFileSync(cachePath(dir, 'Silu Six'), 'utf8').includes('private-secret'));
  assert.ok(!fs.readFileSync(cachePath(dir, 'Silu Six'), 'utf8').includes('private-token'));

  await search.run(args);
  assert.equal(calls.filter(call => call.url.includes('/scores/users/')).length, 2,
    'a second request within the cache lifetime must not sweep maps again');

  const output = await search.exportExcel('Silu Six', 100);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(output);
  assert.equal(book.worksheets[0].rowCount, 3);
  assert.equal(book.worksheets[0].getCell('A2').value, 12);
  assert.equal(book.worksheets[0].getCell('E2').value, 98.65);
  assert.equal(book.worksheets[0].getCell('L2').value.hyperlink, 'https://osu.ppy.sh/beatmaps/1');

  now += 25 * 60 * 60 * 1000;
  await search.run(args);
  assert.equal(calls.filter(call => call.url.includes('/beatmaps/1/')).length, 2,
    'previous top 50 is refreshed daily');
  assert.equal(calls.filter(call => call.url.includes('/beatmaps/2/')).length, 2,
    'other visible positions are also refreshed daily');
});

test('publishes new and removed Top rows before the next request or cache flush', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const username = 'Silu Six';
  const args = { username, clientId: 'client-id', clientSecret: 'private-secret', ranking: 'combined' };
  let now = Date.parse('2026-12-11T12:00:00Z');
  let expectedPositions = [12];
  let rank1 = 12;
  const events = [];
  let observedWhileRunning = 0;
  const search = createTopSearch({
    cacheDir: dir, clock: () => now, gapMs: 0, onProgress: event => events.push(event),
    async http(options) {
      if (options.url.includes('/scores/users/')) assert.equal(options.params.legacy_only, 0);
      if (options.url.includes('/beatmaps/2/')) {
        const latest = events.at(-1);
        assert.equal(latest.stage, 'puestos');
        assert.equal(latest.topCount, expectedPositions.length);
        assert.deepEqual(latest.rows.map(row => row.position), expectedPositions);
        assert.notDeepEqual(search.cached(username, 50, 'osu', 'combined').rows.map(row => row.position), expectedPositions);
        observedWhileRunning++;
      }
      return fakeHttp([], { rank1, rank2: 40 })(options);
    },
  });
  await search.run(args);
  now += 25 * 60 * 60 * 1000;
  rank1 = 81;
  expectedPositions = [40];
  await search.run(args);
  assert.equal(observedWhileRunning, 2);
});

test('HTTP 429 stops the scan, preserves progress, and a later run resumes only missing maps', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const args = { username: 'Silu Six', clientId: 'client-id', clientSecret: 'private-secret' };
  const first = createTopSearch({ cacheDir: dir, http: fakeHttp(calls, { failMap2: true }), gapMs: 0 });
  await assert.rejects(first.run(args), /HTTP 429/);
  assert.equal(first.cached('Silu Six').checked, 1);
  const requestsBeforeRetry = calls.length;
  await assert.rejects(first.run(args), /termin[e] la pausa/);
  assert.equal(calls.length, requestsBeforeRetry);
  const second = createTopSearch({ cacheDir: dir, http: fakeHttp(calls), gapMs: 0 });
  const result = await second.run(args);
  assert.equal(result.checked, 2);
  assert.equal(calls.filter(call => call.url.includes('/beatmaps/1/')).length, 1);
});

test('score parsing preserves zero counts and missing PP', () => {
  assert.deepEqual(scoreDetails({ id: 1, rank: 'SS', accuracy: 1, pp: null,
    statistics: { count_100: 0, count_50: 0, count_miss: 0 } }),
  { scoreId: 1, grade: 'SS', accuracy: 1, count100: 0, count50: 0, misses: 0, pp: null });
});

test('applies the classic osu! grade to the same play while preserving its statistics', () => {
  const score = { id: 601, rank: 'A', accuracy: 0.9371, pp: 104.61,
    statistics: { great: 240, ok: 25 } };
  const combined = scoreDetails(score, 'osu', 'combined');
  assert.deepEqual(scoreDetails(score, 'osu', 'classic'), { ...combined, grade: 'S' });
  assert.equal(scoreDetails({ ...score, mods: [{ acronym: 'HD' }] }, 'osu', 'classic').grade, 'SH');
  assert.equal(scoreDetails({ ...score, statistics: { ...score.statistics, miss: 1 } }, 'osu', 'classic').grade, 'A');
  assert.equal(scoreDetails({ ...score, statistics: { great: 90, ok: 10 } }, 'osu', 'classic').grade, 'A');
  assert.equal(scoreDetails({ ...score, statistics: { great: 99, meh: 1 } }, 'osu', 'classic').grade, 'S');
});

test('reuses previous progress and refreshes recent plays without waiting for the daily catalogue', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const username = 'Silu Six';
  const args = { username, clientId: '1', clientSecret: 'secret' };
  let now = Date.parse('2026-12-11T12:00:00Z');
  const checkedAt = new Date(now).toISOString();
  fs.writeFileSync(cachePath(dir, username, true), JSON.stringify({
    version: 1, username, userId: 42, discoveryComplete: true, discoveryAt: checkedAt,
    maps: {
      6018325: { beatmapId: 6018325, title: 'Kandou Kyouyuu! [Insane]', status: 'ranked', mode: 'osu', plays: 7,
        checks: { 'osu:classic': { position: 19, checkedAt, score: { grade: 'A' } } } },
      2: { beatmapId: 2, title: 'Previous map', status: 'ranked', mode: 'osu', plays: 3,
        checks: { 'osu:classic': { position: 700, checkedAt, score: { grade: 'B' } } } },
    },
  }));
  let recent = [];
  const checkedMaps = [];
  const search = createTopSearch({ cacheDir: dir, clock: () => now, gapMs: 0, async http(options) {
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) {
      assert.deepEqual(options.params, { mode: 'osu', include_fails: 0, limit: 50 });
      return response(recent);
    }
    const match = options.url.match(/beatmaps\/(\d+)\/scores\/users/);
    assert.ok(match, `Unexpected request: ${options.url}`);
    const id = Number(match[1]);
    checkedMaps.push(id);
    return response({ position: id === 6018325 ? 19 : 21,
      score: { id, rank: 'A', accuracy: 0.9371, statistics: { great: 240, ok: 25 } } });
  } });
  assert.equal(search.cached(username).rows[0].grade, 'A');
  assert.equal((await search.run(args)).rows[0].grade, 'S');
  assert.deepEqual(checkedMaps, [6018325]);
  assert.ok(fs.existsSync(cachePath(dir, username)));

  now += 5000;
  recent = [item(3), item(2), item(3)].map(map => ({ ...map, ended_at: new Date(now).toISOString() }));
  const updated = await search.run(args);
  assert.deepEqual(checkedMaps, [6018325, 2, 3]);
  assert.equal(updated.rows.find(row => row.beatmapId === 3).plays, undefined);
  assert.equal(updated.rows.find(row => row.beatmapId === 2).plays, 3);
  now += 5000;
  await search.run(args);
  assert.deepEqual(checkedMaps, [6018325, 2, 3]);
});

test('paginates most_played until a short page and skips non-ranking maps', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const offsets = [];
  const http = async options => {
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) return response([]);
    if (options.url.includes('/users/@')) return response({ id: 42, username: 'Silu Six' });
    if (options.url.includes('/most_played')) {
      offsets.push(options.params.offset);
      return response(options.params.offset === 0
        ? Array.from({ length: 50 }, (_, i) => item(i + 1, 'pending'))
        : [item(51, 'loved')]);
    }
    if (options.url.includes('/beatmaps/51/')) return response({ position: 3,
      score: { id: 5, rank: 'A', accuracy: 0.95, statistics: {} } });
    throw new Error(`Unexpected request ${options.url}`);
  };
  const search = createTopSearch({ cacheDir: dir, http, gapMs: 0 });
  const result = await search.run({ username: 'Silu Six', clientId: '1', clientSecret: 'secret' });
  assert.deepEqual(offsets, [0, 50]);
  assert.equal(result.discovered, 51);
  assert.equal(result.checked, 1);
  assert.equal(result.rows[0].position, 3);
});

test('classic and combined positions stay separate, including the previous cache format', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const username = 'Silu Six';
  const now = Date.parse('2026-12-11T12:00:00Z');
  fs.writeFileSync(cachePath(dir, username), JSON.stringify({
    version: 1, username, userId: 42, discoveryComplete: true,
    discoveryAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
    maps: { 5342739: { beatmapId: 5342739, title: 'Akeboshi [Another]', status: 'ranked',
      mode: 'osu', plays: 22, position: 96, checkedAt: new Date(now).toISOString(),
      score: { scoreId: 7929890338, grade: 'SH', accuracy: 0.958656, pp: 97.4222 } } },
  }));
  const calls = [];
  const http = async options => {
    calls.push(options);
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) return response([]);
    if (options.url.includes('/scores/users/')) return response({
      position: options.params.legacy_only === 1 ? 35 : 96,
      score: { id: 7929890338, rank: 'SH', accuracy: 0.958656, pp: 97.4222 },
    });
    throw new Error(`Unexpected request ${options.url}`);
  };
  const search = createTopSearch({ cacheDir: dir, http, clock: () => now, gapMs: 0 });
  assert.equal(search.cached(username, 50, 'osu', 'combined').rows.length, 0);
  assert.equal(search.cached(username, 100, 'osu', 'combined').rows[0].position, 96);
  assert.equal(search.cached(username, 50, 'osu', 'classic').rows.length, 0);
  await search.run({ username, clientId: 'id', clientSecret: 'secret', mode: 'osu', ranking: 'classic' });
  assert.equal(search.cached(username, 50, 'osu', 'classic').rows[0].position, 35);
  assert.equal(search.cached(username, 100, 'osu', 'combined').rows[0].position, 96);
  assert.deepEqual(calls.filter(call => call.url.includes('/scores/users/')).map(call => call.params),
    [{ mode: 'osu', legacy_only: 1 }]);
  await search.run({ username, clientId: 'id', clientSecret: 'secret', mode: 'osu', ranking: 'combined' });
  assert.equal(calls.filter(call => call.url.includes('/scores/users/')).length, 1);
  const excel = await search.exportExcel(username, 50, 'osu', 'classic');
  assert.equal(path.basename(excel), 'Top-Share-Silu-Six-Standard-Clasica-Top-50.xlsx');
  fs.unlinkSync(excel);
  assert.equal(search.cached(username, 50, 'osu', 'classic').rows[0].position, 35,
    'deleting an Excel export must not delete cached scores');
});

test('mode checks are isolated and a changed play count refreshes only that map', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = Date.parse('2026-12-11T12:00:00Z');
  let discovery = 0;
  const calls = [];
  const http = async options => {
    calls.push(options);
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) return response([]);
    if (options.url.includes('/users/@')) return response({ id: 42, username: 'Silu Six' });
    if (options.url.includes('/most_played')) {
      discovery++;
      const standard = item(1, 'ranked', 'osu');
      standard.count = discovery === 1 ? 3 : 4;
      return response([standard, item(2, 'loved', 'taiko'), item(3, 'ranked', 'mania')]);
    }
    if (options.url.includes('/scores/users/')) return response({ position: 700,
      score: { id: 1, rank: 'A', accuracy: 0.9, statistics: {} } });
    throw new Error(`Unexpected request ${options.url}`);
  };
  const search = createTopSearch({ cacheDir: dir, http, clock: () => now, gapMs: 0 });
  const args = { username: 'Silu Six', clientId: 'id', clientSecret: 'secret', ranking: 'classic' };
  await search.run({ ...args, mode: 'taiko' });
  assert.deepEqual(calls.filter(call => call.url.includes('/scores/users/')).map(call => call.url.match(/beatmaps\/(\d+)/)[1]), ['1', '2']);
  assert.ok(calls.filter(call => call.url.includes('/scores/users/')).every(call => call.params.mode === 'taiko'));
  now += 25 * 60 * 60 * 1000;
  await search.run({ ...args, mode: 'taiko' });
  assert.deepEqual(calls.filter(call => call.url.includes('/scores/users/')).map(call => call.url.match(/beatmaps\/(\d+)/)[1]), ['1', '2', '1']);
  await search.run({ ...args, mode: 'mania' });
  assert.deepEqual(calls.filter(call => call.url.includes('/scores/users/')).slice(-2).map(call => call.url.match(/beatmaps\/(\d+)/)[1]), ['1', '3']);
});

test('paces every API call, including OAuth, below the configured request rate', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'osu-top-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let now = 100000;
  const startedAt = [];
  const http = async options => {
    startedAt.push(now);
    if (options.url.endsWith('/oauth/token')) return response({ access_token: 'token', expires_in: 3600 });
    if (options.url.endsWith('/scores/recent')) return response([]);
    if (options.url.includes('/users/@')) return response({ id: 42, username: 'Silu Six' });
    if (options.url.includes('/most_played')) return response([item(1)]);
    return response({ position: 25, score: { id: 1, rank: 'S', accuracy: 0.98, statistics: {} } });
  };
  const search = createTopSearch({ cacheDir: dir, http, clock: () => now,
    sleep: async ms => { now += ms; } });
  await search.run({ username: 'Silu Six', clientId: '1', clientSecret: 'secret' });
  assert.equal(startedAt.length, 5);
  assert.deepEqual(startedAt.slice(1).map((time, index) => time - startedAt[index]), [2500, 2500, 2500, 2500]);
});
