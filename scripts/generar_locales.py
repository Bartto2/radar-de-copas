"""Genera los datos de la app en public/datos/, partidos por provincia para que el móvil solo baje lo que mira:
  28.json        lo que hace falta para el mapa y la lista: locales, ciudades, barrios y fichas con precio
  28-d.json      lo que solo sale al abrir un local (dirección, web, teléfono…), en el mismo orden
  28-b.json      polígonos de los barrios, si los tiene
  espana.json    todas las provincias, ciudades y barrios con cuántos locales tienen, y las rutas de la casa
  cambios.json   los locales nuevos y los que han desaparecido, comparando con lo que había publicado
El número es el código de provincia del INE, y con él empieza el identificador de cada local.
Uso: python3 scripts/generar_locales.py <sitios.parquet> <barrios.parquet> [osm.json [censo.json [barcelona.json] [--fuerza]]]
Necesita: pip install pyarrow numpy shapely
"""
import collections
import datetime
import difflib
import functools
import glob
import hashlib
import json
import math
import os
import re
import sys
import unicodedata

import numpy as np
import pyarrow.parquet as pq
from shapely import STRtree, from_wkb, points
from shapely.geometry import mapping

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TIPOS = ["discoteca", "pub", "cocteleria", "directo", "karaoke"]
DE_CATEGORIA = {
    "dance_club": "discoteca", "nightlife_venue": "discoteca", "salsa_club": "discoteca",
    "pub": "pub", "irish_pub": "pub", "dive_bar": "pub", "gay_bar": "pub", "hookah_bar": "pub", "bar": "pub",
    "cocktail_bar": "cocteleria", "lounge": "cocteleria", "piano_bar": "cocteleria", "beach_bar": "cocteleria",
    "music_venue": "directo", "comedy_club": "directo", "jazz_and_blues_venue": "directo", "karaoke_venue": "karaoke",
}
# Qué es cada local para el censo de Madrid. Las tres primeras pueden cerrar a la misma hora
# (y las dos últimas, los que da por cerrados el censo y los que da por cerrados OpenStreetMap)
CENSO = ["discoteca", "sala", "espectaculo", "copas", "bar", "cerrado", "baja"]
HOSTELERIA = re.compile(r"(^|_)(bar|pub|gastropub|cafe|lounge|venue|restaurant)(_|$)")
SIN_ROTULO = re.compile(r"\b(s r|n s|muestra|rotulo|r\w* tulo|sin (referencia|informa\w*|nombre)|union local|licencia|dintel|fachada)\b")
# En OSM hay fichas que nadie toca desde hace años: ni horarios de antes de la pandemia ni locales nuevos sin repasar
HORARIO_DESDE, NUEVOS_DESDE = 2021, 2022
MINIMO = {"music_venue": 0.7, "bar": 0.6, "pub": 0.6, "lounge": 0.7}
# Un registro de empresas da por abiertos, con un 0,5 redondo, muchos que nadie más conoce: basta si el nombre dice qué son.
# Un «night club» suelto suele ser de carretera
MINIMO_ABIERTO, DE_CARRETERA = 0.49, re.compile(r"\bnight ?club\b")
PROVINCIAS = ("Álava,Albacete,Alicante,Almería,Ávila,Badajoz,Illes Balears,Barcelona,Burgos,Cáceres,Cádiz,Castellón,"
              "Ciudad Real,Córdoba,A Coruña,Cuenca,Girona,Granada,Guadalajara,Gipuzkoa,Huelva,Huesca,Jaén,León,Lleida,"
              "La Rioja,Lugo,Madrid,Málaga,Murcia,Navarra,Ourense,Asturias,Palencia,Las Palmas,Pontevedra,Salamanca,"
              "Santa Cruz de Tenerife,Cantabria,Segovia,Sevilla,Soria,Tarragona,Teruel,Toledo,Valencia,Valladolid,"
              "Bizkaia,Zamora,Zaragoza,Ceuta,Melilla").split(",")

# Cómo se conoce de noche a cada barrio oficial de Madrid
APODOS = {
    "Universidad": "Malasaña", "Justicia": "Chueca", "Embajadores": "Lavapiés", "Cortes": "Huertas",
    "Palacio": "La Latina y Ópera", "Sol": "Sol y Gran Vía", "Ríos Rosas": "Ponzano", "Gaztambide": "Moncloa",
    "Cuatro Caminos": "Azca", "Trafalgar": "Olavide", "Hispanoamérica": "Costa Fleming",
    "Villaverde Alto, Casco Histórico de Villaverde": "Villaverde Alto", "Casco Histórico de Vallecas": "Villa de Vallecas",
    "Casco Histórico de Vicálvaro": "Vicálvaro",
}


def norma(t):
    t = unicodedata.normalize("NFD", t.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s,]", " ", t)).strip()


# Lo que no es un local al que salir: promotoras, academias, discomóviles, locales de contactos...
FUERA = re.compile(
    r"\b(listas?|entradas|guest ?list|vip list|reservados?|promo\w*|rrpp|relaciones publicas|(disco|discoteca)s? ?movil\w*|"
    r"moviles|dj school|escuela|escola|academia|class\w*|clases|danza|dansa|dance studio|estudio|conservatori\w*|ayuntamiento|"
    r"ajuntament|asociacion|associacio|parroquia|iglesia|hotel|hostal|motel|apartament\w*|inmobiliaria|propert\w*|barber\w*|"
    r"peluqueria|estanco|farmacia|gimnasio|gym|fitness|tienda|shop|store|taller|autoescuela|festival|fest|verbena|fiestas?|"
    r"eventos?|events?|catering|sonido|sound|produccion\w*|producciones|producions|records|discos|strip\w*|swing(er|ers)?|"
    r"liberal\w*|whisk\w*ria|eroti[ck]\w*|naked bar|encuentros vip|multiusos|liberty private|sexy?|chicas|escorts?|table dance|puticlub|sauna|contactos|erasmus|casino|bingo|"
    r"apuestas|juego|polideportivo|urbanizacion|parking|heladeria|churreria|pasteleria|panaderia|pizzeria|kebab|burger|"
    r"hamburgueseria|pescaderia|carniceria|supermercado|infantil|kids|play\w*|ludoteca|juzgado|animacion\w*|agencia|agency|"
    r"travel|viajes|bodas|wedding\w*|fotogra\w*|marketing|consulting|abogad\w*|clinica|dental|colegio|residencia|camping|"
    r"caravan\w*|pruebas?|impresion|gratis|despedidas?|crawl|tours?|discomarket|executives club|men s club|evolution privee|starving conciertos|piscina|padel|tenis|futbol|golf|nautico|hipic\w*|ajedrez|limusina\w*|taxi|alquiler|rent|joven|hub|"
    r"comunidad de propietarios|ropa|moda|joyeria|loca fm|muevete|lets|s l u?|c b|baza dj|alterne|antigua? (disco|discoteca|sala|pub)|"
    r"caixabank|banco santander|recinto ferial|silent disco|fundacion|coworking|escape room|games|ballet|pilates|vapeo|weed|"
    r"servicios culinarios|tirolina|bar jaen ll)\b|^dj\b")
