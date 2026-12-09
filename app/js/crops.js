/* Kulturprofile und Fruchtfolge-Bewertung (Port von ffk/crops.py). */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const D = FFK.DATA;

  const CROPS = Object.create(null);
  for (const c of D.crops) {
    CROPS[c.name] = Object.freeze({ ...c, sow: c.sow.slice(), harvest: c.harvest.slice(), key: c.base || c.name });
  }
  const SUGGESTABLE = Object.keys(CROPS).filter(n => !['cover', 'grass'].includes(CROPS[n].group));
  const crop = name => (typeof name === 'string' && name in CROPS) ? CROPS[name] : null;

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
    reasons.push('Bewertung nur aus bekannter Historie; Standort und Zwischenfrüchte mitprüfen.');
    return [score, reasons];
  }

  FFK.crops = { CROPS, SUGGESTABLE, GROUP_NAMES: D.group_names, crop, rotationScore };
})(typeof globalThis !== 'undefined' ? globalThis : this);
