/* Datenhaltung und Service-Funktionen für die Oberfläche (Port von ffk/store.py).
   Die Daten liegen im Speicher; `onSave(data)` schreibt sie weg (Browser-Speicher, Datendatei). */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util, VE = FFK.ValueError;
  const { CROPS, GROUP_NAMES } = FFK.crops;
  const P = FFK.planner, GR = FFK.grassland, A = FFK.advisor, R = FFK.regions, W = FFK.workload, GEO = FFK.geo, GZ = FFK.gloez;

  const SOIL_TYPES = A.SOIL_ORDER.slice();
  const FARM_FLAGS = ['eco', 'biogas', 'forage', 'c_beet', 'c_potato', 'c_veg'];
  const N_LIMIT = 170;

  function num(v, lo, hi, what) {
    if (v === null || v === undefined || v === '') return null;
    let x;
    try { x = U.pyFloat(U.pyStr(v).replace(/,/g, '.')); } catch (e) { throw new VE(`${what}: keine Zahl`); }
    if (!(lo <= x && x <= hi) || x !== x) throw new VE(`${what}: Wert außerhalb ${lo}–${hi}`);
    return x;
  }
  const get = (o, k, def) => U.has(o, k) ? o[k] : def;
  const str = (v, n) => U.pyStr(v).slice(0, n);

  function cleanSample(b) {
    let d;
    try { d = U.fromIso(U.pyStr(get(b, 'date', ''))); } catch (e) { throw new VE('Datum der Probe fehlt oder ist ungültig'); }
    if (d > U.today()) throw new VE('Das Datum der Probe liegt in der Zukunft');
    const s = {
      date: U.iso(d), lab: str(get(b, 'lab', ''), 80), soil_type: str(get(b, 'soil_type', ''), 40),
      ph: num(b.ph, 3, 9, 'pH'), humus: num(b.humus, 0, 100, 'Humus'),
      lime_need: num(b.lime_need, 0, 300, 'Kalkbedarf'),
      p_val: num(b.p_val, 0, 1000, 'P-Gehalt'), k_val: num(b.k_val, 0, 1000, 'K-Gehalt'),
      mg_val: num(b.mg_val, 0, 1000, 'Mg-Gehalt'), note: str(get(b, 'note', ''), 200),
    };
    for (const k of ['p', 'k', 'mg']) {
      const c = U.truthy(b[k + '_class']) ? U.pyStr(b[k + '_class']).toUpperCase() : '';
      if (c && !U.has(P.CLASS_TXT, c)) throw new VE('Gehaltsklasse muss A–E sein');
      s[k + '_class'] = c || null;
    }
    return s;
  }

  function cleanSettings(b, old) {
    const land = U.pyStr(get(b, 'land', get(old, 'land', '')));
    if (land && !U.has(R.LAENDER, land)) throw new VE('Unbekanntes Bundesland');
    const shift = {};
    for (const k of ['shift_start', 'shift_end', 'red_start', 'red_end']) {
      const v = get(b, k, get(old, k, ''));
      const raw = (U.truthy(v) ? U.pyStr(v) : '').trim();
      const md = raw ? R.parseMd(raw) : null;
      if (raw && md === null) throw new VE('Sperrfristverschiebung: Datum als TT.MM. angeben');
      shift[k] = md ? `${String(md[0]).padStart(2, '0')}-${String(md[1]).padStart(2, '0')}` : '';
    }
    const animals = [];
    const src = get(b, 'animals', get(old, 'animals', []));
    for (const a of (Array.isArray(src) ? src : []).slice(0, 30)) {
      if (!U.isObj(a)) continue;
      const name = U.pyStr(get(a, 'name', '')).trim().slice(0, 40);
      if (!name) continue;
      animals.push({ name, count: num(a.count, 0, 1000000, 'Anzahl') || 0, n_per_animal: num(a.n_per_animal, 0, 5000, 'kg N je Tier und Jahr') || 0 });
    }
    const out = { land, ...shift };
    for (const k of FARM_FLAGS) out[k] = U.truthy(get(b, k, get(old, k, false)));
    out.animals_enabled = U.truthy(get(b, 'animals_enabled', get(old, 'animals_enabled', false)));
    out.animals = animals;
    /* Maschinen des Betriebs je Arbeitsart; unbrauchbare Einträge fallen weg. */
    const park = {}, machines = get(b, 'machines', get(old, 'machines', {}));
    if (U.isObj(machines)) {
      for (const kind of Object.keys(W.DEFAULTS)) {
        const v = U.has(machines, kind) ? machines[kind] : null;
        if (U.truthy(v) && W.valid(v)) park[kind] = { width: W.toFloat(v.width), speed: W.toFloat(v.speed), efficiency: W.toFloat(v.efficiency) };
      }
    }
    if (Object.keys(park).length) out.machines = park;
    return out;
  }

  function newId() {
    const a = new Uint8Array(5);
    (G.crypto && G.crypto.getRandomValues ? G.crypto.getRandomValues(a) : a.forEach((_, i) => { a[i] = Math.floor(Math.random() * 256); }));
    return Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
  }

  /* --- Prüfung eines Datenbestands (Sicherung, Datendatei, Browser-Speicher) --- */
  const isCoord = (lon, lat) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;
  const isIso = v => { try { U.fromIso(v); return true; } catch (e) { return false; } };
  function geometryOk(g) {
    if (!U.isObj(g) || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return false;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return Array.isArray(polys) && polys.length > 0 && polys.every(p => Array.isArray(p) && p.length > 0 &&
      p.every(r => Array.isArray(r) && r.length >= 3 && r.every(c => Array.isArray(c) && isCoord(c[0], c[1]))));
  }
  function fieldProblem(f, ids) {
    if (!U.isObj(f)) return 'kein Schlag';
    if (typeof f.id !== 'string' || !/^[^/?#\s]+$/.test(f.id)) return 'Kennung fehlt oder ist ungültig';
    if (ids.has(f.id)) return 'Kennung ist doppelt vergeben';
    ids.add(f.id);
    if (typeof f.name !== 'string') return 'Name fehlt';
    if (!Number.isFinite(f.area_ha) || f.area_ha < 0) return 'Fläche ist keine Zahl';
    if (!geometryOk(f.geometry)) return 'Umriss fehlt oder ist ungültig';
    if (f.kind && f.kind !== 'acker' && f.kind !== 'gruenland') return 'unbekannte Nutzung';
    if (f.plan && !U.isObj(f.plan)) return 'Plan ist ungültig';
    if (f.site && !U.isObj(f.site)) return 'Standortangaben sind ungültig';
    if (f.soil && !(Array.isArray(f.soil) && f.soil.every(s => U.isObj(s) && (!s.date || isIso(s.date))))) return 'Bodenproben sind ungültig';
    /* Probeweise durchrechnen: was hier scheitert, würde später die Oberfläche anhalten. */
    try {
      const st = new Store({ fields: [JSON.parse(JSON.stringify(f))] });
      st.overview();
      st.detail(f.id);
      st.workload(U.year(U.today()));
    } catch (e) {
      return 'Plan nicht lesbar' + (e instanceof VE ? ` (${e.message})` : '');
    }
    return null;
  }
  /* Liste der Probleme, leer = alles lesbar. `index` = Position des Schlags, `key` = betroffener Abschnitt. */
  function inspect(data) {
    if (!U.isObj(data) || !Array.isArray(data.fields)) return [{ index: null, reason: 'Keine gültige Sicherung des Fruchtfolge-Planers' }];
    const out = [], ids = new Set();
    data.fields.forEach((f, index) => {
      const reason = fieldProblem(f, ids);
      if (reason) out.push({ index, name: U.isObj(f) && typeof f.name === 'string' ? f.name : '', reason });
    });
    if (U.truthy(data.farm) && !(U.isObj(data.farm) && isCoord(data.farm.lon, data.farm.lat))) {
      out.push({ index: null, key: 'farm', reason: 'Hofstelle ohne gültige Position' });
    }
    if (U.truthy(data.settings)) {
      try {
        if (!U.isObj(data.settings)) throw new VE('kein Objekt');
        cleanSettings({}, data.settings);
      } catch (e) {
        out.push({ index: null, key: 'settings', reason: 'Betriebsangaben ungültig (' + e.message + ')' });
      }
    }
    return out;
  }
  const problemText = p => p.index === null ? p.reason : `Schlag ${p.index + 1}${p.name ? ` „${p.name.slice(0, 40)}“` : ''}: ${p.reason}`;
  /* Kopie ohne die fehlerhaften Schläge bzw. Abschnitte (für den Notfall-Start). */
  function repair(data) {
    const problems = inspect(data);
    const bad = new Set(problems.filter(p => p.index !== null).map(p => p.index));
    const out = Object.assign({}, data, { fields: data.fields.filter((_, i) => !bad.has(i)) });
    if (problems.some(p => p.key === 'farm')) out.farm = null;
    if (problems.some(p => p.key === 'settings')) out.settings = {};
    return out;
  }

  function checkData(data) {
    const problems = inspect(data);
    if (problems.length) {
      if (problems[0].index === null && !problems[0].key) throw new VE(problems[0].reason);
      const more = problems.length - 1;
      throw new VE(`Nicht eingespielt – ungültige Angaben. ${problemText(problems[0])}${more ? ` (weitere Probleme: ${more})` : ''}.`);
    }
    return { fields: data.fields, farm: U.has(data, 'farm') ? data.farm : null, settings: U.truthy(data.settings) ? data.settings : {} };
  }

  /* Alte Ankreuzoption „Zwischenfrucht einplanen“ (options.cover) in die Zwischenfrucht-Auswahl übernehmen:
     als abfrierende Zwischenfrucht vor der Hauptkultur. Der Rechenkern versteht die alte Angabe weiterhin,
     die Oberfläche bietet sie nicht mehr an. Gibt die Zahl der Schläge zurück. */
  function migrateCover(data) {
    let n = 0;
    for (const f of (U.isObj(data) && Array.isArray(data.fields)) ? data.fields : []) {
      const p = U.isObj(f) ? f.plan : null;
      if ((f.kind || 'acker') !== 'acker' || !U.isObj(p) || !U.isObj(p.options) || !U.truthy(p.options.cover)) continue;
      if (P.catchCropOf(p.catch_crop) === 'none') p.catch_crop = 'frost';
      p.options.cover = false;
      n++;
    }
    return n;
  }

  class Store {
    constructor(data, onSave) {
      this.data = { fields: [], farm: null, settings: {} };
      if (U.isObj(data)) Object.assign(this.data, data);
      if (!Array.isArray(this.data.fields)) this.data.fields = [];
      this.onSave = onSave || null;
    }
    save() { if (this.onSave) this.onSave(this.data); }

    exportJson() { return JSON.stringify(this.data, null, 1); }
    replace(data) {
      const clean = checkData(data);
      this.data = clean;
      this.save();
      return clean.fields.length;
    }

    /* Stand aus der Datendatei übernehmen: Änderungszeitpunkt bleibt, es ist keine neue Änderung. */
    adopt(data) {
      const clean = checkData(data);
      for (const k of ['lastModified', 'saved_at']) if (data[k]) clean[k] = data[k];
      this.data = clean;
      return clean.fields.length;
    }

    /* --- Hofstelle --- */
    setFarm(name, lat, lon) {
      lat = num(lat, -90, 90, 'Breite');
      lon = num(lon, -180, 180, 'Länge');
      if (lat === null || lon === null) throw new VE('Position fehlt');
      this.data.farm = { name: U.pyStr(U.truthy(name) ? name : 'Hofstelle').slice(0, 80), lat, lon };
      this.save();
      return this.data.farm;
    }

    /* --- Betrieb --- */
    settings() {
      const st = cleanSettings({}, this.data.settings || {});
      const totalN = st.animals_enabled ? st.animals.reduce((s, a) => s + a.count * a.n_per_animal, 0) : 0;
      const lf = this.data.fields.reduce((s, f) => s + f.area_ha, 0);
      const perHa = lf ? totalN / lf : null;
      st.herd = { total_n: U.round(totalN), lf_ha: U.round(lf, 2), n_per_ha: perHa !== null ? U.round(perHa, 1) : null,
        limit: N_LIMIT, over: !!(perHa !== null && perHa > N_LIMIT) };
      return st;
    }
    setSettings(body) {
      this.data.settings = cleanSettings(body, this.data.settings || {});
      this.save();
      return this.settings();
    }
    setFlags(fid, red) {
      const f = this.field(fid);
      if (!f) return false;
      f.red = U.truthy(red);
      this.save();
      return true;
    }
    annotated(f, plan) {
      const cycles = this.cyclesOf(f, plan);
      const st = cleanSettings({}, this.data.settings || {});
      const red = U.truthy(f.red);
      const a = R.parseMd(st[red ? 'red_start' : 'shift_start']), b = R.parseMd(st[red ? 'red_end' : 'shift_end']);
      const shift = a && b ? { start: a, end: b } : null;
      R.annotate(cycles, f.kind || 'acker', red, shift, st.land);
      return cycles;
    }

    /* --- Felder --- */
    field(fid) { return this.data.fields.find(f => f.id === fid) || null; }
    newField(name, area, geometry) { return { id: newId(), name, area_ha: area, geometry, kind: 'acker', plan: null, soil: [] }; }
    addFields(fields) {
      for (const f of fields) {
        const nf = this.newField(f.name, f.area_ha, f.geometry);
        const place = U.truthy(f.place) ? U.pyStr(f.place).trim().slice(0, 80) : '';
        if (place) nf.place = place;
        this.data.fields.push(nf);
      }
      this.save();
      return fields.length;
    }
    addDrawn(name, geometry) {
      const g = GEO.cleanGeometry(geometry);
      const f = this.newField(U.pyStr(name).trim().slice(0, 80) || `Feld ${this.data.fields.length + 1}`, GEO.areaOf(g), g);
      this.data.fields.push(f);
      this.save();
      return { id: f.id, area_ha: f.area_ha };
    }
    setGeometry(fid, geometry) {
      const g = GEO.cleanGeometry(geometry);
      const f = this.field(fid);
      if (!f) return null;
      f.geometry = g;
      f.area_ha = GEO.areaOf(g);
      this.save();
      return f.area_ha;
    }
    deleteField(fid) {
      const before = this.data.fields.length;
      this.data.fields = this.data.fields.filter(f => f.id !== fid);
      this.save();
      return this.data.fields.length < before;
    }
    renameField(fid, name, area, place) {
      const f = this.field(fid);
      if (!f) return false;
      f.name = U.pyStr(name).slice(0, 80) || f.name;
      /* Ort/Gemarkung: nur wenn mitgeschickt; leer löscht ihn. */
      if (place !== undefined) {
        const pl = place === null ? '' : U.pyStr(place).trim().slice(0, 80);
        if (pl) f.place = pl; else delete f.place;
      }
      if (area !== null && area !== undefined && area !== '') {
        const x = W.toFloat(area);
        if (x > 0 && x < 100000) f.area_ha = x;
      }
      this.save();
      return true;
    }
    setKind(fid, kind) {
      if (kind !== 'acker' && kind !== 'gruenland') throw new VE('Unbekannte Nutzung');
      const f = this.field(fid);
      if (!f) return false;
      if ((f.kind || 'acker') !== kind) {
        f.kind = kind;
        f.plan = null;
        this.save();
      }
      return true;
    }

    /* --- Bodenproben --- */
    addSample(fid, body) {
      const s = cleanSample(body);
      const f = this.field(fid);
      if (!f) return false;
      if (!Array.isArray(f.soil)) f.soil = [];
      f.soil.push(s);
      f.soil.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      this.save();
      return true;
    }
    deleteSample(fid, index) {
      const f = this.field(fid);
      if (!f || !(index >= 0 && index < (f.soil || []).length)) return false;
      f.soil.splice(index, 1);
      this.save();
      return true;
    }

    /* --- Standort und Empfehlung --- */
    setSite(fid, body) {
      const s = A.cleanSite(body);
      const f = this.field(fid);
      if (!f) return null;
      f.site = s;
      this.save();
      return s;
    }
    farmFlags() {
      const st = cleanSettings({}, this.data.settings || {});
      const o = {};
      for (const k of FARM_FLAGS) o[k] = st[k];
      return o;
    }
    hasSite(f) {
      const s = f.site || {};
      return Object.values(s).some(v => !(v === null || v === undefined || v === '' || v === false || v === 0));
    }
    /* Klimakennwerte (Open-Meteo) am Schlag speichern; null bzw. leer entfernt sie. */
    setClimate(fid, climate) {
      const f = this.field(fid);
      if (!f) return null;
      if (climate === null || climate === undefined) {
        delete f.climate;
        this.save();
        return {};
      }
      const c = A.cleanClimate(climate);
      if (!c) throw new VE('Klimadaten unvollständig');
      if (!c.fetched) c.fetched = U.iso(U.today());
      f.climate = c;
      this.save();
      return c;
    }
    /* Standort- und Klimahinweise zu einer Empfehlung (rec aus recommendation). Fehlende oder defekte
       Klimadaten führen nur zu statischen Hinweisen, nie zu einem Fehler. */
    localHints(fid, rec) {
      const f = this.field(fid);
      if (!f || !rec) return null;
      let c = null;
      try { c = A.cleanClimate(f.climate); } catch (e) { c = null; }
      return A.localHints(rec.site, c, f.area_ha, rec.items);
    }
    recommendation(fid, body, opts) {
      body = body || {};
      const f = this.field(fid);
      if (!f) return null;
      if ((f.kind || 'acker') !== 'acker') throw new VE('Empfehlung nur für Ackerflächen (Dauergrünland hat keine Fruchtfolge)');
      if (U.has(body, 'site')) this.setSite(fid, body.site || {});
      const plan = P.planFrom(Object.assign({}, f.plan || {}, body.plan || {}));
      plan.soil = this.latestSoil(f);
      let slot = Math.max(0, Math.min(3, U.pyInt(U.truthy(body.slot) ? body.slot : 0)));
      slot = Math.min(slot, plan.rotation.length + 1);
      const res = A.recommend(plan, f.site, this.farmFlags(), U.truthy(f.red), slot, plan.soil);
      /* Zwischenfrucht steht zwischen Vorfrucht und Hauptkultur: Hinweise nur für Position 0. */
      if (slot === 0 && plan.catch_crop !== 'none') {
        const hints = P.catchCropHints(plan.catch_crop, res.site, CROPS[plan.target] || null);
        const first = CROPS[plan.target] ? P.project(plan, [])[0] : null;
        const planned = !!(first && P.find(first.tasks, 'ccEnd'));
        if (first && !planned) hints.unshift(...first.warnings.filter(w => w.startsWith('Zwischenfrucht')));
        res.catch_crop = { key: plan.catch_crop, title: P.CATCH_CROPS[plan.catch_crop], planned, hints };
      }
      if (opts && opts.local) {
        const loc = this.localHints(fid, res);
        res.local = { hints: loc.general, climate: loc.climate };
        for (const it of res.items) it.local = loc.crops[it.crop] || [];
      }
      return res;
    }
    latestSoil(f) { const s = f.soil || []; return s.length ? s[s.length - 1] : null; }

    /* --- Pläne --- */
    planOf(f) {
      if (!U.truthy(f.plan)) return null;
      const plan = f.kind === 'gruenland' ? GR.grassFrom(f.plan) : P.planFrom(f.plan);
      plan.soil = this.latestSoil(f);
      plan.park = cleanSettings({}, this.data.settings || {}).machines || {};
      return plan;
    }
    cyclesOf(f, plan) { return f.kind === 'gruenland' ? GR.projectGrass(plan) : P.project(plan); }
    setPlan(fid, body) {
      const f = this.field(fid);
      if (!f) return null;
      const old = f.plan || {};
      let plan, json;
      if (f.kind === 'gruenland') {
        plan = GR.grassFrom(Object.assign({}, old, body));
        if (old.year !== plan.year && !U.has(body, 'progress')) plan.progress = {};
        json = GR.grassJson(plan);
      } else {
        plan = P.planFrom(Object.assign({}, old, body));
        const same = old.target === plan.target && (old.previous === undefined ? null : old.previous) === plan.previous && old.start === U.iso(plan.start);
        if (!same && !U.has(body, 'progress')) plan.progress = {};
        json = P.planJson(plan);
      }
      f.plan = json;
      this.save();
      return plan;
    }
    /* Anbaujahr abschließen: Die Kultur wird zur Vorfrucht, der Arbeitsplan beginnt neu. */
    closeSeason(fid, body) {
      body = body || {};
      const f = this.field(fid);
      if (!f || !U.truthy(f.plan)) return false;
      if (f.kind === 'gruenland') {
        const plan = GR.grassFrom(f.plan);
        plan.year += 1;
        plan.progress = {};
        f.plan = GR.grassJson(plan);
      } else {
        const plan = P.planFrom(f.plan);
        if (!U.has(CROPS, plan.target)) throw new VE('Es ist keine Kultur geplant, die abgeschlossen werden kann');
        const next = U.pyStr(get(body, 'next', ''));
        if (!U.has(CROPS, next)) throw new VE('Bitte die nächste Kultur wählen');
        let date;
        try { date = U.fromIso(U.pyStr(get(body, 'date', ''))); } catch (e) { throw new VE('Erntedatum fehlt oder ist ungültig'); }
        if (date > U.today()) throw new VE('Das Erntedatum liegt in der Zukunft');
        plan.history = P.cleanHistory(P.history(plan).concat([{ crop: plan.target, year: U.year(date) }]));
        plan.previous = plan.target;
        plan.target = next;
        if (plan.rotation[0] === next) plan.rotation = plan.rotation.slice(1);
        plan.start = date;
        plan.progress = {};
        plan.catch_crop = 'none';
        f.plan = P.planJson(plan);
      }
      this.save();
      return true;
    }
    mark(fid, taskId, done, skipped) {
      const f = this.field(fid);
      if (!f || !U.truthy(f.plan)) return false;
      if (!U.isObj(f.plan.progress)) f.plan.progress = {};
      const p = f.plan.progress;
      if (!U.isObj(p[taskId])) p[taskId] = {};
      const e = p[taskId];
      if (done !== null && done !== undefined) {
        e.done = U.truthy(done);
        e.done_at = U.truthy(done) ? U.iso(U.today()) : null;
        if (U.truthy(done)) e.skipped = false;
      }
      if (skipped !== null && skipped !== undefined) {
        e.skipped = U.truthy(skipped);
        if (U.truthy(skipped)) e.done = false;
      }
      this.save();
      return true;
    }
    setMachine(fid, taskId, v) {
      if (!W.valid(v)) return false;
      const f = this.field(fid);
      if (!f || !U.truthy(f.plan)) return false;
      const values = { width: W.toFloat(v.width), speed: W.toFloat(v.speed), efficiency: W.toFloat(v.efficiency) };
      if (!U.isObj(f.plan.machines)) f.plan.machines = {};
      /* „Für alle Schläge“: Wert gehört dann zum Betrieb, der eigene Wert an diesem Schlag entfällt. */
      const group = U.truthy(v.farm) ? W.groupOf(U.pyStr(get(v, 'kind', ''))) : null;
      if (group) {
        const park = Object.assign({}, this.settings().machines);
        for (const kind of group) park[kind] = values;
        this.data.settings = cleanSettings({ machines: park }, this.data.settings || {});
        delete f.plan.machines[taskId];
      } else {
        f.plan.machines[taskId] = values;
      }
      this.save();
      return true;
    }

    /* --- Anstehende Arbeiten --- */
    /* Offene Arbeiten aller Schläge, die überfällig sind oder in den nächsten `days` Tagen anstehen.
       `close`: Schläge, deren Anbaujahr abgeschlossen werden kann. */
    agenda(days, today) {
      today = today === undefined ? U.today() : today;
      const items = [], close = [];
      for (const f of this.data.fields) {
        const plan = this.planOf(f);
        if (!plan) continue;
        const grass = f.kind === 'gruenland';
        this.annotated(f, plan).forEach(c => {
          if (!c.forecast && (grass ? c.year < U.year(today) : c.tasks.some(t => t.id === 'harvest' && t.done))) close.push({ field: f.id, name: f.name });
          for (const t of c.tasks) {
            if (t.done || t.skipped || t.kind === 'advisory') continue;
            /* Überfällig nur im laufenden Plan und nur für Arbeiten, die nicht bloß bei Bedarf anfallen. */
            const overdue = !c.forecast && !t.optional && t.finish < today;
            if (!overdue && !(t.start <= today + days && t.finish >= today)) continue;
            const v = W.machineValues(plan, t);
            items.push({ field: f.id, name: f.name, task_id: t.id, label: t.label, start: U.iso(t.start), finish: U.iso(t.finish),
              overdue, forecast: c.forecast, optional: t.optional, crop: grass ? 'Dauergrünland' : CROPS[c.crop].title,
              hours: v && f.area_ha ? U.round(W.hours(f.area_ha, v), 2) : null, note: t.note });
          }
        });
      }
      /* Überfälliges zuerst, dann nach Beginn; im Fenster Begonnenes zählt ab heute. */
      const key = x => x.overdue ? x.finish : (x.start < U.iso(today) ? U.iso(today) : x.start);
      items.sort((a, b) => (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) || key(a).localeCompare(key(b)) ||
        a.finish.localeCompare(b.finish) || a.name.localeCompare(b.name, 'de', { numeric: true }));
      return { days, today: U.iso(today), items, close };
    }

    /* --- Ausgabe --- */
    overview() {
      const farm = this.data.farm;
      return this.data.fields.map(f => {
        const plan = this.planOf(f);
        const kind = f.kind || 'acker';
        const [lon, lat] = GEO.centroid(f.geometry);
        const o = { id: f.id, name: f.name, area_ha: f.area_ha, geometry: f.geometry, kind,
          target: plan ? (kind === 'acker' ? plan.target : 'GRUENLAND') : null,
          has_site: this.hasSite(f),
          km: farm ? U.round(GEO.km(farm.lon, farm.lat, lon, lat), 1) : null };
        /* Nur wenn vorhanden. */
        if (U.truthy(f.place)) o.place = U.pyStr(f.place);
        return o;
      });
    }
    detail(fid) {
      const f = this.field(fid);
      if (!f) return null;
      const plan = this.planOf(f);
      const kind = f.kind || 'acker';
      const res = { id: f.id, name: f.name, area_ha: f.area_ha, kind, red: U.truthy(f.red), site: f.site || {},
        plan: f.plan === undefined ? null : f.plan, soil: f.soil || [], cycles: [] };
      if (plan) {
        const grass = kind === 'gruenland';
        const cycles = this.annotated(f, plan);
        const gloez = grass ? [] : GZ.notes(plan, cycles);
        for (const [i, c] of cycles.entries()) {
          const tasks = c.tasks.map(t => {
            const j = P.taskJson(t);
            const v = W.machineValues(plan, t);
            j.machine = v;
            j.hours = v && f.area_ha ? U.round(W.hours(f.area_ha, v), 2) : null;
            return j;
          });
          const title = grass ? `Dauergrünland – ${GR.USES[plan.use]}` : CROPS[c.crop].title;
          const cycle = { crop: c.crop, title, year: c.year, score: c.score, reasons: c.reasons, warnings: c.warnings, tasks, forecast: c.forecast };
          if (gloez[i]) cycle.gloez = gloez[i];
          res.cycles.push(cycle);
        }
      }
      return res;
    }
    suggestion(fid, count) {
      const f = this.field(fid);
      const plan = f && (f.kind || 'acker') === 'acker' ? this.planOf(f) : null;
      if (!plan) return null;
      if (this.hasSite(f)) {
        const [site] = A.effectiveSite(f.site, plan.soil);
        return P.suggest(plan, count, A.scorerFor(site, this.farmFlags(), U.truthy(f.red)));
      }
      return P.suggest(plan, count);
    }
    workload(year) {
      const months = {};
      for (let m = 1; m <= 12; m++) months[m] = 0;
      const fields = [];
      for (const f of this.data.fields) {
        const plan = this.planOf(f);
        if (!plan) continue;
        const m = W.monthly(plan, f.area_ha, year, this.cyclesOf(f, plan));
        const r = {};
        for (const k of Object.keys(m)) { r[k] = U.round(m[k], 1); months[k] += m[k]; }
        fields.push({ id: f.id, name: f.name, months: r });
      }
      const out = {};
      for (const k of Object.keys(months)) out[k] = U.round(months[k], 1);
      return { year, months: out, fields };
    }
  }

  function catalog() {
    return {
      crops: Object.values(CROPS).map(c => ({ name: c.name, title: c.title, group: U.has(GROUP_NAMES, c.group) ? GROUP_NAMES[c.group] : c.group })),
      tillage: P.TILLAGE, catch_crops: P.CATCH_CROPS, work_choices: P.WORK_CHOICES.slice(), soil_types: SOIL_TYPES, classes: P.CLASS_TXT,
      grass_use: GR.USES, grass_product: GR.PRODUCTS, regions: R.info(),
    };
  }

  FFK.store = { Store, catalog, migrateCover, cleanSample, cleanSettings, checkData, inspect, repair, problemText, SOIL_TYPES, FARM_FLAGS, N_LIMIT };
})(typeof globalThis !== 'undefined' ? globalThis : this);