FUERA_DIRECTO = re.compile(
    r"\b(municipal|cultura\w*|cultural|auditori\w*|plaza|placa|plaça|parque|parc|jardines|castillo|castell|palacio|palau|"
    r"museo|museu|museum|orquesta|orquestra|banda|coro|coral|cor|ensayo|assaig|penas?|falla|feria\w*|recinto|estadi\w*|arena|"
    r"carpa|salon|salones|celebraciones|cortijo|finca|instituto|centro|centre|centro civico|civivox|biblioteca|universidad|"
    r"musica y|musical|filarmonica|sociedad|unio|school|tour|show|titeres|teatro|teatre|antzokia|cine|cinema|restaurante?|"
    r"guitar\w*|piano|cantante|duo|trio|grupo|mariachi\w*|flashmob|torre|poligono|locales|judo|tiro|rehearsal|studio|estudios?|wizink|recarga|tanatorio)\b")
FUERA_COPAS = re.compile(
    r"^(restaurante?|cafeteria|cerveceria|cervesseria|la cerveceria|bodega|bodeguita|bodegita|meson|asador|taberna|tasca|"
    r"marisqueria|granja|forn|bar cafeteria|bar restaurante?|bocateria|sidreria|gastrobar|chiringuito|churreria|el meson)\b|"
    r"\b(restaurante?|tapas|tapeo|pizza|sushi|desayunos|bocadillos|arroceria|gastro ?bar|cafeteria)\b")
FUERA_BAILE = re.compile(r"^(?!.*\b(\w*club|sala|lounge)\b)(restaurante?|bar de tapas|(bar )?cafeteria|cerveceria|meson|taberna|chiringuito)\b")
SI_DIRECTO = re.compile(
    r"\b(salas?|\w*club|pub|bar|rock\w*|jazz|blues|live|disco\w*|cafe|concert\w*|cabaret|tablao|flamenc\w*|lounge|night|"
    r"copas|karaoke|metal|punk|indie|groove|soul|funk|vinyl|vinilo|stage|backstage|ballroom|dance|dj|cerve\w*|irish|comedy)\b")
SI_BAR = re.compile(r"\b(pub|discoteca|disco|copas|karaoke|coctel\w*|cocktails?|night)\b")
VACIAS = re.compile(r"\b(discotecas?|disco|pub|sala|club|the|bar|el|la|los|las|cafe|copas|teatro|karaoke|lounge|cocktail|oficial)\b")

# Etiquetas solo cuando el propio nombre o la categoría lo dicen
MUSICA = [
    ("electrónica", r"\b(techno|hardcore|electronica|(tech|deep|afro) ?house)\b"), ("metal y punk", r"\b(heavy|metal|punk)\b"),
    ("rock and roll", r"\brock( and| n| y)? roll\b|\brockabilly\b"), ("rock", r"\brock\b(?!( and| n| y)? roll)"),
    # Ni "La Latina" es un baile ni "La Habana" pone salsa por fuerza
    ("latina", r"\b(salsa|bachata|latin|latinos?|merengue|mambo)\b|(?<!\bla )\blatina\b"),
    ("reguetón", r"\b(reggaeton|regueton|perreo)\b"), ("flamenco", r"\b(flamenc\w*|rumba|sevillanas|tablao)\b"),
    ("jazz y blues", r"\b(jazz|blues|swing)\b"), ("indie", r"\bindie\b"), ("80s-90s", r"\b(80s?|90s?|ochentas?|noventas?)\b"),
    ("hip hop", r"\b(hip ?hop|rap)\b"), ("reggae", r"\breggae\b"),
]
MUSICA_CATEGORIA = {"salsa_club": "latina", "jazz_and_blues_venue": "jazz y blues"}
OFRECE_CATEGORIA = {"gay_bar": "lgtbi", "hookah_bar": "cachimba", "karaoke_venue": "karaoke", "comedy_club": "comedia",
                    "cocktail_bar": "cócteles", "beach_bar": "terraza", "music_venue": "conciertos", "piano_bar": "piano",
                    "jazz_and_blues_venue": "conciertos"}
HORA = r"\d{1,2}:\d{2}-\d{1,2}:\d{2}"
DIA = r"(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?"
HORARIO = re.compile(rf"^(?:(?:(?:{DIA})(?:,(?:{DIA}))* )?(?:{HORA}(?:,{HORA})*|off)(?:; ?(?:(?:{DIA})(?:,(?:{DIA}))* )(?:{HORA}(?:,{HORA})*|off))*)$")


def horario_simple(h):
    """Deja el horario de OSM en la forma sencilla que entiende la app, o None si es más complicado."""
    if not h:
        return None
    dia = r"(?:Mo|Tu|We|Th|Fr|Sa|Su)"
    h = re.sub(r'\s*"[^"]*"', "", h).replace("closed", "off")
    h = re.sub(r"(?<=\d:\d\d)\+", "", re.sub(rf"({dia})(?=\d)", r"\1 ", h))  # "Mo12:00" y "22:00-06:00+"
    h = re.sub(rf"(?<=\d:\d\d)\s*,\s*(?={dia})|(?<=off)\s*,\s*(?={dia})", "; ", h)  # "Fr 20:00-02:00, Sa 20:00-03:00"
    h = re.sub(r"\b(PH|SH)\s*,\s*|\s*,\s*(PH|SH)\b", "", h)
    partes = [re.sub(r"\s*,\s*", ",", p.strip()) for p in h.split(";")]
    r = "; ".join(p for p in partes if p and not re.match(r"(PH|SH)\b", p))
    r = re.sub(r"(?<![\d:])(\d):", r"0\1:", r)
    r = re.sub(rf"({dia}):? +(?=\d)", r"\1 ", r)
    r = re.sub(r"\b((?:1[6-9]|2\d):\d\d)-12:00", r"\1-24:00", r)  # las 12 de la noche, no del mediodía
    return r if HORARIO.match(r) and re.search(r"\d", r) else None


