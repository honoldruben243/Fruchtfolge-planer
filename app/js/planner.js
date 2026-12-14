/* Arbeitsplan je Kultur (Port von ffk/planner.py). Daten sind Tageszahlen (FFK.util.date). */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util, D = FFK.DATA;
  const { CROPS, SUGGESTABLE, crop: cropOf, rotationScore } = FFK.crops;

  const WORK_CHOICES = D.work_choices;
  const TILLAGE = D.tillage;
  const CLASS_TXT = D.class_txt;
  const SOIL_MAX_AGE_YEARS = 6;
  const OPTION_KEYS = ['tillage', 'work_days', 'stones', 'cover', 'organic', 'fertilizer', 'soil_sample'];

  function defaultOptions() {
    return { tillage: 'mulch', work_days: 5, stones: false, cover: false, organic: false, fertilizer: 'mineral', soil_sample: true };
  }
  function optionsFrom(d) {
    const o = defaultOptions();
    if (U.isObj(d)) for (const k of OPTION_KEYS) if (U.has(d, k)) o[k] = d[k];
    if (!(typeof o.tillage === 'string' && U.has(TILLAGE, o.tillage))) o.tillage = 'mulch';
    if (!WORK_CHOICES.includes(o.work_days)) o.work_days = 5;
    return o;
  }

  function soilFresh(soil, now) {
    if (!U.truthy(soil) || !U.truthy(soil.date)) return false;
    return (now - U.fromIso(soil.date)) / 365.25 <= SOIL_MAX_AGE_YEARS;
  }

  function soilTasks(add, soil, opt, limeWin, pkWin, warnings) {
    const s = soil || {};
    const need = s.lime_need === undefined ? null : s.lime_need;
    if (need === null) {
      add('lime', 'lime', 'Kalk nach Bodenprobe', 'Bedarf anhand pH, Bodenart und Kultur bestimmen. Nicht unmittelbar mit ammoniumhaltigen Düngern mischen.', limeWin[0], limeWin[1], null, true);
    } else if (need > 0) {
      add('lime', 'lime', `Kalkung: ca. ${U.fmtG(need).replace('.', ',')} dt CaO/ha (Laborempfehlung)`,
        'Empfehlung aus der Bodenprobe; bei hohen Mengen auf mehrere Gaben verteilen. Nicht unmittelbar mit ammoniumhaltigen Düngern mischen.', limeWin[0], limeWin[1], null, false);
    } else {
      warnings.push('Kalk: laut Bodenprobe kein Bedarf.');
    }
    for (const [nut, key, name] of [['P', 'p', 'Phosphor'], ['K', 'k', 'Kalium'], ['Mg', 'mg', 'Magnesium']]) {
      const cls = s[key + '_class'];
      const tid = key;
      if (cls === 'D' || cls === 'E') {
        warnings.push(`${name}: Gehaltsklasse ${cls} (${CLASS_TXT[cls]}) – keine Düngung nötig.`);
      } else if (cls === 'A' || cls === 'B') {
        add(tid, nut, `${name}: Aufdüngung (Klasse ${cls}, ${CLASS_TXT[cls]})`,
          'Ziel Gehaltsklasse C. Menge aus Düngebedarfsermittlung und Laborempfehlung; Aufdüngung ggf. auf mehrere Jahre verteilen.', pkWin[0], pkWin[1], null, false);
      } else if (cls === 'C') {
        add(tid, nut, `${name}: Erhaltungsdüngung nach Entzug`,
          'Gehaltsklasse optimal: nur den Entzug der Kultur ersetzen. Menge aus Düngebedarfsermittlung.', pkWin[0], pkWin[1], null, true);
      } else if ((nut === 'P' || nut === 'K') && opt.fertilizer === 'npk') {
        add(tid, nut, `${name} nach Bedarf`, 'Ohne Bodenprobe nur Platzhalter: Bodenversorgung und Entzug prüfen.', pkWin[0], pkWin[1], null, true);
      }
    }
  }

  function task(id, kind, label, detail, start, finish, after, optional) {
    return { id, kind, label, detail, start, finish, after: after === undefined ? null : after, optional: !!optional,
      wait: 0, done: false, skipped: false, done_at: null, note: null };
  }
  function taskJson(t) {
    return { id: t.id, kind: t.kind, label: t.label, detail: t.detail, start: U.iso(t.start), finish: U.iso(t.finish),
      after: t.after, optional: t.optional, wait: t.wait, done: t.done, skipped: t.skipped,
      done_at: t.done_at === null ? null : U.iso(t.done_at), note: t.note };
  }
  const sortTasks = tasks => tasks.sort((a, b) => a.start - b.start || a.finish - b.finish);
  function makeAdd(tasks) {
    return function add(tid, kind, label, detail, start, finish, after, optional) {
      const t = task(tid, kind, label, detail, start, finish === undefined || finish === null ? start + 6 : finish, after, optional);
      tasks.push(t);
      return t;
    };
  }

  function addMonth(y, m, n) {
    const idx = y * 12 + (m - 1) + n;
    return [Math.floor(idx / 12), (idx % 12) + 1];
  }

  /* Nächstes Zeitfenster [Start, Ende] in den erlaubten Monaten (wie P.nextWindow). */
  function nextWindow(months, earliest, span) {
    span = span || 0;
    if (!months || !months.length) return null;
    const [ey, em] = U.ymd(earliest);
    for (let offset = 0; offset < 37; offset++) {
      const [y, m] = addMonth(ey, em, offset);
      if (!months.includes(m)) continue;
      const first = U.date(y, m, 1);
      const t = Math.max(earliest, first + 2);
      let ly = y, lm = m;
      for (let step = 1; step < 12; step++) {
        const [ny, nm] = addMonth(y, m, step);
        if (!months.includes(nm)) break;
        ly = ny; lm = nm;
      }
      const finish = U.date(ly, lm, U.dim(ly, lm));
      if (t <= first + 25 && finish - t >= span) return [t, finish];
    }
    return null;
  }

  const find = (tasks, tid) => tasks.find(t => t.id === tid) || null;

  /* Liefert [Aufgaben, Warnungen] für den Anbau von `target` ab `now`. */
  function build(previous, target, opt, now, first, soil) {
    const tasks = [], warnings = [];
    const work = opt.work_days, buffer = 2, flushWait = 7;
    const perennial = target.group === 'grass';
    if (!target.harvest.length || (!perennial && !target.sow.length)) return [tasks, ['Für diese Kultur fehlen Saat-/Erntefenster.']];
    const add = makeAdd(tasks);

    const mode = opt.tillage;
    const stoneWork = (U.truthy(opt.stones) && mode !== 'direct') ? work + buffer : 0;
    const preGroup = previous ? previous.group : null;
    const residue = preGroup === 'maize' || (previous !== null && previous.name === 'SUNFLOWER');
    const stubbleStart = now + (residue ? work : 0);
    const flushStart = stubbleStart + work + flushWait;
    let prepEnd = now;
    if (mode !== 'direct' && preGroup !== 'root') prepEnd = flushStart + work;
    if (residue) prepEnd = Math.max(prepEnd, now + work);
    let preparation;
    if (mode === 'direct') preparation = 0;
    else if (mode === 'reduced') preparation = buffer + stoneWork;
    else preparation = work + buffer + work + stoneWork;
    const earliest = Math.max(now + 21, prepEnd + preparation);

    let win = nextWindow(target.sow, earliest, work);
    if (perennial && !win) win = [now, now];
    if (!win) return [tasks, ['Kein nutzbares Saatfenster gefunden.']];
    const [sow, sowEnd] = win;
    if (sow - earliest > 28) warnings.push('Für Vorbereitung und Zeitpuffer wird das nächste ausreichend lange Saatfenster genutzt. Termine prüfen.');
    /* Gründüngung: Umbruch frühestens nach einer Vegetationsperiode (harvest_after), sonst wie bisher 8 Wochen. */
    const hwin = nextWindow(target.harvest, sow + (target.harvest_after || 56));
    if (!hwin) return [tasks, ['Kein nutzbares Erntefenster gefunden.']];
    const [harvest, harvestEnd] = hwin;
    const nutrient = (tid, kind, label, detail, start, finish, after) => add(tid, kind, label, detail, start, finish, after === undefined ? null : after, true);

    if (perennial) {
      warnings.push('Bestandspflege: vorhandener Bestand. Neuanlage/Umbruch separat planen.');
      const cut = nextWindow(target.harvest, now + 14);
      if (!cut) return [tasks, warnings.concat(['Kein nutzbares Schnittfenster gefunden.'])];
      const care = Math.max(now, cut[0] - 56);
      add('roll', 'roll', 'Grünlandpflege / Walzen', 'Nur bei tragfähigem Boden und tatsächlichem Pflegebedarf.', care, care + 20, null, true);
      soilTasks(add, soil, opt, [care, care + 25], [care, care + 30], warnings);
      if (target.family !== 'legume') {
        const k = opt.fertilizer === 'npk' ? 'N' : 'mineral';
        nutrient('n1', k, k === 'N' ? 'Stickstoff nach Bedarf' : 'Mineraldünger nach Bedarf', 'Bestand und Nährstoffversorgung prüfen.', care, care + 30);
      }
      add('harvest', 'harvest', 'Nächster Schnitt', 'Erledigung nach flächiger Ernte; anschließend neuen Pflegezyklus starten.', cut[0], cut[1]);
      return [tasks, warnings];
    }

    let last = null;
    if (residue) {
      add('residue', 'mulch', 'Erntereste zerkleinern', 'Maisstoppeln tief zerkleinern; Hygiene und gleichmäßige Verteilung.', now, now + work);
      last = 'residue';
    }
    if (mode !== 'direct' && preGroup !== 'root') {
      add('stubble', 'shallow', 'Flache Stoppelbearbeitung', 'Scheibenegge / Flachgrubber, ca. 3–7 cm. Nach Raps besonders flach; Stroh gleichmäßig verteilen.', stubbleStart, stubbleStart + work, last);
      last = 'stubble';
      const t = add('flush', 'cultivate', 'Ausfallaufwuchs beseitigen', 'Erst nach Auflaufen: ganzflächig schneidender Grubber. Wartezeit und Bodenfeuchte beachten.', flushStart, flushStart + work, last);
      t.wait = flushWait;
      last = 'flush';
      if (mode === 'reduced') {
        find(tasks, 'stubble').optional = true;
        t.optional = true;
      }
    } else if (mode === 'direct') {
      warnings.push('Direktsaat: Aufwuchs und Strohverteilung kontrollieren; geeignete Direktsaatmaschine verwenden.');
    }

    if (sow - now > 60 && U.truthy(opt.cover)) {
      const c = add('coverSow', 'coverSow', 'Zwischenfrucht säen', 'Nur geeignete Art: vor Raps keine Kreuzblütler; vor Rüben nur nematodenresistente Senf-/Ölrettichsorten. Saatfenster selbst prüfen.', now + 14, now + 25, last);
      c.optional = true;
      add('coverEnd', 'mulch', 'Zwischenfrucht beenden', 'Abfrieren oder mechanisch beenden; nicht auf nassem Boden fahren.', sow - 18, sow - 10, 'coverSow', true);
      last = 'coverEnd';
    }

    const fresh = soilFresh(soil, now);
    if (U.truthy(soil) && !fresh) warnings.push('Die Bodenprobe ist älter als 6 Jahre – neue Probe einplanen.');
    if (U.truthy(opt.soil_sample) && first && !fresh) {
      add('soil', 'soil', 'Bodenprobe ziehen (pH, P, K, Mg)', 'Vor Kalk und Grunddüngung: Ergebnis bestimmt den Bedarf. Ohne aktuelle Probe keine Kalk-/P-/K-Gabe planen; Probenahme nach Vorgabe des Labors.', now, now + 2, null, true);
    }
    soilTasks(add, soil, opt, [now + 3, sow - 4], [sow - 12, sow + 3], warnings);
    if (U.truthy(opt.organic)) {
      nutrient('organic', 'organic', 'Organischen Dünger ausbringen', 'Nur bei Pflanzenbedarf und passenden Bedingungen; N/P/K anrechnen.', sow - 10, sow - 5, last);
      if (mode !== 'direct') {
        add('incorporate', 'incorporate', 'Organischen Dünger einarbeiten', 'Zeitnah mit passendem Grubber/Pflug; Injektion kann die Einarbeitung ersetzen.', sow - 10, sow - 4, 'organic', true);
      } else {
        warnings.push('Direktsaat: organischen Dünger nur mit geeignetem Ausbringverfahren einplanen.');
      }
    }

    const primaryFinish = sow - (buffer + work + stoneWork);
    if (mode === 'plow') {
      add('primary', 'plow', 'Pflügen', 'Wendende Grundbodenbearbeitung, standortgerecht ca. 20–30 cm; nur bei guter Befahrbarkeit.', primaryFinish - work, primaryFinish, last);
      last = 'primary';
    } else if (mode === 'mulch') {
      add('primary', 'cultivate', 'Grundbodenbearbeitung mit Grubber', 'Bedarfsgerecht etwa 10–20 cm; tiefer nur bei nachgewiesenem Bedarf. Keine Pflicht zum Pflügen.', primaryFinish - work, primaryFinish, last);
      last = 'primary';
    }
    if (stoneWork > 0) {
      add('stones', 'stones', 'Steine sammeln (bei Bedarf)', 'Freigelegte Steine aufnehmen; ohne Steine als entfallen markieren.', sow - (work + buffer + work), sow - (work + buffer), last, true);
      last = 'stones';
    } else if (U.truthy(opt.stones)) {
      warnings.push('Direktsaat: kein Steinsammler-Arbeitsgang eingeplant, da keine Bodenbearbeitung vorgesehen ist.');
    }
    if (mode === 'plow' || mode === 'mulch') {
      add('seedbed', 'seedbed', 'Saatbett bereiten', 'Feingrubber / Kreiselegge; rückverfestigt, oben locker. Kombimaschinen können Saatbett und Saat verbinden.', sow - work, sowEnd, last);
      last = 'seedbed';
    }
    add('sow', 'sow', target.name === 'POTATO' ? 'Kartoffeln legen / Dämme formen' : `Aussaat: ${target.title}`,
      'Saatfenster, Bodentemperatur und Feuchte beachten.', sow, sowEnd, last);
    if (mode === 'reduced') warnings.push('Reduzierte Bodenbearbeitung: flache Arbeit nur bei Bedarf; Saatbettbereitung möglichst mit der Aussaat kombinieren.');
    if (target.group !== 'root') add('roll', 'roll', 'Walzen nach Bedarf', 'Nur bei passender Kultur, Struktur und Feuchte.', sow, sowEnd + 2, 'sow', true);
    let nDate = sow + 5;
    const winter = target.group === 'winterCereal' || target.name === 'CANOLA';
    if (winter && U.month(sow) >= 8) nDate = U.date(U.year(sow) + 1, 3, 1);
    if (target.family !== 'legume' && target.group !== 'cover') {
      const k = opt.fertilizer === 'npk' ? 'N' : 'mineral';
      nutrient('n1', k, k === 'N' ? 'Stickstoff: erste Bedarfsgabe' : 'Mineraldünger: erste Gabe',
        'Vorfruchtwirkung, organischen Dünger und aktuellen Bedarf berücksichtigen.', nDate, nDate + 20, 'sow');
      if ((target.n_max === undefined || target.n_max >= 2) && nDate + 28 < harvest - 5) {
        nutrient('n2', k, k === 'N' ? 'Stickstoff: weitere Bedarfsgabe' : 'Mineraldünger: weitere Gabe',
          'Nur bei weiterem Bedarf, zeitlich getrennt. Keine automatische Sollmenge.',
          nDate + 28, Math.min(nDate + 48, harvest - 5), 'n1');
      }
    }
    add('weed', 'weed', 'Unkraut regulieren, falls nötig', 'Striegel/Hacke im passenden Stadium oder geeigneter Pflanzenschutz nach Bedarf.',
      sow + 6, Math.min(sow + 35, harvest - 5), 'sow', true);
    add('scout', 'advisory', 'Bestand kontrollieren', 'Krankheiten, Schädlinge und Befahrbarkeit prüfen (Hinweis, kein Maschinengang).',
      sow + 10, harvest, null, true);
    if (target.mulch) {
      /* Gründüngung: Aufwuchs während der Vegetation mulchen (Schröpf-/Pflegeschnitt), keine Abfuhr. */
      let i = 0;
      for (let d = sow + 60; d < harvest - 21 && i < 3; d += 45) {
        if (U.month(d) < 5 || U.month(d) > 9) continue;
        i++;
        add(`mulch${i}`, 'mulch', i === 1 ? 'Schröpfschnitt / Mulchen' : `Mulchschnitt ${i}`,
          'Aufwuchs mulchen und liegen lassen (keine Abfuhr); hält Unkraut kurz und fördert die Leguminosen. Schnitthöhe ca. 8–10 cm.', d, d + 10, 'sow', true);
      }
    }
    const h = add('harvest', 'harvest', target.harvest_label || (target.group === 'cover' ? 'Zwischenfrucht beenden' : `Ernte: ${target.title}`),
      target.harvest_detail || 'Reife und Feuchte entscheiden; das Monatsfenster ersetzt keine Bestandskontrolle.', harvest, harvestEnd, 'sow');
    if (target.group === 'cover') h.kind = 'mulch';
    if (target.harvest_kind) h.kind = target.harvest_kind;
    if (Array.isArray(target.hints)) for (const w of target.hints) warnings.push(w);
    sortTasks(tasks);
    return [tasks, warnings];
  }

  /* [{crop, year}] prüfen, doppelte Jahre zusammenfassen, max. 10 Jahre. */
  function cleanHistory(items) {
    const out = new Map();
    for (const h of Array.isArray(items) ? items : []) {
      if (!U.isObj(h) || !cropOf(h.crop)) continue;
      let y;
      try { y = U.pyInt(h.year); } catch (e) { continue; }
      if (y >= 1950 && y <= 2200) out.set(y, h.crop);
    }
    return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([y, c]) => ({ crop: c, year: y })).slice(-10);
  }

  function planFrom(d) {
    d = d || {};
    return {
      previous: U.truthy(d.previous) ? d.previous : null,
      target: U.has(d, 'target') ? d.target : 'WHEAT',
      start: U.truthy(d.start) ? U.fromIso(d.start) : U.today(),
      options: optionsFrom(d.options),
      rotation: (Array.isArray(d.rotation) ? d.rotation : []).filter(c => cropOf(c)).slice(0, 3),
      history: cleanHistory(d.history),
      progress: U.isObj(d.progress) ? d.progress : {},
      machines: U.isObj(d.machines) ? d.machines : {},
      soil: null,
    };
  }
  function planJson(p) {
    const o = {};
    for (const k of OPTION_KEYS) o[k] = p.options[k];
    return { previous: p.previous, target: p.target, start: U.iso(p.start), options: o, rotation: p.rotation,
      history: p.history, progress: p.progress, machines: p.machines };
  }

  function applyProgress(tasks, progress) {
    for (const t of tasks) {
      const p = U.has(progress, t.id) ? progress[t.id] : null;
      if (U.truthy(p)) {
        t.done = U.truthy(p.done);
        t.skipped = U.truthy(p.skipped);
        t.done_at = U.truthy(p.done_at) ? U.fromIso(p.done_at) : null;
      }
    }
  }

  /* Historie inkl. der angegebenen Vorfrucht (im Jahr des Planstarts geerntet). */
  function history(plan) {
    const h = plan.history.slice();
    const y = U.year(plan.start);
    if (plan.previous && cropOf(plan.previous) && !h.some(x => x.crop === plan.previous && x.year === y)) {
      h.push({ crop: plan.previous, year: y });
    }
    return h;
  }

  const SEASON_DAYS = 180;
  const sowOf = tasks => { const s = find(tasks, 'sow'); return s ? s.start : null; };

  /* Wie build(), aber mit realistischem Anschluss an die Vorfrucht. Rückgabe: [Aufgaben, Warnungen, Start]. */
  function buildNext(previous, target, opt, start, early, soil, first) {
    early = early === undefined ? null : early;
    const [tasks, warnings] = build(previous, target, opt, start, !!first, soil);
    if (early === null || early >= start || target.group === 'grass') return [tasks, warnings, start];
    const sc = sowOf(tasks);
    const [te, we] = build(previous, target, opt, early, !!first, soil);
    const se = sowOf(te);
    if (sc === null || se === null || sc - se < SEASON_DAYS) return [tasks, warnings, start];
    const name = previous ? previous.title : 'die Vorfrucht';
    let day = start - 7;
    while (day > early) {
      const [t2, w2] = build(previous, target, opt, day, !!first, soil);
      const s2 = sowOf(t2);
      if (s2 !== null && s2 - se < SEASON_DAYS) {
        w2.unshift(`Enge Folge: nur möglich, wenn ${name} bis ca. ${U.ddmm(day - 1)} geräumt ist. ` +
          'Bei späterer Ernte verschiebt sich die Aussaat um eine Saison (dann Zwischenfrucht einplanen).');
        return [t2, w2, day];
      }
      day -= 7;
    }
    we.unshift(`Enge Folge: nur bei sehr früher Ernte von ${name} (bis ca. ${U.ddmm(early - 1)}) möglich.`);
    return [te, we, early];
  }

  function missedSeason(target, tasks, start) {
    const s = sowOf(tasks);
    const minSow = target.sow.length ? Math.min(...target.sow) : 0;
    return !!(s !== null && minSow >= 8 && s - start > 200);
  }

  function nextStarts(harvest, opt, fallback) {
    if (!harvest) return [fallback + 365, null];
    return [harvest.finish + 1, harvest.start + opt.work_days + 1];
  }

  function project(plan, rotation) {
    rotation = rotation === undefined || rotation === null ? plan.rotation : rotation;
    let previous = plan.previous ? cropOf(plan.previous) : null;
    const hist = history(plan);
    const cycles = [];
    let start = plan.start, early = null;
    const names = [plan.target].concat(rotation);
    for (let i = 0; i < names.length; i++) {
      const name = names[i];
      const c = cropOf(name);
      if (!c) break;
      const [tasks, warnings, used] = buildNext(previous, c, plan.options, start, early, plan.soil, i === 0);
      if (i === 0) applyProgress(tasks, plan.progress);
      const h = find(tasks, 'harvest');
      const year = U.year(h ? h.start : used);
      const [score, reasons] = rotationScore(previous, c, hist, year);
      cycles.push({ crop: name, year, score, reasons, warnings, tasks, forecast: i > 0, start: used });
      hist.push({ crop: name, year });
      previous = c;
      [start, early] = nextStarts(h, plan.options, used);
    }
    return cycles;
  }

  /* Ausgangslage für Position `slot` (0 = Hauptkultur, 1-3 = Folgekultur n): [Vorfrucht, Historie, Start, frühester Start]. */
  function slotContext(plan, slot) {
    slot = slot || 0;
    if (slot <= 0) return [plan.previous ? cropOf(plan.previous) : null, history(plan), plan.start, null];
    const cycles = project(plan, plan.rotation.slice(0, Math.max(0, slot - 1)));
    if (!cycles.length) return [null, history(plan), plan.start, null];
    const last = cycles[cycles.length - 1];
    const hist = history(plan).concat(cycles.map(c => ({ crop: c.crop, year: c.year })));
    const [start, early] = nextStarts(find(last.tasks, 'harvest'), plan.options, last.start !== null ? last.start : plan.start);
    return [CROPS[last.crop], hist, start, early];
  }

  /* Gieriger Vorschlag der besten Folgekulturen. scorer(prev, crop, history, year, tasks, warnings) optional. */
  function suggest(plan, count, scorer) {
    count = count === undefined ? 3 : count;
    const names = [];
    for (let n = 0; n < count; n++) {
      const cycles = project(plan, names);
      if (!cycles.length) break;
      const last = cycles[cycles.length - 1];
      const hist = history(plan).concat(cycles.map(c => ({ crop: c.crop, year: c.year })));
      const [start, early] = nextStarts(find(last.tasks, 'harvest'), plan.options, last.start !== null ? last.start : plan.start);
      const prev = CROPS[last.crop];
      let best = null, bestScore = -1;
      for (const name of SUGGESTABLE) {
        const c = CROPS[name];
        const [tasks, warnings, used] = buildNext(prev, c, plan.options, start, early, plan.soil);
        const h = find(tasks, 'harvest');
        if (!h) continue;
        let score;
        if (scorer) {
          score = scorer(prev, c, hist, U.year(h.start), tasks, warnings);
        } else {
          score = rotationScore(prev, c, hist, U.year(h.start))[0];
          if (missedSeason(c, tasks, used)) score -= 15;
        }
        if (score > bestScore) { best = name; bestScore = score; }
      }
      if (!best) break;
      names.push(best);
    }
    return names;
  }

  FFK.planner = {
    WORK_CHOICES, TILLAGE, CLASS_TXT, SEASON_DAYS, defaultOptions, optionsFrom, soilFresh, soilTasks, task, taskJson,
    sortTasks, makeAdd, nextWindow, find, build, cleanHistory, planFrom, planJson, applyProgress, history, buildNext,
    missedSeason, nextStarts, project, slotContext, suggest,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
