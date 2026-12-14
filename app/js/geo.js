/* Schläge aus Geodaten (Port von ffk/geo.py, Import im Browser).
   GeoJSON (WGS84 oder mit Angabe des Koordinatensystems), KML, Shapefile als ZIP (mit .prj).
   Ausgabe immer: Geometrie in WGS84 (Länge/Breite) und Fläche in Hektar. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;
  const VE = FFK.ValueError;

  const NAME_KEYS = ['name', 'bezeichnung', 'schlag_bez', 'schlagbez', 'schlagbezeichnung', 'feldname',
    'flik', 'schlagnr', 'schlag_nr', 'nr', 'id'];
  /* Attribute für Ort/Gemarkung (Kleinschreibung); reine Kennziffern werden übersprungen. */
  const PLACE_KEYS = ['gemarkung', 'gemarkungsname', 'gemarkung_name', 'gemarkung_bez', 'gemark_bez', 'gema_name',
    'gem_name', 'gemname', 'ort', 'ortsname', 'ortslage', 'ortsteil', 'gemeinde', 'gemeindename', 'gemeinde_name'];
  const EARTH_R = 6371008.8;
  const LAEA = '+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
  /* Häufige Koordinatensysteme in DE/AT/CH (für GeoJSON mit "crs"-Angabe). */
  const CRS_DEFS = {
    25831: '+proj=utm +zone=31 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    25832: '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    25833: '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    4647: '+proj=tmerc +lat_0=0 +lon_0=9 +k=0.9996 +x_0=32500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    5650: '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.9996 +x_0=33500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
    32632: '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs',
    32633: '+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs',
    31466: '+proj=tmerc +lat_0=0 +lon_0=6 +k=1 +x_0=2500000 +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs',
    31467: '+proj=tmerc +lat_0=0 +lon_0=9 +k=1 +x_0=3500000 +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs',
    31468: '+proj=tmerc +lat_0=0 +lon_0=12 +k=1 +x_0=4500000 +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs',
    31469: '+proj=tmerc +lat_0=0 +lon_0=15 +k=1 +x_0=5500000 +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs',
    3035: LAEA,
    3857: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs',
    31287: '+proj=lcc +lat_0=47.5 +lon_0=13.3333333333333 +lat_1=49 +lat_2=46 +x_0=400000 +y_0=400000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232 +units=m +no_defs',
    2056: '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs',
  };
  const proj4 = () => G.proj4 || null;

  function rings(geom) {
    if (geom.type === 'Polygon') return [geom.coordinates];
    if (geom.type === 'MultiPolygon') return geom.coordinates;
    return [];
  }
  function shoelace(ring) {
    let s = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
      s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
  }
  function mapGeom(geom, fn) {
    const pt = c => { const [x, y] = fn(c[0], c[1]); return [x, y]; };
    if (geom.type === 'Polygon') return { type: 'Polygon', coordinates: geom.coordinates.map(r => r.map(pt)) };
    return { type: 'MultiPolygon', coordinates: geom.coordinates.map(p => p.map(r => r.map(pt))) };
  }

  /* Fläche in ha. Mit Projektion (EPSG:3035) oder lokale flächentreue Näherung wie im Python-Original. */
  function areaHa(geom, transform) {
    let polys = rings(geom);
    if (!polys.length) return 0;
    if (transform) {
      polys = rings(mapGeom(geom, transform));
    } else {
      let sum = 0, n = 0;
      for (const p of polys) for (const c of p[0]) { sum += c[1]; n++; }
      const k = Math.cos(sum / n * Math.PI / 180);
      const rad = Math.PI / 180;
      polys = polys.map(p => p.map(r => r.map(([x, y]) => [x * rad * EARTH_R * k, y * rad * EARTH_R])));
    }
    let m2 = 0;
    for (const p of polys) {
      m2 += shoelace(p[0].map(c => c.slice(0, 2))) - p.slice(1).reduce((a, h) => a + shoelace(h.map(c => c.slice(0, 2))), 0);
    }
    return m2 / 10000;
  }
  let laeaFn = null;
  function areaOf(geom, opts) {
    const exact = !(opts && opts.approx);
    if (exact && !laeaFn && proj4()) {
      const conv = proj4()('EPSG:4326', LAEA);
      laeaFn = (x, y) => conv.forward([x, y]);
    }
    return U.round(areaHa(geom, exact ? laeaFn : null), 4);
  }

  /* Prüft eine im Browser gezeichnete Geometrie (WGS84) und gibt sie bereinigt zurück. */
  function cleanGeometry(geom, opts) {
    if (!U.isObj(geom) || !['Polygon', 'MultiPolygon'].includes(geom.type)) throw new VE('Es wird ein Polygon erwartet.');
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    if (!Array.isArray(polys)) throw new VE('Es wird ein Polygon erwartet.');
    let total = 0;
    const out = [];
    for (const poly of polys) {
      const rs = [];
      for (const ring of poly || []) {
        const pts = [];
        for (const c of ring || []) {
          const x = Number(c[0]), y = Number(c[1]);
          if (!(isFinite(x) && isFinite(y) && x >= -180 && x <= 180 && y >= -90 && y <= 90)) throw new VE('Koordinaten außerhalb des gültigen Bereichs.');
          pts.push([x, y]);
        }
        if (pts.length && (pts[0][0] !== pts[pts.length - 1][0] || pts[0][1] !== pts[pts.length - 1][1])) pts.push(pts[0].slice());
        if (pts.length < 4) throw new VE('Ein Polygon braucht mindestens drei Eckpunkte.');
        total += pts.length;
        rs.push(pts);
      }
      if (!rs.length) throw new VE('Leeres Polygon.');
      out.push(rs);
    }
    if (total > ((opts && opts.maxPoints) || 20000)) throw new VE('Zu viele Eckpunkte.');
    const cleaned = geom.type === 'Polygon' ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
    if (areaHa(cleaned) <= 0) throw new VE('Die Fläche ist 0 ha.');
    return cleaned;
  }

  function pickName(props, nameField, index) {
    const empty = v => v === null || v === undefined || v === '';
    if (nameField && !empty(props[nameField])) return U.pyStr(props[nameField]);
    const lower = {};
    for (const [k, v] of Object.entries(props)) lower[String(k).toLowerCase()] = v;
    for (const key of NAME_KEYS) if (!empty(lower[key])) return U.pyStr(lower[key]);
    return `Feld ${index}`;
  }
  function pickPlace(props) {
    const lower = {};
    for (const [k, v] of Object.entries(props)) lower[String(k).toLowerCase()] = v;
    const out = [];
    for (const key of PLACE_KEYS) {
      const v = lower[key] === null || lower[key] === undefined ? '' : U.pyStr(lower[key]).trim();
      if (v && !/^[\d\s./-]+$/.test(v) && !out.some(o => o.toLowerCase() === v.toLowerCase())) out.push(v);
    }
    return out.join(', ').slice(0, 80);
  }
  const looksWgs84 = geom => rings(geom).every(p => p.every(r => r.every(c => c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90)));

  function centroid(geom) {
    let ring = (geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0][0]).slice(0, -1);
    if (!ring.length) ring = [[0, 0]];
    return [ring.reduce((a, c) => a + c[0], 0) / ring.length, ring.reduce((a, c) => a + c[1], 0) / ring.length];
  }
  function km(lon1, lat1, lon2, lat2) {
    const r = Math.PI / 180, p1 = lat1 * r, p2 = lat2 * r;
    const a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((lon2 - lon1) * r / 2) ** 2;
    return 6371.0088 * 2 * Math.asin(Math.sqrt(a));
  }

  /* --- Import --------------------------------------------------------- */
  function epsgOf(crs) {
    const name = crs && crs.properties && crs.properties.name ? String(crs.properties.name) : '';
    if (/CRS84$/i.test(name)) return 4326;
    const m = /EPSG:*(\d+)$/i.exec(name);
    return m ? +m[1] : null;
  }
  function transformFor(epsg) {
    if (!epsg || epsg === 4326 || epsg === 4258) return null;
    if (!U.has(CRS_DEFS, epsg)) throw new VE(`Koordinatensystem EPSG:${epsg} wird nicht unterstützt. Bitte als WGS84 (EPSG:4326) oder als Shapefile-ZIP mit .prj-Datei exportieren.`);
    if (!proj4()) throw new VE('Umrechnung des Koordinatensystems nicht verfügbar.');
    const conv = proj4()(CRS_DEFS[epsg], 'EPSG:4326');
    return (x, y) => conv.forward([x, y]);
  }

  function featuresFromGeoJSON(data) {
    if (!U.isObj(data)) throw new VE('Die Datei enthält kein GeoJSON.');
    const items = data.type === 'FeatureCollection' ? (data.features || []) : [data];
    const tf = transformFor(epsgOf(data.crs));
    const feats = [];
    for (const f of items) {
      const g = f && f.type === 'Feature' ? f.geometry : f;
      if (g) feats.push([g, (f && f.properties) || {}, tf]);
    }
    return feats;
  }

  function featuresFromKML(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new VE('Die KML-Datei ist nicht lesbar.');
    const parseRing = el => (el ? el.textContent.trim().split(/\s+/).filter(Boolean).map(t => t.split(',').slice(0, 2).map(Number)) : []);
    const feats = [];
    for (const pm of Array.from(doc.getElementsByTagName('Placemark'))) {
      const polys = [];
      for (const pg of Array.from(pm.getElementsByTagName('Polygon'))) {
        const outer = pg.getElementsByTagName('outerBoundaryIs')[0];
        const ring = parseRing(outer && outer.getElementsByTagName('coordinates')[0]);
        if (ring.length < 3) continue;
        const holes = Array.from(pg.getElementsByTagName('innerBoundaryIs')).map(ib => parseRing(ib.getElementsByTagName('coordinates')[0])).filter(r => r.length >= 3);
        polys.push([ring].concat(holes));
      }
      if (!polys.length) continue;
      const props = {};
      const nm = Array.from(pm.children).find(c => c.tagName === 'name');
      if (nm) props.name = nm.textContent.trim();
      for (const d of Array.from(pm.getElementsByTagName('Data'))) {
        const v = d.getElementsByTagName('value')[0];
        if (d.getAttribute('name')) props[d.getAttribute('name')] = v ? v.textContent : '';
      }
      for (const d of Array.from(pm.getElementsByTagName('SimpleData'))) if (d.getAttribute('name')) props[d.getAttribute('name')] = d.textContent;
      const geom = polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
      feats.push([geom, props, null]);
    }
    return feats;
  }

  async function featuresFromZip(buffer) {
    if (typeof G.shp !== 'function') throw new VE('Shapefile-Import ist nicht verfügbar.');
    let res;
    try {
      res = await G.shp(buffer);
    } catch (e) {
      throw new VE('Das ZIP enthält kein lesbares Shapefile (.shp, .dbf, .shx, .prj). ' + (e && e.message ? e.message : ''));
    }
    const colls = Array.isArray(res) ? res : [res];
    const feats = [];
    for (const c of colls) for (const f of (c && c.features) || []) if (f.geometry) feats.push([f.geometry, f.properties || {}, null]);
    return feats;
  }

  /* Liest eine Datei (File/Blob mit .name) und liefert [{name, place, area_ha, geometry, props}]. */
  async function loadFields(file, nameField) {
    const fname = String(file.name || '').toLowerCase();
    const ext = fname.includes('.') ? fname.slice(fname.lastIndexOf('.')) : '';
    let feats;
    if (ext === '.geojson' || ext === '.json') {
      let data;
      try { data = JSON.parse(await file.text()); } catch (e) { throw new VE('Die Datei ist kein gültiges GeoJSON.'); }
      feats = featuresFromGeoJSON(data);
    } else if (ext === '.kml') {
      feats = featuresFromKML(await file.text());
    } else if (ext === '.zip') {
      feats = await featuresFromZip(await file.arrayBuffer());
    } else if (ext === '.shp' || ext === '.dbf' || ext === '.shx' || ext === '.prj') {
      throw new VE('Ein Shapefile besteht aus mehreren Dateien: bitte .shp, .dbf, .shx und .prj zusammen in eine ZIP-Datei packen und diese importieren.');
    } else if (ext === '.gpkg' || ext === '.kmz') {
      throw new VE('Dieses Format wird nicht direkt unterstützt. Bitte im Antrags- oder GIS-Programm als Shapefile (ZIP) oder GeoJSON exportieren.');
    } else {
      throw new VE('Dateityp nicht unterstützt (GeoJSON, KML oder Shapefile als ZIP).');
    }
    const fields = [];
    let skipped = 0;
    for (const [g0, props, tf] of feats) {
      if (!g0 || !['Polygon', 'MultiPolygon'].includes(g0.type)) continue;
      let geom = tf ? mapGeom(g0, tf) : mapGeom(g0, (x, y) => [x, y]);
      if (!looksWgs84(geom)) {
        throw new VE('Die Koordinaten sind nicht in WGS84 (Länge/Breite) und das Koordinatensystem ist unbekannt. Bitte als WGS84 (EPSG:4326) oder als Shapefile-ZIP mit .prj-Datei exportieren.');
      }
      try {
        geom = cleanGeometry(geom, { maxPoints: 1e7 });
      } catch (e) {
        skipped++;
        continue;
      }
      const p = {};
      for (const [k, v] of Object.entries(props || {})) p[k] = U.pyStr(v);
      fields.push({ name: pickName(props || {}, nameField, fields.length + 1), place: pickPlace(props || {}), area_ha: areaOf(geom), geometry: geom, props: p });
    }
    fields.skipped = skipped;
    return fields;
  }

  FFK.geo = { NAME_KEYS, PLACE_KEYS, CRS_DEFS, rings, areaHa, areaOf, cleanGeometry, pickName, pickPlace, looksWgs84, centroid, km, mapGeom,
    featuresFromGeoJSON, featuresFromKML, loadFields };
})(typeof globalThis !== 'undefined' ? globalThis : this);
