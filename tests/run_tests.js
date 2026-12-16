/* Prüft den Rechenkern: feste Testwerte (tests/reference.json.gz) und eigene Tests.
   Aufruf: node tests/run_tests.js
   Ändern sich Ergebnisse absichtlich: node tests/update_reference.js (siehe dort). */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { APP, loadCore, norm, readReference, runCase, runUnits } = require('./core');

const FFK = loadCore(false);

let failures = 0, checks = 0;
function same(actual, expected, what) {
  checks++;
  try {
    assert.deepStrictEqual(norm(actual), norm(expected));
  } catch (e) {
    failures++;
    if (failures <= 8) {
      console.log(`\n✗ ${what}`);
      const a = JSON.stringify(norm(actual)), b = JSON.stringify(norm(expected));
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      console.log('  ist     : …' + a.slice(Math.max(0, i - 160), i + 200));
      console.log('  erwartet: …' + b.slice(Math.max(0, i - 160), i + 200));
    }
  }
}

/* 1) Szenarien über den Store */
const ref = readReference();
const NAMES = { overview: 'Schlagliste', settings: 'Betriebseinstellungen', detail: 'Arbeitsplan', suggestion: 'Vorschlag', recommend: 'Empfehlung', workload: 'Arbeitszeit' };
ref.cases.forEach((c, i) => {
  const out = runCase(FFK, c);
  for (const [k, label] of Object.entries(NAMES)) if (k in c.out) same(out[k], c.out[k], `Fall ${i}: ${label}`);
});

/* 2) Einzelfunktionen */
const U = FFK.util;
const units = runUnits(FFK, ref.units);
for (const [k, list] of Object.entries(ref.units)) list.forEach((exp, i) => same(units[k][i], exp, `${k}: ${JSON.stringify(exp.slice(0, -1))}`));

console.log(`\nFeste Testwerte: ${checks - failures}/${checks} Prüfungen stimmen.`);

/* 3) Eigene Tests */
const own = [];
const test = (name, fn) => own.push([name, fn]);

test('API: Schlag zeichnen, planen, Empfehlung, Arbeitsplan, Löschen', async () => {
  const st = new FFK.store.Store(null);
  let saves = 0;
  st.onSave = () => saves++;
  const api = FFK.api.create(st);
  const call = async (m, p, b) => { const r = await api.request(m, p, b); return r; };
  const geom = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207]]] };
  let r = await call('POST', '/api/fields', { name: 'Am Hohlweg', geometry: geom });
  assert.strictEqual(r.status, 200);
  const id = r.body.id;
  assert.ok(r.body.area_ha > 50 && r.body.area_ha < 60, 'Fläche plausibel: ' + r.body.area_ha);
  r = await call('POST', `/api/fields/${id}/plan`, { previous: 'CANOLA', target: 'WHEAT', start: '2026-07-25', rotation: ['SUGARBEET'] });
  assert.strictEqual(r.status, 200);
  r = await call('GET', `/api/fields/${id}`);
  assert.strictEqual(r.body.cycles.length, 2);
  assert.strictEqual(r.body.cycles[0].score, 90);
  r = await call('POST', `/api/fields/${id}/recommend`, { site: { soil_type: 'Lehm', ackerzahl: 70, precip: 650 }, slot: 0 });
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.items.length > 20);
  r = await call('GET', `/api/fields/${id}/suggest?count=3`);
  assert.strictEqual(r.body.rotation.length, 3);
  const task = (await call('GET', `/api/fields/${id}`)).body.cycles[0].tasks[0];
  r = await call('POST', `/api/fields/${id}/task`, { task_id: task.id, done: true });
  assert.strictEqual(r.status, 200);
  r = await call('GET', `/api/fields/${id}`);
  assert.strictEqual(r.body.cycles[0].tasks.find(t => t.id === task.id).done, true);
  r = await call('POST', `/api/fields/${id}/machine`, { task_id: task.id, width: 0, speed: 1, efficiency: 50 });
  assert.strictEqual(r.status, 400);
  r = await call('GET', '/api/workload?year=2026');
  assert.strictEqual(r.status, 200);
  r = await call('DELETE', `/api/fields/${id}`);
  assert.strictEqual(r.body.ok, true);
  r = await call('GET', `/api/fields/${id}`);
  assert.strictEqual(r.status, 404);
  assert.ok(saves >= 5);
});

test('API: Fehler werden als Meldung zurückgegeben', async () => {
  const api = FFK.api.create(new FFK.store.Store(null));
  let r = await api.request('POST', '/api/fields', { name: 'x', geometry: { type: 'Point', coordinates: [1, 2] } });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.body.error, 'Es wird ein Polygon erwartet.');
  r = await api.request('POST', '/api/settings', { land: 'XX' });
  assert.strictEqual(r.body.error, 'Unbekanntes Bundesland');
  r = await api.request('POST', '/api/restore', { foo: 1 });
  assert.strictEqual(r.body.error, 'Keine gültige Sicherung des Fruchtfolge-Planers');
  r = await api.request('GET', '/api/gibtsnicht');
  assert.strictEqual(r.status, 404);
});

test('Sicherung einspielen ersetzt alle Daten', async () => {
  const st = new FFK.store.Store(null);
  const api = FFK.api.create(st);
  const r = await api.request('POST', '/api/restore', { fields: [{ id: 'a1', name: 'A', area_ha: 1, geometry: { type: 'Polygon', coordinates: [[[9, 50], [9.001, 50], [9.001, 50.001], [9, 50]]] } }], settings: { land: 'BY' } });
  assert.strictEqual(r.body.fields, 1);
  assert.strictEqual(st.settings().land, 'BY');
});

test('Flächenberechnung mit EPSG:3035 (proj4) nahe der Näherung', () => {
  const F2 = loadCore(true);
  const g = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207], [9.5, 50.2]]] };
  const exact = F2.geo.areaOf(g), approx = F2.geo.areaOf(g, { approx: true });
  assert.ok(Math.abs(exact - approx) / exact < 0.005, `${exact} vs ${approx}`);
});

