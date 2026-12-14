/* Dauergrünland: Jahresplan statt Fruchtfolge (Port von ffk/grassland.py). */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util, D = FFK.DATA, P = FFK.planner;

  const USES = D.grass_uses, PRODUCTS = D.grass_products, LEGAL = D.grass_legal;

  /* Nutzungsintensität: Voreinstellung für Schnittzahl, ersten Schnitt, Schnittabstand und Konservierung.
     Ohne Auswahl (null) gelten die eingetragenen Einzelwerte unverändert. */
  const INTENSITY = {
    extensiv: {
      title: 'Extensiv / 1–2 Schnitte (Heu)', cuts: 2, first_cut: '06-15', interval: 70, product: 'hay', n_after_cut: false,
      mow: 'Später erster Schnitt nach der Blüte der Hauptgräser (Heu, Artenvielfalt); Bewirtschaftungsauflagen (z. B. Vertragsnaturschutz) zum frühesten Schnitttermin beachten.',
      n1: ['Düngung nach Entzug (Frühjahr)', 'Extensiv genutzt: nur Erhaltungsdüngung nach Entzug, bevorzugt Festmist/Kompost; Auflagen und Sperrfristen beachten.'],
      hint: 'Extensive Nutzung: 1–2 späte Schnitte, vorzugsweise Heu; keine Stickstoffgaben zwischen den Schnitten eingeplant.',
    },
    mittel: {
      title: 'Mittel / 3 Schnitte', cuts: 3, first_cut: '05-20', interval: 49, product: 'silage', n_after_cut: true,
      mow: 'Erster Schnitt zum Beginn der Blüte der Hauptgräser; Folgeschnitte nach ca. 6–8 Wochen Aufwuchs. Schnitthöhe ca. 7 cm.',
      hint: 'Mittlere Nutzungsintensität: 3 Schnitte, Silage oder Heu je nach Witterung.',
    },
    intensiv: {
      title: 'Intensiv / 4+ Schnitte (Silage)', cuts: 5, first_cut: '05-05', interval: 35, product: 'silage', n_after_cut: true,
      mow: 'Früh schneiden (Ähren-/Rispenschieben der Leitgräser) für energiereiche Silage; Folgeschnitte nach ca. 5 Wochen. Schnitthöhe ca. 7 cm, Futterverschmutzung vermeiden.',
      hint: 'Intensive Nutzung: 4–5 Schnitte für Silage; Nährstoffentzug ist hoch – Düngung nach Bedarf je Aufwuchs, Narbe regelmäßig kontrollieren und nachsäen.',
    },
  };

  function grassFrom(d) {
    d = d || {};
    const get = (k, def) => U.has(d, k) ? d[k] : def;
    const p = { year: U.pyInt(get('year', U.year(U.today()))) };
    p.use = typeof d.use === 'string' && U.has(USES, d.use) ? d.use : 'wiese';
    p.intensity = typeof d.intensity === 'string' && U.has(INTENSITY, d.intensity) ? d.intensity : null;
    const pre = p.intensity ? INTENSITY[p.intensity] : { cuts: 3, first_cut: '05-15', interval: 42, product: 'silage' };
    p.cuts = Math.max(0, Math.min(5, U.pyInt(get('cuts', pre.cuts))));
    const fc = U.pyStr(get('first_cut', pre.first_cut));
    try {
      U.date(2001, U.pyInt(fc.slice(0, 2)), U.pyInt(fc.slice(3, 5)));
      p.first_cut = fc.slice(0, 5);
    } catch (e) {
      p.first_cut = pre.first_cut;
    }
    p.interval = Math.max(21, Math.min(90, U.pyInt(get('interval', pre.interval))));
    p.product = typeof d.product === 'string' && U.has(PRODUCTS, d.product) ? d.product : pre.product;
    p.organic = U.truthy(get('organic', false));
    p.fertilizer = d.fertilizer === 'mineral' || d.fertilizer === 'npk' ? d.fertilizer : 'mineral';
    p.overseed = U.truthy(get('overseed', true));
    p.soil_sample = U.truthy(get('soil_sample', true));
    p.progress = U.isObj(d.progress) ? d.progress : {};
    p.machines = U.isObj(d.machines) ? d.machines : {};
    p.soil = null;
    return p;
  }
  function grassJson(p) {
    return { year: p.year, use: p.use, intensity: p.intensity, cuts: p.cuts, first_cut: p.first_cut, interval: p.interval, product: p.product,
      organic: p.organic, fertilizer: p.fertilizer, overseed: p.overseed, soil_sample: p.soil_sample,
      progress: p.progress, machines: p.machines };
  }

  function buildYear(p, year, first) {
    const tasks = [], warnings = [LEGAL];
    const Dt = (m, d) => U.date(year, m, d);
    const add = P.makeAdd(tasks);
    const cuts = p.use === 'weide' ? 0 : Math.max(1, p.cuts);
    const k = p.fertilizer === 'npk' ? 'N' : 'mineral';
    const opt = P.defaultOptions();
    opt.fertilizer = p.fertilizer;
    const level = p.intensity ? INTENSITY[p.intensity] : null;
    if (level) warnings.push(level.hint);

    if (p.soil_sample && first && !P.soilFresh(p.soil, Dt(3, 1))) {
      add('soil', 'soil', 'Bodenprobe ziehen (pH, P, K, Mg)',
        'Vor Kalk und Grunddüngung; Probenahme nach Vorgabe des Labors. Bis zum Ergebnis keine Kalk-/P-/K-Gabe planen.', Dt(2, 15), Dt(3, 10), null, true);
    }
    if (U.truthy(p.soil) && !P.soilFresh(p.soil, Dt(3, 1))) warnings.push('Die Bodenprobe ist älter als 6 Jahre – neue Probe einplanen.');

    add('drag', 'drag', 'Schleppen / Abschleppen', 'Maulwurfshaufen und Reste verteilen, Narbe lüften; nur bei abgetrocknetem Boden.', Dt(3, 5), Dt(3, 25), null, true);
    add('roll', 'roll', 'Walzen', 'Nur bei tragfähigem Boden; drückt aufgefrorene Narbe an.', Dt(3, 15), Dt(4, 5), null, true);
    P.soilTasks(add, p.soil, opt, [Dt(2, 15), Dt(3, 15)], [Dt(3, 1), Dt(3, 31)], warnings);
    if (p.organic) {
      add('organic', 'organic', 'Gülle / Gärrest ausbringen (Frühjahr)',
        'Bodennah und nur bei aufnahmefähigem Boden; Sperrfristen und Düngebedarfsermittlung beachten; N anrechnen.', Dt(3, 5), Dt(4, 10), null, true);
    }
    if (level && level.n1) {
      add('n1', k, level.n1[0], level.n1[1], Dt(3, 10), Dt(4, 10), null, true);
    } else {
      add('n1', k, k === 'N' ? 'Stickstoff: erste Gabe (Vegetationsbeginn)' : 'Mineraldünger: erste Gabe',
        'Nur nach Bedarf; organische Düngung anrechnen; Sperrfristen beachten. Vegetationsbeginn hängt von Region und Höhenlage ab.', Dt(3, 1), Dt(3, 25), null, true);
    }

    let lastCut = null;
    const fm = U.pyInt(p.first_cut.slice(0, 2)), fd = U.pyInt(p.first_cut.slice(3, 5));
    for (let i = 1; i <= cuts; i++) {
      const c = U.date(year, fm, fd) + (i - 1) * p.interval;
      lastCut = c;
      const mow = add(`mow${i}`, 'mow', `Schnitt ${i}: Mähen`,
        level ? level.mow : 'Termin nach Wuchsstadium und Wetter; Schnitthöhe nicht zu tief (Richtwert ca. 7 cm). Bei Auflagen Mähtermine einhalten.', c, c + 2);
      if (p.product === 'hay') {
        const ted = add(`ted${i}`, 'tedder', `Schnitt ${i}: Heu zetten / wenden`, 'Mehrfach wenden, bis das Heu lagerfähig trocken ist.', c + 1, c + 4, mow.id);
        const wind = add(`wind${i}`, 'windrow', `Schnitt ${i}: Schwaden`, 'Erst bei ausreichend trockenem Futter.', c + 3, c + 5, ted.id);
        add(`bale${i}`, 'baling', `Schnitt ${i}: Heu pressen und einfahren`, 'Nur bei Lagerfeuchte; sonst Schimmel- und Brandgefahr.', c + 4, c + 7, wind.id);
      } else {
        const wind = add(`wind${i}`, 'windrow', `Schnitt ${i}: Schwaden (angewelkt)`, 'Anwelken auf passenden TM-Gehalt; Verschmutzung vermeiden.', c + 1, c + 3, mow.id);
        add(`silo${i}`, 'forage', `Schnitt ${i}: Silage bergen`, 'Zügig verdichten und luftdicht abdecken.', c + 1, c + 4, wind.id);
      }
      if (i < cuts && (!level || level.n_after_cut)) {
        add(`n${i + 1}`, k, k === 'N' ? `Stickstoff nach Schnitt ${i}` : `Mineraldünger nach Schnitt ${i}`,
          'Nur nach Bedarf, zeitnah nach dem Schnitt; Sperrfristen beachten.', c + 5, c + 14, mow.id, true);
      }
    }

    if (p.use === 'mahweide' || p.use === 'weide') {
      add('fence', 'fence', 'Zaun und Tränke kontrollieren', 'Vor dem Auftrieb: Zaun, Weidetor, Wasserversorgung, Schutz vor Giftpflanzen prüfen.', Dt(4, 1), Dt(4, 19));
      if (p.use === 'weide') {
        add('graze_in', 'graze', 'Auftrieb / Weidebeginn', 'Erst bei ausreichend abgetrocknetem, tragfähigem Boden und Aufwuchs; Umtriebsweide schont die Narbe.', Dt(4, 20), Dt(5, 10), 'fence');
        add('mulchw', 'mulch', 'Weidereste mähen / mulchen', 'Nach dem Abfressen: Geilstellen und Unkraut zurückschneiden.', Dt(7, 1), Dt(7, 20), null, true);
      } else {
        const start = (lastCut !== null ? lastCut : Dt(6, 1)) + 7;
        add('graze_after', 'graze', 'Nachweide nach dem letzten Schnitt', 'Kurze Besatzzeiten, Narbenschäden bei Nässe vermeiden.', start, Math.min(start + 60, Dt(10, 15)), 'fence');
      }
      add('graze_out', 'graze', 'Abtrieb', 'Bei nasser Witterung früher; Trittschäden vermeiden.', Dt(10, 15), Dt(10, 31));
    }
    add('weed', 'weed', 'Ampfer und Problemunkräuter regulieren', 'Einzelpflanzen bekämpfen; Pflanzenschutzvorgaben und Auflagen beachten.', Dt(5, 20), Dt(6, 30), null, true);
    if (p.overseed) add('overseed', 'overseed', 'Nachsaat bei Lücken', 'Nur bei lückiger Narbe; geeignete Grünlandmischung; Auflagen beachten.', Dt(8, 20), Dt(9, 20), null, true);
    add('mulch', 'mulch', 'Pflegeschnitt / Reste mulchen', 'Nur bei Bedarf und soweit Auflagen es erlauben.', Dt(9, 15), Dt(10, 15), null, true);
    add('check', 'advisory', 'Narbe kontrollieren', 'Gräser, Kräuter, Leguminosen, Lücken und Verunkrautung beurteilen.', Dt(9, 1), Dt(9, 14), null, true);
    P.sortTasks(tasks);
    return [tasks, warnings];
  }

  function projectGrass(p) {
    const cycles = [];
    [p.year, p.year + 1].forEach((year, i) => {
      const [tasks, warnings] = buildYear(p, year, i === 0);
      if (i === 0) P.applyProgress(tasks, p.progress);
      cycles.push({ crop: 'GRUENLAND', year, score: null, reasons: [], warnings, tasks, forecast: i > 0, start: null });
    });
    return cycles;
  }

  FFK.grassland = { USES, PRODUCTS, LEGAL, INTENSITY, grassFrom, grassJson, buildYear, projectGrass };
})(typeof globalThis !== 'undefined' ? globalThis : this);
