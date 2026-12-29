"""Descarga de Overture Maps los polígonos de barrios, distritos y municipios de España.
Uso: python3 scripts/descargar_barrios.py <salida.parquet> [version]      Necesita: pip install pyarrow
"""
import concurrent.futures as cf
import sys

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from overture import ficheros, s3

SALIDA = sys.argv[1]


def lee(ruta):
    for intento in range(4):
        try:
            pf = pq.ParquetFile(s3.open_input_file(ruta))
            m = pf.metadata
            idx = {m.schema.column(i).path: i for i in range(m.num_columns)}
            partes = []
            for g in range(m.num_row_groups):
                st = m.row_group(g).column(idx["country"]).statistics
                if st and st.has_min_max and not (st.min <= "ES" <= st.max):
                    continue
                t = pf.read_row_group(g)
                partes.append(t.filter(pc.equal(t["country"], "ES")))
            return partes
        except OSError:
            if intento == 3:
                raise


rutas = ficheros("theme=divisions/type=division_area", *sys.argv[2:3])
with cf.ThreadPoolExecutor(6) as ex:
    tablas = [t for ps in ex.map(lee, rutas) for t in ps]
t = pa.concat_tables(tablas, promote_options="default")
pq.write_table(t, SALIDA)
print(len(rutas), "ficheros,", t.num_rows, "polígonos")