test('GeoJSON-Import in UTM (EPSG:25832) wird nach WGS84 umgerechnet', () => {
  const F2 = loadCore(true);
  const data = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::25832' } },
    features: [{ type: 'Feature', properties: { SCHLAG_BEZ: 'Großer Acker' },
      geometry: { type: 'Polygon', coordinates: [[[500000, 5560000], [500300, 5560000], [500300, 5560200], [500000, 5560200], [500000, 5560000]]] } }] };
  const feats = F2.geo.featuresFromGeoJSON(data);
  const [g, props, tf] = feats[0];
  const w = F2.geo.mapGeom(g, tf);
  assert.ok(F2.geo.looksWgs84(w));
  const ha = F2.geo.areaOf(w);
  assert.ok(Math.abs(ha - 6) < 0.05, 'Fläche ≈ 6 ha: ' + ha);
  assert.strictEqual(F2.geo.pickName(props, null, 1), 'Großer Acker');
});

test('Import übernimmt Ort/Gemarkung in die Schlagliste', async () => {
  const F2 = loadCore(true);
  const sq = [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207], [9.5, 50.2]]];
  const data = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { NAME: 'A', GEMARKUNG: '150123', GEMA_NAME: 'Altenweddingen', Gemeinde: 'Sülzetal' }, geometry: { type: 'Polygon', coordinates: sq } },
    { type: 'Feature', properties: { NAME: 'B' }, geometry: { type: 'Polygon', coordinates: sq } }] };
  const file = { name: 'flaechen.geojson', text: async () => JSON.stringify(data) };
  const st = new F2.store.Store(null), api = F2.api.create(st, {});
  assert.strictEqual((await api.request('POST', '/api/import', file)).status, 200);
  const list = (await api.request('GET', '/api/fields')).body;
  assert.strictEqual(list.find(f => f.name === 'A').place, 'Altenweddingen, Sülzetal');
  assert.ok(!('place' in list.find(f => f.name === 'B')));
});

test('Ort/Gemarkung von Hand setzen, ändern und löschen', async () => {
  const st = new FFK.store.Store(null), api = FFK.api.create(st, {});
  const geom = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207]]] };
  const { id } = (await api.request('POST', '/api/fields', { name: 'Hang', geometry: geom })).body;
  const place = async () => (await api.request('GET', '/api/fields')).body[0].place;
  assert.strictEqual(await place(), undefined);
  await api.request('POST', '/api/fields/' + id, { name: 'Hang', place: '  Dodendorf ' });
  assert.strictEqual(await place(), 'Dodendorf');
  await api.request('POST', '/api/fields/' + id, { name: 'Hang am Wald' });
  assert.strictEqual(await place(), 'Dodendorf', 'Umbenennen ohne place lässt den Ort stehen');
  await api.request('POST', '/api/fields/' + id, { name: 'Hang am Wald', place: '' });
  assert.ok(!('place' in st.data.fields[0]));
});

test('Zeitstempel lastModified: nur echte Änderungen zählen', async () => {
  /* persist.js ohne Browser-Speicher laden: Schreibfehler werden still verworfen, geprüft wird nur der Zeitstempel. */
  const ctx = { console: { error() {}, log() {} }, Math, Date, JSON, setTimeout,
    indexedDB: { open() { const q = {}; setTimeout(() => q.onerror && q.onerror(), 0); return q; } } };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['util.js', 'persist.js']) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), ctx, { filename: f });
  const P = ctx.FFK.persist;
  assert.strictEqual(P.modified(null), null);
  assert.strictEqual(P.modified({ saved_at: '2026-01-01T00:00:00.000Z' }), '2026-01-01T00:00:00.000Z', 'ältere Daten: saved_at');
  const old = { fields: [], saved_at: '2026-01-01T00:00:00.000Z' };
  P.save(old, false);
  assert.strictEqual(old.lastModified, '2026-01-01T00:00:00.000Z', 'nur schreiben übernimmt saved_at');
  assert.ok(old.saved_at > old.lastModified);
  const d = { fields: [] };
  P.save(d);
  assert.ok(d.lastModified && d.lastModified === d.saved_at);
  const first = d.lastModified;
  await new Promise(r => setTimeout(r, 5));
  P.save(d, false);
  assert.strictEqual(d.lastModified, first, 'nur schreiben ändert lastModified nicht');
  assert.ok(d.saved_at > first);
  await P.flush();
});

test('Beispielbetrieb lässt sich zu jedem Datum aufbauen und einspielen', async () => {
  const F2 = loadCore(true), U2 = F2.util;
  /* Bodenproben dürfen nicht in der Zukunft liegen: geprüft werden Stichtage bis heute. */
  const now = U2.today();
  for (let y = U2.year(now) - 3; y <= U2.year(now); y++) for (let m = 1; m <= 12; m += 1) {
    const day = U2.date(y, m, 15);
    if (day > now) continue;
    const data = F2.demo.build(day);
    assert.strictEqual(data.fields.length, 6);
    const st = new F2.store.Store(null), api = F2.api.create(st, {});
    const r = await api.request('POST', '/api/restore', data);
    assert.strictEqual(r.status, 200);
    for (const f of st.data.fields) {
      const d = await api.request('GET', '/api/fields/' + f.id);
      assert.strictEqual(d.status, 200);
      assert.ok(d.body.cycles.length >= 2, f.name);
      assert.ok(f.area_ha > 1 && f.area_ha < 40, f.name + ' ' + f.area_ha);
      if (f.kind !== 'gruenland') assert.strictEqual((await api.request('POST', '/api/fields/' + f.id + '/recommend', {})).status, 200);
    }
    assert.strictEqual((await api.request('GET', '/api/workload?year=' + y)).status, 200);
  }
});

