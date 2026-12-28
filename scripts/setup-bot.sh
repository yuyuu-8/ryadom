#!/bin/bash
# Connects the Telegram bot to the deployed functions:
# stores the secrets in Supabase and registers the webhook with Telegram.
# The bot token is typed in here and is not written to the repository.
#
#   scripts/setup-bot.sh https://<mini app address>
set -euo pipefail
cd "$(dirname "$0")/.."

MINIAPP_URL="${1:?Usage: scripts/setup-bot.sh https://<mini app address>}"
MINIAPP_URL="${MINIAPP_URL%/}"
[[ "$MINIAPP_URL" == https://* ]] || { echo "The Mini App address must start with https://"; exit 1; }

REF="$(cat supabase/.temp/project-ref 2>/dev/null || true)"
[[ -n "$REF" ]] || { echo "No linked project. Run: npx supabase link --project-ref <ref>"; exit 1; }
WEBHOOK_URL="https://$REF.supabase.co/functions/v1/telegram-webhook"

read -rs -p "Bot token from @BotFather (input is hidden): " TOKEN; echo
[[ "$TOKEN" =~ ^[0-9]+:[A-Za-z0-9_-]{30,}$ ]] || { echo "This does not look like a bot token."; exit 1; }

USERNAME="$(curl -fsS "https://api.telegram.org/bot$TOKEN/getMe" | sed -n 's/.*"username":"\([^"]*\)".*/\1/p')"
[[ -n "$USERNAME" ]] || { echo "Telegram did not accept the token."; exit 1; }
echo "Bot: @$USERNAME"

WEBHOOK_SECRET="$(openssl rand -hex 32)"
ENV_FILE="$(mktemp)"; chmod 600 "$ENV_FILE"; trap 'rm -f "$ENV_FILE"' EXIT
cat > "$ENV_FILE" <<VARS
TELEGRAM_BOT_TOKEN=$TOKEN
TELEGRAM_BOT_USERNAME=$USERNAME
TELEGRAM_WEBHOOK_SECRET=$WEBHOOK_SECRET
MINIAPP_URL=$MINIAPP_URL
VARS

npx supabase secrets set --env-file "$ENV_FILE"

curl -fsS "https://api.telegram.org/bot$TOKEN/setWebhook" \
  --data-urlencode "url=$WEBHOOK_URL" \
  --data-urlencode "secret_token=$WEBHOOK_SECRET" \
  --data-urlencode 'allowed_updates=["message","inline_query","channel_post"]' \
  --data-urlencode "drop_pending_updates=true"; echo
curl -fsS "https://api.telegram.org/bot$TOKEN/setMyCommands" \
  --data-urlencode 'commands=[{"command":"draw","description":"Нарисовать в этом чате"}]'; echo
# In a private chat the bot also works with the app account (after "Link Telegram" in the app).
curl -fsS "https://api.telegram.org/bot$TOKEN/setMyCommands" \
  --data-urlencode 'scope={"type":"all_private_chats"}' \
  --data-urlencode 'commands=[{"command":"draw","description":"Нарисовать"},{"command":"note","description":"Записка партнёру в «Рядом»"},{"command":"code","description":"Код восстановления аккаунта"},{"command":"unlink","description":"Отвязать Telegram от приложения"}]'; echo

echo
echo "Done. Next: write /id in the private storage channel, then run"
echo "  npx supabase secrets set TELEGRAM_STORAGE_CHAT_ID=<the id the bot replies with>"
