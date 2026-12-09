"""Schläge aus Geodaten einlesen.

Mit Fiona (+ pyproj): Shapefile (als .zip), GeoPackage, GeoJSON, KML u. a.,
beliebiges Koordinatensystem. Ohne Fiona: nur GeoJSON in WGS84.
Ausgabe immer: Geometrie in WGS84 (Länge/Breite) und Fläche in Hektar.
"""
from __future__ import annotations

import json
import math
import os

try:
    import fiona
except ImportError:  # pragma: no cover
    fiona = None
try:
    from pyproj import CRS, Transformer
except ImportError:  # pragma: no cover
    CRS = Transformer = None

NAME_KEYS = ("name", "bezeichnung", "schlag_bez", "schlagbez", "schlagbezeichnung", "feldname",
             "flik", "schlagnr", "schlag_nr", "nr", "id")
EARTH_R = 6371008.8


def _rings(geom):
    """Liste von Polygonen; jedes Polygon = [Außenring, Löcher...]."""
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    return []


def _shoelace(ring):
    s = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def _map_geom(geom, fn):
    def pt(c):
        x, y = fn(c[0], c[1])
        return [x, y]
    if geom["type"] == "Polygon":
        return {"type": "Polygon", "coordinates": [[pt(c) for c in r] for r in geom["coordinates"]]}
    return {"type": "MultiPolygon", "coordinates": [[[pt(c) for c in r] for r in p] for p in geom["coordinates"]]}


def area_ha(geom_wgs84, transformer=None) -> float:
    """Fläche in ha. Mit pyproj in ETRS89-LAEA (EPSG:3035), sonst lokale flächentreue Näherung."""
    polys = _rings(geom_wgs84)
    if not polys:
        return 0.0
    if transformer is not None:
        proj = _map_geom(geom_wgs84, transformer.transform)
        polys = _rings(proj)
        scale = 1.0
    else:
        lat0 = math.radians(sum(c[1] for p in polys for c in p[0]) / sum(len(p[0]) for p in polys))
        k = math.cos(lat0)
        polys = [[[[math.radians(x) * EARTH_R * k, math.radians(y) * EARTH_R] for x, y in r] for r in p] for p in polys]
        scale = 1.0
    m2 = 0.0
    for p in polys:
        m2 += _shoelace([tuple(c[:2]) for c in p[0]]) - sum(_shoelace([tuple(c[:2]) for c in h]) for h in p[1:])
    return m2 * scale / 10000.0


_LAEA = None


def area_of(geom_wgs84) -> float:
    """Fläche in ha; nutzt pyproj (EPSG:3035), falls installiert."""
    global _LAEA
    if _LAEA is None and Transformer is not None:
        _LAEA = Transformer.from_crs(4326, 3035, always_xy=True)
    return round(area_ha(geom_wgs84, _LAEA), 4)


def clean_geometry(geom) -> dict:
    """Prüft eine vom Browser gezeichnete Geometrie (WGS84) und gibt sie bereinigt zurück.

    Erlaubt Polygon/MultiPolygon; Ringe werden geschlossen, Koordinaten auf 2D reduziert.
    Wirft ValueError bei ungültigen Daten.
    """
    if not isinstance(geom, dict) or geom.get("type") not in ("Polygon", "MultiPolygon"):
        raise ValueError("Es wird ein Polygon erwartet.")
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    total, out = 0, []
    for poly in polys:
        rings = []
        for ring in poly:
            pts = []
            for c in ring:
                x, y = float(c[0]), float(c[1])
                if not (math.isfinite(x) and math.isfinite(y) and -180 <= x <= 180 and -90 <= y <= 90):
                    raise ValueError("Koordinaten außerhalb des gültigen Bereichs.")
                pts.append([x, y])
            if pts and pts[0] != pts[-1]:
                pts.append(list(pts[0]))
            if len(pts) < 4:
                raise ValueError("Ein Polygon braucht mindestens drei Eckpunkte.")
            total += len(pts)
            rings.append(pts)
        if not rings:
            raise ValueError("Leeres Polygon.")
        out.append(rings)
    if total > 20000:
        raise ValueError("Zu viele Eckpunkte.")
    cleaned = {"type": "Polygon", "coordinates": out[0]} if geom["type"] == "Polygon" else {"type": "MultiPolygon", "coordinates": out}
    if area_ha(cleaned) <= 0:
        raise ValueError("Die Fläche ist 0 ha.")
    return cleaned


def _pick_name(props, name_field, index):
    if name_field and props.get(name_field) not in (None, ""):
        return str(props[name_field])
    lower = {str(k).lower(): v for k, v in props.items()}
    for key in NAME_KEYS:
        if lower.get(key) not in (None, ""):
            return str(lower[key])
    return f"Feld {index}"


def _looks_wgs84(geom) -> bool:
    return all(-180 <= c[0] <= 180 and -90 <= c[1] <= 90 for p in _rings(geom) for r in p for c in r)


def load_fields(path: str, name_field: str | None = None) -> list[dict]:
    """Liest Polygone und liefert [{name, area_ha, geometry, props}]."""
    ext = os.path.splitext(path)[1].lower()
    feats = []  # (geometry, props, to_wgs84 oder None)
    if fiona is not None:
        src_path = f"zip://{path}" if ext == ".zip" else path
        with fiona.open(src_path) as src:
            to_wgs = None
            if src.crs:
                if Transformer is None:
                    if "4326" not in str(src.crs):
                        raise RuntimeError("Dieses Koordinatensystem erfordert pyproj: pip install pyproj")
                else:
                    crs = CRS.from_user_input(src.crs)
                    if crs.to_epsg() != 4326:
                        to_wgs = Transformer.from_crs(crs, 4326, always_xy=True).transform
            for f in src:
                if f.geometry:
                    g = getattr(f.geometry, "__geo_interface__", None) or dict(f.geometry)
                    feats.append((json.loads(json.dumps(g)), dict(f.properties or {}), to_wgs))
    else:
        if ext not in (".geojson", ".json"):
            raise RuntimeError("Für Shapefile/GeoPackage/KML bitte installieren: pip install fiona pyproj "
                               "(ohne Fiona geht nur GeoJSON in WGS84).")
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        items = data["features"] if data.get("type") == "FeatureCollection" else [data]
        for f in items:
            g = f.get("geometry") if f.get("type") == "Feature" else f
            if g:
                feats.append((g, f.get("properties") or {}, None))
        for g, _p, _t in feats:
            if g.get("type") in ("Polygon", "MultiPolygon") and not _looks_wgs84(g):
                raise RuntimeError("Die Koordinaten sind nicht in WGS84 (Länge/Breite). Für andere Koordinatensysteme "
                                   "bitte installieren: pip install fiona pyproj")
    fields = []
    for geom, props, to_wgs in feats:
        if geom["type"] not in ("Polygon", "MultiPolygon"):
            continue
        if to_wgs:
            geom = _map_geom(geom, to_wgs)
        else:
            geom = _map_geom(geom, lambda x, y: (x, y))  # auf 2D reduzieren
        fields.append({"name": _pick_name(props, name_field, len(fields) + 1),
                       "area_ha": area_of(geom), "geometry": geom, "props": {k: str(v) for k, v in props.items()}})
    return fields