test('Zwischenfrucht: Arbeitsschritte je Art und abwärtskompatible Pläne', () => {
  const P = FFK.planner;
  const ids = (plan, i) => P.project(plan)[i || 0].tasks.map(t => t.id);
  /* Ohne Feld bzw. mit ungültigem Wert: identisch zu „Keine“. */
  const base = { previous: 'WHEAT', target: 'MAIZE', start: '2026-08-01', rotation: ['WHEAT'] };
  const legacy = P.planFrom(base);
  assert.strictEqual(legacy.catch_crop, 'none');
  assert.strictEqual(P.planFrom({ ...base, catch_crop: 'quatsch' }).catch_crop, 'none');
  assert.deepStrictEqual(norm(P.project(legacy)), norm(P.project(P.planFrom({ ...base, catch_crop: 'none' }))));
  assert.ok(ids(legacy).includes('flush') && !ids(legacy).includes('ccSow'));
  assert.strictEqual(P.planJson(legacy).catch_crop, 'none');
  for (const cc of ['frost', 'hardy', 'legume']) {
    const plan = P.planFrom({ ...base, catch_crop: cc });
    const tasks = P.project(plan)[0].tasks, sow = P.find(tasks, 'ccSow'), end = P.find(tasks, 'ccEnd'), main = P.find(tasks, 'sow');
    assert.ok(sow && end, cc);
    assert.ok(sow.start >= P.find(tasks, 'stubble').finish, cc + ': Saat nach Stoppelbearbeitung');
    assert.ok(end.start - sow.finish >= 42 && end.finish < main.start, cc + ': Beenden vor der Hauptkultur');
    assert.ok(end.finish < P.find(tasks, 'primary').start, cc + ': Beenden vor der Grundbodenbearbeitung');
    assert.ok(!ids(plan).includes('flush'), cc);
    assert.ok(!ids(plan, 1).includes('ccSow'), cc + ': nur vor der Hauptkultur');
    assert.strictEqual(P.planJson(plan).catch_crop, cc);
  }
  const frost = P.find(P.project(P.planFrom({ ...base, catch_crop: 'frost' }))[0].tasks, 'ccEnd');
  assert.ok(frost.optional, 'abgefrorene Reste nur bei Bedarf bearbeiten');
  const us = P.project(P.planFrom({ ...base, catch_crop: 'undersow' }))[0];
  assert.ok(!us.tasks.some(t => t.id === 'stubble' || t.id === 'ccSow'));
  assert.ok(P.find(us.tasks, 'ccCheck') && P.find(us.tasks, 'ccEnd'));
  /* Zu wenig Zeit vor einer Winterung: nicht eingeplant, mit Warnung. */
  const short = P.project(P.planFrom({ previous: 'CANOLA', target: 'WHEAT', start: '2026-07-25', catch_crop: 'frost' }))[0];
  assert.ok(!P.find(short.tasks, 'ccSow') && P.find(short.tasks, 'flush'));
  assert.ok(short.warnings.some(w => w.startsWith('Zwischenfrucht')));
});

test('Zwischenfrucht: alte Ankreuzoption wird in die Auswahl übernommen', () => {
  const geom = { type: 'Polygon', coordinates: [[[9, 50], [9.001, 50], [9.001, 50.001], [9, 50]]] };
  const plan = (o, cc) => ({ previous: 'WHEAT', target: 'MAIZE', start: '2026-08-01', options: o, ...(cc ? { catch_crop: cc } : {}) });
  const data = { fields: [
    { id: 'a', name: 'A', area_ha: 1, geometry: geom, plan: plan({ tillage: 'mulch', cover: true }) },
    { id: 'b', name: 'B', area_ha: 1, geometry: geom, plan: plan({ cover: true }, 'hardy') },
    { id: 'c', name: 'C', area_ha: 1, geometry: geom, plan: plan({ cover: false }) },
    { id: 'd', name: 'D', area_ha: 1, geometry: geom, plan: null },
    { id: 'e', name: 'E', area_ha: 1, geometry: geom, kind: 'gruenland', plan: { year: 2026 } },
  ] };
  assert.strictEqual(FFK.store.migrateCover(data), 2);
  const [a, b, c] = data.fields.map(f => f.plan);
  assert.strictEqual(a.catch_crop, 'frost');
  assert.strictEqual(a.options.cover, false);
  assert.strictEqual(a.options.tillage, 'mulch');
  assert.strictEqual(b.catch_crop, 'hardy', 'vorhandene Auswahl bleibt');
  assert.strictEqual(c.catch_crop, undefined);
  assert.strictEqual(FFK.store.migrateCover(data), 0, 'nur einmal');
  const tasks = new FFK.store.Store(data).detail('a').cycles[0].tasks.map(t => t.id);
  assert.ok(tasks.includes('ccSow') && !tasks.includes('coverSow'));
});

test('Zwischenfrucht: Hinweise in der Empfehlung (Erosion, Stickstoff)', async () => {
  const st = new FFK.store.Store(null), api = FFK.api.create(st);
  const geom = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207]]] };
  const id = (await api.request('POST', '/api/fields', { name: 'Hang', geometry: geom })).body.id;
  await api.request('POST', `/api/fields/${id}/plan`, { previous: 'WHEAT', target: 'MAIZE', start: '2026-08-01' });
  let r = await api.request('POST', `/api/fields/${id}/recommend`, { site: { soil_type: 'Lehm', erosion: true }, slot: 0 });
  assert.strictEqual(r.body.catch_crop, undefined, 'ohne Zwischenfrucht kein Hinweis');
  await api.request('POST', `/api/fields/${id}/plan`, { catch_crop: 'legume' });
  assert.strictEqual(st.field(id).plan.catch_crop, 'legume');
  const d = (await api.request('GET', `/api/fields/${id}`)).body;
  assert.ok(d.cycles[0].tasks.some(t => t.id === 'ccSow' && t.kind === 'coverSow' && t.hours > 0));
  r = await api.request('POST', `/api/fields/${id}/recommend`, { slot: 0 });
  const cc = r.body.catch_crop;
  assert.strictEqual(cc.key, 'legume');
  assert.strictEqual(cc.planned, true);
  assert.ok(cc.hints.some(h => h.startsWith('Erosionsschutz (Hanglage)')));
  assert.ok(cc.hints.some(h => h.startsWith('Stickstoff') && h.includes('Luftstickstoff')));
  r = await api.request('POST', `/api/fields/${id}/recommend`, { slot: 1 });
  assert.strictEqual(r.body.catch_crop, undefined, 'nur vor der Hauptkultur');
  assert.ok(FFK.store.catalog().catch_crops.undersow);
});

