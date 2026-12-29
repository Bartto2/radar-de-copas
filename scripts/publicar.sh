#!/usr/bin/env bash
# Publica en Cloudflare la web, la API y los cambios de la base de datos. Lo llama .github/workflows/publicar.yml.
# A mano: npx wrangler login && npm run build && bash scripts/publicar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
w() { npx --no-install wrangler "$@"; }
DOMINIO=${DOMINIO:-}

# La base de datos solo se crea la primera vez, y en la UE: luego ya no se puede mover
w d1 info radar-de-copas > /dev/null 2>&1 || w d1 create radar-de-copas --jurisdiction eu --update-config=false
w d1 migrations apply BD --remote

case $DOMINIO in
  '' | *.workers.dev) w deploy ;;
  *) w deploy --domain "$DOMINIO" ;;
esac

# De él salen las huellas de los correos: si cambiara, quien entra con su correo perdería la cuenta. Por eso, solo si no está
secretos=$(w secret list)
[[ $secretos == *'"SECRETO"'* ]] || openssl rand -base64 32 | w secret put SECRETO

[ -z "$DOMINIO" ] || curl -fsS --retry 10 --retry-delay 3 --retry-all-errors "https://$DOMINIO/api/sesion"
