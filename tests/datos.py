"""Prueba lo que hace la actualización automática al comparar con lo publicado. Uso: npm run test:datos"""
import datetime
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import generar_locales as g

HOY = datetime.date(2027, 1, 4)
NADA = {"nuevos": {}, "cerrados": {}}


def local(id, nombre, lon=-3.70, lat=40.42):
    return {"id": id, "nombre": nombre, "lon": lon, "lat": lat, "muni": "Madrid", "sitio": "Malasaña, Madrid"}


class Continuidad(unittest.TestCase):
    def test_conserva_el_id_del_mismo_local(self):
        ahora = [local("b", "Sala Trueno", lat=40.4205), local("c", "Bar Relámpago")]
        g.conserva_ids(ahora, [local("a", "Trueno"), local("c", "Bar Relámpago")])
        self.assertEqual([x["id"] for x in ahora], ["a", "c"])

    def test_no_mezcla_locales_distintos(self):
        ahora = [local("b", "Sala Trueno", lat=40.45), local("d", "Pub Centella")]
        g.conserva_ids(ahora, [local("a", "Trueno"), local("c", "Bar Relámpago")])
        self.assertEqual([x["id"] for x in ahora], ["b", "d"])

    def test_no_da_el_mismo_id_a_dos(self):
        ahora = [local("b", "Sala Trueno"), local("d", "Trueno Club")]
        g.conserva_ids(ahora, [local("a", "Trueno")])
        self.assertEqual(len({x["id"] for x in ahora}), 2)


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


unittest.main()