def de_noche(horario, desde=16):
    """Si algún día abre a esa hora o más tarde y cierra a la 1:30 o después."""
    for a, am, c, cm in re.findall(r"(\d\d):(\d\d)-(\d\d):(\d\d)", horario or ""):
        abre, cierra = int(a) + int(am) / 60, int(c) + int(cm) / 60
        if abre >= desde and (cierra if cierra > abre else cierra + 24) >= 25.5:
            return True
    return False


def capitales(n):
    return " ".join(p if i and p in ("DJ", "II", "III", "IV", "VIP") else
                    (p.lower() if i and p.lower() in ("de", "del", "la", "el", "las", "los", "y", "en") else p.capitalize())
                    for i, p in enumerate(n.split(" ")))


def titulo(n):
    return capitales(n) if n.isupper() and len(n) > 6 and " " in n else n


@functools.lru_cache(maxsize=None)
def nucleo(nombre, ciudad=""):
    n = VACIAS.sub(" ", norma(nombre))
    if ciudad:
        n = n.replace(norma(ciudad), " ")
    return re.sub(r"[\s,]+", "", n) or re.sub(r"\s", "", norma(nombre))


def metros(a, b):
    k = math.cos(math.radians(a["lat"]))
    return math.hypot((a["lon"] - b["lon"]) * k, a["lat"] - b["lat"]) * 111320


def etiquetas(nombre, cat):
    n = norma(nombre)
    mus = [m for m, r in MUSICA if re.search(r, n)]
    if MUSICA_CATEGORIA.get(cat) and MUSICA_CATEGORIA[cat] not in mus:
        mus.append(MUSICA_CATEGORIA[cat])
    of = [OFRECE_CATEGORIA[cat]] if cat in OFRECE_CATEGORIA else []
    if "karaoke" in n and "karaoke" not in of:
        of.append("karaoke")
    return mus, of


def limpia_url(u):
    if not u or not re.match(r"https?://", u):
        return None
    u = re.sub(r"[?&](utm_|fbclid|gclid|y_source)[^#]*", "", u).rstrip("/")
    return u[8:] if u.startswith("https://") else u


def usuario_ig(urls):
    for u in urls or []:
        m = re.search(r"instagram\.com/([\w.]+)/?(?:\?|$)", u or "")
        if m and m[1] not in ("p", "explore", "reel", "stories"):
            return m[1]
    return None


def tipo_overture(cat, n, confianza, abierto=False):
    """Discoteca, pub... o None si no está claro que sea un sitio de copas."""
    if (cat == "bar" or confianza < MINIMO.get(cat, 0.55)) and not SI_BAR.search(n):
        return None
    if confianza < MINIMO.get(cat, 0.55) and not (abierto and confianza >= MINIMO_ABIERTO and not DE_CARRETERA.search(n)):
        return None
    tipo = DE_CATEGORIA.get(cat)
    if tipo == "directo" and (FUERA_DIRECTO.search(n) or not SI_DIRECTO.search(n)):
        return None
    if re.search(r"\b(discoteca|disco)\b", n):
        return "discoteca" if tipo else None
    if not tipo or (tipo in ("pub", "cocteleria") and FUERA_COPAS.search(n)) or (tipo == "discoteca" and FUERA_BAILE.search(n)):
        return None
    if tipo == "discoteca" and re.search(r"\bpub\b", n) and not re.search(r"\b(\w*club|sala)\b", n):
        return "pub"
    if "karaoke" in n:
        return "karaoke"
    return "cocteleria" if cat == "bar" and re.search(r"coctel|cocktail", n) else tipo


def de_overture(ruta, extras):
    for x in pq.read_table(ruta).to_pylist():
        dirs = (x["addresses"] or [{}])[0]
        if dirs.get("country") != "ES" or not x["taxonomy"] or not (x["names"] or {}).get("primary"):
            continue
        if x["operating_status"] in ("permanently_closed", "temporarily_closed"):
            continue
        cat, cp = x["taxonomy"]["primary"], (dirs.get("postcode") or "").strip()
        nombre = re.sub(r"\s+", " ", x["names"]["primary"].replace(r"\u002F", "/")).strip(" .-·")
        n = norma(nombre)
        extra = next((e for e in extras if cp.startswith(e["cp"]) and re.search(e["busca"], n)), None)
        if not extra and (not n or len(nombre) > 60 or re.search(r"\d{6}", n) or FUERA.search(n)):
            continue
        tipo = extra["tipo"] if extra else tipo_overture(cat, n, x["confidence"], x["operating_status"] == "open")
        # Los bares de Madrid que no se sabe si son de copas van sin tipo: lo dirá el censo
        if not tipo and not (cp.startswith("280") and HOSTELERIA.search(cat) and x["confidence"] >= 0.4):
            continue
        mus, of = etiquetas(nombre, cat)
        web = next((u for u in x["websites"] or [] if not re.search(r"facebook|instagram|google\.", u)), None)
        fb = next((u for u in x["socials"] or [] if "facebook.com" in u), None)
        yield {"id": x["id"].replace("-", "")[:12], "nombre": titulo(nombre), "tipo": tipo, "lon": round(x["bbox"]["xmin"], 5),
               "lat": round(x["bbox"]["ymin"], 5), "dir": (dirs.get("freeform") or "").strip(" ,"), "cp": cp,
               "pueblo": norma(dirs.get("locality") or ""), "web": limpia_url(web), "tel": (x["phones"] or [None])[0], "ig": usuario_ig(x["socials"]),
               "fb": limpia_url(fb), "horario": None, "musica": mus, "ofrece": of, "conf": x["confidence"], "cat": cat,
               "flojo": not extra and x["confidence"] < MINIMO.get(cat, 0.55)}


