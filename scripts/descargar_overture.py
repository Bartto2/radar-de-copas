"""Descarga de Overture Maps (S3 público) los sitios de ocio de España.
Uso: python3 scripts/descargar_overture.py <salida.parquet> [version]      Necesita: pip install pyarrow
"""
import concurrent.futures as cf
import sys

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from overture import ficheros, s3

SALIDA = sys.argv[1]
CAJAS = [(-9.4, 35.1, 4.4, 43.9), (-18.3, 27.5, -13.3, 29.5)]  # península, Baleares, Ceuta y Melilla; Canarias
PALABRAS = "club|pub|bar|lounge|karaoke|music_venue|disco|night|dance|flamenco|comedy|jazz|performing_arts_venue|^cafe$|^social_club$"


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


rutas = ficheros("theme=places/type=place", *sys.argv[2:3])
with cf.ThreadPoolExecutor(8) as ex:
    tablas = [t for ps in ex.map(lee, rutas) for t in ps]
t = pa.concat_tables(tablas, promote_options="default")
pq.write_table(t, SALIDA)
print(len(rutas), "ficheros,", t.num_rows, "sitios")
