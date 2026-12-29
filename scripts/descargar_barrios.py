"""Descarga de Overture Maps los polígonos de barrios, distritos y municipios de España.
Uso: python3 scripts/descargar_barrios.py <salida.parquet> [version]      Necesita: pip install pyarrow
"""
import concurrent.futures as cf
import os
import sys

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.fs as fs
import pyarrow.parquet as pq

SALIDA = sys.argv[1]
VERSION = sys.argv[2] if len(sys.argv) > 2 else "2026-12-16.0"
op = {}
if os.environ.get("HTTPS_PROXY"):
    op["proxy_options"] = os.environ["HTTPS_PROXY"]
if os.environ.get("SSL_CERT_FILE"):
    op["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **op)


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


raiz = f"overturemaps-us-west-2/release/{VERSION}/theme=divisions/type=division_area"
rutas = [f.path for f in s3.get_file_info(fs.FileSelector(raiz)) if f.size]
with cf.ThreadPoolExecutor(6) as ex:
    tablas = [t for ps in ex.map(lee, rutas) for t in ps]
t = pa.concat_tables(tablas, promote_options="default")
pq.write_table(t, SALIDA)
print(len(rutas), "ficheros,", t.num_rows, "polígonos")
