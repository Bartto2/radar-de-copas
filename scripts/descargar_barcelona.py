"""Descarga los espacios de música y copas del Ayuntamiento de Barcelona y los deja con la forma de los de OpenStreetMap.
Uso: python3 scripts/descargar_barcelona.py <salida.json>
"""
import html
import json
import re
import sys
import urllib.request

API = "https://opendata-ajuntament.barcelona.cat/data/api/3/action/datastore_search?limit=5000&resource_id=062da2e7-ddc9-4659-807a-2c1c5918b73c"  # CC BY 4.0
# Si está en varias listas, manda la primera. Champañerías y restaurantes no entran.
TIPOS = {"Discoteques": "discoteca", "Sales de festes": "discoteca", "Salons de ball": "discoteca", "Karaokes": "karaoke",
         "Tablaos flamencs": "directo", "Cocteleries": "cocteleria", "Bars i pubs musicals": "pub"}
DIAS = dict(zip(("dilluns", "dimarts", "dimecres", "dijous", "divendres", "dissabte", "diumenge"), ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")))
DIA = r"(" + "|".join(DIAS) + r")s?\b"
COLETILLA = re.compile(r"^(?:(?:bar|restaurant|cafeteria|cocteleria|karaoke|musical|discoteca|pub|sala de festes)\s+)+(?=.*[^\W\d]{3})", re.I)  # «Bar musical Tal» es «Tal»
RESTAURANTE = re.compile(r"^(?!.*c[oò]ctel)(restaurant|espai gastron|show|teatre)", re.I)  # sin copas ni en el nombre
HORAS = re.compile(r"(\d{1,2})(?:[.:](\d\d))?\s*h?\s+a\s+(\d{1,2})(?:[.:](\d\d))?\s*h?")


def horario(tabla):
    """De la tabla en catalán a «Th-Sa 23:00-05:00», o None si dice algo más que días y horas."""
    celdas = re.findall(r"<td[^>]*>(.*?)</td>", tabla or "", re.S)
    celdas = [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", c))).strip().lower() for c in celdas]
    r = []
    for dias, horas in zip(celdas[::2], celdas[1::2]):
        dias = re.sub(r"cada dia|tots els dies", "de dilluns a diumenge", re.sub(r"\bi\s+(vig[ií]li(a|es)( de festius)?|festius)\b", "", dias))
        dias = re.sub(rf"\bde {DIA} a {DIA}", lambda m: f"{DIAS[m[1]]}-{DIAS[m[2]]}", dias)
        dias = re.sub(DIA, lambda m: DIAS[m[1]], dias)
        dias = re.sub(r"\s*(,|\bi\b)\s*", ",", dias.strip())
        tramos = []
        for h, m, h2, m2 in HORAS.findall(horas):
            a, b = int(h) * 60 + int(m or 0), int(h2) * 60 + int(m2 or 0)
            if a < 300:  # «divendres de 00.30 a 06.00» es la noche del viernes, no la del jueves
                a, b = a + 1440, b + 1440
            b += 1440 * (b <= a)
            if a // 60 == 12 and b >= 1740:  # «de 12.30 a 06.00» en una discoteca es una errata: serían las 00.30
                return None
            tramos.append(f"{a // 60:02d}:{a % 60:02d}-{b // 60:02d}:{b % 60:02d}")
        if not tramos or re.sub(r"\bi\b|\bd[e']|,|\s", "", HORAS.sub("", horas)) or not re.fullmatch(r"\w\w(-\w\w)?(,\w\w(-\w\w)?)*", dias):
            return None
        r.append(f"{dias} {','.join(tramos)}")
    return "; ".join(r) if r and len(celdas) % 2 == 0 else None


def elementos(filas):
    sitios = {}
    for x in filas:
        sitios.setdefault(x["register_id"].strip("\ufeff"), []).append(x)
    for id, xs in sitios.items():
        listas, x = {y["secondary_filters_name"] for y in xs}, xs[0]
        tipo = next((t for lista, t in TIPOS.items() if lista in listas), None)
        if not tipo or RESTAURANTE.match(x["name"].strip()):
            continue
        # A los que tienen dos sedes les ponen la calle detrás: «A viva voz *Aribau»
        yield {"type": "bcn", "id": id, "lat": float(x["geo_epgs_4326_lat"]), "lon": float(x["geo_epgs_4326_lon"]), "timestamp": x["modified"], "tags": {
            "name": COLETILLA.sub("", x["name"].split("*")[0].strip()), "radar:tipo": tipo, "opening_hours": horario(x["timetable"]) or "",
            "phone": next((y["values_value"] for y in xs if y["values_attribute_name"] == "Tel."), None) or "",
            "addr:street": x["addresses_road_name"], "addr:housenumber": x["addresses_start_street_number"],
            "addr:postcode": x["addresses_zip_code"].zfill(5), "addr:city": "Barcelona"}}


if __name__ == "__main__":
    r = json.load(urllib.request.urlopen(urllib.request.Request(API, headers={"User-Agent": "descargar-barcelona/1.0"}), timeout=120))["result"]
    es = list(elementos(r["records"]))
    if len(es) < 100:
        sys.exit(f"Solo {len(es)} locales de {r['total']} filas: algo ha cambiado")
    json.dump({"elements": es}, open(sys.argv[1], "w"), ensure_ascii=False)
    print(len(es), "locales,", sum(1 for e in es if e["tags"]["opening_hours"]), "con horario")
