/* Speicherung im Browser (IndexedDB), tägliche Sicherungen und optionale Datendatei auf dem PC
   (File System Access API: Edge/Chrome). Nur im Browser verwendet. */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;
  const DB_NAME = 'fruchtfolge-planer', KEEP_BACKUPS = 14;
  const DAILY_RE = /^daten-\d{4}-\d{2}-\d{2}\.json$/;
  const BACKUP_RE = /^daten-\d{4}-\d{2}-\d{2}(-vor-wiederherstellung-\d{6})?\.json$/;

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

  async function load() {
    const rec = await get('kv', 'data');
    if (!rec) return null;
    try { return JSON.parse(rec); } catch (e) { return null; }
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
    for (const k of (await keys('backups')).filter(k => BACKUP_RE.test(k)).sort().reverse()) {
      const b = await get('backups', k);
      const d = new Date(b.changed);
      out.push({ name: k, size_kb: Math.round(b.size / 102.4) / 10,
        changed: d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) });
    }
    return out;
  }
  async function readBackup(name) {
    if (!BACKUP_RE.test(name)) throw new FFK.ValueError('Unbekannte Sicherung');
    const b = await get('backups', name);
    if (!b) throw new FFK.ValueError('Sicherung nicht gefunden');
    return JSON.parse(b.data);
  }
  async function backupBeforeRestore(data) {
    if (data && Array.isArray(data.fields) && data.fields.length) {
      await backup(`daten-${localDate()}-vor-wiederherstellung-${hms()}.json`, JSON.stringify(data));
    }
  }

  /* --- Datendatei auf dem PC (optional) --- */
  const fileSupported = typeof G.showSaveFilePicker === 'function';
  let handle = null, filePerm = 'none';
  const PICK = { types: [{ description: 'Fruchtfolge-Daten', accept: { 'application/json': ['.json'] } }] };

  async function writeFile(text) {
    if (!handle || filePerm !== 'granted') return;
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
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
    return { supported: fileSupported, linked: !!handle, name: handle ? handle.name : null, permission: handle ? filePerm : 'none' };
  }
  async function readHandle(h) {
    const f = await h.getFile();
    const text = await f.text();
    if (!text.trim()) return null;
    try { return JSON.parse(text); } catch (e) { throw new FFK.ValueError('Die Datendatei ist keine gültige Fruchtfolge-Datei.'); }
  }
  /* Neue Datei anlegen und den aktuellen Stand hineinschreiben. */
  async function createFile(data) {
    const h = await G.showSaveFilePicker(Object.assign({ suggestedName: 'Fruchtfolge-Daten.json' }, PICK));
    handle = h;
    filePerm = 'granted';
    await put('kv', 'fileHandle', h);
    await writeFile(JSON.stringify(data));
    return status();
  }
  /* Vorhandene Datei wählen. Rückgabe: Inhalt (oder null bei leerer Datei). */
  async function openFile() {
    const [h] = await G.showOpenFilePicker(Object.assign({ multiple: false }, PICK));
    let perm = 'prompt';
    try { perm = await h.requestPermission({ mode: 'readwrite' }); } catch (e) { perm = 'denied'; }
    if (perm !== 'granted') throw new FFK.ValueError('Ohne Schreibrecht kann die Datei nicht als Datendatei verwendet werden.');
    const content = await readHandle(h);
    handle = h;
    filePerm = 'granted';
    await put('kv', 'fileHandle', h);
    return content;
  }
  /* Nach einem Neustart: Zugriff erneut erlauben (muss durch einen Klick ausgelöst werden). */
  async function reconnect() {
    if (!handle) return null;
    filePerm = await handle.requestPermission({ mode: 'readwrite' });
    if (filePerm !== 'granted') return null;
    return readHandle(handle);
  }
  async function readLinked() {
    if (!handle || filePerm !== 'granted') return null;
    return readHandle(handle);
  }
  async function unlink() {
    handle = null;
    filePerm = 'none';
    await del('kv', 'fileHandle');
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
    load, save, modified, busy, flush, dailyBackup, backups, readBackup, backupBeforeRestore,
    fileSupported, initFile, status, createFile, openFile, reconnect, readLinked, unlink, requestPersistence,
    onExternalChange: fn => { onExternal = fn; },
    onError: fn => { onFileError = fn; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
