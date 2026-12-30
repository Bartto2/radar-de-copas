"""Prueba lo que hace la actualización automática al comparar con lo publicado. Uso: npm run test:datos"""
import datetime
import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer

from shapely import STRtree, box

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import descargar_barcelona as bcn
import descargar_horarios as webs
import generar_locales as g

HOY = datetime.date(2027, 1, 4)
NADA = {"nuevos": {}, "cerrados": {}}


def local(id, nombre, lon=-3.70, lat=40.42):
    return {"id": id, "nombre": nombre, "lon": lon, "lat": lat, "muni": "Madrid", "sitio": "Malasaña, Madrid"}


class Musica(unittest.TestCase):
    def test_la_del_nombre(self):
        de = lambda nombre: g.etiquetas(nombre, "")[0]
        self.assertEqual(de("Sala Techno Factory"), ["electrónica"])
        self.assertEqual(de("Rock & Roll Bar"), ["rock and roll"])
        self.assertEqual(de("Heavy Rock Pub"), ["metal y punk", "rock"])
        self.assertEqual(de("Bar La Latina"), [])


class Continuidad(unittest.TestCase):
    def test_conserva_el_id_del_mismo_local(self):
        ahora = [local("28b", "Sala Trueno", lat=40.4205), local("28c", "Bar Relámpago")]
        g.conserva_ids(ahora, [local("28a", "Trueno"), local("28c", "Bar Relámpago")])
        self.assertEqual([x["id"] for x in ahora], ["28a", "28c"])

    def test_no_mezcla_locales_distintos(self):
        ahora = [local("28b", "Sala Trueno", lat=40.45), local("28d", "Pub Centella")]
        g.conserva_ids(ahora, [local("28a", "Trueno"), local("28c", "Bar Relámpago")])
        self.assertEqual([x["id"] for x in ahora], ["28b", "28d"])

    def test_si_cambia_de_provincia_cambia_de_id(self):
        ahora = [local("28b", "Sala Trueno")]
        g.conserva_ids(ahora, [local("45a", "Trueno")])
        self.assertEqual(ahora[0]["id"], "28b")

    def test_no_da_el_mismo_id_a_dos(self):
        ahora = [local("28b", "Sala Trueno"), local("28d", "Trueno Club")]
        g.conserva_ids(ahora, [local("28a", "Trueno")])
        self.assertEqual(len({x["id"] for x in ahora}), 2)


def pagina(*fichas):
    return "".join(f'<script type="application/ld+json">{json.dumps(f)}</script>' for f in fichas)


def abre(dias, a, b):
    return {"@type": "OpeningHoursSpecification", "dayOfWeek": dias, "opens": a, "closes": b}