def edicion(e):
    """Año en que alguien tocó o comprobó el local en OSM por última vez."""
    fechas = (e.get("timestamp"), e["tags"].get("check_date"), e["tags"].get("check_date:opening_hours"))
    return max((int(f[:4]) for f in fechas if f and re.match(r"20[012]\d", f)), default=0)


def de_osm(ruta, extras):
    for e in json.load(open(ruta))["elements"]:
        t, c = e.get("tags", {}), e.get("center", e)
        if not t.get("name") or FUERA.search(norma(t["name"])) or any(re.match("disused|abandoned|was:", k) for k in t):
            continue
        if CERRADO.fullmatch(t.get("opening_hours", "")):
            continue
        n, am, horario = norma(t["name"]), t.get("amenity"), horario_simple(t.get("opening_hours"))
        tipo = t.get("radar:tipo") or {"nightclub": "discoteca", "karaoke_box": "karaoke", "music_venue": "directo"}.get(am)
        # En España se usa "pub" para cualquier bar: solo se añade si lo dice su nombre o abre de noche.
        # Los demás sirven para completar datos.
        if not tipo and not FUERA_COPAS.search(n) and (SI_BAR.search(n) or de_noche(horario)):
            tipo = "cocteleria" if re.search(r"coctel|cocktail", n) or t.get("bar") == "cocktail" else "karaoke" if "karaoke" in n else "pub"
        if not re.sub(r"\W", "", VACIAS.sub(" ", n)):  # "Pub", "The Club": no se sabe cuál es
            tipo = None
        extra = extras.get(f"{e['type']}/{e['id']}")
        mus, of = etiquetas(t["name"], "")
        for clave, val in (("live_music", "conciertos"), ("karaoke", "karaoke"), ("outdoor_seating", "terraza"),
                           ("billiards", "billar"), ("darts", "dardos"), ("cocktails", "cócteles"), ("food", "comida")):
            if t.get(clave) == "yes":
                of.append(val)
        if t.get("lgbtq") in ("primary", "only", "welcome", "friendly") or t.get("gay") == "yes":
            of.append("lgtbi")
        if t.get("wheelchair") == "yes":
            of.append("accesible")
        ig = t.get("contact:instagram") or ""
        yield {"id": hashlib.sha1(f"osm/{e['type']}/{e['id']}".encode()).hexdigest()[:12], "nombre": t["name"], "tipo": extra or tipo, "lon": round(c["lon"], 5),
               "lat": round(c["lat"], 5), "cp": t.get("addr:postcode", ""), "extra": bool(extra), "pueblo": norma(t.get("addr:city", "")),
               "dir": ", ".join(v for v in (t.get("addr:street"), t.get("addr:housenumber")) if v),
               "web": limpia_url(t.get("website") or t.get("contact:website")),
               "tel": t.get("phone") or t.get("contact:phone"),
               "ig": usuario_ig([ig]) if "/" in ig else (ig.lstrip("@") or None), "fb": None,
               "horario": horario, "edicion": edicion(e), "bcn": e["type"] == "bcn", "musica": mus, "ofrece": list(dict.fromkeys(of)),
               "conf": 0.8}


CERRADO = re.compile(r'(off|closed)( "[^"]*")?')  # para siempre; "off; May-Sep 23:00-06:00" es que cierra en invierno


def cerrados_osm(ruta):
    """Los que alguien ha dado por cerrados en OSM. El nombre puede ser ya el del negocio que hay ahora: se miran todos."""
    for e in json.load(open(ruta))["elements"]:
        t, c = e.get("tags", {}), e.get("center", e)
        antes = "amenity" not in t and any(re.fullmatch("(disused|abandoned|was):amenity", k) for k in t)
        if (antes or CERRADO.fullmatch(t.get("opening_hours", ""))) and edicion(e) >= NUEVOS_DESDE:
            for n in {t[k] for k in ("name", "old_name", "disused:name", "abandoned:name", "was:name") if t.get(k)}:
                yield {"nombre": n, "lon": c["lon"], "lat": c["lat"], "pueblo": ""}


class Rejilla:
    """Busca vecinos cercanos sin comparar todos con todos."""

    def __init__(self):
        self.c = collections.defaultdict(list)

    def pon(self, x):
        self.c[int(x["lon"] * 400), int(x["lat"] * 400)].append(x)

    def cerca(self, x, m):
        a, b, r = int(x["lon"] * 400), int(x["lat"] * 400), range(-math.ceil(m / 200), math.ceil(m / 200) + 1)
        return [y for i in r for j in r for y in self.c.get((a + i, b + j), ()) if metros(x, y) <= m]


def iguales(x, y):
    a, b, lejos = nucleo(x["nombre"], x["muni"]), nucleo(y["nombre"], y["muni"]), metros(x, y)
    if a == b:
        return lejos < (600 if len(a) > 3 else 150)  # cada fuente lo pone donde puede
    if min(len(a), len(b)) < 5:
        return False
    return lejos < 150 and (a in b or b in a) or lejos < 40 and difflib.SequenceMatcher(None, a, b).ratio() >= 0.83  # una errata


def repetido(x, rej):
    """Si en su misma puerta ya hay otro local, o uno a la vuelta comparte con él alguna palabra del nombre."""
    suyas = lambda y: {p for p in VACIAS.sub(" ", norma(y["nombre"])).split() if len(p) > 3} - {norma(y["muni"])}
    return any(metros(x, y) < 12 or suyas(x) & suyas(y) for y in rej.cerca(x, 300))


# Overture no trae el polígono de Alicante ciudad, y en estos casos se usa el nombre oficial
NOMBRES = {"L'Alacantí": "Alicante", "Lérida": "Lleida", "Gerona": "Girona", "Orense": "Ourense", "La Coruña": "A Coruña"}


def en_castellano(n):
    comun = dict(n["common"] or [])
    nombre = re.sub(r"\s*/.*", "", comun.get("es") or n["primary"])
    return NOMBRES.get(nombre, nombre)


