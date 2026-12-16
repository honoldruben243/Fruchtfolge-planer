/* Gemeinsames für Tests und Aktualisierung der Testwerte: Rechenkern laden und die gespeicherten Szenarien rechnen. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const APP = path.join(__dirname, '..', 'app', 'js');
const CORE = ['util.js', 'data.js', 'crops.js', 'planner.js', 'gloez.js', 'grassland.js', 'regions.js', 'workload.js', 'advisor.js', 'geo.js', 'store.js', 'api.js', 'demo.js'];
const REFERENCE = path.join(__dirname, 'reference.json.gz');

function loadCore(withProj4) {
  const ctx = { console, URLSearchParams, Uint8Array, Math, Date, JSON, crypto: require('crypto').webcrypto };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  if (withProj4) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'vendor', 'proj4', 'proj4.js'), 'utf8'), ctx);
  for (const f of CORE) vm.runInContext(fs.readFileSync(path.join(APP, f), 'utf8'), ctx, { filename: f });
  return ctx.FFK;
}
const norm = x => JSON.parse(JSON.stringify(x));

const readReference = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(REFERENCE)).toString('utf8'));
const writeReference = ref => fs.writeFileSync(REFERENCE, zlib.gzipSync(JSON.stringify(ref), { level: 9 }));

/* Ergebnisse eines Szenarios über die Datenhaltung. */
function runCase(FFK, c) {
  const st = new FFK.store.Store(JSON.parse(JSON.stringify(c.data)));
  const out = { overview: st.overview(), settings: st.settings(), detail: st.detail(c.fid) };
  if (!c.grass) {
    out.suggest_count = c.out.suggest_count;
    out.suggestion = st.suggestion(c.fid, c.out.suggest_count);
    out.slot = c.out.slot;
    out.recommend = st.recommendation(c.fid, { slot: c.out.slot });
  }
  out.workload_year = c.out.workload_year;
  out.workload = st.workload(c.out.workload_year);
  return norm(out);
}

/* Einzelfunktionen: jeweils [Eingabe…, erwartetes Ergebnis]. */
function runUnits(FFK, units) {
  const errOr = fn => { try { return { ok: fn() }; } catch (e) { return { error: e.message }; } };
  const U = FFK.util;
  return norm({
    parse_md: units.parse_md.map(([s]) => [s, FFK.regions.parseMd(s)]),
    clean_settings: units.clean_settings.map(([b]) => [b, errOr(() => FFK.store.cleanSettings(b, {}))]),
    clean_sample: units.clean_sample.map(([b]) => [b, errOr(() => FFK.store.cleanSample(b))]),
    clean_site: units.clean_site.map(([b]) => [b, errOr(() => FFK.advisor.cleanSite(b))]),
    fmt: units.fmt.map(([x, d]) => [x, d, U.fmtDe(x, d)]),
    round: units.round.map(([x, d]) => [x, d, U.round(x, d)]),
  });
}

module.exports = { APP, loadCore, norm, readReference, writeReference, runCase, runUnits };
