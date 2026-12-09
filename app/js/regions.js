/* Bundesland-Hinweise und Düngesperrfristen (Port von ffk/regions.py). Ohne Gewähr. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util, R = FFK.DATA.regions;
  const { crop: cropOf } = FFK.crops;

  const LAENDER = R.laender, RULES = R.rules, LAND_INFO = R.land_info, GENERIC_NOTE = R.generic_note;
  const N_KINDS = ['N', 'mineral', 'organic'];
  const GRASS_DEFAULT = [[11, 1], [1, 31]];
  const GRASS_RED = [[10, 1], [1, 31]];
  const P_WINDOW = [[12, 1], [1, 15]];

  function info() {
    return {
      stand: R.stand, disclaimer: R.disclaimer, rules: RULES,
      laender: Object.entries(LAENDER).map(([c, n]) => ({
        code: c, name: n,
        notes: U.has(LAND_INFO, c) ? LAND_INFO[c].notes : [GENERIC_NOTE],
        links: U.has(LAND_INFO, c) ? LAND_INFO[c].links : [],
      })),
    };
  }

  /* 'TT.MM.' oder 'MM-TT' -> [Monat, Tag] oder null. */
  function parseMd(s) {
    s = String(U.truthy(s) ? s : '').trim();
    try {
      let m, d, parts;
      if (s.includes('-')) {
        parts = s.split('-');
        if (parts.length < 2) return null;
        [m, d] = parts;
      } else {
        parts = s.replace(/^\.+|\.+$/g, '').split('.');
        if (parts.length < 2) return null;
        [d, m] = parts;
      }
      m = U.pyInt(m); d = U.pyInt(d);
      U.date(2001, m, d);
      return [m, d];
    } catch (e) {
      return null;
    }
  }

  const p2 = x => String(x).padStart(2, '0');
  const fmtW = w => `${p2(w[0][1])}.${p2(w[0][0])}.–${p2(w[1][1])}.${p2(w[1][0])}.`;
  const lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

  /* Gibt es einen Zeitraum der jährlich wiederkehrenden Sperrzeit w, der [a, b] berührt? */
  function overlaps(a, b, w) {
    for (let y = U.year(a) - 1; y < U.year(b) + 1; y++) {
      const s = U.date(y, w[0][0], w[0][1]);
      const e = lt(w[1], w[0]) ? U.date(y + 1, w[1][0], w[1][1]) : U.date(y, w[1][0], w[1][1]);
      if (a <= e && b >= s) return true;
    }
    return false;
  }

  /* Hängt an Düngeaufgaben einen Sperrfrist-Hinweis (`note`) und ergänzt Zyklus-Warnungen. */
  function annotate(cycles, kind, red, shift, land) {
    let grassW = red ? GRASS_RED : GRASS_DEFAULT;
    if (shift && shift.start && shift.end) grassW = [shift.start, shift.end];
    cycles.forEach((c, ci) => {
      const crop = cropOf(c.crop);
      const useGrass = kind === 'gruenland' || (crop !== null && crop.group === 'grass');
      let hit = false;
      for (const t of c.tasks) {
        if (!N_KINDS.includes(t.kind) && t.kind !== 'P') continue;
        const msgs = [];
        if (N_KINDS.includes(t.kind)) {
          if (useGrass) {
            if (overlaps(t.start, t.finish, grassW)) msgs.push(`liegt in der Düngesperrzeit für Grünland/Feldfutter (${fmtW(grassW)}).`);
          } else if (c.start !== null && c.start !== undefined && !(U.month(c.start) >= 2 && U.month(c.start) <= 5)) {
            const cy = U.year(c.start);
            const end = U.month(c.start) >= 2 ? U.date(cy + 1, 1, 31) : U.date(cy, 1, 31);
            if (t.start <= end && t.finish >= c.start) {
              let extra = '';
              if (crop !== null && (crop.name === 'CANOLA' || crop.group === 'cover')) {
                extra = ' Für Raps/Zwischenfrüchte bei Aussaat bis 15.9. mit Düngebedarf Ausnahme möglich (max. 60 kg Gesamt-N, 30 kg NH4-N).';
              }
              msgs.push(`liegt zwischen Ernte der Vorfrucht und 31.1.: N-Düngung grundsätzlich verboten.${extra}`);
            }
          }
          if (t.kind === 'organic' && overlaps(t.start, t.finish, P_WINDOW)) msgs.push('fällt in die Sperrzeit für Festmist/Kompost (01.12.–15.01.).');
        }
        if (t.kind === 'P' && overlaps(t.start, t.finish, P_WINDOW)) msgs.push('liegt in der Sperrzeit für Phosphat (01.12.–15.01.).');
        if (msgs.length) {
          t.note = 'Sperrfrist: ' + msgs.join(' ') + ' Land/Landkreis können abweichen.';
          hit = true;
        }
      }
      if (hit) c.warnings.push('Düngeaufgaben liegen teilweise in einer Sperrfrist (⚠ in der Liste). Termine verschieben oder Ausnahmen prüfen.');
      if (ci === 0) {
        c.warnings.push('Vor dem Düngen: Düngebedarfsermittlung erstellen und dokumentieren.');
        if (land && U.has(LAENDER, land)) {
          for (const n of (U.has(LAND_INFO, land) ? LAND_INFO[land].notes : [])) c.warnings.push(`${LAENDER[land]}: ${n}`);
        }
      }
    });
  }

  FFK.regions = { LAENDER, RULES, LAND_INFO, GENERIC_NOTE, STAND: R.stand, DISCLAIMER: R.disclaimer, info, parseMd, annotate, overlaps };
})(typeof globalThis !== 'undefined' ? globalThis : this);