# Distritos con número, plazas sueltas y polígonos industriales
NO_ES_BARRIO = re.compile(r"^((distrito?|districte|seccion|sector|zona) ?\w{0,2}$|(plaza|placa|placeta|plazuela|glorieta|puerta del sol|poligono|puerto de)\b)")


class Mapa:
    """Provincia, municipio y barrio de cada punto."""

    def __init__(self, ruta):
        t = pq.read_table(ruta, columns=["subtype", "names", "geometry"]).to_pylist()
        self.p = [x for x in t if x["subtype"] in ("locality", "macrohood", "neighborhood", "microhood")]
        self.g = from_wkb([x["geometry"] for x in self.p])
        self.area = [g.area for g in self.g]
        self.arbol = STRtree(self.g)
        self.acierto = {}
        # Ceuta y Melilla no están con las provincias, sino con las comunidades
        prov = [(PROVINCIAS.index(n), x["geometry"]) for x in t if x["subtype"] in ("county", "region")
                for n in re.sub(r"^(Comunidad|Región) de ", "", x["names"]["primary"]).split(" / ") if n in PROVINCIAS]
        if len({p for p, _ in prov}) < len(PROVINCIAS):
            sys.exit("Faltan polígonos de provincias")
        self.n_prov, self.arbol_prov = [p for p, _ in prov], STRtree(from_wkb([g for _, g in prov]))

    def situa(self, xs):
        """Pone muni (nombre) y barrios {subtipo: índice del polígono} a cada local."""
        pares = self.arbol.query(points([[x["lon"], x["lat"]] for x in xs]), predicate="within")
        dentro = collections.defaultdict(list)
        for i, j in pares.T:
            dentro[i].append(j)
        # Overture mezcla municipios y comarcas: gana el polígono cuyo nombre coincide con el de las direcciones
        if not self.acierto:
            voto = collections.defaultdict(lambda: [0, 0])
            for i, js in dentro.items():
                for j in js:
                    if xs[i]["pueblo"] and self.p[j]["subtype"] == "locality":
                        voto[j][0] += 1
                        voto[j][1] += xs[i]["pueblo"] in self.nombres(j)
            self.acierto = {j: b / a for j, (a, b) in voto.items()}
        for i, x in enumerate(xs):
            js = sorted(dentro[i], key=lambda j: self.area[j])
            locs = [j for j in js if self.p[j]["subtype"] == "locality"]
            loc = max(locs, key=lambda j: (round(self.acierto.get(j, 0), 1), -self.area[j]), default=None)
            x["muni"] = en_castellano(self.p[loc]["names"]) if loc is not None else ""
            x["barrios"] = {}
            for j in js:
                n = norma(self.p[j]["names"]["primary"])
                if self.p[j]["subtype"] != "locality" and re.search(r"[a-zñ]{3}", n) and not NO_ES_BARRIO.match(n):
                    x["barrios"].setdefault(self.p[j]["subtype"], j)

    def provincias(self, xs):
        """Pone prov. Un municipio está en una sola: la que más se repite entre sus locales, que en la raya hay polígonos que no casan."""
        votos, clave = collections.defaultdict(collections.Counter), lambda x: (x["muni"], round(x["lon"]), round(x["lat"]))
        sitios = points([[x["lon"], x["lat"]] for x in xs])
        en = dict(self.arbol_prov.query(sitios, predicate="within").T.tolist())
        for i, x in enumerate(xs):  # los chiringuitos caen a veces en el mar: la más cercana
            votos[clave(x)][self.n_prov[en[i] if i in en else self.arbol_prov.nearest(sitios[i])]] += 1
        for x in xs:
            x["prov"] = votos[clave(x)].most_common(1)[0][0]

    def nombres(self, j):
        n = self.p[j]["names"]
        return {norma(v) for v in re.split(r"\s*/\s*", n["primary"]) + [dict(n["common"] or []).get("es") or ""]}


TIPO_VIA = {**{t: t for t in ("calle plaza paseo avenida ronda travesia cuesta costanilla carrera carretera glorieta corredera "
                              "callejon pasaje camino").split()},
            "c": "calle", "cl": "calle", "pza": "plaza", "pl": "plaza", "p o": "paseo", "avda": "avenida", "avd": "avenida", "av": "avenida",
            "ctra": "carretera"}
VIA = rf"(?:(?P<tipo>{'|'.join(TIPO_VIA)})\b ?)?(?:(?:de|del|la|el|los|las) )*"
CALLE = [re.compile(rf"^{VIA}(?P<via>.+?)[ ,]+(?:n |no |num |numero )?(?P<num>\d+)\b"), re.compile(rf"^(?P<num>\d+),? {VIA}(?P<via>[^,]+)")]


def puerta(dir):
    """Tipo de vía, vía y número, o None si la dirección no los trae."""
    m = next((m for r in CALLE if (m := r.match(norma(dir)))), None)
    return m and (TIPO_VIA[m["tipo"] or "calle"], m["via"], m["num"])


def mismo_sitio(x, y):
    """Dos con el mismo nombre en el mismo municipio son uno si comparten puerta (o teléfono, si alguna no consta), por lejos que los pinten."""
    p, q = ((d := puerta(z["dir"])) and (re.sub(r"^((carrer|avinguda|rua|kalea|de|del|la|el|los|las|d|l|en) )+", "", d[1]), d[2]) for z in (x, y))
    t, u = (re.sub(r"\D", "", z["tel"] or "")[-9:] for z in (x, y))
    return p == q if p and q else bool(t) and t == u


