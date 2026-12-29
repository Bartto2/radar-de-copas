"""Lo común a las descargas de Overture Maps (S3 público)."""
import os

import pyarrow.fs as fs

RAIZ = "overturemaps-us-west-2/release"
_red = {}
if os.environ.get("HTTPS_PROXY"):
    _red["proxy_options"] = os.environ["HTTPS_PROXY"]
if os.environ.get("SSL_CERT_FILE"):
    _red["tls_ca_file_path"] = os.environ["SSL_CERT_FILE"]
s3 = fs.S3FileSystem(anonymous=True, region="us-west-2", **_red)


def ficheros(tema, version=None):
    """Los de esa versión o, si no se dice, los de la última: sale una al mes y solo guardan las más recientes."""
    version = version or max(x.base_name for x in s3.get_file_info(fs.FileSelector(RAIZ)) if x.base_name[:2] == "20")
    print("Overture", version)
    return [f.path for f in s3.get_file_info(fs.FileSelector(f"{RAIZ}/{version}/{tema}")) if f.size]
