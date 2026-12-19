#!/usr/bin/env bash
# Mise à jour automatique de BARODA (lancée toutes les 5 minutes par le minuteur systemd baroda-update.timer).
# Récupère la dernière version sur GitHub ; si elle a changé, reconstruit et redémarre l'API et le panneau.
# Accès au dépôt : clé de déploiement (dépôt privé), sinon accès public. Les secrets (.env.prod) ne sont jamais touchés.
set -Eeuo pipefail
# shellcheck source=/dev/null
. /etc/baroda/install.env   # REPO_SLUG, REPO_BRANCH, APP_DIR
export GIT_TERMINAL_PROMPT=0

exec 9>/run/baroda-update.lock
flock -n 9 || exit 0

STATUS=/etc/baroda/public/update-status.json
LOG=/var/log/baroda-update.log
now() { date -u +%FT%TZ; }
status() { # état, accès, version
  printf '{"state":"%s","access":"%s","commit":"%s","checkedAt":"%s"}\n' "$1" "$2" "$3" "$(now)" > "$STATUS.tmp"
  mv "$STATUS.tmp" "$STATUS"
}

cd "$APP_DIR"
current="$(git rev-parse --short HEAD)"
SSH="ssh -i /etc/baroda/deploy_key -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=/etc/baroda/known_hosts"

access=deploy_key
if ! GIT_SSH_COMMAND="$SSH" timeout 90 git fetch -q --depth 1 "git@github.com:$REPO_SLUG.git" "$REPO_BRANCH" 2>/dev/null; then
  access=public
  if ! timeout 90 git fetch -q --depth 1 "https://github.com/$REPO_SLUG.git" "$REPO_BRANCH" 2>/dev/null; then
    status no_access none "$current"
    exit 0
  fi
fi

latest="$(git rev-parse --short FETCH_HEAD)"
if [ "$latest" = "$current" ]; then
  status up_to_date "$access" "$current"
  exit 0
fi

{
  echo "=== [$(now)] Mise à jour $current -> $latest (accès : $access) ==="
  git reset -q --hard FETCH_HEAD
  cd infra
  status updating "$access" "$latest"
  COMPOSE=(docker compose -f docker-compose.prod.yml --env-file "$APP_DIR/infra/.env.prod" -p baroda)
  if "${COMPOSE[@]}" build api admin && "${COMPOSE[@]}" up -d; then
    status updated "$access" "$latest"
    docker image prune -f >/dev/null 2>&1 || true
    echo "Terminé."
  else
    status failed "$access" "$latest"
    echo "ÉCHEC de la mise à jour (les anciens conteneurs continuent de tourner)."
  fi
} >> "$LOG" 2>&1
