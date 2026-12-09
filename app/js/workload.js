/* Maschinenstunden je Arbeitsgang (Port von ffk/workload.py).
   Stunden = Fläche[ha] / (Breite[m] * Geschwindigkeit[km/h] / 10 * Wirkungsgrad/100) */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;
  const DEFAULTS = FFK.DATA.machine_defaults;

  function toFloat(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') return U.pyFloat(v);
    throw new TypeError('keine Zahl');
  }
  function valid(v) {
    try {
      if (!U.isObj(v)) return false;
      const w = toFloat(v.width), s = toFloat(v.speed), e = toFloat(v.efficiency);
      return w >= 0.1 && w <= 100 && s >= 0.1 && s <= 100 && e >= 1 && e <= 100;
    } catch (err) {
      return false;
    }
  }
  function machineValues(plan, task) {
    const v = U.has(plan.machines, task.id) ? plan.machines[task.id] : null;
    if (U.truthy(v) && valid(v)) return { width: toFloat(v.width), speed: toFloat(v.speed), efficiency: toFloat(v.efficiency) };
    const d = U.has(DEFAULTS, task.kind) ? DEFAULTS[task.kind] : null;
    return d ? { width: d[0], speed: d[1], efficiency: d[2] } : null;
  }
  const hours = (area, v) => area / (v.width * v.speed / 10 * v.efficiency / 100);

  /* Offene Maschinenstunden je Monat (1-12) im Kalenderjahr `year`. */
  function monthly(plan, area, year, cycles) {
    const result = {};
    for (let m = 1; m <= 12; m++) result[m] = 0;
    if (!area || area <= 0) return result;
    for (const cycle of cycles) {
      for (const t of cycle.tasks) {
        if (t.done || t.skipped) continue;
        const v = machineValues(plan, t);
        if (!v) continue;
        const total = hours(area, v);
        const days = t.finish - t.start + 1;
        const perDay = total / days;
        for (let i = 0; i < days; i++) {
          const [y, m] = U.ymd(t.start + i);
          if (y === year) result[m] += perDay;
        }
      }
    }
    return result;
  }

  FFK.workload = { DEFAULTS, valid, toFloat, machineValues, hours, monthly };
})(typeof globalThis !== 'undefined' ? globalThis : this);