test('Datumsrechnung über Monats- und Jahresgrenzen', () => {
  const d = U.date(2024, 2, 28);
  assert.strictEqual(U.iso(d + 1), '2024-02-29');
  assert.strictEqual(U.iso(d + 2), '2024-03-01');
  assert.strictEqual(U.iso(U.date(2025, 12, 31) + 1), '2026-01-01');
  assert.throws(() => U.fromIso('2025-02-29'));
  assert.strictEqual(FFK.planner.nextWindow([9, 10], U.date(2025, 8, 20), 5).map(U.iso).join(), '2025-09-03,2025-10-31');
});

/* Künstliche Open-Meteo-Tageswerte: trockener Sommer, nasses/kühles Frühjahr, Starkregen im Juni, Spätfrost am 10.05. */
function fakeDaily(years, o) {
  o = Object.assign({ summerRain: 1, springRain: 2.6, springT: 5, frostDay: '05-10', heavyDays: 3, winterMin: -8 }, o || {});
  const time = [], tm = [], tn = [], pr = [];
  for (const y of years) {
    for (let d = U.date(y, 1, 1); d <= U.date(y, 12, 31); d++) {
      const iso = U.iso(d), mo = +iso.slice(5, 7), day = +iso.slice(8, 10);
      const doy = d - U.date(y, 1, 1) + 1;
      const t = mo <= 2 || mo === 12 ? 1 : mo <= 4 ? o.springT : mo <= 8 ? 18 : 9;
      let p = mo >= 6 && mo <= 8 ? o.summerRain : mo === 3 || mo === 4 ? o.springRain : 2;
      if (mo === 6 && day <= o.heavyDays) p = 25;
      time.push(iso); tm.push(t); pr.push(p);
      tn.push(iso.slice(5) === o.frostDay ? -3 : doy === 20 ? o.winterMin : t - 4 > 0 ? t - 4 : (mo <= 2 || mo === 12 ? -1 : 1));
    }
  }
  return { time, temperature_2m_mean: tm, temperature_2m_min: tn, precipitation_sum: pr };
}

test('Klima: Open-Meteo-Tageswerte werden zu Standortkennwerten verdichtet', () => {
  const A = FFK.advisor;
  const c = A.climateStats(fakeDaily([2020, 2021, 2022, 2023]));
  assert.strictEqual(c.years, 4);
  assert.strictEqual(c.from, 2020);
  assert.strictEqual(c.to, 2023);
  assert.ok(c.summer_precip < 180 && c.summer_precip > 100, 'Sommerniederschlag ' + c.summer_precip);
  assert.ok(c.spring_precip > 130, 'Frühjahrsniederschlag ' + c.spring_precip);
  assert.strictEqual(c.spring_temp, 5);
  assert.strictEqual(c.heavy_rain_days, 3);
  assert.deepStrictEqual(norm(c.last_frost), [130, 130, 130, 130]);
  assert.deepStrictEqual(norm(c.last_frost_2), [130, 130, 130, 130]);
  assert.strictEqual(c.tmin_year, -8);
  /* zu wenige oder unbrauchbare Daten: keine Auswertung, kein Fehler */
  assert.strictEqual(A.climateStats(fakeDaily([2020, 2021])), null);
  assert.strictEqual(A.climateStats(null), null);
  assert.strictEqual(A.climateStats({ time: 'x' }), null);
  assert.strictEqual(A.climateStats({ time: ['2020-01-01'], temperature_2m_mean: [null] }), null);
  assert.strictEqual(A.cleanClimate({ temp: 'abc' }), null);
  assert.strictEqual(A.cleanClimate('kaputt'), null);
  assert.deepStrictEqual(norm(A.cleanClimate(c)), norm(c));
});

test('Klima: Hinweise zu Trockenheit, Spätfrost, Frühjahr, Erosion und Befahrbarkeit', () => {
  const A = FFK.advisor;
  const c = A.climateStats(fakeDaily([2020, 2021, 2022, 2023]));
  const items = [{ crop: 'MAIZE', sow: '2027-04-15' }, { crop: 'SPRINGBARLEY', sow: '2027-03-10' }, { crop: 'WHEAT', sow: '2026-10-01' },
    { crop: 'SUGARBEET', sow: '2027-03-20' }, { crop: 'ALFALFA', sow: null }];
  const site = { soil_type: 'Ton', erosion: true };
  const h = A.localHints(site, c, 12.5, items);
  const g = h.general.join('\n');
  assert.ok(/Klima 2020–2023/.test(g), g);
  assert.ok(/Trockenheitsrisiko/.test(g), 'Trockenheit');
  assert.ok(/Spätfrostlage/.test(g) && /in 4 von 4 Jahren nach dem 01\.05\./.test(g), 'Spätfrost allgemein');
  assert.ok(/Frühjahr nass .* und kühl/.test(g), 'Frühjahr');
  assert.ok(/Schwerer Boden \(Ton\)/.test(g), 'schwerer Boden');
  assert.ok(/12,5 ha lange Fließwege/.test(g), 'Hanglage + Schlaggröße');
  assert.ok(/Starkregen: Im Mittel 3,0 Tage/.test(g), 'Starkregen');
  const maize = h.crops.MAIZE.join('\n');
  assert.ok(/Hanglage \+ Reihenkultur/.test(maize) && /3,0 Starkregentage/.test(maize) && /Erosionsschutzstreifen/.test(maize), maize);
  assert.ok(/Spätfrost: Bei Saat ab 15\.04\. .* in 4 von 4 Jahren .*\(zuletzt am 10\.05\.\)/.test(maize), maize);
  assert.ok(/Nach dem 10\.05\. blieb es in 4 von 4 Jahren frostfrei\. Saat möglichst nicht vor ca\. 26\.04\.$/m.test(maize), maize);
  assert.ok(/Trockenheitsrisiko/.test(maize) && /Späte Ernte/.test(maize) && /Bodentemperatur/.test(maize), maize);
  assert.ok(/Nasses Frühjahr/.test(h.crops.SPRINGBARLEY.join()) && /Strukturschäden/.test(h.crops.SPRINGBARLEY.join()));
  assert.ok(/Winterfeuchte/.test(h.crops.WHEAT.join()));
  assert.ok(!/Hanglage/.test(h.crops.WHEAT.join()), 'deckende Winterung ohne Erosionshinweis');
  assert.ok(/Wetterprognose/.test(h.crops.SUGARBEET.join()));
  assert.ok(/trockenheitstolerant/.test(h.crops.ALFALFA.join()));
  /* Beregnung hebt das Trockenheitsrisiko auf */
  const irr = A.localHints({ soil_type: 'Lehm', irrigation: true }, c, 5, items);
  assert.ok(!/Trockenheitsrisiko/.test(irr.general.join() + JSON.stringify(irr.crops)));
  /* kleiner Schlag */
  assert.ok(/Kleiner Schlag/.test(A.localHints({ soil_type: 'Lehm' }, null, 1.2, items).crops.MAIZE.join()));
});

