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

  FFK.advisor = { SOIL_ORDER, PROFILES, CANDIDATES, SITE_FLAGS, cleanSite, effectiveSite, missingHints, siteEval, rotationEval, category, evaluate, scorerFor, recommend, nutrientNotes };
})(typeof globalThis !== 'undefined' ? globalThis : this);
