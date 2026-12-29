"""Descarga de OpenStreetMap los locales de noche de España, para añadir horarios y los que falten.
Uso: python3 scripts/descargar_osm.py <salida.json>            de Overpass, al día
     python3 scripts/descargar_osm.py <salida.json> --copia    si Overpass no contesta: los datos salen de una copia
                                                               pública de noviembre de 2024, y del mapa de hoy, cuáles
                                                               siguen y cuáles son nuevos (tarda unos minutos)
La copia necesita: pip install pyarrow numpy shapely mapbox-vector-tile
"""
import gzip
import json
import math
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

AMENIDADES = ("nightclub", "pub", "bar", "karaoke_box", "music_venue")
CONSULTA = f"""[out:json][timeout:300];
area["ISO3166-1"="ES"][admin_level=2]->.es;
(
  nwr["amenity"~"^({'|'.join(AMENIDADES)})$"]["name"](area.es);
  nwr[~"^(disused|abandoned|was):amenity$"~"^({'|'.join(AMENIDADES)})$"](area.es);
);
out center meta;"""
SERVIDORES = ("https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter")
COPIA = "daylight-openstreetmap/parquet/osm_features/release=v1.58/type=node"  # Daylight Map Distribution, abierto en S3
FECHA_COPIA = "2024-11-12"
MAPA = "https://tiles.openfreemap.org/planet"
MADRID = (-4.58, 39.88, -3.05, 41.17)


def pide(url, datos=None, espera=330):
    for intento in range(4):
        try:
            peticion = urllib.request.Request(url, datos, {"Accept-Encoding": "gzip", "User-Agent": "descargar-osm/1.0"})
            with urllib.request.urlopen(peticion, timeout=espera) as r:
                b = r.read()
                return gzip.decompress(b) if b[:2] == b"\x1f\x8b" else b
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503, 504) or intento == 3:  # servidor ocupado: se espera y se repite
                raise
            time.sleep(20 * (intento + 1))


def de_overpass():
    for servidor in SERVIDORES:
        try:
            datos = json.loads(pide(servidor, urllib.parse.urlencode({"data": CONSULTA}).encode()))
            if len(datos["elements"]) > 10_000 and not datos.get("remark"):
                return datos["elements"]
            print(servidor, "contesta a medias:", len(datos["elements"]), datos.get("remark"))
        except (OSError, ValueError, KeyError) as e:
            print(servidor, "no contesta:", e)
    sys.exit("Ningún servidor de Overpass ha contestado")


def lee_copia():
    import numpy as np
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.fs as fs
    import pyarrow.parquet as pq

    red = {"proxy_options": os.environ["HTTPS_PROXY"]} if os.environ.get("HTTPS_PROXY") else {}
    if os.environ.get("SSL_CERT_FILE"):
        red["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
    s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **red)
    buscadas = pa.array(AMENIDADES)

    def lee(ruta):
        sal = []
        archivo = pq.ParquetFile(s3.open_input_file(ruta), pre_buffer=True)
        for lote in archivo.iter_batches(columns=["id", "created_at", "tags", "min_lon", "min_lat"]):
            tags = lote.column("tags")
            es = pc.and_(pc.equal(tags.keys, "amenity"), pc.is_in(tags.items, buscadas))
            donde = np.flatnonzero(es.to_numpy(zero_copy_only=False))
            filas = np.unique(np.searchsorted(tags.offsets.to_numpy(), donde, side="right") - 1)
            lon = lote.column("min_lon").to_numpy(zero_copy_only=False)[filas]
            lat = lote.column("min_lat").to_numpy(zero_copy_only=False)[filas]
            peninsula = (lon > -9.4) & (lon < 4.4) & (lat > 35.1) & (lat < 43.9)
            canarias = (lon > -18.3) & (lon < -13.3) & (lat > 27.5) & (lat < 29.5)
            for x in lote.take(pa.array(filas[peninsula | canarias])).to_pylist():
                sal.append({"type": "node", "id": x["id"], "lon": x["min_lon"], "lat": x["min_lat"],
                            "timestamp": x["created_at"] and x["created_at"].isoformat(), "tags": dict(x["tags"])})
        return sal

    with ThreadPoolExecutor(4) as hilos:
        rutas = sorted(x.path for x in s3.get_file_info(fs.FileSelector(COPIA)) if x.size)
        return [e for parte in hilos.map(lee, rutas) for e in parte if e["tags"].get("name")]