test('Klima: ohne Open-Meteo nur statische Standorthinweise, kein Fehler', async () => {
  const A = FFK.advisor;
  const items = [{ crop: 'MAIZE', sow: '2027-04-15' }, { crop: 'SPRINGBARLEY', sow: '2027-03-10' }];
  for (const bad of [null, undefined, {}, 'offline', { temp: 9, precip: 'x' }, { years: 3, last_frost: 'kaputt' }]) {
    const h = A.localHints({ soil_type: 'toniger Lehm', erosion: true }, bad, 8, items);
    assert.strictEqual(h.climate, null);
    assert.ok(/Klimawerte für diesen Schlag schätzen/.test(h.general[0]));
    assert.ok(h.general.some(x => /Schwerer Boden/.test(x)) && h.general.some(x => /Hanglage/.test(x)));
    assert.ok(/Hanglage \+ Reihenkultur/.test(h.crops.MAIZE.join()) && !/Starkregentage/.test(h.crops.MAIZE.join()));
    assert.ok(!/Spätfrost:|Spätfrostlage|Trockenheitsrisiko|Klima 20/.test(JSON.stringify(h)));
    assert.ok(/abgetrocknetem Boden/.test(h.crops.SPRINGBARLEY.join()));
  }
  assert.deepStrictEqual(norm(A.localHints(null, null, null, null)).crops, {});

  /* Über die API: Klimadaten speichern, defekte Daten im Speicher, Punkte unverändert */
  const st = new FFK.store.Store(null), api = FFK.api.create(st);
  const geom = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207]]] };
  const id = (await api.request('POST', '/api/fields', { name: 'Hang', geometry: geom })).body.id;
  await api.request('POST', `/api/fields/${id}/plan`, { previous: 'WHEAT', start: '2026-08-01' });
  const site = { soil_type: 'Lehm', erosion: true };
  let r = await api.request('POST', `/api/fields/${id}/recommend`, { site, slot: 0 });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.local.climate, null);
  const plain = st.recommendation(id, { slot: 0 });
  assert.strictEqual(plain.local, undefined);
  assert.deepStrictEqual(r.body.items.map(x => [x.crop, x.score]), plain.items.map(x => [x.crop, x.score]));
  assert.ok(r.body.items.find(x => x.crop === 'MAIZE').local.some(x => /Hanglage/.test(x)));

  r = await api.request('POST', `/api/fields/${id}/climate`, { climate: { temp: 'kaputt' } });
  assert.strictEqual(r.status, 400);
  assert.strictEqual(r.body.error, 'Klimadaten unvollständig');
  r = await api.request('POST', `/api/fields/${id}/climate`, { climate: A.climateStats(fakeDaily([2021, 2022, 2023])) });
  assert.strictEqual(r.status, 200);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(r.body.fetched));
  r = await api.request('POST', `/api/fields/${id}/recommend`, { site, slot: 0 });
  assert.strictEqual(r.body.local.climate.years, 3);
  assert.ok(r.body.items.find(x => x.crop === 'MAIZE').local.some(x => /Spätfrost/.test(x)));
  assert.deepStrictEqual(r.body.items.map(x => [x.crop, x.score]), plain.items.map(x => [x.crop, x.score]));

  st.data.fields[0].climate = { years: 'x', last_frost: [1, 'a'] };
  r = await api.request('POST', `/api/fields/${id}/recommend`, { site, slot: 0 });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.local.climate, null);
  r = await api.request('POST', `/api/fields/${id}/climate`, { climate: null });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(st.data.fields[0].climate, undefined);
  assert.strictEqual((await api.request('POST', '/api/fields/gibtsnicht/climate', { climate: null })).status, 404);
});

/* ---------- Schutz vor Datenverlust und falschen Werten ---------- */
const SQUARE = { type: 'Polygon', coordinates: [[[9.5, 50.2], [9.51, 50.2], [9.51, 50.207], [9.5, 50.207], [9.5, 50.2]]] };
const okField = o => Object.assign({ id: 'a1', name: 'A', area_ha: 5, geometry: SQUARE, kind: 'acker', plan: null, soil: [] }, o || {});

test('Zahleneingabe: Punkt und Komma als Dezimalzeichen, Tausenderpunkt nur bei ganzen Werten', () => {
  for (const [v, whole, exp] of [['4.5', false, 4.5], ['4,5', false, 4.5], ['1.200,5', false, 1200.5], ['1.200', false, 1.2], ['1.200', true, 1200],
    ['12.500', true, 12500], [' 3 ', false, 3], [24, false, 24]]) assert.strictEqual(U.parseDe(v, whole), exp, `${v} ${whole}`);
  for (const bad of ['', 'abc', '1,2,3', '1,200.5', null]) assert.ok(Number.isNaN(U.parseDe(bad)), String(bad));
});

