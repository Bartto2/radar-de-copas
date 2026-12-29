"""Descarga el censo de locales del Ayuntamiento de Madrid y se queda con los de copas, los bares y los cerrados.
Uso: python3 scripts/descargar_censo.py <salida.json>
Necesita: pip install pyproj
"""
import csv
import gzip
import io
import json
import sys
import urllib.request

from pyproj import Transformer

FICHA = "https://datos.madrid.es/api/3/action/package_show?id=200085-0-censo-locales"  # CC BY 4.0, se actualiza a diario
ACTIVIDADES = "200085-5-censo-locales"
# Epígrafe del censo → cómo lo llama la app
CLASES = {"932006": "discoteca", "932004": "sala", "932005": "sala", "563007": "espectaculo", "563002": "copas", "563003": "copas",
          **dict.fromkeys(("561001", "561004", "561005", "561006", "563001", "563004", "563005"), "bar")}


def abre(url):
    r = urllib.request.urlopen(urllib.request.Request(url, headers={"Accept-Encoding": "gzip", "User-Agent": "descargar-censo/1.0"}), timeout=300)
    return gzip.GzipFile(fileobj=r) if r.headers.get("Content-Encoding") == "gzip" else r


recursos = json.load(abre(FICHA))["result"]["resources"]
filas, fecha = [], None
with abre(next(r["url"] for r in recursos if r["id"] == ACTIVIDADES)) as f:
    for x in csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace"), delimiter=";"):
        x = {k: (v or "").strip() for k, v in x.items()}
        fecha = x["fx_carga"] or fecha
        clase, situacion = CLASES.get(x["id_epigrafe"]), x["desc_situacion_local"]
        if situacion == "Cerrado" and (clase or x["desc_epigrafe"] == "LOCAL SIN ACTIVIDAD"):
            clase = "cerrado"
        elif situacion != "Abierto":
            continue
        # Los locales de un centro comercial no tienen coordenadas propias: valen las del centro
        punto = next((p for p in ((float(x[f"coordenada_x_{de}"].replace(",", ".") or 0), float(x[f"coordenada_y_{de}"].replace(",", ".") or 0))
                                  for de in ("local", "agrupacion")) if all(p)), None)
        if clase and punto:
            filas.append((punto, x["rotulo"], clase, x["clase_vial_acceso"].capitalize(), x["desc_vial_acceso"], x["num_acceso"].lstrip("0")))

lons, lats = Transformer.from_crs(25830, 4326, always_xy=True).transform(*zip(*(f[0] for f in filas)))  # ETRS89, huso 30
locales = [{"nombre": n, "clase": c, "tipo_via": t, "via": v, "num": num, "lon": round(lon, 6), "lat": round(lat, 6)}
           for (_, n, c, t, v, num), lon, lat in zip(filas, lons, lats)]
if len(locales) < 10_000:
    sys.exit(f"El censo viene a medias: solo {len(locales)} locales")
json.dump({"fecha": "-".join(reversed(fecha.split("/"))), "locales": locales}, open(sys.argv[1], "w"), ensure_ascii=False)
print(len(locales), "locales a", fecha)
