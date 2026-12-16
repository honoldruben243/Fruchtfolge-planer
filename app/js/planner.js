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

  /* Zwischenfrucht zwischen Vorfrucht und Hauptkultur (gilt nur für die erste Kultur des Plans). */
  const CATCH_CROPS = {
    none: 'Keine',
    frost: 'Abfrierend (z. B. Senf / Phacelia)',
    hardy: 'Winterhart / Begrünung',
    legume: 'Leguminosen-Mischung (N-Bindung)',
    undersow: 'Untersaat',
  };
  const CATCH_MIN_GROWTH = 42;   /* Tage Wachstum bis zum Beenden, darunter lohnt die Aussaat nicht */
  const CATCH_LATEST_SOW = { frost: [9, 15], hardy: [10, 15], legume: [8, 31] };
  const catchCropOf = v => (typeof v === 'string' && U.has(CATCH_CROPS, v)) ? v : 'none';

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

  /* Zeitfenster der Zwischenfrucht oder null (dann mit Warnung, warum sie nicht eingeplant wird). */
  function catchCropWindows(cc, target, mode, now, sow, work, buffer, stoneWork, residue, stubbleStart, warnings) {
    const name = CATCH_CROPS[cc];
    /* Beenden vor der Grundbodenbearbeitung bzw. vor der Saat (Rotte, Wasserhaushalt, Saatbett). */
    const primaryStart = (mode === 'plow' || mode === 'mulch') ? sow - (buffer + work + stoneWork) - work : sow - 7;
    const endFinish = Math.min(sow - 10, primaryStart - 2);
    const endStart = endFinish - Math.max(2 * work, 14);
    if (cc === 'undersow') {
      if (endStart < now + 7) {
        warnings.push(`Zwischenfrucht „${name}“: bis zur Aussaat von ${target.title} bleibt zu wenig Zeit – Untersaat nicht eingeplant.`);
        return null;
      }
      return { checkStart: now, sowStart: null, sowEnd: null, endStart, endFinish, noFrost: false };
    }
    let sowStart = stubbleStart !== null ? stubbleStart + work + 1 : now + (residue ? work + 1 : 2);
    const sowEnd = sowStart + work + 3;
    if (endStart - sowEnd < CATCH_MIN_GROWTH) {
      warnings.push(`Zwischenfrucht „${name}“: bis zur Aussaat von ${target.title} bleiben keine ${CATCH_MIN_GROWTH / 7} Wochen ` +
        'Wachstum – nicht eingeplant. Lohnt sich vor allem vor Sommerungen (Mais, Rüben, Sommergetreide, Leguminosen).');
      return null;
    }
    const [lm, ld] = CATCH_LATEST_SOW[cc];
    const m = U.month(sowStart);
    if (m >= 7 && sowStart > U.date(U.year(sowStart), lm, ld)) {
      warnings.push(`Zwischenfrucht „${name}“: Saat erst ab ${U.ddmm(sowStart)} – nach dem ${String(ld).padStart(2, '0')}.${String(lm).padStart(2, '0')}. ` +
        'bildet sie meist wenig Masse und nimmt wenig Stickstoff auf. Frühe Räumung der Vorfrucht anstreben.');
    }
    /* Abfrieren nur, wenn zwischen Saat und Beenden ein Winter liegt (ab Mitte Dezember). */
    const noFrost = cc === 'frost' && (m < 7 || endStart < U.date(U.year(sowStart), 12, 15));
    if (noFrost) warnings.push(`Zwischenfrucht „${name}“: friert vor der Aussaat von ${target.title} nicht sicher ab – mechanisch beenden.`);
    return { checkStart: now, sowStart, sowEnd, endStart, endFinish, noFrost };
  }

  /* Arbeitsschritte der Zwischenfrucht. Gibt die ID des letzten Schritts zurück. */
  function catchCropTasks(add, cc, w, target, mode, last) {
    const legumeTarget = target.family === 'legume';
    const species = {
      frost: 'Abfrierende Arten wie Senf, Phacelia, Ölrettich, Ramtillkraut oder Alexandrinerklee. ',
      hardy: 'Winterharte Arten wie Grünroggen, Winterrübsen, Welsches Weidelgras oder Wickroggen. ',
      legume: 'Mischung z. B. aus Wicken, Erbsen, Klee, Ackerbohnen – mit Nichtleguminosen-Partner für bessere N-Aufnahme. ',
    }[cc] || '';
    let caution = '';
    if (target.family === 'brassica') caution += 'Vor Raps/Kohl keine Kreuzblütler (Senf, Ölrettich, Rübsen). ';
    if (target.group === 'root' && target.family === 'amaranth') caution += 'Vor Rüben nur nematodenresistente Senf-/Ölrettichsorten. ';
    if (legumeTarget && cc !== 'undersow') caution += 'Vor Leguminosen keine Leguminosen in der Mischung (Fruchtfolgekrankheiten). ';
    let ref;
    if (cc === 'undersow') {
      add('ccCheck', 'advisory', 'Untersaat nach der Ernte prüfen',
        'Untersaat aus der Vorfrucht erhalten: Stroh abfahren oder gut verteilen, Fahrspuren schonen, Lücken bei Bedarf nachsäen.',
        w.checkStart, w.checkStart + 7, last, true);
      ref = 'ccCheck';
    } else {
      add('ccSow', 'coverSow', `Zwischenfrucht säen: ${CATCH_CROPS[cc]}`,
        species + caution + (mode === 'direct' ? 'Direkt in die Stoppel säen.' : 'Saat möglichst direkt nach der Stoppelbearbeitung, solange Feuchte vorhanden ist.'),
        w.sowStart, w.sowEnd, last);
      ref = 'ccSow';
    }
    const end = {
      frost: w.noFrost
        ? ['Zwischenfrucht mechanisch beenden', 'Friert vor der Saat nicht ab: mulchen und flach einarbeiten; nur bei tragfähigem Boden.']
        : ['Abgefrorene Zwischenfrucht mulchen / einarbeiten', 'Nur falls Reste die Saat stören; auf Hanglagen als Mulchauflage liegen lassen und in Mulchsaat bestellen.'],
      hardy: ['Winterharte Zwischenfrucht beenden', 'Mulchen und einarbeiten (oder mit Messerwalze bei Frost); früh genug für Rotte und Wasserhaushalt. Freiwerdenden Stickstoff anrechnen.'],
      legume: ['Leguminosen-Zwischenfrucht mulchen und einarbeiten', 'Gebundener Stickstoff wird nach der Einarbeitung frei: in der Düngebedarfsermittlung der Hauptkultur anrechnen.'],
      undersow: ['Untersaat beenden (mulchen / umbrechen)', 'Flach mulchen und einarbeiten bzw. umbrechen; Narbe gut zerkleinern, damit das Saatbett gelingt. Freiwerdenden Stickstoff anrechnen.'],
    }[cc];
    add('ccEnd', 'mulch', end[0], end[1], w.endStart, w.endFinish, ref, cc === 'frost' && !w.noFrost);
    return 'ccEnd';
  }

  /* Kurze Hinweise zur Zwischenfrucht für die Empfehlung (Erosionsschutz, Stickstoff). */
  function catchCropHints(cc, site, target) {
    cc = catchCropOf(cc);
    if (cc === 'none') return [];
    const out = [];
    const slope = !!(site && U.truthy(site.erosion));
    const cover = {
      frost: 'Abgefrorene Reste bleiben als Mulchdecke liegen – erst kurz vor der Saat bearbeiten.',
      hardy: 'Durchgehende Bodenbedeckung bis zum Frühjahr – bester Schutz über Winter.',
      legume: 'Bodenbedeckung über Herbst und Winter; Reste als Mulchauflage nutzen.',
      undersow: 'Der Boden bleibt nach der Ernte ohne Lücke bedeckt.',
    }[cc];
    out.push(slope
      ? `Erosionsschutz (Hanglage): ${cover} Hauptkultur möglichst in Mulchsaat und quer zum Hang bestellen.`
      : `Erosionsschutz: ${cover} Besonders wichtig bei Hanglage (unter Standort markieren).`);
    out.push({
      frost: 'Stickstoff: nimmt Rest-N nach der Ernte auf und mindert die Auswaschung über Winter; nach dem Abfrieren wird ein Teil im Frühjahr wieder verfügbar – in der Düngebedarfsermittlung anrechnen.',
      hardy: 'Stickstoff: hält Rest-N bis ins Frühjahr fest (geringstes Auswaschungsrisiko); freigesetzt wird er erst nach dem Beenden – rechtzeitig beenden, sonst droht eine N-Sperre.',
      legume: 'Stickstoff: Leguminosen binden Luftstickstoff (grob 30–80 kg N/ha je nach Entwicklung), der der Hauptkultur nach der Einarbeitung zugutekommt – anrechnen. Rest-N nehmen sie schwächer auf als Nichtleguminosen.',
      undersow: 'Stickstoff: Die etablierte Untersaat nimmt Rest-N sofort nach der Ernte auf; mit Klee-Anteil zusätzlich N-Bindung – anrechnen.',
    }[cc]);
    if (target && cc === 'legume' && target.family === 'legume') {
      out.push(`Leguminosen-Mischung vor ${target.title}: Leguminosenmüdigkeit und Fußkrankheiten möglich – besser leguminosenfreie Mischung.`);
    }
    return out;
  }

  /* Mehrjährige Kultur, die schon auf dem Feld steht (nur Pflege)? Ohne Angabe einer Vorfrucht wird das angenommen. */
  const isStanding = (previous, target) => target.group === 'grass' && (previous === null || previous.key === target.key);

  /* Liefert [Aufgaben, Warnungen] für den Anbau von `target` ab `now`. */
  function build(previous, target, opt, now, first, soil, catchCrop) {
    const tasks = [], warnings = [];
    let cc = catchCropOf(catchCrop);
    const work = opt.work_days, buffer = 2, flushWait = 7;
    const perennial = target.group === 'grass';
    const standing = isStanding(previous, target);
    if (!target.harvest.length || (!standing && !target.sow.length)) return [tasks, ['Für diese Kultur fehlen Saat-/Erntefenster.']];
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
    if (standing && !win) win = [now, now];
    if (!win) return [tasks, ['Kein nutzbares Saatfenster gefunden.']];
    const [sow, sowEnd] = win;
    if (sow - earliest > 28) warnings.push('Für Vorbereitung und Zeitpuffer wird das nächste ausreichend lange Saatfenster genutzt. Termine prüfen.');
    /* Gründüngung: Umbruch frühestens nach einer Vegetationsperiode (harvest_after), sonst wie bisher 8 Wochen.
       Im Herbst angesäte mehrjährige Bestände werden erst im Folgejahr zum ersten Mal geschnitten. */
    const autumnSown = perennial && U.month(sow) >= 8;
    const hwin = nextWindow(target.harvest, autumnSown ? U.date(U.year(sow) + 1, 1, 1) : sow + (target.harvest_after || 56));
    if (!hwin) return [tasks, ['Kein nutzbares Erntefenster gefunden.']];
    const [harvest, harvestEnd] = hwin;
    const nutrient = (tid, kind, label, detail, start, finish, after) => add(tid, kind, label, detail, start, finish, after === undefined ? null : after, true);

    if (cc !== 'none' && (standing || target.group === 'cover')) {
      warnings.push(standing ? 'Zwischenfrucht entfällt: Bestandspflege eines mehrjährigen Bestands.'
        : 'Zwischenfrucht entfällt: Die Kultur ist selbst eine Zwischenfrucht.');
      cc = 'none';
    }
    const stubbleWork = mode !== 'direct' && preGroup !== 'root';
    const ccPlan = cc === 'none' ? null : catchCropWindows(cc, target, mode, now, sow, work, buffer, stoneWork, residue, stubbleWork ? stubbleStart : null, warnings);
    if (!ccPlan) cc = 'none';

    if (standing) {
      warnings.push(previous === null ? 'Bestandspflege: vorhandener Bestand. Für eine Neuansaat die Vorfrucht angeben.'
        : 'Bestandspflege: Der Bestand steht bereits und wird weitergeführt.');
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
    if (stubbleWork && cc === 'undersow') {
      warnings.push('Untersaat: keine Stoppelbearbeitung, damit der Bestand der Untersaat erhalten bleibt.');
    } else if (stubbleWork) {
      add('stubble', 'shallow', 'Flache Stoppelbearbeitung', 'Scheibenegge / Flachgrubber, ca. 3–7 cm. Nach Raps besonders flach; Stroh gleichmäßig verteilen.', stubbleStart, stubbleStart + work, last);
      last = 'stubble';
      if (mode === 'reduced') find(tasks, 'stubble').optional = true;
      /* Mit Zwischenfrucht unterdrückt deren Bestand den Ausfallaufwuchs; die Stoppelbearbeitung dient als Saatvorbereitung. */
      if (cc === 'none') {
        const t = add('flush', 'cultivate', 'Ausfallaufwuchs beseitigen', 'Erst nach Auflaufen: ganzflächig schneidender Grubber. Wartezeit und Bodenfeuchte beachten.', flushStart, flushStart + work, last);
        t.wait = flushWait;
        last = 'flush';
        if (mode === 'reduced') t.optional = true;
      }
    } else if (mode === 'direct') {
      warnings.push('Direktsaat: Aufwuchs und Strohverteilung kontrollieren; geeignete Direktsaatmaschine verwenden.');
    }

    if (ccPlan) {
      last = catchCropTasks(add, cc, ccPlan, target, mode, last);
    } else if (sow - now > 60 && U.truthy(opt.cover)) {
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
    const winter = target.group === 'winterCereal' || target.name === 'CANOLA' || perennial;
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
    if (perennial) {
      if (sow + 52 < harvest) {
        add('topping', 'mulch', 'Schröpfschnitt bei Bedarf', 'Nur bei starkem Unkrautdruck nach der Ansaat hoch mähen; nicht bei nassem Boden.', sow + 42, sow + 52, 'sow', true);
      }
      warnings.push('Neuansaat. Steht der Bestand schon? Dann als Vorfrucht dieselbe Kultur wählen – dann erscheint nur die Pflege.');
      warnings.push('Eine Folgekultur ist ab Mitte September des ersten Nutzungsjahres eingeplant. Soll der Bestand länger stehen, dieselbe Kultur als Folgekultur eintragen.');
    }
    const h = add('harvest', 'harvest', perennial ? 'Erster Schnitt' : target.harvest_label || (target.group === 'cover' ? 'Zwischenfrucht beenden' : `Ernte: ${target.title}`),
      perennial ? 'Erst bei ausreichendem Bestand und tragfähigem Boden mähen; weitere Schnitte nach Aufwuchs.'
        : target.harvest_detail || 'Reife und Feuchte entscheiden; das Monatsfenster ersetzt keine Bestandskontrolle.', harvest, harvestEnd, 'sow');
    if (target.group === 'cover') h.kind = 'mulch';
    if (target.harvest_kind) h.kind = target.harvest_kind;
    if (Array.isArray(target.hints)) for (const w of target.hints) warnings.push(w);
    sortTasks(tasks);
    return [tasks, warnings];
  }

  /* ---------- Bodenversorgung und Kulturanspruch (Orientierung, ändert Pläne und Bewertungen nicht) ----------
     Qualitative Einstufung je Kultur: 3 = hoch, 2 = mittel, 1 = gering (Anspruch bzw. Entzug).
     `out`: Nährstoffe, die mit dem Erntegut in großer Menge von der Fläche abgefahren werden.
     Der pH-Richtwert (Untergrenze) kommt aus den Standortprofilen des Empfehlers, damit beide übereinstimmen. */
  const NUTRIENT_DISCLAIMER = 'Orientierung für Fruchtfolge und Kulturwahl – ersetzt keine Düngebedarfsermittlung nach ' +
    'Düngeverordnung und keine Beratung.';
  const NUTRIENT_NAMES = { P: 'Phosphor', K: 'Kalium', Mg: 'Magnesium' };
  const LEVEL_TXT = { 1: 'gering', 2: 'mittel', 3: 'hoch' };
  const NUTRIENT_PROFILE = {
    WHEAT: { ph: 2, P: 2, K: 2, Mg: 2 },
    SPRINGWHEAT: { ph: 2, P: 2, K: 2, Mg: 2 },
    BARLEY: { ph: 3, P: 2, K: 2, Mg: 2, ph_why: 'Gerste ist säureempfindlich' },
    SPRINGBARLEY: { ph: 3, P: 2, K: 2, Mg: 2, ph_why: 'Gerste ist säureempfindlich' },
    MALTBARLEY: { ph: 3, P: 2, K: 3, Mg: 2, ph_why: 'Gerste ist säureempfindlich',
      K_why: 'Braugerste braucht gute Kaliumversorgung für Vollgerstenanteil und Kornausbildung' },
    RYE: { ph: 1, P: 1, K: 2, Mg: 1 },
    GREENRYE: { ph: 1, P: 2, K: 3, Mg: 2, out: ['K', 'P'] },
    TRITICALE: { ph: 1, P: 2, K: 2, Mg: 2 },
    TRITICALE_GPS: { ph: 1, P: 2, K: 3, Mg: 2, out: ['K', 'P'] },
    SPELT: { ph: 2, P: 1, K: 2, Mg: 1 },
    OAT: { ph: 1, P: 1, K: 2, Mg: 2 },
    CANOLA: { ph: 3, P: 2, K: 3, Mg: 3, ph_why: 'Raps reagiert auf Bodenversauerung mit schwacher Entwicklung',
      K_why: 'Raps nimmt im Herbst und Frühjahr viel Kalium auf' },
    SUNFLOWER: { ph: 2, P: 2, K: 3, Mg: 2 },
    SOYBEAN: { ph: 2, P: 3, K: 2, Mg: 2, P_why: 'Leguminosen brauchen Phosphor für die Knöllchenbildung' },
    PEA: { ph: 2, P: 3, K: 2, Mg: 2, P_why: 'Leguminosen brauchen Phosphor für die Knöllchenbildung' },
    FABA_BEAN: { ph: 2, P: 3, K: 3, Mg: 2, P_why: 'Leguminosen brauchen Phosphor für die Knöllchenbildung' },
    LENTIL: { ph: 2, P: 2, K: 2, Mg: 1 },
    LUPIN: { ph: 1, P: 2, K: 2, Mg: 2, ph_max: true,
      ph_high: 'Blaue Süßlupine ist kalkempfindlich: Bei pH über {max} drohen Chlorose und Ausfälle – Fläche meiden, keinesfalls vorher kalken.' },
    MAIZE: { ph: 2, P: 3, K: 2, Mg: 2, P_why: 'Mais braucht in der Jugendentwicklung gut verfügbaren Phosphor (Unterfußdüngung)' },
    SILAGEMAIZE: { ph: 2, P: 3, K: 3, Mg: 2, out: ['K', 'P'],
      P_why: 'Mais braucht in der Jugendentwicklung gut verfügbaren Phosphor (Unterfußdüngung)' },
    SORGHUM: { ph: 2, P: 2, K: 3, Mg: 2, out: ['K'] },
    POTATO: { ph: 1, P: 3, K: 3, Mg: 3, out: ['K'], ph_max: true,
      ph_high: 'Kartoffeln: pH über {max} erhöht das Schorfrisiko – vor Kartoffeln nicht kalken, Kalkung in der Fruchtfolge vorziehen.' },
    SUGARBEET: { ph: 3, P: 2, K: 3, Mg: 3, out: ['K'], ph_why: 'Rüben sind säureempfindlich (Aufgang, Wurzelbrand)' },
    CARROT: { ph: 2, P: 2, K: 3, Mg: 2, out: ['K'] },
    BEETROOT: { ph: 3, P: 2, K: 3, Mg: 3, out: ['K'] },
    GREENBEAN: { ph: 2, P: 2, K: 2, Mg: 2 },
    SPINACH: { ph: 3, P: 2, K: 3, Mg: 2, out: ['K'] },
    ONION: { ph: 3, P: 3, K: 2, Mg: 2 },
    GRASS: { ph: 1, P: 2, K: 3, Mg: 2, out: ['K', 'P'] },
    ALFALFA: { ph: 3, P: 3, K: 3, Mg: 2, out: ['K', 'P'], ph_why: 'Luzerne-Knöllchenbakterien sind säureempfindlich' },
    CLOVER: { ph: 2, P: 3, K: 3, Mg: 2, out: ['K', 'P'] },
    ALFALFA_GREEN: { ph: 3, P: 2, K: 2, Mg: 2, ph_why: 'Luzerne-Knöllchenbakterien sind säureempfindlich', returned: true },
    CLOVER_GREEN: { ph: 2, P: 2, K: 2, Mg: 2, returned: true },
    OILSEEDRADISH: { ph: 1, P: 1, K: 1, Mg: 1, returned: true },
    MUSTARD: { ph: 1, P: 1, K: 1, Mg: 1, returned: true },
  };
  const DEFAULT_NUTRIENT = { ph: 2, P: 2, K: 2, Mg: 2 };

  function nutrientProfile(c) {
    if (!c) return null;
    if (c.nutrient) return c.nutrient;
    return NUTRIENT_PROFILE[c.name] || NUTRIENT_PROFILE[c.key] || DEFAULT_NUTRIENT;
  }

  /* pH-Richtbereich der Kultur [Untergrenze, Obergrenze] für die Bodenart (leichte Böden −0,5, Moor −1,0). */
  function phRange(c, soilType) {
    const prof = D.advisor && D.advisor.profiles;
    const pp = prof && (prof[c.name] || prof[c.key]);
    const np = nutrientProfile(c);
    let [lo, hi] = pp ? pp.ph : (np.ph_range || [5.5, 7.5]);
    if (D.advisor && D.advisor.light.includes(soilType)) lo -= 0.5;
    else if (soilType === 'Moor') lo -= 1.0;
    return [lo, hi];
  }

  /* Dauergrünland als Pseudo-Kultur: Anspruch hängt von Nutzung, Schnittzahl und Konservierung ab. */
  function grassNutrientCrop(plan) {
    plan = plan || {};
    const weide = plan.use === 'weide', cuts = weide ? 0 : (plan.cuts === undefined ? 3 : plan.cuts);
    const hay = plan.product === 'hay';
    const what = weide ? 'Weide' : `${hay ? 'Heu' : 'Grassilage'}, ${cuts} Schnitt${cuts === 1 ? '' : 'e'}`;
    let nutrient;
    if (weide) nutrient = { ph: 1, P: 1, K: 1, Mg: 2, ph_range: [5.0, 7.0], note: 'Beweidung führt Nährstoffe größtenteils über die Exkremente zurück.' };
    else if (cuts >= 4 || plan.intensity === 'intensiv') nutrient = { ph: 1, P: 3, K: 3, Mg: 2, out: ['K', 'P'], ph_range: [5.5, 7.0] };
    else if (cuts >= 3) nutrient = { ph: 1, P: 2, K: 3, Mg: 2, out: ['K', 'P'], ph_range: [5.5, 7.0] };
    else nutrient = { ph: 1, P: 2, K: 2, Mg: 2, out: ['K'], ph_range: [5.0, 7.0] };
    return { name: 'GRUENLAND', key: 'GRUENLAND', title: `Dauergrünland (${what})`, harvestTitle: weide ? 'Weide' : (hay ? 'Heu' : 'Grassilage'), nutrient };
  }

  function nutrientSummary(c, soilType) {
    const np = nutrientProfile(c);
    if (!np) return '';
    const [lo] = phRange(c, soilType);
    const out = np.out || [];
    const parts = [`pH ${LEVEL_TXT[np.ph]} (ab ${U.fmtDe(lo, 1)})`];
    for (const n of ['P', 'K', 'Mg']) parts.push(`${n} ${LEVEL_TXT[np[n]]}${out.includes(n) ? ' (hohe Abfuhr)' : ''}`);
    return parts.join(' · ');
  }

  /* Praxis-Hinweise aus Bodenprobe × Kultur × Vorfrucht. Rückgabe: [{warn, text}], wichtigste zuerst.
     soil = letzte Bodenprobe oder null; soilType = Bodenart (Probe oder Standortangabe). */
  function nutrientHints(c, previous, soil, soilType, now) {
    const np = nutrientProfile(c);
    if (!np) return [];
    const hints = [];
    const title = c.title, what = c.harvestTitle || title;
    const out = np.out || [];
    const st = soilType || (soil && soil.soil_type) || '';
    if (!U.truthy(soil)) {
      const high = ['P', 'K', 'Mg'].filter(n => np[n] === 3).map(n => NUTRIENT_NAMES[n]);
      if (np.ph === 3) high.unshift('pH');
      if (high.length) hints.push({ warn: false, text: `Keine Bodenprobe hinterlegt: ${title} stellt hohe Ansprüche an ${high.join(', ')} – eine aktuelle Probe ist hier besonders wichtig.` });
      return hints;
    }
    const ph = soil.ph;
    if (ph !== null && ph !== undefined && ph !== '') {
      const [lo, hi] = phRange(c, st);
      const why = np.ph_why ? `. ${np.ph_why}` : '';
      if (ph < lo) {
        hints.push({ warn: true, text: `Achtung: pH ${U.fmtDe(ph, 1)} liegt unter dem Anspruch von ${title} (ab ca. ${U.fmtDe(lo, 1)})${why}. ` +
          'Kalkung vor der Saat einplanen, Menge nach Laborempfehlung; Kalk braucht Zeit zum Wirken.' });
      } else if (np.ph === 3 && ph < lo + 0.3) {
        hints.push({ warn: false, text: `pH ${U.fmtDe(ph, 1)} knapp am unteren Rand für ${title} (ab ca. ${U.fmtDe(lo, 1)})${why}. Erhaltungskalkung einplanen, damit der Wert nicht absinkt.` });
      }
      if (np.ph_max && ph > hi) hints.push({ warn: true, text: np.ph_high.replace('{max}', U.fmtDe(hi, 1)) });
    }
    for (const n of ['P', 'K', 'Mg']) {
      const cls = soil[n.toLowerCase() + '_class'];
      if (cls !== 'A' && cls !== 'B') continue;
      const name = NUTRIENT_NAMES[n], txt = `Gehaltsklasse ${cls}`, low = cls === 'A' ? 'sehr niedrigem' : 'niedrigem';
      const why = np[n + '_why'] ? ` ${np[n + '_why']}.` : '';
      if (np.returned) {
        hints.push({ warn: false, text: `${name}: ${cls === 'A' ? 'sehr ' : ''}niedriger Bodenvorrat (${txt}). ${title} bindet ${name}, gibt ihn aber nach dem Einarbeiten größtenteils an die Folgekultur zurück; Aufdüngung trotzdem einplanen.` });
      } else if (np[n] === 3 && out.includes(n)) {
        hints.push({ warn: true, text: `Achtung: Hohe ${name}-Abfuhr durch ${what} bei ${low} ${n}-Bodenvorrat (${txt}).${why} ` +
          'Entzug vollständig ersetzen und Aufdüngung einplanen, sonst sinkt der Vorrat weiter; Menge aus der Düngebedarfsermittlung.' });
      } else if (np[n] === 3) {
        hints.push({ warn: true, text: `Achtung: Hoher ${name}-Bedarf von ${title} bei ${low} ${n}-Bodenvorrat (${txt}).${why} ` +
          `${name} rechtzeitig vor der Saat düngen, sonst drohen Ertrags- und Qualitätseinbußen.` });
      } else if (cls === 'A' || out.includes(n)) {
        hints.push({ warn: cls === 'A', text: `${name}: ${CLASS_TXT[cls]} (${txt}). Auch für ${title} (Anspruch ${LEVEL_TXT[np[n]]}) Aufdüngung einplanen.` });
      }
      const pp = previous ? nutrientProfile(previous) : null;
      if (pp && (pp.out || []).includes(n) && !pp.returned) {
        hints.push({ warn: false, text: `${name}: Bodenvorrat ${CLASS_TXT[cls]} (${txt}), und die Vorfrucht ${previous.title} hat viel ${name} abgefahren. ` +
          'Stammt die Probe aus der Zeit vor deren Ernte, ist der Vorrat heute eher noch niedriger – Aufdüngung einplanen.' });
      } else if (pp && pp.returned) {
        hints.push({ warn: false, text: `${name}: Bodenvorrat ${CLASS_TXT[cls]} (${txt}); die Vorfrucht ${previous.title} wurde nicht abgefahren, ein Teil des ${name}s wird nach dem Einarbeiten wieder verfügbar.` });
      }
    }
    if (np.note) hints.push({ warn: false, text: np.note });
    if (hints.length && !soilFresh(soil, now === undefined ? U.today() : now)) {
      hints.push({ warn: false, text: 'Die Bodenprobe ist älter als 6 Jahre – Werte nur eingeschränkt aussagekräftig, neue Probe einplanen.' });
    }
    hints.sort((a, b) => (b.warn ? 1 : 0) - (a.warn ? 1 : 0));
    return hints;
  }

  /* [{crop, year}] prüfen, doppelte Einträge entfernen, max. 10 Einträge. Je Jahr sind mehrere Kulturen möglich
     (z. B. Grünroggen und Silomais als Zweitfrucht); ihre Reihenfolge innerhalb des Jahres bleibt erhalten. */
  function cleanHistory(items) {
    const out = [];
    for (const h of Array.isArray(items) ? items : []) {
      if (!U.isObj(h) || !cropOf(h.crop)) continue;
      let y;
      try { y = U.pyInt(h.year); } catch (e) { continue; }
      if (!(y >= 1950 && y <= 2200)) continue;
      const i = out.findIndex(x => x.year === y && x.crop === h.crop);
      if (i >= 0) out.splice(i, 1);
      out.push({ crop: h.crop, year: y });
    }
    return out.map((h, i) => [h, i]).sort((a, b) => a[0].year - b[0].year || a[1] - b[1]).map(x => x[0]).slice(-10);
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
      catch_crop: catchCropOf(d.catch_crop),
      soil: null,
    };
  }
  function planJson(p) {
    const o = {};
    for (const k of OPTION_KEYS) o[k] = p.options[k];
    return { previous: p.previous, target: p.target, start: U.iso(p.start), options: o, rotation: p.rotation,
      history: p.history, progress: p.progress, machines: p.machines, catch_crop: catchCropOf(p.catch_crop) };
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

  /* Erntejahr der Vorfrucht: das Jahr des Planstarts, wenn ihre Ernte zu diesem Zeitpunkt schon möglich war,
     sonst das Vorjahr (z. B. Planstart im Februar nach Weizen: geerntet im Vorjahr). */
  function previousYear(plan) {
    const y = U.year(plan.start);
    const c = plan.previous ? cropOf(plan.previous) : null;
    if (!c || !c.harvest.length) return y;
    return Math.min(...c.harvest) <= U.month(plan.start) ? y : y - 1;
  }

  /* Historie inkl. der angegebenen Vorfrucht (in ihrem Erntejahr). */
  function history(plan) {
    const h = plan.history.slice();
    const y = previousYear(plan);
    if (plan.previous && cropOf(plan.previous) && !h.some(x => x.crop === plan.previous && x.year === y)) {
      h.push({ crop: plan.previous, year: y });
      h.sort((a, b) => a.year - b.year);
    }
    return h;
  }

  const SEASON_DAYS = 180;
  const sowOf = tasks => { const s = find(tasks, 'sow'); return s ? s.start : null; };

  /* Wie build(), aber mit realistischem Anschluss an die Vorfrucht. Rückgabe: [Aufgaben, Warnungen, Start]. */
  function buildNext(previous, target, opt, start, early, soil, first, catchCrop) {
    early = early === undefined ? null : early;
    if (isStanding(previous, target) && previous !== null) {
      /* Weiteres Nutzungsjahr: beginnt ein Folgeschritt erst im Herbst, zählt die nächste Saison. */
      const from = !first && U.month(start) >= 9 ? U.date(U.year(start) + 1, 1, 1) : start;
      const [t, w] = build(previous, target, opt, from, !!first, soil, catchCrop);
      return [t, w, from];
    }
    const [tasks, warnings] = build(previous, target, opt, start, !!first, soil, catchCrop);
    if (early === null || early >= start) return [tasks, warnings, start];
    const sc = sowOf(tasks);
    const [te, we] = build(previous, target, opt, early, !!first, soil, catchCrop);
    const se = sowOf(te);
    if (sc === null || se === null || sc - se < SEASON_DAYS) return [tasks, warnings, start];
    const name = previous ? previous.title : 'die Vorfrucht';
    let day = start - 7;
    while (day > early) {
      const [t2, w2] = build(previous, target, opt, day, !!first, soil, catchCrop);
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
  /* Ausgangspunkt für die Kultur nach `cycle`. Mehrjährige Bestände bleiben bis Mitte September des Nutzungsjahres stehen. */
  function followStart(cycle, opt, fallback) {
    const harvest = find(cycle.tasks, 'harvest');
    if (harvest && CROPS[cycle.crop].group === 'grass') return [Math.max(harvest.start + 1, U.date(cycle.year, 9, 15)), null];
    return nextStarts(harvest, opt, fallback);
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
      const [tasks, warnings, used] = buildNext(previous, c, plan.options, start, early, plan.soil, i === 0, i === 0 ? plan.catch_crop : null);
      if (i === 0) applyProgress(tasks, plan.progress);
      const h = find(tasks, 'harvest');
      const year = U.year(h ? h.start : used);
      let [score, reasons] = rotationScore(previous, c, hist, year);
      if (previous !== null && isStanding(previous, c)) [score, reasons] = [null, ['Mehrjähriger Bestand wird weitergeführt.']];
      cycles.push({ crop: name, year, score, reasons, warnings, tasks, forecast: i > 0, start: used });
      hist.push({ crop: name, year });
      previous = c;
      [start, early] = followStart(cycles[cycles.length - 1], plan.options, used);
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
    const [start, early] = followStart(last, plan.options, last.start !== null ? last.start : plan.start);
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
      const [start, early] = followStart(last, plan.options, last.start !== null ? last.start : plan.start);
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
    WORK_CHOICES, TILLAGE, CLASS_TXT, SEASON_DAYS, CATCH_CROPS, catchCropOf, catchCropHints, defaultOptions, optionsFrom, soilFresh, soilTasks, task, taskJson,
    sortTasks, makeAdd, nextWindow, find, build, cleanHistory, planFrom, planJson, applyProgress, history, previousYear, buildNext,
    missedSeason, isStanding, nextStarts, followStart, project, slotContext, suggest,
    NUTRIENT_DISCLAIMER, NUTRIENT_PROFILE, nutrientProfile, phRange, grassNutrientCrop, nutrientSummary, nutrientHints,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
