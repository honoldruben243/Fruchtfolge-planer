/* Beispielbetrieb zum Ausprobieren (frei erfunden, Lage: Magdeburger Börde).
   Wird beim Laden passend zum heutigen Datum aufgebaut: Pläne laufen in der aktuellen Saison,
   Arbeiten, deren Termin schon vorbei ist, sind als erledigt markiert. */
(function (FFK) {
  'use strict';
  const U = FFK.util;

  /* Bezugspunkt: Ortsmitte eines Dorfes in der Börde. Die Umrisse folgen dort sichtbaren Feldgrenzen,
     Namen, Kulturen und Daten sind erfunden. */
  const ORIGIN = { lat: 52.0768, lon: 11.4811 };
  const kx = 111320 * Math.cos(ORIGIN.lat * Math.PI / 180), ky = 111320;
  const at = (x, y) => [+(ORIGIN.lat + y / ky).toFixed(6), +(ORIGIN.lon + x / kx).toFixed(6)];
  const FARM = (([lat, lon]) => ({ name: 'Beispielhof (erfunden)', lat, lon }))(at(150, -120));

  /* Umriss aus Metern relativ zum Bezugspunkt (x nach Osten, y nach Norden). */
  function poly(pts) {
    const ring = pts.map(([x, y]) => { const [lat, lon] = at(x, y); return [lon, lat]; });
    ring.push(ring[0]);
    return { type: 'Polygon', coordinates: [ring] };
  }

  function build(today) {
    today = today === undefined ? U.today() : today;
    const ty = U.year(today), tm = U.month(today);
    /* Y = Erntejahr der Vorfrucht: ab Juli läuft die neue Saison. */
    const Y = tm >= 7 ? ty : ty - 1;
    const d = (y, m, day) => U.iso(U.date(y, m, day));
    const hist = (...crops) => crops.map((c, i) => ({ crop: c, year: Y - crops.length + i }));
    const site = (o) => Object.assign({ precip: 510, temp: 9.6, elevation: 95 }, o);

    const FIELDS = [
      { name: 'Am Hohen Weg', geom: poly([[-1985, 1147], [-1162, 1147], [-1162, 779], [-1985, 779]]),
        plan: { previous: 'SUGARBEET', target: 'WHEAT', start: d(Y, 10, 10), rotation: ['CANOLA', 'WHEAT'],
          history: hist('CANOLA', 'WHEAT', 'BARLEY'), options: { tillage: 'mulch', work_days: 5 } },
        soil: [{ date: d(Y - 1, 3, 12), lab: 'LUFA', soil_type: 'schluffiger Lehm', ph: 7.1, humus: 2.4, p_class: 'C', k_class: 'C', mg_class: 'C' }],
        site: site({ soil_type: 'schluffiger Lehm', ackerzahl: 92 }) },
      { name: 'Lange Breite', geom: poly([[-1176, 729], [-397, 729], [-500, 515], [-1191, 515]]),
        plan: { previous: 'WHEAT', target: 'CANOLA', start: d(Y, 7, 28), rotation: ['WHEAT', 'SUGARBEET'],
          history: hist('BARLEY', 'SUGARBEET', 'WHEAT'), options: { tillage: 'mulch', work_days: 4 } },
        soil: [{ date: d(Y - 2, 2, 20), lab: 'LUFA', soil_type: 'Lehm', ph: 6.9, humus: 2.2, p_class: 'C', k_class: 'B', mg_class: 'C' }],
        site: site({ soil_type: 'Lehm', ackerzahl: 88 }) },
      { name: 'Mühlenstück', geom: poly([[977, -200], [1066, -92], [1164, -23], [1353, 59], [1368, -456], [972, -456]]),
        plan: { previous: 'CANOLA', target: 'WHEAT', start: d(Y, 7, 20), rotation: ['SUGARBEET', 'WHEAT'],
          history: hist('SUGARBEET', 'WHEAT', 'BARLEY'), options: { tillage: 'mulch', work_days: 5 } },
        soil: [{ date: d(Y - 1, 9, 5), lab: 'LUFA', soil_type: 'Lehm', ph: 6.1, humus: 1.9, lime_need: 15, p_class: 'B', k_class: 'C', mg_class: 'B',
          note: 'pH zu niedrig – Kalkung eingeplant' }],
        site: site({ soil_type: 'Lehm', ackerzahl: 84 }) },
      { name: 'Kirchfeld', geom: poly([[309, -506], [661, -485], [668, -1205], [309, -1205]]),
        plan: { previous: 'WHEAT', target: 'SUGARBEET', start: d(Y, 8, 5), rotation: ['WHEAT', 'CANOLA'],
          history: hist('CANOLA', 'BARLEY', 'WHEAT'), options: { tillage: 'mulch', work_days: 5 }, catch_crop: 'frost' },
        soil: [{ date: d(Y - 1, 2, 28), lab: 'LUFA', soil_type: 'schluffiger Lehm', ph: 7.3, humus: 2.6, p_class: 'B', k_class: 'C', mg_class: 'C' }],
        site: site({ soil_type: 'schluffiger Lehm', ackerzahl: 95 }) },
      { name: 'Hinter der Scheune', geom: poly([[309, -241], [735, -288], [712, -412], [303, -465]]),
        plan: { previous: 'BARLEY', target: 'PEA', start: d(Y, 8, 1), rotation: ['WHEAT', 'CANOLA'],
          history: hist('WHEAT', 'SUGARBEET', 'WHEAT'), options: { tillage: 'mulch', work_days: 3, stones: true }, catch_crop: 'frost' },
        soil: [],
        site: site({ soil_type: 'lehmiger Sand', ackerzahl: 58, erosion: true }) },
      { name: 'Wiese am Dorf', geom: poly([[82, 265], [229, 271], [235, 124], [76, 124]]), kind: 'gruenland',
        plan: { year: tm >= 10 ? ty + 1 : ty, use: 'wiese', cuts: 3, first_cut: '05-20', interval: 42, product: 'silage' },
        soil: [{ date: d(Y - 2, 4, 2), lab: 'LUFA', soil_type: 'Lehm', ph: 6.4, humus: 4.8, p_class: 'B', k_class: 'B', mg_class: 'C' }] },
    ];

    const st = new FFK.store.Store(null, null);
    st.setSettings({ land: 'ST' });
    st.setFarm(FARM.name, FARM.lat, FARM.lon);
    for (const x of FIELDS) {
      const id = st.addDrawn(x.name, x.geom).id;
      if (x.kind) st.setKind(id, x.kind);
      st.setPlan(id, x.plan);
      for (const s of x.soil) st.addSample(id, s);
      if (x.site) st.setSite(id, x.site);
      /* Was laut Plan schon hätte passieren müssen, gilt im Beispiel als erledigt. */
      const det = st.detail(id);
      for (const c of det.cycles) for (const t of c.tasks || []) {
        const end = t.finish || t.start;
        if (end && U.fromIso(end) < today && !t.done) st.mark(id, t.id, true, null);
      }
    }
    return JSON.parse(JSON.stringify(st.data));
  }

  FFK.demo = { build, FARM };
})(globalThis.FFK);