def tesela(e):
    n = 2 ** 14
    return int((e["lon"] + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(e["lat"]))) / math.pi) / 2 * n)


def del_mapa(teselas):
    """Los locales que salen hoy en esas teselas. El identificador de cada punto es el de OSM por diez, más 1 si es
    un nodo, 2 si es una vía y 3 si es una relación."""
    import mapbox_vector_tile

    url = json.loads(pide(MAPA))["tiles"][0]
    hoy = {}

    def lee(t):
        capa = mapbox_vector_tile.decode(pide(url.format(z=14, x=t[0], y=t[1]), espera=60), default_options={"y_coord_down": True}).get("poi")
        for f in capa["features"] if capa else ():
            p, tipo = f["properties"], {1: "node", 2: "way", 3: "relation"}.get(f["id"] % 10)
            if p.get("subclass") in AMENIDADES and p.get("name") and tipo:
                x, y = ((a + b / capa["extent"]) / 2 ** 14 for a, b in zip(t, f["geometry"]["coordinates"]))
                hoy[tipo, f["id"] // 10] = {"lon": x * 360 - 180, "lat": math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y)))),
                                            "tags": {"amenity": p["subclass"], "name": p["name"]}}

    with ThreadPoolExecutor(6) as hilos:
        list(hilos.map(lee, sorted(teselas)))
    return hoy


def de_copia():
    from generar_locales import SI_BAR, de_noche, horario_simple, norma

    copia = lee_copia()
    print("En la copia:", len(copia), flush=True)

    def interesa(e):
        t = e["tags"]
        return (t["amenity"] == "nightclub" or SI_BAR.search(norma(t["name"])) or de_noche(horario_simple(t.get("opening_hours")), 0)
                or MADRID[0] < e["lon"] < MADRID[2] and MADRID[1] < e["lat"] < MADRID[3])

    miradas = {tesela(e) for e in copia if interesa(e)}
    hoy = del_mapa(miradas)
    print("En el mapa de hoy:", len(hoy), "en", len(miradas), "teselas", flush=True)
    sal, cerrados = [], 0
    for e in copia:
        ahora = hoy.pop((e["type"], e["id"]), None)
        if ahora:
            if norma(ahora["tags"]["name"]) != norma(e["tags"]["name"]):  # otro local en el mismo sitio
                e["timestamp"], e["tags"] = FECHA_COPIA, ahora["tags"]
            sal.append(e)
        elif tesela(e) in miradas and e["tags"]["amenity"] in ("nightclub", "pub", "bar"):  # los otros no salen en el mapa
            cerrados += 1
        else:
            e["tags"].pop("opening_hours", None)  # sin comprobar que siga, el horario no vale
            sal.append(e)
    print("Ya no están:", cerrados, "· no estaban en la copia:", len(hoy))
    # Un nodo que no estaba en la copia es posterior; de una vía no se sabe, porque la copia solo trae nodos
    return sal + [{"type": tipo, "id": i, "timestamp": FECHA_COPIA if tipo == "node" else None, **e} for (tipo, i), e in hoy.items()]


elementos = de_copia() if "--copia" in sys.argv else de_overpass()
json.dump({"elements": elementos}, open(sys.argv[1], "w"), ensure_ascii=False)
print(len(elementos), "locales;", sum("opening_hours" in e["tags"] for e in elementos), "con horario")