test('Sicherung prüfen: fehlerhafte Angaben werden abgewiesen, nichts wird übernommen', async () => {
  const st = new FFK.store.Store({ fields: [okField({ name: 'Bleibt' })] }), api = FFK.api.create(st);
  const cases = {
    'Umriss fehlt': okField({ geometry: null }),
    'Umriss kaputt': okField({ geometry: { type: 'Polygon', coordinates: [[['x', 1], [2, 3], [4, 5]]] } }),
    'Fläche': okField({ area_ha: 'viel' }),
    'Name': okField({ name: 12 }),
    'Kennung': okField({ id: 'a/b' }),
    'Startdatum': okField({ plan: { target: 'WHEAT', start: 'gestern' } }),
    'Probedatum': okField({ soil: [{ date: '31.02.2026' }] }),
    'Grünlandjahr': okField({ kind: 'gruenland', plan: { year: '"><img src=x>' } }),
    'Erledigt-Datum': okField({ plan: { target: 'WHEAT', start: '2026-07-25', progress: { stubble: { done: true, done_at: 'x' } } } }),
  };
  for (const [what, field] of Object.entries(cases)) {
    const r = await api.request('POST', '/api/restore', { fields: [field] });
    assert.strictEqual(r.status, 400, what);
    assert.ok(/Nicht eingespielt/.test(r.body.error), what + ': ' + r.body.error);
  }
  for (const bad of [{ fields: [okField(), okField()] }, { fields: [], farm: { name: 'Hof', lat: 'x', lon: 9 } }, { fields: [], settings: { land: 'XX' } }]) {
    assert.strictEqual((await api.request('POST', '/api/restore', bad)).status, 400);
  }
  assert.strictEqual(st.data.fields[0].name, 'Bleibt', 'vorhandene Daten unverändert');
});

test('Sicherung prüfen: gültige und ältere Daten werden angenommen, Reparatur entfernt nur Fehlerhaftes', () => {
  const S = FFK.store;
  assert.deepStrictEqual(norm(S.inspect(FFK.demo.build(U.date(2026, 12, 16)))), []);
  assert.deepStrictEqual(norm(S.inspect({ fields: [{ id: 'x', name: 'alt', area_ha: 2, geometry: SQUARE }] })), [], 'ohne kind/plan/soil');
  const data = { fields: [okField(), okField({ id: 'b', name: 'kaputt', geometry: null }), okField({ id: 'c' })], farm: { lat: null }, settings: { land: 'ST' } };
  assert.strictEqual(S.inspect(data).length, 2);
  const fixed = S.repair(data);
  assert.deepStrictEqual(fixed.fields.map(f => f.id).join(), 'a1,c');
  assert.strictEqual(fixed.farm, null);
  assert.deepStrictEqual(norm(S.inspect(fixed)), []);
  assert.strictEqual(data.fields.length, 3, 'Original bleibt');
});

test('Datendatei übernehmen: Änderungszeitpunkt bleibt erhalten', () => {
  const st = new FFK.store.Store(null);
  st.adopt({ fields: [okField()], lastModified: '2026-05-01T00:00:00.000Z', saved_at: '2026-05-01T00:00:00.000Z' });
  assert.strictEqual(st.data.lastModified, '2026-05-01T00:00:00.000Z');
  assert.throws(() => st.adopt({ fields: [okField({ geometry: null })] }));
  assert.strictEqual(st.data.fields.length, 1);
});

function loadPersist(extra) {
  const ctx = Object.assign({ console: { error() {}, log() {} }, Math, Date, JSON, setTimeout }, extra || {});
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['util.js', 'persist.js']) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), ctx, { filename: f });
  return ctx.FFK.persist;
}

test('Datendatei: wann geschrieben, geladen oder nachgefragt wird', () => {
  const d = loadPersist().syncDecision, t1 = '2026-01-01T00:00:00.000Z', t2 = '2026-02-01T00:00:00.000Z', t3 = '2026-03-01T00:00:00.000Z';
  assert.strictEqual(d(t2, t2, t1), 'same');
  assert.strictEqual(d(t1, t2, t1), 'write', 'nur im Browser geändert');
  assert.strictEqual(d(t2, t1, t1), 'load', 'nur die Datei geändert (zweiter PC)');
  assert.strictEqual(d(t2, t3, t1), 'conflict', 'beide geändert');
  assert.strictEqual(d(t1, t2, t2), 'conflict', 'Datei durch älteren Stand ersetzt');
  assert.strictEqual(d(t1, t2, null), 'conflict', 'ohne Merker nicht raten');
  assert.strictEqual(d(t2, t1, null), 'conflict');
  assert.strictEqual(d(t1, null, null), 'load', 'neues Gerät');
  assert.strictEqual(d(null, t1, t1), 'conflict', 'Datei ohne Zeitstempel');
});

test('Sicherungsnamen: nur bekannte Arten, lesbare Bezeichnung', () => {
  const P = loadPersist();
  assert.deepStrictEqual(norm(P.backupLabel('daten-2026-12-16.json')), { date: '16.12.2026', kind: 'täglich' });
  assert.deepStrictEqual(norm(P.backupLabel('daten-2026-12-16-vor-loeschen-101112.json')), { date: '16.12.2026', kind: 'vor dem Löschen' });
  assert.strictEqual(P.backupLabel('daten-2026-12-16-vor-irgendwas-101112.json').kind, '');
});

/* Plan rechnen und die Aufgaben je Zyklus als { id: [Start, Ende] } lesen. */
const cyclesOf = d => FFK.planner.project(FFK.planner.planFrom(d));
const task = (c, id) => c.tasks.find(t => t.id === id);

test('Kleegras nach Getreide: Aussaat und erster Schnitt, danach Folgekultur ab Mitte September', () => {
  const [a, b] = cyclesOf({ previous: 'WHEAT', target: 'CLOVER', start: '2027-02-01', rotation: ['WHEAT'] });
  assert.ok(task(a, 'sow') && task(a, 'stubble'), 'Aussaat mit Bodenbearbeitung');
  assert.strictEqual(task(a, 'harvest').label, 'Erster Schnitt');
  assert.ok(!task(a, 'n1'), 'Leguminose ohne Stickstoffgabe');
  assert.strictEqual(a.year, 2027);
  assert.ok(task(b, 'stubble').start >= U.date(2027, 9, 15), 'Umbruch erst ab Mitte September');
  assert.strictEqual(b.year, 2028);
});

test('Mehrjähriger Bestand: nur Pflege, weiteres Jahr in der Folge zählt als nächstes Jahr', () => {
  const [a, b] = cyclesOf({ previous: 'CLOVER', target: 'CLOVER', start: '2026-12-01', rotation: ['CLOVER'] });
  assert.ok(!task(a, 'sow') && task(a, 'harvest'));
  assert.strictEqual(a.score, null);
  assert.deepStrictEqual(norm(a.reasons), ['Mehrjähriger Bestand wird weitergeführt.']);
  assert.ok(!task(b, 'sow'));
  assert.deepStrictEqual([a.year, b.year], [2027, 2028]);
  const [c, d] = cyclesOf({ previous: 'WHEAT', target: 'GRASS', start: '2027-02-01', rotation: ['GRASS'] });
  assert.deepStrictEqual([c.year, d.year], [2027, 2028], 'auch bei Gras mit langem Schnittfenster');
  const [only] = cyclesOf({ target: 'ALFALFA', start: '2027-02-01' });
  assert.ok(!task(only, 'sow'), 'ohne Vorfrucht wird ein vorhandener Bestand angenommen');
});

