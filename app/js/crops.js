/* Kulturprofile und Fruchtfolge-Bewertung (Port von ffk/crops.py). */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const D = FFK.DATA;

  const CROPS = Object.create(null);
  for (const c of D.crops) {
    CROPS[c.name] = Object.freeze({ ...c, sow: c.sow.slice(), harvest: c.harvest.slice(), key: c.base || c.name });
  }

  /* Praxis-Varianten (Nutzungsrichtung bzw. Saatzeit). Sie ergänzen die Standardkulturen, ohne deren IDs
     oder Werte zu ändern. `base` verknüpft sie für Anbaupausen und Fruchtfolgebewertung mit der Grundkultur.
     Varianten werden nicht automatisch vorgeschlagen (Vorschlag/Empfehlung bleiben bei den Standardkulturen). */
  const EXTRA_GROUPS = { greenManure: 'Gründüngung (Leguminosen-Gemenge)' };
  const VARIANT_CROPS = [
    { name: 'MALTBARLEY', title: 'Sommergerste (Braugerste)', group: 'springCereal', sow: [3, 4], harvest: [7, 8], family: 'cereal', pause: 0, base: 'BARLEY',
      n_max: 1,
      hints: ['Braugerste: verhaltene, früh abgeschlossene N-Düngung (Zielwert Rohprotein ca. 9,5–11,5 %); Vertrags- und Sortenvorgaben der Mälzerei beachten.'],
      harvest_detail: 'Erst bei voller Reife und trockenem Korn dreschen; Keimfähigkeit, Vollgerstenanteil und Proteingehalt sind Qualitätsmerkmale.' },
    { name: 'GREENRYE', title: 'Grünroggen (Futter/Biogas)', group: 'winterCereal', sow: [9, 10], harvest: [4, 5], family: 'cereal', pause: 0, base: 'RYE',
      n_max: 1,
      hints: ['Grünroggen: Ernte als Ganzpflanze zum Ährenschieben im Frühjahr; danach Zweitfrucht (z. B. Silomais, Sorghum) zügig bestellen. Auf trockenen Standorten kann der Wasserverbrauch des Grünroggens die Zweitfrucht begrenzen.'],
      harvest_label: 'Ernte: Grünroggen mähen / häckseln',
      harvest_detail: 'Zum Ährenschieben (BBCH ca. 51–55) mähen, kurz anwelken und silieren; Folgekultur direkt anschließen.' },
    { name: 'TRITICALE_GPS', title: 'Triticale (Ganzpflanzensilage, GPS)', group: 'winterCereal', sow: [9, 10], harvest: [6, 7], family: 'cereal', pause: 0, base: 'TRITICALE',
      hints: ['GPS-Nutzung: Ernte in der Milch-/Teigreife (ca. 30–40 % TM); frühe Räumung ermöglicht Zwischen- oder Zweitfrucht.'],
      harvest_label: 'Ernte: Triticale-GPS häckseln',
      harvest_detail: 'Ganzpflanze in der Milch-/Teigreife häckseln (ca. 30–40 % TM); Silo vorbereiten, zügig verdichten und abdecken.' },
    { name: 'WINTERPEA', title: 'Wintererbsen', group: 'legume', sow: [9, 10], harvest: [7], family: 'legume', pause: 6, base: 'PEA',
      hints: ['Wintererbsen: winterharte Sorte wählen; nicht zu früh säen (Auswinterungs- und Krankheitsrisiko).'] },
    { name: 'ALFALFA_GREEN', title: 'Luzerne (Gründüngung)', group: 'greenManure', sow: [3, 4, 8], harvest: [3, 4, 9, 10], family: 'legume', pause: 5, base: 'ALFALFA',
      harvest_after: 150, mulch: true,
      hints: ['Gründüngung: Aufwuchs wird gemulcht und verbleibt auf der Fläche (keine Futterabfuhr). Freigesetzten Stickstoff in der Düngebedarfsermittlung der Folgekultur anrechnen.'],
      harvest_label: 'Gründüngung umbrechen / einarbeiten', harvest_kind: 'incorporate',
      harvest_detail: 'Flach mulchen und einarbeiten; Folgekultur zeitnah bestellen, damit der freigesetzte Stickstoff genutzt wird. Herbstumbruch nur mit nachfolgender Winterung.' },
    { name: 'CLOVER_GREEN', title: 'Kleegras (Gründüngung)', group: 'greenManure', sow: [3, 4, 8], harvest: [3, 4, 9, 10], family: 'legume', pause: 5, base: 'CLOVER',
      harvest_after: 150, mulch: true,
      hints: ['Gründüngung: Aufwuchs wird gemulcht und verbleibt auf der Fläche (keine Futterabfuhr). Freigesetzten Stickstoff in der Düngebedarfsermittlung der Folgekultur anrechnen.'],
      harvest_label: 'Gründüngung umbrechen / einarbeiten', harvest_kind: 'incorporate',
      harvest_detail: 'Flach mulchen und einarbeiten; Folgekultur zeitnah bestellen, damit der freigesetzte Stickstoff genutzt wird. Herbstumbruch nur mit nachfolgender Winterung.' },
  ];
  const VARIANT_NAMES = [];
  for (const c of VARIANT_CROPS) {
    if (c.name in CROPS) continue;
    CROPS[c.name] = Object.freeze({ ...c, sow: c.sow.slice(), harvest: c.harvest.slice(), key: c.base || c.name, variant: true });
    VARIANT_NAMES.push(c.name);
  }
  const GROUP_NAMES = Object.assign({}, D.group_names, EXTRA_GROUPS);

  /* Auswahl „Kultur → Nutzungsrichtung / Saatzeit“ für die Oberfläche. Die erste Option ist die Standardkultur. */
  const CHOICES = [
    { id: 'wheat', title: 'Weizen', options: [['WHEAT', 'Winterweizen (Herbstsaat)'], ['SPRINGWHEAT', 'Sommerweizen (Frühjahrssaat)']] },
    { id: 'barley', title: 'Gerste', options: [['BARLEY', 'Wintergerste (Herbstsaat)'], ['SPRINGBARLEY', 'Sommergerste – Futtergerste (Frühjahrssaat)'], ['MALTBARLEY', 'Sommergerste – Braugerste (Frühjahrssaat)']] },
    { id: 'rye', title: 'Roggen', options: [['RYE', 'Körnernutzung (Drusch)'], ['GREENRYE', 'Grünroggen – Futter/Biogas (Ernte im Frühjahr)']] },
    { id: 'triticale', title: 'Triticale', options: [['TRITICALE', 'Körnernutzung (Drusch)'], ['TRITICALE_GPS', 'Ganzpflanzensilage (GPS)']] },
    { id: 'maize', title: 'Mais', options: [['MAIZE', 'Körnermais (Drusch)'], ['SILAGEMAIZE', 'Silomais (Häckseln, Futter/Biogas)']] },
    { id: 'pea', title: 'Erbsen', options: [['PEA', 'Sommererbsen (Frühjahrssaat)'], ['WINTERPEA', 'Wintererbsen (Herbstsaat)']] },
    { id: 'alfalfa', title: 'Luzerne', options: [['ALFALFA', 'Futternutzung (Schnitt, Abfuhr)'], ['ALFALFA_GREEN', 'Gründüngung (Mulchen, Umbruch)']] },
    { id: 'clover', title: 'Klee / Kleegras', options: [['CLOVER', 'Futternutzung (Schnitt, Abfuhr)'], ['CLOVER_GREEN', 'Gründüngung (Mulchen, Umbruch)']] },
  ].filter(ch => ch.options.every(([n]) => n in CROPS));
  const choiceOf = name => CHOICES.find(ch => ch.options.some(([n]) => n === name)) || null;

  const SUGGESTABLE = Object.keys(CROPS).filter(n => !['cover', 'grass', 'greenManure'].includes(CROPS[n].group) && !CROPS[n].variant);
  const crop = name => (typeof name === 'string' && name in CROPS) ? CROPS[name] : null;

  /* Anbaupause zwischen verwandten Kulturen (gemeinsame Fruchtfolgekrankheiten bzw. Schaderreger).
     Gilt zusätzlich zur Pause derselben Kultur (`pause`). years: Mindestabstand der Erntejahre wie bei `pause`. */
  const PAUSE_GROUPS = {
    legume: { years: 5, crops: ['PEA', 'FABA_BEAN', 'LENTIL', 'LUPIN', 'SOYBEAN', 'GREENBEAN', 'CLOVER', 'ALFALFA'],
      why: 'Leguminosen untereinander: Fußkrankheiten und Leguminosenmüdigkeit' },
    brassica: { years: 4, crops: ['CANOLA', 'MUSTARD', 'OILSEEDRADISH'],
      why: 'Kreuzblütler untereinander: Kohlhernie, Verticillium; Senf und Ölrettich zählen mit' },
    beta: { years: 4, crops: ['SUGARBEET', 'BEETROOT', 'SPINACH'],
      why: 'Rüben und Spinat: Rübenzystennematoden und gemeinsame Krankheiten' },
  };
  const PAUSE_GROUP_OF = Object.create(null);
  for (const [g, d] of Object.entries(PAUSE_GROUPS)) for (const k of d.crops) PAUSE_GROUP_OF[k] = g;

  function rotationScore(prev, nxt, history, year) {
    let score = 60;
    const reasons = [];
    if (nxt.group === 'cover') return [60, ['Zwischenfrucht: Bewertung nur eingeschränkt aussagekräftig.']];
    if (prev) {
      if (prev.key === nxt.key) {
        score = 5;
        reasons.push('Gleiche Kultur: erhöhtes Krankheits- und Unkrautrisiko.');
      } else if (prev.family === nxt.family && nxt.family === 'cereal' && prev.group !== 'maize' && nxt.group === 'maize') {
        score = 70;
        reasons.push('Mais/Hirse nach Getreide: Sommerung mit wenigen gemeinsamen Fruchtfolgekrankheiten.');
      } else if (prev.family && prev.family === nxt.family) {
        score = 25;
        reasons.push('Gleiche Pflanzenfamilie: Anbaupause beachten.');
      } else if (prev.family === 'legume' && nxt.family === 'cereal') {
        score = 95;
        reasons.push('Getreide nutzt die Vorfruchtwirkung der Leguminose.');
      } else if ((prev.group === 'oilseed' || prev.group === 'root') && nxt.family === 'cereal' && nxt.group !== 'maize') {
        score = 90;
        reasons.push('Blattfrucht-Vorfrucht (Raps/Hackfrucht): guter Vorfruchtwert für Getreide.');
      } else if (prev.family === 'cereal' && nxt.family !== 'cereal') {
        score = 85;
        reasons.push('Blattfrucht unterbricht die Getreidefolge.');
      } else {
        score = 80;
        reasons.push('Wechsel der Pflanzenfamilie.');
      }
      const p = prev.key, n = nxt.key;
      if (n === 'PEA' && (p === 'OAT' || p === 'RYE')) {
        score = 15;
        reasons.unshift('Erbsen nach Hafer/Roggen: Nematodenrisiko; andere Vorfrucht wählen.');
      } else if (p === 'MAIZE' && ['WHEAT', 'SPELT', 'TRITICALE'].includes(n)) {
        score = 30;
        reasons.unshift('Getreide nach Mais: erhöhtes Fusarium-/DON-Risiko; Erntereste zerkleinern, einarbeiten, wenig anfällige Sorte wählen.');
      } else if ((p === 'CANOLA' && n === 'SUGARBEET') || (p === 'SUGARBEET' && n === 'CANOLA')) {
        score = 25;
        reasons.unshift('Raps/Rüben: gemeinsame Nematodenrisiken und Anbauabstände prüfen.');
      }
    }
    for (const h of history || []) {
      const hc = crop(h.crop);
      if (hc && hc.key === nxt.key && year - h.year < nxt.pause) {
        score = Math.min(score, 10);
        reasons.unshift(`Anbaupause noch nicht erreicht (Richtwert ${nxt.pause} Jahre).`);
        break;
      }
    }
    const group = PAUSE_GROUP_OF[nxt.key];
    if (group) {
      const g = PAUSE_GROUPS[group];
      const hits = (history || []).filter(h => {
        const hc = crop(h.crop);
        return hc && hc.key !== nxt.key && PAUSE_GROUP_OF[hc.key] === group && h.year <= year && year - h.year < g.years;
      });
      if (hits.length) {
        const last = hits.reduce((a, b) => (b.year >= a.year ? b : a));
        score = Math.min(score, 30);
        reasons.unshift(`Anbaupause zu verwandter Kultur nicht eingehalten: ${crop(last.crop).title} ${last.year} ` +
          `(${g.why}; Richtwert ${g.years} Jahre).`);
      }
    }
    reasons.push('Bewertung nur aus bekannter Historie; Standort und Zwischenfrüchte mitprüfen.');
    return [score, reasons];
  }

  FFK.crops = { CROPS, PAUSE_GROUPS, PAUSE_GROUP_OF, SUGGESTABLE, GROUP_NAMES, VARIANT_NAMES, CHOICES, choiceOf, crop, rotationScore };
})(typeof globalThis !== 'undefined' ? globalThis : this);