class Webs(unittest.TestCase):
    def test_lee_el_horario(self):
        f = {"@graph": [{"@type": "NightClub", "openingHoursSpecification": [abre(["https://schema.org/Friday", "Saturday"], "23:00", "06:00:00"), abre("Thursday", "23:30", "05:30"), abre("Monday", "00:00", "00:00")]}]}
        self.assertEqual(webs.horario("<html>" + pagina(f, f)), "Th 23:30-05:30; Fr,Sa 23:00-06:00")
        self.assertEqual(webs.horario(pagina({"openingHours": ["Mo-Th 18:00-02:00", "Fr-Sa 18:00-03:30"]})), "Mo,Tu,We,Th 18:00-02:00; Fr,Sa 18:00-03:30")

    def test_junta_lo_de_cada_dia(self):
        self.assertEqual(webs.ordena("Fr-Su 20:00-23:59; Sa,Su 00:00-02:00; Mo off"), "Fr 20:00-24:00; Sa,Su 00:00-02:00,20:00-24:00")
        self.assertEqual(webs.ordena("12:00-02:00"), "Mo,Tu,We,Th,Fr,Sa,Su 12:00-02:00")

    def test_lo_que_no_es_de_fiar_no_vale(self):
        todos = ["Monday", "Friday"]
        for f in ([{"openingHoursSpecification": abre(todos, "09:00", "17:00")}], [{"openingHoursSpecification": abre(todos, "00:00", "23:59")}],
                  [{"openingHoursSpecification": abre(todos, "de noche", "06:00")}], [{"openingHours": "Fr <b>23:00-06:00</b>"}], [{"openingHours": {"x": 1}}],
                  [{"openingHours": "Fr 23:00-06:00"}, {"openingHours": "Sa 22:00-04:00"}], [[]], ["x"]):
            self.assertIsNone(webs.horario(pagina(*f)), f)
        self.assertIsNone(webs.horario('<script type="application/ld+json">{"openingHours": </script>'))

    def test_respeta_robots_y_distingue_la_caida(self):
        class Web(BaseHTTPRequestHandler):
            def do_GET(self):
                prohibe = self.path == "/robots.txt" and self.headers["Host"].startswith("localhost")
                self.send_response(200 if self.path != "/robots.txt" or prohibe else 404)
                self.end_headers()
                self.wfile.write(("User-agent: *\nDisallow: /" if prohibe else pagina({"openingHours": "Fr 23:00-06:00"})).encode())

            log_message = lambda *_: None

        s = HTTPServer(("127.0.0.1", 0), Web)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.assertEqual(webs.mira(f"http://127.0.0.1:{s.server_port}"), "Fr 23:00-06:00")
        self.assertIsNone(webs.mira(f"http://localhost:{s.server_port}"))
        s.shutdown()
        s.server_close()
        self.assertIs(webs.mira(f"http://127.0.0.1:{s.server_port}"), False)


class Barcelona(unittest.TestCase):
    def lee(self, *filas):
        return bcn.horario("".join(f"<tr><td><div>{d}</div></td><td>{h}</td></tr>" for d, h in filas))

    def test_entiende_el_horario(self):
        self.assertEqual(self.lee(("De dilluns a dijous", "de 18.00&nbsp;h a 02.30&nbsp;h"), ("divendres i dissabtes i vig\u00edlia", "d'11:00 h a 03:00 h")), "Mo-Th 18:00-26:30; Fr,Sa 11:00-27:00")

    def test_de_madrugada_es_la_noche_de_ese_dia(self):
        self.assertEqual(self.lee(("Dijous", "de 00.30 h a 06.00 h")), "Th 24:30-30:00")

    def test_lo_que_no_entiende_no_se_lo_inventa(self):
        for raro in ((("De juny a setembre", "de 23:00 h a 05:00 h"),), (("Dissabte", "de 12.30 h a 06.00 h"),), (("dissabtes", "Horari no definit"),), (("Cada dia", "de 12:00 h a 24:00 h"), ("Horari restaurant", ""))):
            self.assertIsNone(self.lee(*raro))

    def test_no_repite_el_que_ya_esta(self):
        rej = g.Rejilla()
        rej.pon(local("28a", "Trueno Cocktail Bar"))
        for nombre, lat, repe in (("Relámpago", 40.42, True), ("Trueno Drinks", 40.421, True), ("Relámpago", 40.421, False), ("Otro Cocktail Bar", 40.421, False)):
            self.assertEqual(g.repetido(local("28b", nombre, lat=lat), rej), repe, nombre)


class Provincias(unittest.TestCase):
    def situa(self, *sitios):
        """Un mapa de mentira: Madrid al oeste del meridiano -3 y Guadalajara al este."""
        m = object.__new__(g.Mapa)
        m.n_prov, m.arbol_prov = [27, 18], STRtree([box(-4, 40, -3, 41), box(-3, 40, -2, 41)])
        xs = [{"muni": muni, "lon": lon, "lat": 40.5} for muni, lon in sitios]
        m.provincias(xs)
        return [x["prov"] for x in xs]

    def test_manda_el_poligono(self):
        self.assertEqual(self.situa(("Alcalá", -3.4), ("Azuqueca", -2.8), ("Playa", -1.99)), [27, 18, 18])

    def test_un_pueblo_no_se_parte_en_la_raya(self):
        self.assertEqual(self.situa(("Raya", -3.02), ("Raya", -3.01), ("Raya", -2.99)), [27, 27, 27])


