/* Lokale „API“: gleiche Pfade wie der frühere Python-Server, aber ohne Netzwerk.
   request(method, path, body) -> Promise<{status, body}> */
(function (G) {
  'use strict';
  const FFK = G.FFK;
  const U = FFK.util;

  function create(store, hooks) {
    hooks = hooks || {};
    const ok = (body, status) => ({ status: status || 200, body });
    const notFound = msg => ({ status: 404, body: { error: msg || 'nicht gefunden' } });

    async function handle(method, path, body) {
      const [p, qs] = String(path).split('?');
      const q = new URLSearchParams(qs || '');
      let m;
      if (method === 'GET') {
        if (p === '/api/info') return ok(hooks.info ? await hooks.info() : { version: FFK.VERSION });
        if (p === '/api/export') return ok(store.data);
        if (p === '/api/catalog') return ok(FFK.store.catalog());
        if (p === '/api/fields') return ok(store.overview());
        if (p === '/api/settings') return ok(store.settings());
        if (p === '/api/farm') return ok(store.data.farm || {});
        if ((m = /^\/api\/fields\/([^/]+)$/.exec(p))) {
          const d = store.detail(m[1]);
          return d ? ok(d) : notFound('Feld nicht gefunden');
        }
        if ((m = /^\/api\/fields\/([^/]+)\/suggest$/.exec(p))) {
          const s = store.suggestion(m[1], Math.max(1, Math.min(3, U.pyInt(q.get('count') || '3'))));
          return s !== null ? ok({ rotation: s }) : notFound('Kein Plan');
        }
        if (p === '/api/agenda') {
          return ok(store.agenda(Math.max(1, Math.min(120, U.pyInt(q.get('days') || '14')))));
        }
        if (p === '/api/workload') {
          const year = Math.max(1900, Math.min(2200, U.pyInt(q.get('year') || U.year(U.today()))));
          return ok(store.workload(year));
        }
        return notFound();
      }
      if (method === 'DELETE') {
        if ((m = /^\/api\/fields\/([^/]+)$/.exec(p))) {
          const r = store.deleteField(m[1]);
          return { status: r ? 200 : 404, body: { ok: r } };
        }
        return notFound();
      }
      if (method !== 'POST') return { status: 405, body: { error: 'Methode nicht erlaubt' } };
      if (p === '/api/import') {
        const fields = await FFK.geo.loadFields(body, q.get('name_field') || null);
        if (!fields.length) return { status: 400, body: { error: 'Keine Polygone in der Datei gefunden' } };
        return ok({ imported: store.addFields(fields), skipped: fields.skipped || 0 });
      }
      const b = body === undefined || body === null ? {} : body;
      if (!U.isObj(b)) return { status: 400, body: { error: 'JSON-Objekt erwartet' } };
      if (p === '/api/restore') return ok({ fields: hooks.restore ? await hooks.restore(b) : store.replace(b) });
      if (p === '/api/restore-backup') {
        if (!hooks.restoreBackup) return notFound();
        return ok({ fields: await hooks.restoreBackup(String(b.name || '')) });
      }
      if (p === '/api/fields') return ok(store.addDrawn(U.has(b, 'name') ? b.name : '', b.geometry));
      if (p === '/api/settings') return ok(store.setSettings(b));
      if (p === '/api/farm') return ok(store.setFarm(b.name, b.lat, b.lon));
      const r = (x, err) => (x ? ok({ ok: x }) : { status: 404, body: { ok: x, error: err || 'Feld nicht gefunden' } });
      if ((m = /^\/api\/fields\/([^/]+)\/flags$/.exec(p))) return r(store.setFlags(m[1], b.red));
      if ((m = /^\/api\/fields\/([^/]+)\/kind$/.exec(p))) return r(store.setKind(m[1], U.pyStr(b.kind)));
      if ((m = /^\/api\/fields\/([^/]+)\/soil$/.exec(p))) return r(store.addSample(m[1], b));
      if ((m = /^\/api\/fields\/([^/]+)\/soil\/delete$/.exec(p))) return r(store.deleteSample(m[1], U.pyInt(U.has(b, 'index') ? b.index : -1)));
      if ((m = /^\/api\/fields\/([^/]+)\/geometry$/.exec(p))) {
        const ha = store.setGeometry(m[1], b.geometry);
        return ha !== null ? ok({ area_ha: ha }) : notFound('Feld nicht gefunden');
      }
      if ((m = /^\/api\/fields\/([^/]+)\/plan$/.exec(p))) return r(!!store.setPlan(m[1], b));
      if ((m = /^\/api\/fields\/([^/]+)\/close$/.exec(p))) return r(store.closeSeason(m[1], b), 'Kein Plan zum Abschließen');
      if ((m = /^\/api\/fields\/([^/]+)\/site$/.exec(p))) {
        const s = store.setSite(m[1], b);
        return s !== null ? ok(s) : notFound('Feld nicht gefunden');
      }
      if ((m = /^\/api\/fields\/([^/]+)\/recommend$/.exec(p))) {
        const rec = store.recommendation(m[1], b, { local: true });
        return rec !== null ? ok(rec) : notFound('Feld nicht gefunden');
      }
      if ((m = /^\/api\/fields\/([^/]+)\/climate$/.exec(p))) {
        const c = store.setClimate(m[1], U.has(b, 'climate') ? b.climate : null);
        return c !== null ? ok(c) : notFound('Feld nicht gefunden');
      }
      if ((m = /^\/api\/fields\/([^/]+)\/task$/.exec(p))) {
        return r(store.mark(m[1], U.pyStr(U.has(b, 'task_id') ? b.task_id : ''), b.done, b.skipped));
      }
      if ((m = /^\/api\/fields\/([^/]+)\/machine$/.exec(p))) {
        const x = store.setMachine(m[1], U.pyStr(U.has(b, 'task_id') ? b.task_id : ''), b);
        return x ? ok({ ok: true }) : { status: 400, body: { ok: false, error: 'Werte ungültig' } };
      }
      if ((m = /^\/api\/fields\/([^/]+)$/.exec(p))) return r(store.renameField(m[1], U.has(b, 'name') ? b.name : '', b.area_ha, U.has(b, 'place') ? b.place : undefined));
      return notFound();
    }

    async function request(method, path, body) {
      try {
        return await handle(method, path, body);
      } catch (e) {
        if (!(e instanceof FFK.ValueError) && G.console) G.console.error(e);
        return { status: 400, body: { error: (e && e.message) || 'Ungültige Anfrage' } };
      }
    }
    return { request };
  }

  FFK.api = { create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
