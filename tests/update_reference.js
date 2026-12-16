/* Schreibt die erwarteten Ergebnisse in tests/reference.json.gz neu: gleiche Eingaben, heutiger Rechenkern.
   Nur nutzen, wenn sich Ergebnisse ABSICHTLICH ändern. Aufruf:
     node tests/update_reference.js           zeigt, was sich ändern würde
     node tests/update_reference.js --write   übernimmt die neuen Werte */
'use strict';
const assert = require('assert');
const { loadCore, readReference, writeReference, runCase, runUnits } = require('./core');

const FFK = loadCore(false);
const ref = readReference();
const write = process.argv.includes('--write');

/* Pfade, an denen sich zwei Werte unterscheiden (Listenpositionen als [] zusammengefasst). */
function diff(a, b, path, out) {
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path + (Array.isArray(a) ? '[]' : '.' + k), out);
  } else {
    try { assert.deepStrictEqual(a, b); } catch (e) { out.push([path, a, b]); }
  }
  return out;
}

const summary = new Map();
let changed = 0;
const note = changes => {
  for (const [p, a, b] of changes) {
    if (!summary.has(p)) summary.set(p, { n: 0, old: a, new: b });
    summary.get(p).n++;
  }
};
for (const c of ref.cases) {
  const out = runCase(FFK, c);
  const changes = diff(c.out, out, '', []);
  if (changes.length) changed++;
  note(changes);
  c.out = out;
}
const units = runUnits(FFK, ref.units);
note(diff(ref.units, units, 'units', []));
ref.units = units;

if (!summary.size) {
  console.log(`Keine Abweichungen (${ref.cases.length} Szenarien).`);
} else {
  console.log(`${changed} von ${ref.cases.length} Szenarien weichen ab. Betroffene Stellen:`);
  const short = v => { const s = JSON.stringify(v); return s === undefined ? '–' : s.length > 110 ? s.slice(0, 110) + '…' : s; };
  for (const [p, s] of [...summary.entries()].sort((a, b) => b[1].n - a[1].n)) console.log(`  ${p}  (${s.n}×)\n      alt: ${short(s.old)}\n      neu: ${short(s.new)}`);
  if (write) { writeReference(ref); console.log('Neue Testwerte geschrieben.'); } else console.log('Zum Übernehmen: --write');
}
