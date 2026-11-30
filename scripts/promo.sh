#!/bin/sh
# Create a promo code that grants store credit for cosmetics. Eric runs this; there is no API for it.
# usage: scripts/promo.sh CODE DOLLARS MAX_USES [--local] [note]
#   scripts/promo.sh FRIENDS100 100 25 "friends launch"
set -e
code=$(printf %s "$1" | tr '[:lower:]' '[:upper:]'); dollars=$2; uses=$3; shift 3
where=--remote; [ "$1" = "--local" ] && { where=--local; shift; }
note=${1:-}
hash=$(printf %s "$code" | shasum -a 256 | cut -d' ' -f1)
cents=$((dollars * 100))
cd "$(dirname "$0")/../worker"
npx wrangler d1 execute ericbucks $where --command \
  "INSERT INTO promo_codes (code_hash, cents, max_uses, note) VALUES ('$hash', $cents, $uses, '$(printf %s "$note" | tr -d "'")')"
echo "created $code: \$$dollars cosmetic credit, $uses uses"
