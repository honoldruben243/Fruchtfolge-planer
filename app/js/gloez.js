/* Hinweis zu GLÖZ 7 (Fruchtwechsel auf Ackerland, § 18 GAPKondV).
   Bewusst keine Ampel und keine Prüfung auf „erfüllt“: Die App kennt Ausnahmen, Flächenanteile und
   Zwischenfrüchte nicht vollständig. Gemeldet wird nur, wenn dieselbe Hauptkultur nachweislich wiederholt
   auf dem Schlag steht. Im Zweifel erscheint nichts. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;
  const cropOf = FFK.crops.crop;

  /* Nutzungsvarianten, die dieselbe Hauptkultur sind. */
  const SAME = { SILAGEMAIZE: 'MAIZE', MALTBARLEY: 'SPRINGBARLEY', TRITICALE_GPS: 'TRITICALE' };

  /* Nach § 18 Abs. 3 GAPKondV nicht berücksichtigt: Gras und Grünfutter, feinkörnige Leguminosen (Klee, Luzerne),
     Roggen in Selbstfolge. Körnerleguminosen (Erbsen, Ackerbohnen, Soja, Lupinen, Linsen, Bohnen) zählen mit. */
  const EXEMPT_KEYS = ['CLOVER', 'ALFALFA', 'RYE'];

  /* Kennung der Hauptkultur oder null, wenn die Kultur nicht gemeldet wird: Gras, Feldfutter, Klee und Luzerne,
     Zwischenfrüchte, Gründüngung, Roggen (Selbstfolge ausgenommen) und Spinat (mehrere Sätze im Jahr). */
  function mainCrop(name) {
    const c = cropOf(name);
    if (!c || c.group === 'grass' || c.group === 'cover' || c.group === 'greenManure' || EXEMPT_KEYS.includes(c.key) || name === 'SPINACH') return null;
    return SAME[name] || name;
  }

  const TAIL = ' Es gibt Ausnahmen und Erleichterungen, u. a. für kleine Betriebe und für Öko-Betriebe.';
  const textFor = (title, n) => (n >= 3
    ? `GLÖZ 7 prüfen: ${title} steht im ${n}. Jahr in Folge auf diesem Schlag. Nach § 18 Abs. 1 GAPKondV müssen auf jeder Ackerfläche innerhalb von drei Jahren mindestens zwei verschiedene Hauptkulturen angebaut werden.`
    : `GLÖZ 7 beachten: gleiche Hauptkultur wie im Vorjahr. Nach § 18 Abs. 2 GAPKondV muss jährlich auf mindestens 33 % des Ackerlands die Hauptkultur wechseln oder vor ihrem erneuten Anbau eine Zwischenfrucht stehen (mindestens bis 31.12.).`) + TAIL;

  /* Je Zyklus der Fruchtfolge ein Hinweistext oder null. `cycles` kommt aus planner.project. */
  function notes(plan, cycles) {
    /* Mehrere Kulturen in einem Jahr (Zweitfrucht): die zuletzt eingetragene zählt als Hauptkultur. */
    const byYear = y => { const hs = plan.history.filter(x => x.year === y); return hs.length ? mainCrop(hs[hs.length - 1].crop) : null; };
    return cycles.map((cycle, i) => {
      const id = mainCrop(cycle.crop);
      if (id === null) return null;
      let n = 1;
      for (let j = i - 1; j >= 0; j--) {
        if (mainCrop(cycles[j].crop) !== id || cycles[j + 1].year - cycles[j].year !== 1) return n > 1 ? textFor(cropOf(cycle.crop).title, n) : null;
        n++;
      }
      const first = cycles[0].year;
      /* Unmittelbar davor: die Vorfrucht, ohne Angabe der Eintrag der Historie aus dem Vorjahr. */
      /* Ist die Vorfrucht eine Zwischenfrucht oder Gründüngung, zählt die Hauptkultur aus der Historie. */
      const prevCrop = plan.previous ? cropOf(plan.previous) : null;
      const before = prevCrop && prevCrop.group !== 'cover' && prevCrop.group !== 'greenManure' ? mainCrop(plan.previous) : byYear(first - 1);
      if (before === id) {
        n++;
        for (let y = first - 2; byYear(y) === id; y--) n++;
      }
      return n > 1 ? textFor(cropOf(cycle.crop).title, n) : null;
    });
  }

  FFK.gloez = { mainCrop, notes };
})(typeof globalThis !== 'undefined' ? globalThis : this);