test('Herbstansaat von Gras: erster Schnitt und Stickstoff erst im Folgejahr', () => {
  const [a] = cyclesOf({ previous: 'WHEAT', target: 'GRASS', start: '2027-08-01', options: { tillage: 'direct' } });
  assert.strictEqual(U.month(task(a, 'sow').start), 8);
  assert.strictEqual(a.year, 2028);
  assert.strictEqual(U.year(task(a, 'n1').start), 2028);
});

const seasonStore = plan => new FFK.store.Store({ fields: [okField({ plan })] });

test('Anbaujahr abschließen: Kultur wird Vorfrucht, Plan beginnt neu', () => {
  const st = seasonStore({ previous: 'BARLEY', target: 'CANOLA', start: '2025-08-10', rotation: ['WHEAT', 'MAIZE'], catch_crop: 'frost',
    progress: { harvest: { done: true, done_at: '2026-07-28' } }, machines: { sow: { width: 6, speed: 8, efficiency: 80 } } });
  const id = st.data.fields[0].id;
  assert.throws(() => st.closeSeason(id, { date: '2026-07-28', next: '' }), /nächste Kultur/);
  assert.throws(() => st.closeSeason(id, { date: '2999-01-01', next: 'WHEAT' }), /Zukunft/);
  assert.throws(() => st.closeSeason(id, { date: 'gestern', next: 'WHEAT' }), /Erntedatum/);
  assert.strictEqual(st.data.fields[0].plan.target, 'CANOLA', 'nach Fehlern unverändert');
  assert.strictEqual(st.closeSeason(id, { date: '2026-07-28', next: 'WHEAT' }), true);
  const p = st.data.fields[0].plan;
  assert.deepStrictEqual([p.previous, p.target, p.start, p.catch_crop], ['CANOLA', 'WHEAT', '2026-07-28', 'none']);
  assert.deepStrictEqual(norm(p.rotation), ['MAIZE']);
  assert.deepStrictEqual(norm(p.history), [{ crop: 'BARLEY', year: 2025 }, { crop: 'CANOLA', year: 2026 }]);
  assert.deepStrictEqual(norm(p.progress), {});
  assert.ok(p.machines.sow, 'Maschinenwerte bleiben');
  assert.strictEqual(st.closeSeason('gibtsnicht', {}), false);
});

test('Anbaujahr abschließen nach Planstart im Frühjahr: Vorfrucht bleibt in der Historie', () => {
  const st = seasonStore({ previous: 'WHEAT', target: 'MAIZE', start: '2026-02-10', history: [{ crop: 'CANOLA', year: 2024 }] });
  const id = st.data.fields[0].id;
  assert.deepStrictEqual(norm(FFK.planner.history(FFK.planner.planFrom(st.data.fields[0].plan))),
    [{ crop: 'CANOLA', year: 2024 }, { crop: 'WHEAT', year: 2025 }], 'Weizen im Vorjahr geerntet');
  st.closeSeason(id, { date: '2026-10-05', next: 'WHEAT' });
  assert.deepStrictEqual(norm(st.data.fields[0].plan.history),
    [{ crop: 'CANOLA', year: 2024 }, { crop: 'WHEAT', year: 2025 }, { crop: 'MAIZE', year: 2026 }]);
});

test('Zweitfrucht: Grünroggen und Silomais im selben Jahr bleiben beide erhalten', () => {
  const st = seasonStore({ previous: 'WHEAT', target: 'GREENRYE', start: '2025-08-10' });
  const id = st.data.fields[0].id;
  st.closeSeason(id, { date: '2026-05-10', next: 'SILAGEMAIZE' });
  st.closeSeason(id, { date: '2026-09-25', next: 'WHEAT' });
  assert.deepStrictEqual(norm(st.data.fields[0].plan.history),
    [{ crop: 'WHEAT', year: 2025 }, { crop: 'GREENRYE', year: 2026 }, { crop: 'SILAGEMAIZE', year: 2026 }]);
});

test('Anbaupause zu verwandten Kulturen (Leguminosen, Kreuzblütler, Rüben)', () => {
  const C = FFK.crops.CROPS, score = FFK.crops.rotationScore;
  const [s1, r1] = score(C.WHEAT, C.FABA_BEAN, [{ crop: 'PEA', year: 2024 }], 2026);
  assert.strictEqual(s1, 30);
  assert.match(r1[0], /^Anbaupause zu verwandter Kultur nicht eingehalten: Erbsen 2024/);
  assert.strictEqual(score(C.WHEAT, C.FABA_BEAN, [{ crop: 'PEA', year: 2021 }], 2026)[0], 85, 'Abstand reicht');
  assert.strictEqual(score(C.WHEAT, C.CANOLA, [{ crop: 'MUSTARD', year: 2025 }], 2027)[0], 30, 'Senf vor Raps');
  assert.strictEqual(score(C.WHEAT, C.SUGARBEET, [{ crop: 'SPINACH', year: 2025 }], 2027)[0], 30, 'Spinat vor Rüben');
  assert.strictEqual(score(C.WHEAT, C.ALFALFA, [{ crop: 'CLOVER_GREEN', year: 2024 }], 2026)[0], 30, 'Klee vor Luzerne');
  assert.strictEqual(score(C.WHEAT, C.WHEAT, [], 2026)[0], 5, 'gleiche Kultur bleibt strenger');
});

test('Jahr abschließen beim Grünland', () => {
  const st = new FFK.store.Store({ fields: [okField({ kind: 'gruenland', plan: { year: 2026, use: 'wiese', progress: { mow1: { done: true } } } })] });
  st.closeSeason(st.data.fields[0].id, {});
  assert.strictEqual(st.data.fields[0].plan.year, 2027);
  assert.deepStrictEqual(norm(st.data.fields[0].plan.progress), {});
});

