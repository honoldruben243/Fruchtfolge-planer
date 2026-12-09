"""Lokaler Server (nur 127.0.0.1): JSON-API + statische Oberfläche."""
from __future__ import annotations

import json
import mimetypes
import os
import re
import tempfile
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import threading
import time

from . import __version__, geo
from .store import Store, catalog

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
MAX_UPLOAD = 200 * 1024 * 1024
ALLOWED_EXT = {".geojson", ".json", ".gpkg", ".zip", ".kml", ".shp"}


class Activity:
    """Merkt sich, ob noch ein Programmfenster offen ist (Lebenszeichen der Oberfläche)."""

    def __init__(self):
        self.last = time.monotonic()
        self.bye_at = None
        self.lock = threading.Lock()

    def ping(self):
        with self.lock:
            self.last, self.bye_at = time.monotonic(), None

    def bye(self):
        with self.lock:
            self.bye_at = time.monotonic()

    def idle(self, timeout: float, bye_grace: float) -> bool:
        now = time.monotonic()
        with self.lock:
            return (self.bye_at is not None and now - self.bye_at > bye_grace) or now - self.last > timeout


def make_handler(store: Store, activity: Activity | None = None):
    activity = activity or Activity()

    class Handler(BaseHTTPRequestHandler):
        server_version = "FFKDesktop/0.1"

        def log_message(self, *a):  # ruhig
            pass

        # -- Hilfen ----------------------------------------------------
        def _origin_ok(self) -> bool:
            host = self.headers.get("Host", "")
            if not re.fullmatch(r"(127\.0\.0\.1|localhost)(:\d+)?", host):
                return False
            origin = self.headers.get("Origin")
            return origin is None or urlparse(origin).netloc == host

        def _send(self, code, payload, ctype="application/json", headers=None):
            body = payload if isinstance(payload, bytes) else json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype + ("; charset=utf-8" if ctype.startswith(("text", "application/json")) else ""))
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def _json_body(self, limit=5_000_000):
            n = int(self.headers.get("Content-Length") or 0)
            if n > limit:
                raise ValueError("zu groß")
            body = json.loads(self.rfile.read(n) or b"{}")
            if not isinstance(body, dict):
                raise ValueError("JSON-Objekt erwartet")
            return body

        def _guard(self):
            if not self._origin_ok():
                self._send(403, {"error": "Anfrage abgelehnt"})
                return False
            return True

        # -- GET -------------------------------------------------------
        def do_GET(self):
            if not self._guard():
                return
            url = urlparse(self.path)
            q = parse_qs(url.query)
            path = url.path
            try:
                if path == "/api/ping":
                    activity.ping()
                    return self._send(200, {"app": "ffk", "version": __version__})
                if path == "/api/info":
                    return self._send(200, {"version": __version__, "data": os.path.abspath(store.path),
                                            "backup_dir": store.backup_dir, "backups": store.backups(),
                                            "fiona": geo.fiona is not None, "pyproj": geo.Transformer is not None})
                if path == "/api/export":
                    name = f"fruchtfolge-sicherung-{date.today().isoformat()}.json"
                    return self._send(200, store.export(), "application/json",
                                      {"Content-Disposition": f'attachment; filename="{name}"'})
                if path == "/api/catalog":
                    return self._send(200, catalog())
                if path == "/api/fields":
                    return self._send(200, store.overview())
                if path == "/api/settings":
                    return self._send(200, store.settings())
                if path == "/api/farm":
                    return self._send(200, store.data.get("farm") or {})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)", path)
                if m:
                    d = store.detail(m.group(1))
                    return self._send(200 if d else 404, d or {"error": "Feld nicht gefunden"})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/suggest", path)
                if m:
                    s = store.suggestion(m.group(1), max(1, min(3, int(q.get("count", ["3"])[0]))))
                    return self._send(200 if s is not None else 404, {"rotation": s} if s is not None else {"error": "Kein Plan"})
                if path == "/api/workload":
                    year = max(1900, min(2200, int(q.get("year", [date.today().year])[0])))
                    return self._send(200, store.workload(year))
            except (ValueError, KeyError, TypeError, AttributeError) as e:
                return self._send(400, {"error": str(e) or "Ungültige Anfrage"})
            # statische Dateien
            rel = "index.html" if path in ("/", "") else path.lstrip("/")
            full = os.path.normpath(os.path.join(STATIC, rel))
            if not full.startswith(STATIC + os.sep) or not os.path.isfile(full):
                return self._send(404, {"error": "nicht gefunden"})
            with open(full, "rb") as fh:
                self._send(200, fh.read(), mimetypes.guess_type(full)[0] or "application/octet-stream")

        # -- POST / PUT / DELETE ---------------------------------------
        def do_POST(self):
            if not self._guard():
                return
            url = urlparse(self.path)
            q = parse_qs(url.query)
            try:
                if url.path == "/api/bye":
                    activity.bye()
                    return self._send(200, {"ok": True})
                if url.path == "/api/restore":
                    return self._send(200, {"fields": store.restore(self._json_body(200_000_000))})
                if url.path == "/api/restore-backup":
                    return self._send(200, {"fields": store.restore_backup(self._json_body().get("name", ""))})
                if url.path == "/api/open-folder":
                    open_folder(os.path.dirname(os.path.abspath(store.path)))
                    return self._send(200, {"ok": True})
                if url.path == "/api/import":
                    n = int(self.headers.get("Content-Length") or 0)
                    if n <= 0 or n > MAX_UPLOAD:
                        return self._send(400, {"error": "Datei fehlt oder ist zu groß"})
                    fname = os.path.basename(q.get("filename", ["upload"])[0])
                    ext = os.path.splitext(fname)[1].lower()
                    if ext not in ALLOWED_EXT:
                        return self._send(400, {"error": "Dateityp nicht unterstützt (GeoJSON, GeoPackage, Shapefile als ZIP, KML)"})
                    with tempfile.TemporaryDirectory() as tmp:
                        target = os.path.join(tmp, "in" + ext)
                        with open(target, "wb") as fh:
                            remaining = n
                            while remaining > 0:
                                chunk = self.rfile.read(min(1 << 20, remaining))
                                if not chunk:
                                    break
                                fh.write(chunk)
                                remaining -= len(chunk)
                        try:
                            fields = geo.load_fields(target, (q.get("name_field") or [None])[0])
                        except Exception as e:  # Fiona/GDAL-Fehler verständlich weitergeben
                            return self._send(400, {"error": f"Import fehlgeschlagen: {e}"})
                    if not fields:
                        return self._send(400, {"error": "Keine Polygone in der Datei gefunden"})
                    return self._send(200, {"imported": store.add_fields(fields)})
                if url.path == "/api/fields":
                    b = self._json_body()
                    return self._send(200, store.add_drawn(b.get("name", ""), b.get("geometry")))
                if url.path == "/api/settings":
                    return self._send(200, store.set_settings(self._json_body()))
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/flags", url.path)
                if m:
                    ok = store.set_flags(m.group(1), self._json_body().get("red"))
                    return self._send(200 if ok else 404, {"ok": ok})
                if url.path == "/api/farm":
                    b = self._json_body()
                    return self._send(200, store.set_farm(b.get("name"), b.get("lat"), b.get("lon")))
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/kind", url.path)
                if m:
                    ok = store.set_kind(m.group(1), str(self._json_body().get("kind")))
                    return self._send(200 if ok else 404, {"ok": ok})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/soil", url.path)
                if m:
                    ok = store.add_sample(m.group(1), self._json_body())
                    return self._send(200 if ok else 404, {"ok": ok})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/soil/delete", url.path)
                if m:
                    ok = store.delete_sample(m.group(1), int(self._json_body().get("index", -1)))
                    return self._send(200 if ok else 404, {"ok": ok})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/geometry", url.path)
                if m:
                    ha = store.set_geometry(m.group(1), self._json_body().get("geometry"))
                    return self._send(200 if ha is not None else 404, {"area_ha": ha} if ha is not None else {"error": "Feld nicht gefunden"})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/plan", url.path)
                if m:
                    plan = store.set_plan(m.group(1), self._json_body())
                    return self._send(200 if plan else 404, {"ok": bool(plan)})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/site", url.path)
                if m:
                    s = store.set_site(m.group(1), self._json_body())
                    return self._send(200 if s is not None else 404, s if s is not None else {"error": "Feld nicht gefunden"})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/recommend", url.path)
                if m:
                    r = store.recommendation(m.group(1), self._json_body())
                    return self._send(200 if r is not None else 404, r if r is not None else {"error": "Feld nicht gefunden"})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/task", url.path)
                if m:
                    b = self._json_body()
                    ok = store.mark(m.group(1), str(b.get("task_id", "")), b.get("done"), b.get("skipped"))
                    return self._send(200 if ok else 404, {"ok": ok})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)/machine", url.path)
                if m:
                    b = self._json_body()
                    ok = store.set_machine(m.group(1), str(b.get("task_id", "")), b)
                    return self._send(200 if ok else 400, {"ok": ok})
                m = re.fullmatch(r"/api/fields/([0-9a-f]+)", url.path)
                if m:
                    b = self._json_body()
                    ok = store.rename_field(m.group(1), b.get("name", ""), b.get("area_ha"))
                    return self._send(200 if ok else 404, {"ok": ok})
            except (ValueError, KeyError, TypeError, AttributeError) as e:
                return self._send(400, {"error": str(e) or "Ungültige Anfrage"})
            self._send(404, {"error": "nicht gefunden"})

        def do_DELETE(self):
            if not self._guard():
                return
            m = re.fullmatch(r"/api/fields/([0-9a-f]+)", urlparse(self.path).path)
            if m:
                ok = store.delete_field(m.group(1))
                return self._send(200 if ok else 404, {"ok": ok})
            self._send(404, {"error": "nicht gefunden"})

    return Handler


def open_folder(path: str):
    """Datenordner im Dateimanager öffnen (nur lokal)."""
    import subprocess
    import sys
    os.makedirs(path, exist_ok=True)
    if sys.platform.startswith("win"):
        os.startfile(path)  # noqa: S606 - fester, lokaler Pfad
    elif sys.platform == "darwin":
        subprocess.Popen(["open", path])
    else:
        subprocess.Popen(["xdg-open", path])


def serve(store: Store, port: int = 8765, activity: Activity | None = None) -> ThreadingHTTPServer:
    httpd = ThreadingHTTPServer(("127.0.0.1", port), make_handler(store, activity))
    httpd.daemon_threads = True
    return httpd
