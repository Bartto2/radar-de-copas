"""Busca en la web de cada local sin horario el que publica para los buscadores (JSON-LD de schema.org).
Uso: python3 scripts/descargar_horarios.py <datos/horarios.json> [partes]
Con partes = 8 mira cada vez una octava parte; con 1, todas. Lo que ya se sabía se conserva si la web no contesta, un año como mucho.
"""
import collections
import concurrent.futures
import datetime
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
import zlib

from generar_locales import horario_simple

AGENTE = "leer-horarios/1.0"
AJENAS = re.compile(r"(^|\.)(facebook|instagram|twitter|x|youtube|tiktok|myspace|tripadvisor|google|linktr|bit|wix|fourvenues|xceed)\.[a-z.]+$")
DIAS = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
SCRIPT = re.compile(r"<script[^>]+application/ld\+json[^>]*>(.*?)</script>", re.S | re.I)
HORA = re.compile(r"T?(\d{1,2}):(\d\d)(?::\d\d)?(?:Z|[+-]\d\d:?\d\d)?")


def en_lista(x):
    return x if isinstance(x, list) else [] if x is None else [x]


def nodos(x):
    if isinstance(x, dict):
        yield x
    for y in x.values() if isinstance(x, dict) else x if isinstance(x, list) else ():
        yield from nodos(y)


def de_tabla(tabla):
    """De openingHoursSpecification a «Fr,Sa 23:00-06:00», o None si hay algo que no se entiende."""
    semana = collections.defaultdict(list)
    for t in en_lista(tabla):
        if not isinstance(t, dict):
            return None
        if t.get("validFrom") or t.get("validThrough"):  # festivos y temporadas
            continue
        horas = [HORA.fullmatch(str(t.get(k, "")).strip()) for k in ("opens", "closes")]
        if not all(horas):
            return None
        a, b = (f"{int(h[1]):02d}:{h[2]}" for h in horas)
        dias = [str(d).rsplit("/", 1)[-1][:2].title() for d in en_lista(t.get("dayOfWeek"))]
        for d in dias if a != b else ():  # «00:00-00:00» es que ese día no abre
            if d in DIAS and f"{a}-{b}" not in semana[d]:
                semana[d].append(f"{a}-{b}")
    juntos = collections.defaultdict(list)
    for d in DIAS:
        if semana[d]:
            juntos[",".join(sorted(semana[d]))].append(d)
    return "; ".join(f"{','.join(ds)} {h}" for h, ds in juntos.items()) or None


def nocturno(horario):
    """Que algún día aguante hasta las 23:30: hay plugins que ponen «de 9 a 17» a todo el mundo. Y que no diga que no cierra nunca."""
    tramos = [(int(a) * 60 + int(am), int(c) * 60 + int(cm)) for a, am, c, cm in re.findall(r"(\d\d):(\d\d)-(\d\d):(\d\d)", horario)]
    duran = [((c - a) % 1440 or 1440, a) for a, c in tramos]
    return max(d for d, _ in duran) < 1200 and any(a + d >= 1410 for d, a in duran)


def horario(pagina):
    vistos = set()
    for s in SCRIPT.findall(pagina):
        try:
            j = json.loads(s, strict=False)
        except (ValueError, RecursionError):
            continue
        for n in nodos(j):
            h = de_tabla(n.get("openingHoursSpecification")) or horario_simple("; ".join(str(x) for x in en_lista(n.get("openingHours"))))
            if h:
                vistos.add(horario_simple(h))
    # Si la página habla de varios sitios no se sabe cuál es
    h = vistos.pop() if len(vistos) == 1 else None
    return h if h and nocturno(h) else None


def baja(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENTE}), timeout=8) as r:
        return r.read(1_500_000).decode("utf-8", "replace")


def mira(web):
    """El horario, None si la web contesta y no lo pone, o False si no se ha podido leer."""
    url = web if web.startswith("http://") else "https://" + web
    try:
        p = urllib.parse.urlsplit(url)
        robots = urllib.robotparser.RobotFileParser()
        try:
            robots.parse(baja(f"{p.scheme}://{p.netloc}/robots.txt").splitlines())
        except urllib.error.HTTPError as e:  # no tiene
            robots.allow_all = e.code not in (401, 403)
        return horario(baja(url)) if robots.can_fetch(AGENTE, url) else None
    except Exception:  # webs de todo tipo: caídas, mal escritas, con el certificado caducado…
        return False


def candidatas(antes):
    webs = collections.Counter()
    for ruta in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "datos", "[0-9][0-9].json")):
        locales, detalle = json.load(open(ruta))["locales"], json.load(open(ruta[:-5] + "-d.json"))["locales"]
        for l, d in zip(locales, detalle):
            web = d[2] if len(d) > 2 else 0
            if web:
                webs[web] += 1 if not (len(l) > 6 and l[6]) or web in antes else 2
    host = lambda w: urllib.parse.urlsplit(w if "://" in w else "//" + w).hostname or ""
    return {w for w, n in webs.items() if n == 1 and not AJENAS.search(host(w))}  # la que comparten varios no dice de cuál es


if __name__ == "__main__":
    sal, partes, hoy = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1, datetime.date.today()
    antes = json.load(open(sal)) if os.path.exists(sal) else {}
    webs = candidatas(antes)
    turno = hoy.toordinal() // 3 % partes  # se actualiza dos veces por semana
    tocan = sorted(w for w in webs if zlib.crc32(w.encode()) % partes == turno)
    ahora = {w: x for w, x in antes.items() if w in webs and (hoy - datetime.date.fromisoformat(x[1])).days < 365}
    with concurrent.futures.ThreadPoolExecutor(48) as grupo:
        leidas = list(zip(tocan, grupo.map(mira, tocan)))
    for w, h in leidas:
        if h:
            ahora[w] = [h, hoy.isoformat()]
        elif h is None:
            ahora.pop(w, None)
    json.dump(ahora, open(sal, "w"), ensure_ascii=False, indent=0, sort_keys=True)
    print(f"Webs: {len(tocan)} de {len(webs)} miradas, {sum(h is not False for _, h in leidas)} contestan y {sum(bool(h) for _, h in leidas)} dan su horario; en total, {len(ahora)}")
