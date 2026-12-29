"""Descarga de OpenStreetMap (Overpass) los locales de noche de España, para añadir horarios y los que falten.
Uso: python3 scripts/descargar_osm.py <salida.json> [servidor]
"""
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SALIDA = sys.argv[1]
SERVIDOR = sys.argv[2] if len(sys.argv) > 2 else "https://overpass-api.de/api/interpreter"
CONSULTA = """[out:json][timeout:300];
area["ISO3166-1"="ES"][admin_level=2]->.es;
nwr["amenity"~"^(nightclub|pub|bar|karaoke_box|music_venue)$"]["name"](area.es);
out center tags;"""

peticion = urllib.request.Request(SERVIDOR, urllib.parse.urlencode({"data": CONSULTA}).encode(), {"User-Agent": "radar-de-copas"})
for intento in range(4):
    try:
        with urllib.request.urlopen(peticion, timeout=330) as r:
            datos = json.load(r)
        break
    except urllib.error.HTTPError as e:
        if e.code not in (429, 504) or intento == 3:  # servidor ocupado: se espera y se repite
            raise
        time.sleep(20 * (intento + 1))
if datos.get("remark"):
    sys.exit(f"Overpass no ha terminado: {datos['remark']}")
json.dump(datos, open(SALIDA, "w"), ensure_ascii=False)
print(len(datos["elements"]), "locales;", sum("opening_hours" in e["tags"] for e in datos["elements"]), "con horario")
