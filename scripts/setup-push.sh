#!/bin/bash
# Gives the server the Firebase key it needs to send push messages.
# The key file stays on this computer; only Supabase receives its contents.
#
#   scripts/setup-push.sh ~/Downloads/<project>-firebase-adminsdk-<id>.json
set -euo pipefail
cd "$(dirname "$0")/.."

KEY_FILE="${1:?Usage: scripts/setup-push.sh <service account key .json>}"
[[ -f "$KEY_FILE" ]] || { echo "No such file: $KEY_FILE"; exit 1; }
grep -q '"private_key"' "$KEY_FILE" && grep -q '"client_email"' "$KEY_FILE" \
  || { echo "This is not a service account key (did you pick google-services.json?)."; exit 1; }

ENV_FILE="$(mktemp)"; chmod 600 "$ENV_FILE"; trap 'rm -f "$ENV_FILE"' EXIT
printf 'FIREBASE_SERVICE_ACCOUNT_B64=%s\n' "$(base64 < "$KEY_FILE" | tr -d '\n')" > "$ENV_FILE"

npx supabase secrets set --env-file "$ENV_FILE"
echo
echo "Done. You can delete $KEY_FILE now, or keep it somewhere safe; never put it in the repository."
