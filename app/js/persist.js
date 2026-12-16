/* Speicherung im Browser (IndexedDB), tägliche Sicherungen und optionale Datendatei auf dem PC
   (File System Access API: Edge/Chrome). Nur im Browser verwendet. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;
  const DB_NAME = 'fruchtfolge-planer', KEEP_BACKUPS = 14;
  const KEEP_SNAPSHOTS = 20;
  const DAILY_RE = /^daten-\d{4}-\d{2}-\d{2}\.json$/;
  /* Zusätzliche Sicherung unmittelbar vor einem Schritt, der Daten ersetzt oder entfernt. */
  const SNAPSHOT_KINDS = { wiederherstellung: 'vor Wiederherstellung', loeschen: 'vor dem Löschen', saisonwechsel: 'vor Saisonwechsel',
    dateiabgleich: 'vor Dateiabgleich', reparatur: 'vor Reparatur' };
  const BACKUP_RE = new RegExp(`^daten-(\\d{4})-(\\d{2})-(\\d{2})(?:-vor-(${Object.keys(SNAPSHOT_KINDS).join('|')})-\\d{6})?\\.json$`);
  function backupLabel(name) {
    const m = BACKUP_RE.exec(name);
    return m ? { date: `${m[3]}.${m[2]}.${m[1]}`, kind: m[4] ? SNAPSHOT_KINDS[m[4]] : 'täglich' } : { date: name, kind: '' };
  }

  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const q = indexedDB.open(DB_NAME, 1);
        q.onupgradeneeded = () => {
          q.result.createObjectStore('kv');
          q.result.createObjectStore('backups');
        };
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error || new Error('Browser-Speicher nicht verfügbar'));
        q.onblocked = () => rej(new Error('Browser-Speicher ist blockiert. Bitte andere Fenster des Planers schließen.'));
      });
    }
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const r = fn(t.objectStore(store));
      t.oncomplete = () => res(r ? r.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('Speichern abgebrochen'));
    }));
  }
  const get = (store, key) => tx(store, 'readonly', s => s.get(key));
  const put = (store, key, val) => tx(store, 'readwrite', s => { s.put(val, key); return null; });
  const del = (store, key) => tx(store, 'readwrite', s => { s.delete(key); return null; });
  const keys = store => tx(store, 'readonly', s => s.getAllKeys());

  const stamp = () => new Date().toISOString();
  const localDate = () => U.iso(U.today());
  const hms = () => { const d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2, '0')).join(''); };

  /* --- Hauptdaten --- */
  let channel = null, onExternal = null, onFileError = null;
  try { channel = new BroadcastChannel('ffk-daten'); } catch (e) { channel = null; }
  if (channel) channel.onmessage = ev => { if (ev.data && ev.data.type === 'saved' && onExternal) onExternal(ev.data); };

  /* Beschädigte Daten nicht wie „leer“ behandeln – sonst würde der nächste Speichervorgang sie überschreiben. */
  async function load() {
    const rec = await get('kv', 'data');
    if (!rec) return null;
    try { return JSON.parse(rec); } catch (e) {
      const err = new Error('Die gespeicherten Daten sind beschädigt.');
      err.raw = String(rec);
      throw err;
    }
  }

  /* Zeitpunkt der letzten echten Änderung (ISO, UTC). Ältere Datensätze kennen nur saved_at. */
  const modified = data => (data && (data.lastModified || data.saved_at)) || null;

  let queue = Promise.resolve(), pending = 0, latest = null;
  /* Speichert den aktuellen Stand (Aufrufe werden zusammengefasst, Reihenfolge bleibt erhalten).
     touch === false: nur schreiben (z. B. Datendatei verknüpfen), lastModified bleibt unverändert. */
  function save(data, touch) {
    const now = stamp();
    if (touch === false) { if (!data.lastModified && data.saved_at) data.lastModified = data.saved_at; }
    else data.lastModified = now;
    data.saved_at = now;
    latest = JSON.stringify(data);
    pending++;
    queue = queue.then(async () => {
      if (latest === null) return;
      const text = latest;
      latest = null;
      await put('kv', 'data', text);
      if (channel) channel.postMessage({ type: 'saved', at: data.saved_at });
      await writeFile(text);
    }).catch(e => { if (G.console) console.error(e); if (onFileError) onFileError(e); })
      .finally(() => { pending--; });
    return queue;
  }
  const busy = () => pending > 0;
  const flush = () => queue;

  /* --- Sicherungen --- */
  async function backup(name, text) {
    await put('backups', name, { name, changed: Date.now(), size: text.length, data: text });
  }
  async function dailyBackup(data) {
    if (!data || !Array.isArray(data.fields) || !data.fields.length) return;
    const name = `daten-${localDate()}.json`;
    if (!(await get('backups', name))) await backup(name, JSON.stringify(data));
    const daily = (await keys('backups')).filter(k => DAILY_RE.test(k)).sort();
    for (const old of daily.slice(0, Math.max(0, daily.length - KEEP_BACKUPS))) await del('backups', old);
  }
  async function backups() {
    const out = [];
    for (const k of (await keys('backups')).filter(k => BACKUP_RE.test(k))) {
      const b = await get('backups', k);
      const d = new Date(b.changed);
      out.push({ name: k, at: b.changed, size_kb: Math.round(b.size / 102.4) / 10, ...backupLabel(k),
        changed: d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) });
    }
    return out.sort((a, b) => b.at - a.at);
  }
  async function readBackup(name) {
    if (!BACKUP_RE.test(name)) throw new FFK.ValueError('Unbekannte Sicherung');
    const b = await get('backups', name);
    if (!b) throw new FFK.ValueError('Sicherung nicht gefunden');
    try { return JSON.parse(b.data); } catch (e) { throw new FFK.ValueError('Diese Sicherung ist beschädigt.'); }
  }
  /* Momentaufnahme vor einem Eingriff (kind: siehe SNAPSHOT_KINDS). `raw`: Text statt Objekt (beschädigte Daten). */
  async function snapshot(data, kind, raw) {
    if (!raw && !(data && Array.isArray(data.fields) && (data.fields.length || data.farm))) return null;
    const name = `daten-${localDate()}-vor-${kind}-${hms()}.json`;
    /* Gleiche Sekunde: die ältere Aufnahme enthält mehr und bleibt stehen. */
    if (!(await get('backups', name))) await backup(name, raw || JSON.stringify(data));
    const snaps = [];
    for (const k of (await keys('backups')).filter(k => BACKUP_RE.test(k) && !DAILY_RE.test(k))) snaps.push([(await get('backups', k)).changed, k]);
    snaps.sort((a, b) => b[0] - a[0]);
    for (const [, k] of snaps.slice(KEEP_SNAPSHOTS)) await del('backups', k);
    return name;
  }
  const backupBeforeRestore = data => snapshot(data, 'wiederherstellung');

  /* --- Datendatei auf dem PC (optional) ---
     Die Datei kann von zwei Geräten benutzt werden (z. B. in OneDrive). Gemerkt wird deshalb der Stand, den Browser
     und Datei zuletzt gemeinsam hatten; weicht die Datei davon ab, wird sie nicht einfach überschrieben. */
  const fileSupported = typeof G.showSaveFilePicker === 'function';
  let handle = null, filePerm = 'none', conflict = null, onConflict = null;
  const PICK = { types: [{ description: 'Fruchtfolge-Daten', accept: { 'application/json': ['.json'] } }] };

  /* 'same' | 'write' (Browser → Datei) | 'load' (Datei → Browser) | 'conflict' (beide geändert bzw. unklar). */
  function syncDecision(fileMod, browserMod, syncMod) {
    if (fileMod && fileMod === browserMod) return 'same';
    if (!browserMod) return 'load';
    if (syncMod) {
      if (fileMod === syncMod) return 'write';
      return browserMod === syncMod && fileMod > syncMod ? 'load' : 'conflict';
    }
    return 'conflict';
  }
  const getSync = async () => (await get('kv', 'fileSync')) || null;
  const setSync = v => put('kv', 'fileSync', v || null);

  function setConflict(file) {
    const first = !conflict;
    conflict = { data: file };
    if (first && onConflict) onConflict();
  }
  async function readHandle(h) {
    const f = await h.getFile();
    const text = await f.text();
    if (!text.trim()) return null;
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new FFK.ValueError('Die Datendatei ist keine gültige Fruchtfolge-Datei.'); }
    if (!data || !Array.isArray(data.fields)) throw new FFK.ValueError('Die gewählte Datei enthält keine Fruchtfolge-Daten.');
    return data;
  }
  async function writeRaw(text) {
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
  }
  async function writeFile(text) {
    if (!handle || filePerm !== 'granted' || conflict) return;
    let file = null;
    try { file = await readHandle(handle); } catch (e) { if (e.name !== 'NotFoundError') throw e; }
    const mine = modified(JSON.parse(text));
    if (file) {
      const d = syncDecision(modified(file), mine, await getSync());
      if (d !== 'same' && d !== 'write') { setConflict(file); return; }
    }
    await writeRaw(text);
    await setSync(mine);
  }
  /* Vergleich nach dem Verbinden. Rückgabe: {action, file}. Bei 'conflict' wird bis zur Entscheidung nicht geschrieben. */
  async function compareFile(data) {
    if (!handle || filePerm !== 'granted') return { action: 'none', file: null };
    const file = await readHandle(handle);
    if (!file) return { action: 'write', file: null };
    let action = syncDecision(modified(file), modified(data), await getSync());
    /* Leerer Browser-Stand (neues Gerät, gelöschte Browserdaten): es gibt nichts zu verlieren. */
    if (action === 'conflict' && !(data && (data.farm || (data.fields || []).length))) action = 'load';
    if (action === 'same') await setSync(modified(data));
    if (action === 'conflict') setConflict(file); else conflict = null;
    return { action, file };
  }
  /* Der Browser hat den Inhalt der Datei übernommen bzw. soll sie überschreiben: Ausgangsstand merken. */
  async function acceptFile(file) {
    conflict = null;
    await setSync(modified(file));
  }
  async function initFile() {
    if (!fileSupported) return status();
    handle = (await get('kv', 'fileHandle')) || null;
    if (handle) {
      try { filePerm = await handle.queryPermission({ mode: 'readwrite' }); } catch (e) { filePerm = 'prompt'; }
    }
    return status();
  }
  function status() {
    return { supported: fileSupported, linked: !!handle, name: handle ? handle.name : null, permission: handle ? filePerm : 'none', conflict: !!conflict };
  }
  async function linkFile(h, file) {
    handle = h;
    filePerm = 'granted';
    conflict = null;
    await put('kv', 'fileHandle', h);
    await setSync(file ? modified(file) : null);
  }
  /* Neue Datei anlegen und den aktuellen Stand hineinschreiben. */
  async function createFile(data) {
    const h = await G.showSaveFilePicker(Object.assign({ suggestedName: 'Fruchtfolge-Daten.json' }, PICK));
    /* Vorhandene Datei gewählt: ihren Inhalt vorher als Sicherung festhalten. */
    let old = null;
    try { old = await readHandle(h); } catch (e) { old = null; }
    await snapshot(old, 'dateiabgleich');
    await linkFile(h, old);
    await writeRaw(JSON.stringify(data));
    await setSync(modified(data));
    return status();
  }
  /* Vorhandene Datei wählen. Rückgabe: {handle, data} – verknüpft wird erst mit linkFile(). */
  async function openFile() {
    const [h] = await G.showOpenFilePicker(Object.assign({ multiple: false }, PICK));
    let perm = 'prompt';
    try { perm = await h.requestPermission({ mode: 'readwrite' }); } catch (e) { perm = 'denied'; }
    if (perm !== 'granted') throw new FFK.ValueError('Ohne Schreibrecht kann die Datei nicht als Datendatei verwendet werden.');
    return { handle: h, data: await readHandle(h) };
  }
  /* Nach einem Neustart: Zugriff erneut erlauben (muss durch einen Klick ausgelöst werden). */
  async function reconnect() {
    if (!handle) return false;
    filePerm = await handle.requestPermission({ mode: 'readwrite' });
    return filePerm === 'granted';
  }
  async function unlink() {
    handle = null;
    filePerm = 'none';
    conflict = null;
    await del('kv', 'fileHandle');
    await del('kv', 'fileSync');
    return status();
  }

  async function requestPersistence() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        if (await navigator.storage.persisted()) return true;
        return await navigator.storage.persist();
      }
    } catch (e) { /* egal */ }
    return false;
  }

  FFK.persist = {
    load, save, modified, busy, flush, dailyBackup, backups, readBackup, snapshot, backupBeforeRestore, backupLabel,
    fileSupported, initFile, status, createFile, openFile, linkFile, reconnect, unlink, requestPersistence,
    syncDecision, compareFile, acceptFile, forgetSync: () => setSync(null), conflictData: () => conflict && conflict.data,
    onConflict: fn => { onConflict = fn; },
    onExternalChange: fn => { onExternal = fn; },
    onError: fn => { onFileError = fn; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
