"""Descarga de Overture Maps (S3 público) los sitios de ocio de España.
Uso: python3 scripts/descargar_overture.py <salida.parquet> [version]      Necesita: pip install pyarrow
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
CAJAS = [(-9.4, 35.1, 4.4, 43.9), (-18.3, 27.5, -13.3, 29.5)]  # península, Baleares, Ceuta y Melilla; Canarias
PALABRAS = "club|pub|bar|lounge|karaoke|music_venue|disco|night|dance|flamenco|comedy|jazz|performing_arts_venue|^cafe$|^social_club$"

op = {}
if os.environ.get("HTTPS_PROXY"):
    op["proxy_options"] = os.environ["HTTPS_PROXY"]
if os.environ.get("SSL_CERT_FILE"):
    op["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **op)


def lee(ruta):
    for intento in range(4):
        try:
            return _lee(ruta)
        except OSError:
            if intento == 3:
                raise


def _lee(ruta):
    pf = pq.ParquetFile(s3.open_input_file(ruta))
    m = pf.metadata
    idx = {m.schema.column(i).path: i for i in range(m.num_columns)}
    quiero = ["id", "bbox", "names", "basic_category", "taxonomy", "confidence", "websites",
              "socials", "phones", "addresses", "operating_status", "sources"]
    cols = [c for c in quiero if c in pf.schema_arrow.names]
    partes = []
    for g in range(m.num_row_groups):
        st = {k: m.row_group(g).column(idx["bbox." + k]).statistics for k in ("xmin", "xmax", "ymin", "ymax")}
        if not any(st["xmin"].min <= x1 and st["xmax"].max >= x0 and st["ymin"].min <= y1 and st["ymax"].max >= y0
                   for x0, y0, x1, y1 in CAJAS):
            continue
        t = pf.read_row_group(g, columns=cols)
        x, y = pc.struct_field(t["bbox"], "xmin"), pc.struct_field(t["bbox"], "ymin")
        en = None
        for x0, y0, x1, y1 in CAJAS:
            c = pc.and_(pc.and_(pc.greater_equal(x, x0), pc.less_equal(x, x1)),
                        pc.and_(pc.greater_equal(y, y0), pc.less_equal(y, y1)))
            en = c if en is None else pc.or_(en, c)
        cat = pc.match_substring_regex(pc.struct_field(t["taxonomy"], "primary"), PALABRAS)
        partes.append(t.filter(pc.and_(en, pc.fill_null(cat, False))))
    return partes


raiz = f"overturemaps-us-west-2/release/{VERSION}/theme=places/type=place"
rutas = [f.path for f in s3.get_file_info(fs.FileSelector(raiz)) if f.size]
with cf.ThreadPoolExecutor(8) as ex:
    tablas = [t for ps in ex.map(lee, rutas) for t in ps]
t = pa.concat_tables(tablas, promote_options="default")
pq.write_table(t, SALIDA)
print(len(rutas), "ficheros,", t.num_rows, "sitios")