class Censo:
    """Qué es cada local de Madrid para el Ayuntamiento y en qué puerta está."""

    def __init__(self, ruta):
        d = json.load(open(ruta))
        self.fecha, self.locales, self.puertas = d["fecha"], sorted(d["locales"], key=lambda c: CENSO.index(c["clase"])), {}
        for c in self.locales:
            c["muni"] = "Madrid"
            if c["num"]:
                via = re.sub(r"^((de|del|la|el|los|las) )+", "", norma(c["via"]))
                p = self.puertas.setdefault((norma(c["tipo_via"]), via, c["num"]), {**c, "clases": set()})
                p["clases"].update({c["clase"]} & set(CENSO[:4]))

    def puerta(self, dir):
        return self.puertas.get(puerta(dir))

    def recoloca(self, xs):
        """Los que Overture pone lejos de su dirección."""
        n = 0
        for x in xs:
            p = self.puerta(x["dir"]) if x["cp"].startswith("280") or x["pueblo"] == "madrid" else None
            if p and metros(x, p) > 100:
                x["lon"], x["lat"], n = round(p["lon"], 5), round(p["lat"], 5), n + 1
        print("Censo: recoloca", n)

    def cruza(self, todos, rej, dudosos):
        """Muchos rótulos del censo son de hace años: los que faltan solo entran si los conoce también otra fuente."""
        duda, nuevos = Rejilla(), []
        for x in dudosos:
            duda.pon(x)
        for c in self.locales:
            n, copas = norma(c["nombre"]), c["clase"] in CENSO[:4]
            if SIN_ROTULO.search(n) or not re.sub(r"\W", "", VACIAS.sub(" ", n)):
                continue
            cerca = lambda r: min((y for y in r.cerca(c, 600 if copas else 150) if iguales(c, y)), key=lambda y: metros(c, y), default=None)
            x = cerca(rej)
            if not x and copas and not FUERA.search(n) and (x := cerca(duda)):
                n = norma(x["nombre"])
                x["tipo"] = ("karaoke" if "karaoke" in n else "discoteca" if c["clase"] in ("discoteca", "sala") else
                             "cocteleria" if re.search(r"coctel|cocktail", n) else DE_CATEGORIA.get(x.get("cat"), "pub"))
                rej.pon(x)
                nuevos.append(x)
            if x:
                x.setdefault("censo", c["clase"])
                if not x["dir"] and c["num"]:
                    x["dir"] = f"{c['tipo_via']} {capitales(c['via'])}, {c['num']}"
        todos += nuevos
        # Con otro nombre pero en la misma puerta: cambia el rótulo, no lo que es
        for x in todos:
            p = x["muni"] == "Madrid" and "censo" not in x and self.puerta(x["dir"])
            if p and len(p["clases"]) == 1:
                x["censo"] = [*p["clases"]][0]
        # El mismo nombre en dos sitios y solo uno en el censo: el otro es una dirección vieja
        corto = lambda x: re.sub(r"^((discoteca|disco|sala|pub|bar|la|el|the) )+", "", norma(x["nombre"]))
        buenos = {corto(x): x for x in todos if x.get("censo") in CENSO[:4]}
        viejos = [x for x in todos if x["muni"] == "Madrid" and "censo" not in x and len(corto(x)) > 4 and corto(x) in buenos]
        for x in viejos:
            for k in ("web", "tel", "ig", "fb", "horario", "edicion"):
                buenos[corto(x)][k] = buenos[corto(x)].get(k) or x.get(k)
            todos.remove(x)
        print("Censo: añade", len(nuevos), "y quita", len(viejos), "repetidos:", ", ".join(x["nombre"] for x in viejos))
        print("  ", collections.Counter(x["censo"] for x in todos if "censo" in x).most_common())


def publicado(sal):
    """Lo que se generó la última vez, para comparar."""
    antes, previo = [], os.path.join(sal, "cambios.json")
    for r in sorted(glob.glob(os.path.join(sal, "[0-9][0-9].json"))):
        d = json.load(open(r))
        for id, nombre, _, lon, lat, zona, *_ in d["locales"]:
            barrio, _, c, *_ = d["zonas"][zona]
            muni = d["ciudades"][c][0]
            antes.append({"id": id, "nombre": nombre, "lon": lon, "lat": lat, "muni": muni, "sitio": ", ".join(dict.fromkeys((barrio, muni)))})
    return antes, json.load(open(previo)) if os.path.exists(previo) else {"nuevos": {}, "cerrados": {}}


def conserva_ids(todos, antes):
    """Un local mantiene su identificador aunque la fuente se lo cambie: de él cuelgan favoritos, rutas y chivatazos.
    Si cambia de provincia, no: empieza por su código."""
    ids, viejos, rej, n = {x["id"] for x in todos}, {v["id"] for v in antes}, Rejilla(), 0
    for x in todos:
        if x["id"] not in viejos:
            rej.pon(x)
    for v in antes:
        if v["id"] not in ids:
            x = min((y for y in rej.cerca(v, 600) if y["id"] not in viejos and y["id"][:2] == v["id"][:2] and iguales(v, y)),
                    key=lambda y: metros(v, y), default=None)
            if x:
                x["id"], n = v["id"], n + 1
    print("Conservan su identificador:", n)


def cambios(todos, antes, previo, hoy):
    """Los nuevos salen mes y medio; los que ya no están se recuerdan un año, por si alguien los tenía guardados."""
    ahora, viejos = {x["id"] for x in todos}, {v["id"] for v in antes}
    hace = lambda dias: (hoy - datetime.timedelta(dias)).isoformat()
    nuevos = {i: f for i, f in previo["nuevos"].items() if i in ahora and f >= hace(45)}
    cerrados = {i: c for i, c in previo["cerrados"].items() if i not in ahora and c[2] >= hace(365)}
    if antes:
        nuevos |= {x["id"]: hoy.isoformat() for x in todos if x["id"] not in viejos and x["id"] not in previo["cerrados"]}
    cerrados |= {v["id"]: [v["nombre"], v["sitio"], hoy.isoformat()] for v in antes if v["id"] not in ahora}
    print("Nuevos:", sum(f == hoy.isoformat() for f in nuevos.values()), "· ya no están:", sum(c[2] == hoy.isoformat() for c in cerrados.values()))
    return {"fecha": hoy.isoformat(), "nuevos": nuevos, "cerrados": cerrados}


