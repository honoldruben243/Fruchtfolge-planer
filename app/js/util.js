/* Hilfsfunktionen: Kalendertage, Zahlenformat (wie Python), Fehler. */
(function (G) {
  'use strict';
  const FFK = G.FFK = G.FFK || {};
  const DAY = 86400000;

  class ValueError extends Error {
    constructor(msg) { super(msg); this.name = 'ValueError'; }
  }
  FFK.ValueError = ValueError;

  const U = FFK.util = {};

  /* Datum = ganze Tage seit 1970-01-01 (UTC, ohne Zeitzonenprobleme). */
  U.date = function (y, m, d) {
    if (!(Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) || m < 1 || m > 12 || d < 1 || d > U.dim(y, m)) {
      throw new ValueError('Ungültiges Datum');
    }
    const t = new Date(0);
    t.setUTCFullYear(y, m - 1, d);
    return Math.round(t.getTime() / DAY);
  };
  U.dim = function (y, m) {
    const t = new Date(0);
    t.setUTCFullYear(y, m, 0);
    return t.getUTCDate();
  };
  U.ymd = function (n) {
    const t = new Date(n * DAY);
    return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
  };
  U.year = n => U.ymd(n)[0];
  U.month = n => U.ymd(n)[1];
  const p2 = x => String(x).padStart(2, '0');
  U.iso = function (n) {
    if (n === null || n === undefined) return null;
    const [y, m, d] = U.ymd(n);
    return String(y).padStart(4, '0') + '-' + p2(m) + '-' + p2(d);
  };
  U.fromIso = function (s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) throw new ValueError('Invalid isoformat string: ' + JSON.stringify(String(s)));
    return U.date(+m[1], +m[2], +m[3]);
  };
  U.today = function () {
    const t = new Date();
    return U.date(t.getFullYear(), t.getMonth() + 1, t.getDate());
  };
  U.ddmm = function (n) {
    const [, m, d] = U.ymd(n);
    return p2(d) + '.' + p2(m) + '.';
  };

  /* Wie Python format(x, '.{d}f'): korrekt gerundet, exakte Halbwerte zur geraden Ziffer. */
  U.fixed = function (x, d) {
    x = Number(x);
    if (!isFinite(x)) return x !== x ? 'nan' : (x > 0 ? 'inf' : '-inf');
    let s = x.toFixed(d);
    const ex = Math.abs(x).toFixed(Math.min(100, d + 60));
    const dot = ex.indexOf('.');
    const tail = ex.slice(dot + 1 + d);
    if (/^50*$/.test(tail)) {
      const kept = d === 0 ? ex.slice(0, dot) : ex.slice(0, dot + 1 + d);
      const last = +kept[kept.length - 1];
      if (last % 2 === 0) s = (x < 0 ? '-' : '') + kept;
    }
    return s;
  };
  /* Wie Python round(x, nd). */
  U.round = (x, nd) => Number(U.fixed(x, nd || 0));
  /* Wie Python f"{x:,.{d}f}" mit deutschen Trennzeichen. */
  U.fmtDe = function (x, d) {
    const s = U.fixed(x, d || 0);
    const neg = s[0] === '-';
    const [i, f] = (neg ? s.slice(1) : s).split('.');
    const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + grouped + (f !== undefined ? ',' + f : '');
  };
  /* Wie Python :g (6 signifikante Stellen, ohne Nullen am Ende). */
  U.fmtG = x => String(Number(Number(x).toPrecision(6)));

  /* Wie Python float(str(v)) für Formularwerte. */
  U.pyFloat = function (v) {
    const s = String(v).trim();
    if (/^[+-]?(\d+(_\d+)*\.?(\d+(_\d+)*)?|\.\d+(_\d+)*)([eE][+-]?\d+)?$/.test(s) && /\d/.test(s)) return Number(s.replace(/_/g, ''));
    const w = s.toLowerCase().replace(/^[+-]/, '');
    if (w === 'inf' || w === 'infinity') return s[0] === '-' ? -Infinity : Infinity;
    if (w === 'nan') return NaN;
    throw new ValueError('keine Zahl');
  };
  /* Wie Python int(v) für Formularwerte. */
  U.pyInt = function (v) {
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') {
      if (!isFinite(v)) throw new ValueError('keine ganze Zahl');
      return Math.trunc(v);
    }
    const s = String(v).trim();
    if (!/^[+-]?\d+(_\d+)*$/.test(s)) throw new ValueError('keine ganze Zahl: ' + JSON.stringify(String(v)));
    return parseInt(s.replace(/_/g, ''), 10);
  };
  /* Zahleneingabe aus einem deutschen Formular: Komma = Dezimalzeichen (Punkte davor sind Tausender), ohne Komma
     gilt der Punkt als Dezimalpunkt („4.5“ = 4,5). `whole`: Feld für große ganze Zahlen, dann ist „1.200“ = 1200.
     Rückgabe NaN, wenn die Eingabe keine Zahl ist. */
  U.parseDe = function (v, whole) {
    let s = String(v === null || v === undefined ? '' : v).replace(/\s/g, '');
    if (s.includes(',') || (whole && /^[+-]?\d{1,3}(\.\d{3})+$/.test(s))) {
      if (/,.*\./.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    }
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN;
  };
  /* Wie Python str(v). */
  U.pyStr = v => v === null || v === undefined ? 'None' : v === true ? 'True' : v === false ? 'False' : String(v);
  U.isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  U.has = (o, k) => o !== null && o !== undefined && Object.prototype.hasOwnProperty.call(o, k);
  U.truthy = v => !(v === undefined || v === null || v === false || v === 0 || v === '' || Number.isNaN(v) ||
    (Array.isArray(v) && !v.length) || (U.isObj(v) && !Object.keys(v).length));
  U.dict = () => Object.create(null);
})(typeof globalThis !== 'undefined' ? globalThis : this);