class Cambios(unittest.TestCase):
    def test_apunta_altas_y_bajas(self):
        c = g.cambios([local("a", "Uno"), local("b", "Dos")], [local("a", "Uno"), local("z", "Viejo")], NADA, HOY)
        self.assertEqual(c, {"fecha": "2027-01-04", "nuevos": {"b": "2027-01-04"}, "cerrados": {"z": ["Viejo", "Malasaña, Madrid", "2027-01-04"]}})

    def test_el_que_vuelve_no_es_nuevo(self):
        previo = {"nuevos": {}, "cerrados": {"b": ["Dos", "Madrid", "2026-12-28"]}}
        c = g.cambios([local("a", "Uno"), local("b", "Dos")], [local("a", "Uno")], previo, HOY)
        self.assertEqual((c["nuevos"], c["cerrados"]), ({}, {}))

    def test_olvida_lo_antiguo(self):
        previo = {"nuevos": {"a": "2026-10-01"}, "cerrados": {"y": ["Y", "Madrid", "2025-12-01"], "z": ["Z", "Madrid", "2026-06-01"]}}
        c = g.cambios([local("a", "Uno")], [local("a", "Uno")], previo, HOY)
        self.assertEqual((c["nuevos"], [*c["cerrados"]]), ({}, ["z"]))

    def test_la_primera_vez_no_hay_nada_nuevo(self):
        self.assertEqual(g.cambios([local("a", "Uno")], [], NADA, HOY)["nuevos"], {})


class CerradosOSM(unittest.TestCase):
    def test_solo_los_cerrados_hace_poco(self):
        e = lambda anyo, **tags: {"type": "node", "id": 1, "lon": -3.7, "lat": 40.4, "timestamp": f"{anyo}-05-01T00:00:00Z", "tags": tags}
        with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
            json.dump({"elements": [
                e(2025, **{"disused:amenity": "pub", "name": "Cerrado"}), e(2018, **{"disused:amenity": "pub", "name": "Hace mucho"}),
                e(2025, **{"was:amenity": "pub", "amenity": "bar", "name": "Vivo"}), e(2025, **{"was:amenity": "bar", "was:name": "Antes", "name": "Óptica"}),
                e(2025, amenity="nightclub", opening_hours="closed", name="Persiana"), e(2025, amenity="nightclub", opening_hours="off; May-Sep 23:00-06:00", name="De verano"), e(2025, amenity="pub", name="Normal"),
            ]}, f)
            f.flush()
            self.assertEqual(sorted(x["nombre"] for x in g.cerrados_osm(f.name)), ["Antes", "Cerrado", "Persiana", "Óptica"])


class Quien(unittest.TestCase):
    def test_con_poca_confianza_solo_si_consta_abierto_y_el_nombre_lo_dice(self):
        tipo = lambda n, confianza, abierto: g.tipo_overture("dance_club", n, confianza, abierto)
        self.assertEqual(tipo("discoteca trueno", 0.5, True), "discoteca")
        for caso in (("discoteca trueno", 0.5, False), ("discoteca trueno", 0.3, True), ("escuela trueno", 0.5, True), ("trueno night club", 0.5, True)):
            self.assertIsNone(tipo(*caso), caso)

    def test_mismo_sitio(self):
        sitio = lambda dir="", tel="": {"dir": dir, "tel": tel}
        self.assertTrue(g.mismo_sitio(sitio("C. Cid Campeador, 1"), sitio("Calle del Cid Campeador 1")))
        self.assertTrue(g.mismo_sitio(sitio("C. Cid Campeador, 1", "+34600111222"), sitio(tel="600 111 222")))
        self.assertFalse(g.mismo_sitio(sitio("Calle Mayor 1", "+34600111222"), sitio("Calle Mayor 9", "+34600111222")))  # dos locales de la misma casa
        self.assertFalse(g.mismo_sitio(sitio(), sitio()))


unittest.main()