def principal():
    sal = os.path.join(RAIZ, "public", "datos")
    antes, previo = publicado(sal)
    lee = lambda n: json.load(open(os.path.join(RAIZ, "datos", n)))
    mapa = Mapa(sys.argv[2])
    todos, rej = [], Rejilla()
    extras = lee("extras.json")
    ov = sorted(de_overture(sys.argv[1], extras["extras"]), key=lambda x: -x["conf"])
    censo = Censo(sys.argv[4]) if len(sys.argv) > 4 else None
    for x in ov:  # direcciones mal copiadas
        for c in extras["corrige"]:
            if x["cp"] == c["cp"] and re.search(c["busca"], norma(x["nombre"])):
                x["dir"] = c["dir"]
    if censo:
        censo.recoloca(ov)
    mapa.situa(ov)
    dudosos, tocayos = [x for x in ov if not x["tipo"]], collections.defaultdict(list)
    for x in ov:
        if not x["tipo"] or norma(x["nombre"]) == norma(x["muni"]):
            continue
        otros = tocayos[nucleo(x["nombre"], x["muni"]), x["muni"]]
        ya = min((y for y in rej.cerca(x, 600) if iguales(x, y)), key=lambda y: metros(x, y), default=None) or next((y for y in otros if mismo_sitio(x, y)), None)
        if ya:
            for k in ("web", "tel", "ig", "fb", "dir", "cp"):
                ya[k] = ya[k] or x[k]
            ya["musica"] = list(dict.fromkeys(ya["musica"] + x["musica"]))
            continue
        if x["flojo"] and repetido(x, rej):
            continue
        rej.pon(x)
        otros.append(x)
        todos.append(x)
    print("Overture:", len(todos))

    if len(sys.argv) > 3:
        nuevos = casados = 0
        osm = list(de_osm(sys.argv[3], {x["osm"]: x["tipo"] for x in extras["de_osm"]}))
        if len(sys.argv) > 5 and sys.argv[5] != "--fuerza":  # los de la ciudad de Barcelona vienen con la misma forma
            osm += de_osm(sys.argv[5], {})
        mapa.situa(osm)
        for o in osm:
            if o["edicion"] < HORARIO_DESDE:
                o["horario"] = None
            ya = min((y for y in rej.cerca(o, 600) if iguales(o, y)), key=lambda y: metros(o, y), default=None)
            if ya:
                casados += 1
                ya["vivo"] = True
                if o["horario"] and not ya["horario"]:
                    ya["horario"], ya["edicion"], ya["bcn"] = o["horario"], o["edicion"], o["bcn"]
                for k in ("web", "tel", "ig", "dir", "cp"):
                    ya[k] = ya[k] or o[k]
                ya["ofrece"] = list(dict.fromkeys(ya["ofrece"] + o["ofrece"]))
                if o["tipo"] == "discoteca":
                    ya["tipo"] = "discoteca"
            elif o["bcn"] and repetido(o, rej):
                continue
            elif o["muni"] and o["tipo"] and (o["edicion"] >= NUEVOS_DESDE or o["extra"]):
                nuevos += 1
                o["vivo"] = True
                rej.pon(o)
                todos.append(o)
            elif o["muni"] == "Madrid":
                dudosos.append(o)
        print("OSM y Barcelona: completa", casados, "y añade", nuevos)
    if censo:
        censo.cruza(todos, rej, dudosos)
    webs = lee("horarios.json")
    for x in todos:
        if not x["horario"] and x["web"] in webs:
            x["horario"], x["edicion"], x["de_su_web"] = webs[x["web"]][0], int(webs[x["web"]][1][:4]), True
    if len(sys.argv) > 3:
        muertos = list(cerrados_osm(sys.argv[3]))
        mapa.situa(muertos)
        # Overture los mantiene: no se quitan, se avisa
        duda = {id(y): y for o in muertos for y in rej.cerca(o, 150) if iguales(o, y) and not y.get("vivo")}
        for y in duda.values():
            y["censo"] = "baja"
        print("OSM: da por cerrados", len(duda), "·", ", ".join(y["nombre"] for y in duda.values()))

    # Lo que no diga la fuente, como el vecino más próximo que lo tenga
    bien = lambda x: re.fullmatch(r"\d{5}", x["cp"]) and 1 <= int(x["cp"][:2]) <= 52
    ok = [x for x in todos if bien(x) and x["muni"]]
    pos = np.array([[x["lon"] * 0.77, x["lat"]] for x in ok])
    for x in todos:
        v = x if bien(x) and x["muni"] else ok[int(((pos - [x["lon"] * 0.77, x["lat"]]) ** 2).sum(1).argmin())]
        x["muni"], x["cp_aprox"] = x["muni"] or v["muni"], v["cp"]
    mapa.provincias(todos)
    for x in todos:
        cod = f"{x['prov'] + 1:02d}"
        x["id"], x["cp"] = cod + x["id"][:10], x["cp"] if bien(x) and x["cp"].startswith(cod) else ""  # si es de otra, está mal copiado

    # Fichas con precio, horario y taquilla
    def casa(busca, cp):
        q = [x for x in todos if x["cp_aprox"].startswith(cp if x["cp"] else cp[:3])
             and any(re.search(busca, norma(n)) for n in (x["nombre"], x.get("antes", "")))]
        if not q:
            print("::warning::" if os.environ.get("GITHUB_ACTIONS") else "  ", "Ficha o ruta sin local: ", busca, " ", cp, sep="")
        return max(q, key=lambda x: (x["conf"] == 2, x["tipo"] in ("discoteca", "directo"), x["conf"]), default=None)

    org, fichas = lee("fichas.json"), []
    for f in org["fichas"]:
        x = casa(f["busca"], f["cp"])
        if not x:
            continue
        if f.get("duplica"):  # la misma sala dada de alta dos veces con otro nombre
            todos = [y for y in todos if y is x or not re.search(f["duplica"], norma(y["nombre"])) or metros(x, y) > 6000]
        x["antes"], x["nombre"], x["tipo"], x["conf"] = x["nombre"], f.get("alias", x["nombre"]), f.get("tipo", x["tipo"]), 2
        fichas.append((x, {k: v for k, v in f.items() if k not in ("busca", "cp", "alias", "tipo", "duplica")}))
    rutas = [(r, [x for x in (casa(*q) for q in r["paradas"]) if x]) for r in lee("rutas.json")["rutas"]]

    # Si de golpe faltan muchos es que una fuente ha venido mal, no que hayan cerrado
    if len(todos) < 0.9 * len(antes) and "--fuerza" not in sys.argv:
        sys.exit(f"Había {len(antes)} locales y ahora salen {len(todos)}. Si está bien, repítelo con --fuerza")
    conserva_ids(todos, antes)
    fichas = {x["id"]: f for x, f in fichas}
    rutas = [{"nombre": r["nombre"], "texto": r["texto"], "paradas": [x["id"] for x in xs]} for r, xs in rutas]

    # Zonas: barrios en las ciudades grandes, el municipio entero en el resto. Se numeran dentro de cada provincia
    por_muni, provincias = collections.defaultdict(list), collections.defaultdict(lambda: {"ciudades": [], "zonas": [], "barrios": []})
    for x in todos:
        por_muni[x["prov"], x["muni"]].append(x)
    for (prov, muni), xs in sorted(por_muni.items(), key=lambda t: -len(t[1])):
        d = provincias[prov]
        orden = ("microhood", "neighborhood", "macrohood") if muni in ("Madrid", "Barcelona") else ("neighborhood", "macrohood", "microhood")
        grupos = collections.defaultdict(list)
        for x in xs:
            grupos[next((x["barrios"][s] for s in orden if s in x["barrios"]), None)].append(x)
        if len(xs) < 40 or len(grupos) < 4 or len(grupos[None]) > len(xs) * 0.5:
            grupos = {None: xs}
        de_la_ciudad = []
        for j, ys in sorted(grupos.items(), key=lambda t: -len(t[1])):
            if not ys:
                continue
            oficial = en_castellano(mapa.p[j]["names"]) if j is not None else None
            nombre = (APODOS.get(oficial, oficial) if muni == "Madrid" else oficial) if oficial else (muni if len(grupos) == 1 else f"{muni}, otras zonas")
            nombre = nombre[0].upper() + nombre[1:]
            iz = len(d["zonas"]) + len(de_la_ciudad)
            de_la_ciudad.append([nombre, oficial if oficial and oficial.lower() != nombre.lower() else 0, len(d["ciudades"]), int(j is not None),
                                 round(float(np.median([y["lon"] for y in ys])), 4), round(float(np.median([y["lat"] for y in ys])), 4), len(ys)])
            for y in ys:
                y["zona"] = iz
            if j is not None:
                g = mapping(mapa.g[j].simplify(0.00006 if muni == "Madrid" else 0.0003))
                d["barrios"].append({"type": "Feature", "id": (prov + 1) * 1000 + iz, "properties": {},
                                     "geometry": {"type": g["type"], "coordinates": redondea(g["coordinates"])}})
        d["ciudades"].append([muni, *de_la_ciudad[0][4:6], len(xs)])  # en el mapa, donde más noche tiene
        d["zonas"] += de_la_ciudad

    # Delante, los que se conocen mejor: esos ganan sitio en el mapa
    todos.sort(key=lambda x: (x.get("censo") in CENSO[5:], -x["conf"] - 0.5 * (x.get("censo") in CENSO[:4])))
    if len({x["id"] for x in todos}) != len(todos):
        sys.exit("Hay identificadores repetidos: alarga el recorte de id")
    c = cambios(todos, antes, previo, datetime.date.today())

    os.makedirs(sal, exist_ok=True)
    for r in glob.glob(os.path.join(sal, "*.json")):
        os.remove(r)
    escribe = lambda n, d: json.dump(d, open(os.path.join(sal, n + ".json"), "w"), ensure_ascii=False, separators=(",", ":"))
    espana = {}
    for prov, d in sorted(provincias.items()):
        xs, cod, barrios = [x for x in todos if x["prov"] == prov], f"{prov + 1:02d}", d.pop("barrios")
        espana[cod] = {"nombre": PROVINCIAS[prov], "caja": [f(x[k] for x in xs) for f, k in ((min, "lon"), (min, "lat"), (max, "lon"), (max, "lat"))],
                       "ciudades": d["ciudades"], "zonas": [solo_ciudad(z, d["ciudades"]) for z in d["zonas"]]}
        version = hashlib.sha1("".join(x["id"] for x in xs).encode()).hexdigest()[:8]  # las dos listas van en el mismo orden
        escribe(cod, {"version": version, "nombre": PROVINCIAS[prov], **d, "fichas": {x["id"]: fichas[x["id"]] for x in xs if x["id"] in fichas}, "locales": [
            fila([x["id"], x["nombre"], TIPOS.index(x["tipo"]), x["lon"], x["lat"], x["zona"], x["horario"], x["musica"], x["ofrece"],
                  "censo" in x and CENSO.index(x["censo"]) + 1, int(x["id"] in c["nuevos"])], 6) for x in xs]})
        escribe(cod + "-d", {"version": version, "locales": [
            fila([x["dir"], x["cp"], x["web"], x["tel"], x["ig"], None if x["web"] or x["ig"] else x["fb"], x["horario"] and x["edicion"], (2 if x.get("de_su_web") else int(bool(x.get("bcn")))) if x["horario"] else 0]) for x in xs]})
        if barrios:
            escribe(cod + "-b", {"type": "FeatureCollection", "features": barrios})
    escribe("espana", {"tipos": TIPOS, "clases": CENSO, "censo": censo and censo.fecha, "consultado": org["consultado"], "rutas": rutas, "provincias": espana})
    escribe("cambios", c)
    print(len(todos), "locales;", sum(PROVINCIAS[x["prov"]] == "Madrid" for x in todos), "en Madrid;", len(fichas), "con ficha;",
          sum(1 for x in todos if x["horario"]), "con horario;", sum(z[3] for d in provincias.values() for z in d["zonas"]), "barrios en",
          len({(p, z[2]) for p, d in provincias.items() for z in d["zonas"] if z[3]}), "ciudades")
    print(collections.Counter(x["tipo"] for x in todos).most_common())


def redondea(c):
    return [round(v, 5) for v in c] if isinstance(c[0], float) else [redondea(v) for v in c]


def solo_ciudad(z, ciudades):
    """En el índice, una zona que es la ciudad entera va solo con el número de la ciudad."""
    return z[2] if [z[0], z[6]] == [ciudades[z[2]][0], ciudades[z[2]][3]] else z


def fila(f, fijas=0):
    """Los huecos van como 0 y los del final no van."""
    f = [0 if v in (None, "", [], False) and i >= fijas else v for i, v in enumerate(f)]
    while len(f) > fijas and f[-1] == 0:
        f.pop()
    return f


if __name__ == "__main__":
    principal()