test('GLÖZ-7-Hinweis: nur bei nachweislich wiederholter Hauptkultur', () => {
  const notes = d => { const plan = FFK.planner.planFrom(d); return FFK.gloez.notes(plan, FFK.planner.project(plan)).map(n => n === null ? 0 : n.includes('in Folge') ? 3 : 2); };
  const at = { start: '2026-08-10' };
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'WHEAT', target: 'WHEAT', rotation: ['WHEAT'] })), [2, 3]);
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'MAIZE', target: 'SILAGEMAIZE' })), [2], 'Silo- und Körnermais sind dieselbe Kultur');
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'MAIZE', target: 'MAIZE', history: [{ crop: 'SILAGEMAIZE', year: 2025 }] })), [3]);
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'CANOLA', target: 'WHEAT', history: [{ crop: 'WHEAT', year: 2025 }] })), [0], 'dazwischen gewechselt');
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'BARLEY', target: 'SPRINGBARLEY' })), [0], 'Winter- und Sommerform zählen getrennt');
  for (const c of ['CLOVER', 'ALFALFA', 'RYE', 'SPINACH', 'GRASS']) assert.deepStrictEqual(norm(notes({ ...at, previous: c, target: c })), [0], c);
  /* § 18 Abs. 3 GAPKondV nimmt nur feinkörnige Leguminosen aus; Körnerleguminosen zählen. */
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'FABA_BEAN', target: 'FABA_BEAN', history: [{ crop: 'FABA_BEAN', year: 2025 }] })), [3], 'Ackerbohne');
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'PEA', target: 'PEA' })), [2], 'Erbse');
  assert.deepStrictEqual(norm(notes({ ...at, previous: 'PEA', target: 'WINTERPEA' })), [0], 'Winter- und Sommererbse zählen getrennt');
  /* Zwischenfrucht als Vorfrucht: die Hauptkultur aus der Historie zählt. */
  assert.deepStrictEqual(norm(notes({ start: '2025-08-10', previous: 'MUSTARD', target: 'WHEAT', history: [{ crop: 'WHEAT', year: 2025 }] })), [2], 'Senf dazwischen');
  const st = seasonStore({ previous: 'WHEAT', target: 'WHEAT', start: '2026-08-10' });
  assert.match(st.detail(st.data.fields[0].id).cycles[0].gloez, /§ 18 Abs\. 2/);
});

test('Anstehende Arbeiten: Zeitfenster, Überfälliges, Vorschau, Abschließen', () => {
  const today = U.date(2027, 3, 1);
  const st = seasonStore({ previous: 'CANOLA', target: 'WHEAT', start: '2026-09-01', progress: {} });
  const a = st.agenda(14, today);
  assert.strictEqual(a.today, '2027-03-01');
  const late = a.items.filter(x => x.overdue), soon = a.items.filter(x => !x.overdue);
  assert.ok(late.some(x => x.task_id === 'sow'), 'nicht abgehakte Aussaat ist überfällig');
  assert.ok(late.every(x => !x.optional && !x.forecast && x.finish < a.today));
  assert.ok(soon.some(x => x.task_id === 'n1'), 'Düngung im März steht an');
  assert.ok(soon.every(x => x.finish >= a.today && x.start <= '2027-03-15'));
  assert.ok(a.items.findIndex(x => !x.overdue) === late.length, 'Überfälliges steht oben');
  assert.strictEqual(a.close.length, 0);
  const id = st.data.fields[0].id;
  st.mark(id, 'sow', true);
  assert.ok(!st.agenda(14, today).items.some(x => x.task_id === 'sow' && !x.forecast), 'Erledigtes verschwindet');
  st.mark(id, 'harvest', true);
  assert.strictEqual(st.agenda(14, today).close.length, 1);
});

test('Maschinen des Betriebs: gelten für alle Schläge, Wert am Schlag hat Vorrang', () => {
  const plan = { previous: 'CANOLA', target: 'WHEAT', start: '2026-09-01' };
  const st = new FFK.store.Store({ fields: [okField({ id: 'a', plan: { ...plan } }), okField({ id: 'b', plan: { ...plan } })] });
  const sow = id => st.detail(id).cycles[0].tasks.find(t => t.id === 'sow');
  const base = sow('a').hours;
  st.setSettings({ machines: { sow: { width: '8', speed: 10, efficiency: 80 }, roll: { width: 0, speed: 1, efficiency: 1 }, quatsch: { width: 1, speed: 1, efficiency: 80 } } });
  assert.deepStrictEqual(Object.keys(st.settings().machines), ['sow'], 'Unbrauchbares fällt weg');
  assert.ok(Math.abs(sow('a').hours - base / 2) < 0.02 && sow('b').hours === sow('a').hours);
  assert.ok(st.setMachine('a', 'sow', { width: 4, speed: 10, efficiency: 80 }));
  assert.ok(sow('a').hours === base && sow('b').hours !== base, 'eigener Wert nur an diesem Schlag');
  assert.ok(st.setMachine('a', 'sow', { width: 2, speed: 10, efficiency: 80, farm: true, kind: 'sow' }));
  assert.strictEqual(sow('a').machine.width, 2);
  assert.strictEqual(sow('b').machine.width, 2);
  st.setMachine('a', 'n1', { width: 30, speed: 12, efficiency: 80, farm: true, kind: 'mineral' });
  assert.deepStrictEqual(Object.keys(st.settings().machines).sort(), ['K', 'Mg', 'N', 'P', 'mineral', 'sow'], 'Düngerstreuer gilt für alle Dünger');
  st.setSettings({ eco: true });
  assert.ok(st.settings().machines.sow, 'andere Angaben lassen die Maschinen stehen');
  st.setSettings({ machines: {} });
  assert.ok(!st.settings().machines && sow('b').hours === base);
});

(async () => {
  let bad = 0;
  for (const [name, fn] of own) {
    try { await fn(); console.log('✓ ' + name); } catch (e) { bad++; console.log('✗ ' + name + '\n  ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n  ')); }
  }
  console.log(`Eigene Tests: ${own.length - bad}/${own.length} bestanden.`);
  process.exit(failures || bad ? 1 : 0);
})();
