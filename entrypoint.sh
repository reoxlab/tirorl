#!/bin/sh
set -eu

BRAND_LINK=0
case "${TIRORL_BRAND_LINK:-0}" in
  1|true|TRUE|True)
    BRAND_LINK=1
    ;;
  *)
    BRAND_LINK=0
    ;;
esac

cat <<EOF > /usr/share/nginx/html/config.js
window.TIRORL_CONFIG = { brandLink: ${BRAND_LINK} };
EOF
# nginx sirve como usuario nginx: el archivo debe ser legible por todos.
chmod 644 /usr/share/nginx/html/config.js

exec nginx -g 'daemon off;'
