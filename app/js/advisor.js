/* Standortspezifischer Fruchtfolge-Empfehler (Port von ffk/advisor.py).
   Bewertung je Kultur zur Hälfte aus Fruchtfolge und Standort, mit Gründen, standortbezogenen und allgemeinen Nachteilen.
   Richtwerte für Mitteleuropa, ersetzen keine Beratung. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util, A = FFK.DATA.advisor, P = FFK.planner;
  const { CROPS, GROUP_NAMES, crop: cropOf, rotationScore } = FFK.crops;

  const SOIL_ORDER = A.soil_order, SOIL_WATER = A.soil_water, SUIT_TXT = A.suit_txt;
  const LIGHT = new Set(A.light);
  const PROFILES = A.profiles;
  const CANDIDATES = Object.keys(PROFILES).filter(n => n in CROPS);
  const ROW_CROPS = new Set(A.row_crops), COVERING = new Set(A.covering), STONE_SENSITIVE = new Set(A.stone_sensitive);
  const IRRIGATED = new Set(A.irrigated), FORAGE = new Set(A.forage), BIOGAS = new Set(A.biogas), SCLEROTINIA = new Set(A.sclerotinia);
  const CONTRACT = A.contract, CONTRACT_TXT = A.contract_txt, WINTER_CEREAL_BG = A.winter_cereal_bg, BCN_HOSTS = A.bcn_hosts;
  const SITE_FLAGS = A.site_flags, NEG_REASONS = A.neg_reasons;

  function num(v, lo, hi, what) {
    if (v === null || v === undefined || v === '') return null;
    let x;
    try { x = U.pyFloat(U.pyStr(v).replace(/,/g, '.')); } catch (e) { throw new FFK.ValueError(`${what}: keine Zahl`); }
    if (!(lo <= x && x <= hi)) throw new FFK.ValueError(`${what}: Wert außerhalb ${lo}–${hi}`);
    return x;
  }

  function cleanSite(b) {
    b = b || {};
    const st = U.truthy(b.soil_type) ? U.pyStr(b.soil_type) : '';
    if (st && !SOIL_ORDER.includes(st)) throw new FFK.ValueError('Unbekannte Bodenart');
    const s = {
      soil_type: st,
      ackerzahl: num(b.ackerzahl, 1, 120, 'Ackerzahl'),
      ph: num(b.ph, 3, 9, 'pH'),
      precip: num(b.precip, 150, 3000, 'Jahresniederschlag'),
      temp: num(b.temp, -5, 25, 'Jahresmitteltemperatur'),
      elevation: num(b.elevation, -10, 3000, 'Höhenlage'),
    };
    for (const k of SITE_FLAGS) s[k] = U.truthy(b[k]);
    return s;
  }

  function effectiveSite(site, soil) {
    const s = cleanSite(site);
    const notes = [];
    if (!s.soil_type && U.truthy(soil) && SOIL_ORDER.includes(soil.soil_type)) {
      s.soil_type = soil.soil_type;
      notes.push(`Bodenart aus Bodenprobe vom ${U.pyStr(soil.date)}.`);
    }
    if (s.ph === null && U.truthy(soil) && soil.ph !== null && soil.ph !== undefined) {
      s.ph = soil.ph;
      notes.push(`pH aus Bodenprobe vom ${U.pyStr(soil.date)}.`);
    }
    return [s, notes];
  }

  function missingHints(s) {
    const empty = v => v === null || v === undefined || v === '';
    const miss = [['soil_type', 'Bodenart'], ['ackerzahl', 'Ackerzahl'], ['precip', 'Jahresniederschlag'],
      ['temp', 'Jahresmitteltemperatur oder Höhenlage']]
      .filter(([k]) => empty(s[k]) && !(k === 'temp' && s.elevation !== null && s.elevation !== undefined)).map(x => x[1]);
    if (miss.length) {
      return ['Fehlende Angaben (' + miss.join(', ') + ') werden neutral bewertet – die Empfehlung wird mit ' +
        'vollständigen Standortdaten genauer.'];
    }
    return [];
  }

  class Acc {
    constructor() { this.score = 50; this.pros = []; this.cons = []; this.ko = []; }
    pro(w, txt) { this.score += w; this.pros.push([w, txt]); }
    con(w, txt, ko) { this.score -= w; this.cons.push([w, txt]); if (ko) this.ko.push(txt); }
  }
  const fmt = (x, d) => U.fmtDe(x, d || 0);
  const isNum = v => v !== null && v !== undefined;

  function siteEval(name, s, farm, red) {
    const p = PROFILES[name], crop = CROPS[name], a = new Acc();
    const st = s.soil_type;
    if (st) {
      const suit = +p.soil[SOIL_ORDER.indexOf(st)];
      const txt = `Bodenart ${st}: ${SUIT_TXT[suit]}.`;
      if (suit === 3) a.pro(25, txt);
      else if (suit === 2) a.pro(12, txt);
      else if (suit === 1) a.con(8, txt);
      else a.con(35, txt, true);
    }
    const az = s.ackerzahl;
    if (isNum(az)) {
      if (az < p.az - 15) a.con(18, `Ackerzahl ${fmt(az)} deutlich unter dem Richtwert (${p.az}) – Ertrag und Wirtschaftlichkeit unsicher.`);
      else if (az < p.az) a.con(8, `Ackerzahl ${fmt(az)} etwas unter dem Richtwert (${p.az}).`);
      else if (p.az >= 45 && az >= p.az + 15) a.pro(8, `Hohe Ackerzahl (${fmt(az)}) – anspruchsvolle Kultur kann ihr Ertragspotenzial ausschöpfen.`);
      else if (p.az <= 25 && az < 35) a.pro(10, `Kommt mit schwachen Böden (Ackerzahl ${fmt(az)}) gut zurecht.`);
      if (p.az <= 20 && az >= 65) a.con(6, `Auf diesem guten Boden (Ackerzahl ${fmt(az)}) bringen anspruchsvollere Kulturen meist mehr.`);
    }
    const ph = s.ph;
    if (isNum(ph)) {
      let [lo, hi] = p.ph;
      if (LIGHT.has(st)) lo -= 0.5;
      else if (st === 'Moor') lo -= 1.0;
      if (ph < lo - 0.5) a.con(15, `pH ${fmt(ph, 1)} deutlich unter dem Optimum (${fmt(lo, 1)}–${fmt(hi, 1)}) – vorher kalken.`);
      else if (ph < lo) a.con(6, `pH ${fmt(ph, 1)} etwas niedrig (Optimum ab ${fmt(lo, 1)}) – Kalkung prüfen.`);
      else if (ph > hi + 0.5) {
        const extra = name === 'POTATO' ? ' Erhöhtes Schorfrisiko.' : '';
        a.con(8, `pH ${fmt(ph, 1)} über dem Optimum (bis ${fmt(hi, 1)}).${extra}`);
      } else a.pro(4, `pH ${fmt(ph, 1)} im günstigen Bereich.`);
    }
    const pr = s.precip;
    if (isNum(pr)) {
      const eff = pr + (U.has(SOIL_WATER, st) ? SOIL_WATER[st] : 0);
      const deficit = p.water - eff;
      if (s.irrigation) {
        if (deficit > 0 || IRRIGATED.has(name)) {
          a.pro(6, 'Beregnung vorhanden – sichert Ertrag und Qualität.');
          if (deficit > 100) a.con(4, 'Ohne Beregnung wäre die Wasserversorgung zu knapp: Wasserkosten und Wasserrecht einplanen.');
        }
      } else if (deficit > 150) {
        a.con(22, `Wasserversorgung zu knapp: ca. ${fmt(pr)} mm Niederschlag${st ? ' auf ' + st : ''} reichen für den Bedarf (≈ ${p.water} mm) nicht sicher.`);
      } else if (deficit > 50) {
        a.con(10, `Wasser knapp: Trockenstress in trockenen Jahren wahrscheinlich (Bedarf ≈ ${p.water} mm).`);
      } else if (deficit < -100 && p.water <= 450) {
        a.pro(4, 'Ausreichend Wasser; die Kultur bliebe auch in Trockenjahren stabil.');
      } else {
        a.pro(8, 'Wasserversorgung passt zum Bedarf der Kultur.');
      }
      if (IRRIGATED.has(name) && !s.irrigation) a.con(12, 'Ohne Beregnung kaum marktfähige Qualität erreichbar.');
      if (name === 'LENTIL' && pr > 750) a.con(10, 'Viel Niederschlag: Linsen neigen dann zu Lager und Krankheiten.');
    } else if (IRRIGATED.has(name) && !s.irrigation) {
      a.con(12, 'Ohne Beregnung kaum marktfähige Qualität erreichbar.');
    }
    const t = s.temp, el = s.elevation;
    const cold = (isNum(t) && t < p.temp) || (isNum(el) && el > p.alt);
    if (cold) {
      const sev = Math.max(isNum(t) ? p.temp - t : 0, isNum(el) ? (el - p.alt) / 150 : 0);
      const why = [];
      if (isNum(t) && t < p.temp) why.push(`${fmt(t, 1)} °C Jahresmittel (Bedarf ≥ ${fmt(p.temp, 1)} °C)`);
      if (isNum(el) && el > p.alt) why.push(`${fmt(el)} m Höhe (bis ca. ${p.alt} m)`);
      a.con(sev >= 1 ? 25 : 10, 'Zu kühl für eine sichere Abreife: ' + why.join(', ') + '.', sev >= 1.5);
    } else if (isNum(t) || isNum(el)) {
      if (p.temp >= 8) a.pro(8, 'Standort warm genug für diese wärmeliebende Kultur.');
      else if (p.temp <= 5.5 && ((isNum(t) && t < 7.5) || (isNum(el) && el > 500))) a.pro(8, 'Gut für kühlere Lagen geeignet.');
    }
    if (s.waterlogging) {
      if (p.wet === 0) a.con(15, 'Staunässe/Vernässung: Kultur reagiert empfindlich (Wurzelschäden, Auswinterung, Ausfälle).');
      else if (p.wet === 2) a.pro(6, 'Verträgt zeitweise nasse Bedingungen vergleichsweise gut.');
      else a.con(5, 'Staunässe mindert den Ertrag; Befahrbarkeit beachten.');
    }
    if (s.erosion) {
      if (ROW_CROPS.has(name)) a.con(14, 'Erosionsgefährdete Lage: spät deckende Reihenkultur – nur mit Mulchsaat/Untersaat, quer zum Hang.');
      else if (COVERING.has(name)) a.pro(6, 'Deckt den Boden über Winter/früh im Jahr – günstig auf erosionsgefährdeter Fläche.');
    }
    if (s.stones && STONE_SENSITIVE.has(name)) a.con(12, 'Steiniger Boden: erschwert Ernte bzw. Rodung und schädigt Technik/Erntegut.');
    if (s.blackgrass) {
      if (U.has(WINTER_CEREAL_BG, name)) {
        a.con(WINTER_CEREAL_BG[name], 'Ackerfuchsschwanz/Windhalm-Druck: Herbstsaat fördert die Ungräser (späte Saat, Pflug, Sommerung erwägen).');
      } else if (crop.sow.length && Math.min(...crop.sow) <= 6 && name !== 'CLOVER' && name !== 'ALFALFA') {
        a.pro(10, 'Sommerung bei Ackerfuchsschwanz/Windhalm: Ungräser lassen sich vor der Saat beseitigen.');
      } else if (name === 'CLOVER' || name === 'ALFALFA') {
        a.pro(12, 'Mehrjähriges Feldfutter mit häufigem Schnitt unterdrückt Ackerfuchsschwanz und Windhalm wirksam.');
      }
    }
    if (s.clubroot && crop.family === 'brassica') {
      a.con(35, 'Kohlhernie auf der Fläche: Dauersporen überdauern viele Jahre – Raps nur mit resistenter Sorte, besser meiden.', true);
    }
    if (s.nematodes && U.has(BCN_HOSTS, name)) {
      a.con(BCN_HOSTS[name], 'Rübenzystennematoden: Wirtspflanze vermehrt den Befall – nur tolerante/resistente Sorten, Abstand vergrößern.');
    }
    farm = farm || {};
    const key = U.has(CONTRACT, name) ? CONTRACT[name] : null;
    if (key) {
      if (farm[key]) a.pro(10, `${CONTRACT_TXT[key]} vorhanden – Absatz gesichert.`);
      else a.con(25, `Ohne ${CONTRACT_TXT[key]} kein gesicherter Absatz (Vertragsanbau).`, true);
    }
    const forage = !!farm.forage, biogas = !!farm.biogas;
    if (FORAGE.has(name)) {
      if (forage) a.pro(15, 'Liefert Grund-/Eiweißfutter für die eigene Tierhaltung.');
      else if (biogas && name !== 'ALFALFA') a.pro(10, 'Verwertung in der Biogasanlage möglich.');
      else a.con(20, 'Kein Futterbedarf und keine Biogasanlage angegeben – Verwertung/Absatz unklar.', name !== 'CLOVER');
    } else if (BIOGAS.has(name) && biogas) {
      a.pro(5, 'Auch als Biogas-Substrat verwertbar.');
    }
    if (name === 'SORGHUM' && !(forage || biogas)) a.con(15, 'Ohne Biogasanlage oder Futterbedarf kaum Absatz (Körnersorghum ist ein Nischenmarkt).');
    if (farm.eco) {
      if (crop.family === 'legume') a.pro(12, 'Ökolandbau: Leguminose bringt Stickstoff in die Fruchtfolge.');
      if (name === 'CLOVER') a.pro(8, 'Ökolandbau: Kleegras ist die wichtigste Stickstoff- und Unkrautregulierungs-Kultur.');
      if (['CANOLA', 'SUGARBEET', 'ONION', 'CARROT'].includes(name)) a.con(12, 'Ökolandbau: ohne chemischen Pflanzenschutz hoher Aufwand bzw. hohes Ausfallrisiko.');
      if (name === 'WHEAT' || name === 'SPRINGWHEAT') a.con(4, 'Ökolandbau: Backqualität meist nur nach Kleegras oder Leguminose erreichbar.');
    }
    if (red) {
      if (crop.family === 'legume') a.pro(10, 'Rotes Gebiet: kommt ohne N-Düngung aus, die Düngebeschränkung (−20 %) trifft sie nicht.');
      else if (name === 'WHEAT' || name === 'SPRINGWHEAT') a.con(8, 'Rotes Gebiet: N-Abschlag erschwert Proteingehalt und Qualitätsweizen.');
      else if (name === 'CANOLA') a.con(8, 'Rotes Gebiet: Herbst-N für Raps stark eingeschränkt.');
      else if (['RYE', 'SPELT', 'OAT', 'SUNFLOWER', 'SORGHUM'].includes(name)) a.pro(5, 'Rotes Gebiet: geringer N-Bedarf passt zur Düngebeschränkung.');
    }
    a.score = Math.max(0, Math.min(100, a.score));
    return a;
  }

  /* Fruchtfolgebewertung mit Zusatzregeln: [Punkte, Pro, Contra, K.O.] */
  function rotationEval(prev, crop, history, year, tasks, warnings, start) {
    let [score, reasons] = rotationScore(prev, crop, history, year);
    const pros = [], cons = [], ko = [];
    if (score <= 10) ko.push('Gleiche Kultur bzw. Anbaupause nicht eingehalten.');
    for (const r of reasons) {
      if (r.startsWith('Bewertung nur aus')) continue;
      if (NEG_REASONS.some(x => r.startsWith(x))) cons.push([(100 - score) / 10, r]);
      else pros.push([score / 10, r]);
    }
    const recent = history.filter(h => year - h.year <= 4 && h.year < year).sort((a, b) => b.year - a.year);
    const rc = recent.filter(h => cropOf(h.crop)).map(h => CROPS[h.crop]);
    const last2 = recent.filter(h => year - h.year <= 2 && cropOf(h.crop)).map(h => CROPS[h.crop]).slice(0, 2);
    if (last2.length === 2 && last2.every(c => c.family === 'cereal' && c.group !== 'maize')) {
      if (crop.family === 'cereal' && crop.group !== 'maize') {
        score -= 15;
        cons.push([15, 'Dritte Getreidekultur in Folge: Fußkrankheiten und Ungräser nehmen deutlich zu.']);
      } else {
        score += 5;
        pros.push([5, 'Unterbricht eine getreidereiche Folge (Gesundungsfrucht).']);
      }
    }
    if (SCLEROTINIA.has(crop.name)) {
      const hits = recent.filter(h => year - h.year <= 3 && SCLEROTINIA.has(h.crop) && CROPS[h.crop].key !== crop.key).map(h => CROPS[h.crop].title);
      if (hits.length) {
        score -= 10;
        cons.push([10, `Sclerotinia: Wirtspflanze (${hits.join(', ')}) stand in den letzten 3 Jahren auf der Fläche.`]);
      }
    }
    if (crop.family === 'legume') {
      const leg = rc.filter(c => c.family === 'legume' && c.key !== crop.key).map(c => c.title);
      if (leg.length) {
        score -= 12;
        cons.push([12, `Leguminosen-Abstand zu kurz (${leg.join(', ')} in den letzten 4 Jahren): Fußkrankheiten/Leguminosenmüdigkeit.`]);
      }
    }
    if (P.missedSeason(crop, tasks, start)) {
      score -= 20;
      cons.push([20, 'Saatfenster nach der Vorfrucht in dieser Saison nicht erreichbar – Aussaat erst ein Jahr später.']);
      ko.push('Saatfenster nicht erreichbar.');
    }
    for (const w of warnings) {
      if (w.startsWith('Enge Folge')) {
        score -= 5;
        cons.push([5, w.split(' Bei späterer')[0]]);
      }
    }
    if (crop.name === 'CANOLA' && prev && prev.name === 'WHEAT') {
      cons.push([0, 'Raps nach Weizen: späte Weizenernte verkürzt die Rapsaussaat – frühe Sorte oder Gerste als Vorfrucht günstiger.']);
    }
    if (crop.name === 'CLOVER' || crop.name === 'ALFALFA') {
      cons.push([0, 'Mehrjährig: Die Planung zeigt nur die Bestandspflege; Folgekultur nach dem Umbruch separat planen.']);
    }
    return [Math.max(0, Math.min(100, score)), pros, cons, ko];
  }

  function category(score) {
    if (score >= 72) return 'sehr empfehlenswert';
    if (score >= 58) return 'empfehlenswert';
    if (score >= 42) return 'bedingt geeignet';
    return 'nicht empfohlen';
  }

  function evaluate(prev, crop, history, year, tasks, warnings, start, site, farm, red) {
    const [rot, rpros, rcons, rko] = rotationEval(prev, crop, history, year, tasks, warnings, start);
    const acc = siteEval(crop.name, site, farm, red);
    let total = 0.5 * rot + 0.5 * acc.score;
    total = Math.min(total, Math.min(rot, acc.score) + 30);
    if (rko.some(k => k.startsWith('Gleiche Kultur'))) total = Math.min(total, 25);
    if (acc.ko.length || rko.length) total = Math.min(total, 35);
    return [U.round(total), rot, U.round(acc.score), rpros, rcons, acc];
  }

  function scorerFor(site, farm, red) {
    return function (prev, crop, history, year, tasks, warnings) {
      if (!U.has(PROFILES, crop.name)) return -1;
      const start = tasks.length ? Math.min(...tasks.map(t => t.start)) : U.today();
      return evaluate(prev, crop, history, year, tasks, warnings, start, site, farm, red)[0];
    };
  }

  const byWeightDesc = xs => xs.slice().sort((a, b) => b[0] - a[0]);

  function summary(crop, total, pros, cons) {
    const good = (pros.find(([w]) => w > 0) || [])[1];
    const bad = (cons.find(([w]) => w > 0) || [])[1];
    const parts = [`${crop.title}: ${category(total)} (${total} Punkte).`];
    if (good) parts.push('Stärkster Grund: ' + good);
    if (bad) parts.push('Größter Nachteil: ' + bad);
    return parts.join(' ');
  }

  function recommend(plan, site, farm, red, slot, soil) {
    slot = slot || 0;
    const [s, src] = effectiveSite(site, soil);
    const [prev, history, start, early] = P.slotContext(plan, slot);
    const items = [];
    for (const name of CANDIDATES) {
      const crop = CROPS[name];
      const [tasks, warnings, used] = P.buildNext(prev, crop, plan.options, start, early, plan.soil);
      const h = P.find(tasks, 'harvest');
      const year = U.year(h ? h.start : used);
      const [total, rot, siteScore, rpros, rcons, acc] = evaluate(prev, crop, history, year, tasks, warnings, used, s, farm, red);
      const sow = P.find(tasks, 'sow');
      const pros = byWeightDesc(rpros.concat(acc.pros));
      const consSite = byWeightDesc(rcons.concat(acc.cons));
      items.push({
        crop: name, title: crop.title, group: U.has(GROUP_NAMES, crop.group) ? GROUP_NAMES[crop.group] : crop.group,
        score: total, rotation: rot, site: siteScore, category: category(total),
        sow: sow ? U.iso(sow.start) : null, harvest_year: year,
        pros: pros.map(x => x[1]).concat(PROFILES[name].pros.map(t => 'Allgemein: ' + t)),
        cons_site: consSite.map(x => x[1]),
        cons_general: PROFILES[name].cons.slice(),
        summary: summary(crop, total, pros, consSite),
      });
    }
    items.sort((a, b) => b.score - a.score || b.site - a.site);
    const hints = src.concat(missingHints(s));
    if (prev === null && slot === 0) hints.push('Ohne Vorfrucht ist die Fruchtfolgebewertung neutral (60 Punkte).');
    return {
      slot, previous: prev ? prev.title : null, start: U.iso(start), site: s, hints, items,
      disclaimer: 'Richtwerte für Mitteleuropa, keine Beratung. Sortenwahl, Preise, Verträge und ' +
        'Wirtschaftlichkeit selbst prüfen.',
    };
  }

  /* ---------- Standort- und Klimahinweise je Schlag ----------
     Ergänzen die Empfehlung um konkrete Hinweise aus Schlagdaten (Bodenart, Hanglage, Größe) und – falls abgerufen –
     aus Open-Meteo-Tageswerten (Temperatur, Tiefsttemperatur, Niederschlag). Die Punkte der Empfehlung bleiben
     unverändert (identisch mit der Python-Referenz); ohne Klimadaten entstehen nur die statischen Hinweise. */
  const HEAVY = new Set(A.heavy || []);
  /* Frostempfindliche Sommerungen: Schwelle der Lufttemperatur (2 m), ab der Spätfrost nach dem Auflauf schadet. */
  const FROST_SENSITIVE = { GREENBEAN: 0, SOYBEAN: 0, SORGHUM: 0, POTATO: 0, MAIZE: -2, SILAGEMAIZE: -2, SUNFLOWER: -2, SUGARBEET: -2, BEETROOT: -2 };
  const WARM_START = new Set(['MAIZE', 'SILAGEMAIZE', 'SOYBEAN', 'SUNFLOWER', 'SORGHUM', 'GREENBEAN']);
  const WINTER_TENDER = new Set(['BARLEY', 'CANOLA']);
  const DEEP_ROOTED = new Set(['ALFALFA', 'SORGHUM', 'RYE', 'SUNFLOWER']);
  /* Tage von der Saat (Kartoffel: Pflanzung) bis zum Auflauf, grob */
  const EMERGE_DAYS = { POTATO: 25, SUGARBEET: 18, BEETROOT: 18 };
  const SEEDLING_TOLERANT = new Set(['SUGARBEET', 'BEETROOT']);
  const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const MONTH_START = MONTH_DAYS.reduce((a, d, i) => (a.push(a[i] + d), a), [0]);
  const MONTH_NAMES = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const FROST_FROM = 1, FROST_TO = MONTH_START[6]; /* Spätfrost: 1. Januar bis 30. Juni */

  /* Tag im Jahr (1–365) ohne Schalttag; der 29.02. zählt wie der 01.03. */
  const doyOf = (mo, d) => MONTH_START[mo - 1] + Math.min(d, MONTH_DAYS[mo - 1]) + (mo === 2 && d === 29 ? 1 : 0);
  function doyIso(iso) {
    const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? doyOf(+m[1], +m[2]) : null;
  }
  function ddmm(doy) {
    doy = Math.max(1, Math.min(365, Math.round(doy)));
    let mo = 0;
    while (mo < 11 && doy > MONTH_START[mo + 1]) mo++;
    const d = doy - MONTH_START[mo];
    return `${String(d).padStart(2, '0')}.${String(mo + 1).padStart(2, '0')}.`;
  }
  const finite = v => (typeof v === 'number' && isFinite(v) ? v : null);
  const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sentence = t => (t.endsWith('.') ? t : t + '.');
  const quantile = (xs, q) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(q * s.length) - 1)] : null; };

  /* Wertet Open-Meteo-Tageswerte (daily.time, temperature_2m_mean, temperature_2m_min, precipitation_sum) aus.
     Nur (nahezu) vollständige Jahre zählen; mit weniger als 3 Jahren gibt es keine Auswertung (null). */
  function climateStats(daily) {
    if (!U.isObj(daily) || !Array.isArray(daily.time)) return null;
    const T = daily.time, tm = daily.temperature_2m_mean || [], tn = daily.temperature_2m_min || [], pr = daily.precipitation_sum || [];
    const years = new Map();
    for (let i = 0; i < T.length; i++) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(T[i]));
      if (!m) continue;
      const y = +m[1], mo = +m[2];
      if (!years.has(y)) years.set(y, []);
      years.get(y).push({ mo, doy: doyOf(mo, +m[3]), t: finite(tm[i]), tn: finite(tn[i]), p: finite(pr[i]) });
    }
    const per = [];
    for (const [y, days] of [...years.entries()].sort((a, b) => a[0] - b[0])) {
      if (days.filter(d => d.t !== null && d.p !== null).length < 330) continue;
      const sumP = f => days.filter(d => d.p !== null && f(d)).reduce((a, d) => a + d.p, 0);
      const tAll = days.filter(d => d.t !== null).map(d => d.t);
      const tSpring = days.filter(d => d.t !== null && (d.mo === 3 || d.mo === 4)).map(d => d.t);
      const withMin = days.filter(d => d.tn !== null);
      const lastBelow = thr => withMin.filter(d => d.doy >= FROST_FROM && d.doy <= FROST_TO && d.tn < thr).reduce((a, d) => Math.max(a, d.doy), 0);
      let spell = 0, run = 0;
      for (const d of days) {
        if (d.mo < 4 || d.mo > 6) continue;
        run = d.p !== null && d.p < 1 ? run + 1 : 0;
        spell = Math.max(spell, run);
      }
      per.push({
        y, temp: mean(tAll), precip: sumP(() => true) * 365 / days.filter(d => d.p !== null).length,
        summer: sumP(d => d.mo >= 6 && d.mo <= 8), veg: sumP(d => d.mo >= 4 && d.mo <= 9),
        spring: sumP(d => d.mo === 3 || d.mo === 4), springT: mean(tSpring), autumn: sumP(d => d.mo === 9 || d.mo === 10),
        heavy: days.filter(d => d.mo >= 5 && d.mo <= 8 && d.p !== null && d.p >= 20).length, spell,
        frostDays: withMin.filter(d => d.tn < 0).length, tmin: withMin.length ? Math.min(...withMin.map(d => d.tn)) : null,
        hasMin: withMin.length >= 330, lf0: lastBelow(0), lf2: lastBelow(-2),
      });
    }
    if (per.length < 3) return null;
    const avg = (k, d) => U.round(mean(per.map(x => x[k]).filter(v => v !== null)), d || 0);
    const mins = per.filter(x => x.hasMin);
    const out = {
      from: per[0].y, to: per[per.length - 1].y, years: per.length,
      temp: avg('temp', 1), precip: avg('precip'), summer_precip: avg('summer'), veg_precip: avg('veg'),
      spring_precip: avg('spring'), spring_temp: avg('springT', 1), autumn_precip: avg('autumn'),
      heavy_rain_days: avg('heavy', 1), dry_spell: avg('spell'),
    };
    if (mins.length >= 3) {
      out.frost_days = U.round(mean(mins.map(x => x.frostDays)));
      out.tmin_year = U.round(mean(mins.map(x => x.tmin)), 1);
      out.last_frost = mins.map(x => x.lf0);
      out.last_frost_2 = mins.map(x => x.lf2);
    }
    return out;
  }

  /* Prüft gespeicherte bzw. übergebene Klimakennwerte; ungültige oder unvollständige Daten ergeben null (kein Fehler). */
  function cleanClimate(c) {
    if (!U.isObj(c)) return null;
    const n = (k, lo, hi) => { const v = finite(typeof c[k] === 'string' ? Number(c[k]) : c[k]); return v !== null && v >= lo && v <= hi ? v : null; };
    const out = {
      from: n('from', 1900, 2200), to: n('to', 1900, 2200), years: n('years', 1, 200),
      temp: n('temp', -20, 35), precip: n('precip', 0, 6000), summer_precip: n('summer_precip', 0, 3000),
      veg_precip: n('veg_precip', 0, 5000), spring_precip: n('spring_precip', 0, 2000), spring_temp: n('spring_temp', -20, 30),
      autumn_precip: n('autumn_precip', 0, 2000), heavy_rain_days: n('heavy_rain_days', 0, 100), dry_spell: n('dry_spell', 0, 120),
      frost_days: n('frost_days', 0, 366), tmin_year: n('tmin_year', -60, 30),
    };
    for (const k of ['from', 'to', 'years', 'temp', 'precip', 'summer_precip', 'veg_precip', 'spring_precip', 'spring_temp',
      'autumn_precip', 'heavy_rain_days', 'dry_spell']) if (out[k] === null) return null;
    for (const k of ['last_frost', 'last_frost_2']) {
      const xs = c[k];
      out[k] = Array.isArray(xs) && xs.length && xs.length <= 200 && xs.every(v => Number.isInteger(v) && v >= 0 && v <= 366) ? xs.slice() : null;
    }
    if (typeof c.fetched === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c.fetched)) out.fetched = c.fetched;
    return out;
  }

  /* Hinweise für einen Schlag. s: (effektive) Standortangaben, climate: Kennwerte aus climateStats oder null,
     area: Schlaggröße in ha, items: Empfehlungsliste (Kultur und frühester Saattermin).
     Ergebnis: { general: [...], crops: { KULTUR: [...] }, climate: Kennwerte|null } */
  function localHints(s, climate, area, items) {
    s = s || {};
    const c = cleanClimate(climate);
    const st = s.soil_type || '', heavy = HEAVY.has(st), light = LIGHT.has(st);
    const ha = finite(area);
    const general = [], crops = {};
    const add = (name, txt) => { (crops[name] = crops[name] || []).push(txt); };
    const n = c ? c.years : 0;

    /* Klimakennwerte und Einordnung */
    const dry = c && c.summer_precip !== null && !s.irrigation && (c.summer_precip < 180 || (c.veg_precip !== null && c.veg_precip < 300));
    const wetSpring = c && c.spring_precip !== null && c.spring_precip > 130;
    const coolSpring = c && c.spring_temp !== null && c.spring_temp < 6;
    const wetAutumn = c && c.autumn_precip !== null && c.autumn_precip > 150;
    const stormy = c && c.heavy_rain_days !== null && c.heavy_rain_days >= 2;
    const lf0 = c && c.last_frost, lateYears = lf0 ? lf0.filter(d => d >= doyOf(5, 1)).length : 0;
    if (c) {
      general.push(`Klima ${c.from}–${c.to} am Schlag (Open-Meteo, Reanalyse): Ø ${fmt(c.temp, 1)} °C, ${fmt(c.precip)} mm/Jahr, ` +
        sentence(`davon ${fmt(c.summer_precip)} mm Juni–August` + (lf0 ? `; letzter Frost im Mittel am ${ddmm(quantile(lf0, 0.5))}` : '')));
      if (dry) {
        general.push(`Trockenheitsrisiko: Im Sommer fallen im Mittel nur ${fmt(c.summer_precip)} mm (Juni–August), ` +
          `${fmt(c.veg_precip)} mm von April bis September${light ? ` – auf ${st} mit wenig Wasserspeicher besonders kritisch` : ''}. ` +
          'Früh räumende Winterungen und trockenheitstolerante Kulturen sind im Vorteil; Wasser sparend bearbeiten.');
      }
      if (c.dry_spell !== null && c.dry_spell >= 18 && !s.irrigation) {
        general.push(`Frühjahrstrockenheit: Die längste Phase ohne nennenswerten Regen (April–Juni) dauert im Mittel ${fmt(c.dry_spell)} Tage – ` +
          'Saatbett rückverfestigen, Bodenwasser schonen, Sommerungen nicht zu spät säen.');
      }
      if (lf0 && (lateYears / lf0.length >= 0.3 || quantile(lf0, 0.5) >= doyOf(4, 25))) {
        general.push(`Spätfrostlage: Letzter Frost (unter 0 °C) im Mittel am ${ddmm(quantile(lf0, 0.5))}, in ${lateYears} von ${lf0.length} Jahren ` +
          `nach dem 01.05. (spätestens ${ddmm(Math.max(...lf0))}). Frostempfindliche Sommerungen (Mais, Soja, Bohnen, Kartoffeln) nicht zu früh legen.`);
      }
      if (wetSpring || coolSpring) {
        const what = [wetSpring ? `nass (${fmt(c.spring_precip)} mm im März–April)` : '', coolSpring ? `kühl (Ø ${fmt(c.spring_temp, 1)} °C im März–April)` : ''].filter(Boolean).join(' und ');
        general.push(`Frühjahr ${what}: Boden trocknet und erwärmt sich spät – Befahrbarkeit und Saattermine im Frühjahr knapper` +
          `${heavy || s.waterlogging ? `, auf ${heavy ? st : 'staunassem Boden'} besonders` : ''}. Nur bei abgetrocknetem Boden befahren.`);
      }
      if (wetAutumn && (heavy || s.waterlogging)) {
        general.push(`Nasser Herbst (${fmt(c.autumn_precip)} mm im September–Oktober) auf ${heavy ? st : 'staunassem Boden'}: ` +
          'Späte Ernten und Herbstsaaten werden oft schwierig – Kulturen mit früher Ernte bevorzugen, Herbstsaat rechtzeitig.');
      }
      if (stormy && s.erosion) {
        general.push(`Starkregen: Im Mittel ${fmt(c.heavy_rain_days, 1)} Tage mit mindestens 20 mm Regen zwischen Mai und August – ` +
          'auf der Hanglage hohes Abtragsrisiko bei offenem Boden.');
      }
      if (c.tmin_year !== null && c.tmin_year <= -15) {
        general.push(`Strenge Winter: Tiefstwert im Mittel ${fmt(c.tmin_year, 1)} °C pro Winter – Auswinterungsrisiko bei Wintergerste und Raps (Kahlfrost).`);
      }
    } else {
      general.push('Für klimabezogene Hinweise (Trockenheit, Spätfrost, nasses Frühjahr) „Klimawerte für diesen Schlag schätzen“ nutzen. ' +
        'Ohne Klimadaten beruhen die Hinweise nur auf den Standortangaben.');
    }

    /* Statische Schlagdaten */
    if (heavy) {
      general.push(`Schwerer Boden (${st}): kurzes Zeitfenster für Bearbeitung und Befahrung im Frühjahr und Herbst – ` +
        'nur bei abgetrocknetem Boden fahren, Reifendruck senken, Herbstfurche/Frostgare für Sommerungen nutzen.');
    } else if (light && !s.irrigation && !dry) {
      general.push(`Leichter Boden (${st}): geringe Wasserspeicherung – in trockenen Frühsommern leiden vor allem spät räumende Sommerungen.`);
    }
    if (s.erosion) {
      const big = ha !== null && ha >= 5;
      general.push('Hanglage/erosionsgefährdet: quer zum Hang bewirtschaften, Mulch- oder Direktsaat und Zwischenfrüchte nutzen' +
        (big ? `; bei ${fmt(ha, 1)} ha lange Fließwege – mit Grünstreifen oder Schlagteilung unterbrechen` : '') +
        '. Erosionsgefährdungsklasse (GLÖZ 5) im Agrarantrag prüfen.');
    }
    if (ha !== null && ha >= 20 && (heavy || s.waterlogging)) {
      general.push(`Große Fläche (${fmt(ha, 1)} ha) bei begrenzter Befahrbarkeit: Schlagkraft für kurze Arbeitsfenster einplanen ` +
        'oder Kulturen mit unterschiedlichen Saat- und Ernteterminen kombinieren.');
    }

    /* Kulturbezogene Hinweise */
    for (const it of items || []) {
      const name = it.crop, crop = CROPS[name], p = PROFILES[name];
      if (!crop || !p) continue;
      const sowMin = crop.sow.length ? Math.min(...crop.sow) : null, harvMax = crop.harvest.length ? Math.max(...crop.harvest) : null;
      const springSown = sowMin !== null && sowMin >= 3 && sowMin <= 6 && name !== 'ALFALFA' && name !== 'CLOVER';
      const autumnSown = sowMin !== null && sowMin >= 8;
      const row = ROW_CROPS.has(name);

      /* Erosion: Hanglage + Reihenkultur */
      if (s.erosion && row) {
        let t = `Hanglage + Reihenkultur: Der Boden bleibt bis zum Reihenschluss (etwa Juni) offen`;
        if (c && c.heavy_rain_days !== null) t += ` – im Mittel ${fmt(c.heavy_rain_days, 1)} Starkregentage (≥ 20 mm) von Mai bis August`;
        t += '. Mulch- oder Direktsaat, Untersaat und Reihen quer zum Hang';
        if (ha !== null && ha >= 5) t += `; auf ${fmt(ha, 1)} ha Erosionsschutzstreifen oder Schlagteilung`;
        add(name, t + '.');
      }

      /* Spätfrost nach dem Auflauf */
      if (c && U.has(FROST_SENSITIVE, name) && it.sow) {
        const thr = FROST_SENSITIVE[name], list = thr === 0 ? c.last_frost : c.last_frost_2;
        const sowDoy = doyIso(it.sow);
        if (list && sowDoy !== null && sowDoy <= FROST_TO) {
          const days = U.has(EMERGE_DAYS, name) ? EMERGE_DAYS[name] : 14, emerge = sowDoy + days;
          const hits = list.filter(d => d > emerge).length;
          if (hits) {
            const verb = name === 'POTATO' ? 'Pflanzung' : 'Saat';
            const q = quantile(list, 0.8), ok = list.filter(d => d <= q).length;
            let t = `Spätfrost: Bei ${verb} ab ${ddmm(sowDoy)} (Auflauf etwa ${ddmm(emerge)}) gab es in ${hits} von ${list.length} Jahren danach noch Frost ` +
              `unter ${thr === 0 ? '0' : '−2'} °C (zuletzt am ${ddmm(Math.max(...list))}). Nach dem ${ddmm(q)} blieb es in ${ok} von ${list.length} Jahren frostfrei.`;
            if (SEEDLING_TOLERANT.has(name)) t += ' Keimlinge sind bis etwa zum 4-Blatt-Stadium frostempfindlich – Saattermin an der Wetterprognose ausrichten.';
            else if (q - days >= sowDoy + 5) t += ` ${verb} möglichst nicht vor ca. ${ddmm(q - days)}`;
            add(name, sentence(t));
          }
        }
      }

      /* Kühles/nasses Frühjahr bzw. schwerer Boden bei Frühjahrsaussaat */
      if (springSown && sowMin <= 4 && (wetSpring || coolSpring || (heavy && sowMin === 3))) {
        if (c && (wetSpring || coolSpring)) {
          const why = [wetSpring ? `${fmt(c.spring_precip)} mm` : '', coolSpring ? `Ø ${fmt(c.spring_temp, 1)} °C` : ''].filter(Boolean).join(', ');
          add(name, `${wetSpring ? 'Nasses' : 'Kühles'} Frühjahr (${why} im März–April): Aussaat ${MONTH_NAMES[sowMin - 1]} oft erst verspätet möglich` +
            (heavy ? ` – auf ${st} Strukturschäden durch zu frühes Befahren vermeiden` : '') + '.');
        } else if (heavy) {
          add(name, `Frühjahrsaussaat auf ${st}: erst bei abgetrocknetem Boden säen; Herbstfurche oder Mulchsaat erleichtern das Saatbett.`);
        }
      }
      if (c && coolSpring && WARM_START.has(name)) {
        add(name, `Kühles Frühjahr (Ø ${fmt(c.spring_temp, 1)} °C im März–April): Saat erst bei rund 8–10 °C Bodentemperatur, sonst verzögerter Auflauf.`);
      }

      /* Trockenheit */
      if (dry) {
        if (springSown && harvMax !== null && harvMax >= 8 && p.water >= 550) {
          add(name, `Trockenheitsrisiko: ${fmt(c.summer_precip)} mm Niederschlag Juni–August bei einem Wasserbedarf von ≈ ${p.water} mm – ` +
            `Ertragseinbußen in trockenen Jahren wahrscheinlich${light ? ` (auf ${st} verstärkt)` : ''}; Beregnung oder frühe Sorte prüfen.`);
        } else if (autumnSown && harvMax !== null && harvMax <= 8 && name !== 'SPELT') {
          add(name, 'Winterung nutzt die Winterfeuchte und ist vor der Sommertrockenheit weitgehend abgereift.');
        } else if (DEEP_ROOTED.has(name)) {
          add(name, 'Tief wurzelnd bzw. trockenheitstolerant – kommt mit dem trockenen Sommer vergleichsweise gut zurecht.');
        }
      }

      /* Späte Ernte auf schwerem oder staunassem Boden */
      if (row && harvMax !== null && harvMax >= 9 && (heavy || s.waterlogging)) {
        add(name, `Späte Ernte bzw. Rodung (bis ${MONTH_NAMES[harvMax - 1]}) auf ${heavy ? st : 'staunassem Boden'}: Befahrbarkeit oft eingeschränkt` +
          (c && wetAutumn ? ` – im Mittel ${fmt(c.autumn_precip)} mm im September–Oktober` : '') + '; bodenschonende Technik und Reifendruck beachten.');
      }

      /* Winterhärte */
      if (c && c.tmin_year !== null && c.tmin_year <= -15 && WINTER_TENDER.has(name)) {
        add(name, `Kahlfrost: Tiefstwert im Mittel ${fmt(c.tmin_year, 1)} °C – winterharte Sorte und gute Vorwinterentwicklung anstreben.`);
      }

      /* Schlaggröße */
      if (ha !== null && ha < 2 && (row || U.has(CONTRACT, name))) {
        add(name, `Kleiner Schlag (${fmt(ha, 2)} ha): hoher Anteil an Rüst- und Wendezeiten; Spezialtechnik bzw. viele Überfahrten verteuern die Kultur je Hektar.`);
      }
    }
    return { general, crops, climate: c };
  }

  /* Bodenversorgung je Kandidat für die Empfehlung an Position `slot`: {Kultur: [{warn, text}]}.
     Nur Hinweise – Punkte und Reihenfolge der Empfehlung bleiben unverändert. */
  function nutrientNotes(plan, slot, soil, site) {
    let s;
    try { s = effectiveSite(site, soil)[0]; } catch (e) { s = { soil_type: soil && soil.soil_type ? soil.soil_type : '' }; }
    const prev = P.slotContext(plan, slot || 0)[0];
    const out = {};
    for (const name of CANDIDATES) out[name] = P.nutrientHints(CROPS[name], prev, soil, s.soil_type);
    return { previous: prev ? prev.title : null, items: out, disclaimer: P.NUTRIENT_DISCLAIMER };
  }

  FFK.advisor = { SOIL_ORDER, PROFILES, CANDIDATES, SITE_FLAGS, cleanSite, effectiveSite, missingHints, siteEval, rotationEval, category, evaluate, scorerFor, recommend, nutrientNotes,
    climateStats, cleanClimate, localHints };
})(typeof globalThis !== 'undefined' ? globalThis : this);
