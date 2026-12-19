#!/usr/bin/env bash
# Installation automatique de BARODA sur un serveur Ubuntu 24.04 neuf (exécuté en root, par exemple via cloud-init).
#
#   API_DOMAIN=api.exemple.com ADMIN_DOMAIN=admin.exemple.com ADMIN_EMAIL=vous@exemple.com \
#   REPO_URL=https://github.com/compte/depot.git bash install.sh
#
# Le script peut être relancé sans risque (sans aucune variable) : il met le code à jour et redémarre
# les services, sans jamais régénérer les secrets existants :  cd /opt/baroda && git pull && bash infra/install.sh
# Journal complet : /var/log/baroda-install.log
set -Eeuo pipefail

# Relance sur un serveur déjà installé : les valeurs sont reprises de l'installation précédente.
APP_DIR="${APP_DIR:-/opt/baroda}"
if [ -f "$APP_DIR/infra/.env.prod" ]; then
  previous() { grep -E "^$1=" "$APP_DIR/infra/.env.prod" | head -n1 | cut -d= -f2-; }
  API_DOMAIN="${API_DOMAIN:-$(previous API_DOMAIN)}"
  ADMIN_DOMAIN="${ADMIN_DOMAIN:-$(previous ADMIN_DOMAIN)}"
  ADMIN_EMAIL="${ADMIN_EMAIL:-$(previous ADMIN_SETUP_EMAIL)}"
  REPO_URL="${REPO_URL:-$(git -C "$APP_DIR" remote get-url origin)}"
fi
: "${API_DOMAIN:?API_DOMAIN manquant}"
: "${ADMIN_DOMAIN:?ADMIN_DOMAIN manquant}"
: "${ADMIN_EMAIL:?ADMIN_EMAIL manquant}"
: "${REPO_URL:?REPO_URL manquant}"
REPO_BRANCH="${REPO_BRANCH:-main}"
DNS_WAIT_HOURS="${DNS_WAIT_HOURS:-24}"

exec > >(tee -a /var/log/baroda-install.log) 2>&1
step() { echo; echo "=== [$(date '+%F %T')] $* ==="; }
trap 'echo "ÉCHEC à la ligne $LINENO (voir /var/log/baroda-install.log)"' ERR
export DEBIAN_FRONTEND=noninteractive

step "1/8 Paquets système"
apt-get update -y
apt-get install -y --no-install-recommends ca-certificates curl git openssh-client openssl ufw fail2ban unattended-upgrades dnsutils
systemctl enable --now fail2ban unattended-upgrades || true

step "2/8 Mémoire d'appoint (swap 2 Go, utile pendant la construction)"
if ! grep -q /swapfile /proc/swaps; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

step "3/8 Pare-feu : SSH, HTTP et HTTPS uniquement"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

step "4/8 Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker

step "5/8 Code de BARODA"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" remote set-url origin "$REPO_URL"
  git -C "$APP_DIR" fetch --depth 1 origin "$REPO_BRANCH"
  git -C "$APP_DIR" reset --hard "origin/$REPO_BRANCH"
else
  git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR/infra"

# Informations pour les mises à jour automatiques, et clé de déploiement GitHub (lecture seule).
REPO_SLUG="$(echo "$REPO_URL" | sed -E 's#^(https://github.com/|git@github.com:)##; s#\.git$##')"
install -d -m 755 /etc/baroda /etc/baroda/public
cat > /etc/baroda/install.env <<EOF
REPO_SLUG=$REPO_SLUG
REPO_BRANCH=$REPO_BRANCH
APP_DIR=$APP_DIR
EOF
if [ ! -f /etc/baroda/deploy_key ]; then
  ssh-keygen -q -t ed25519 -N '' -C "baroda-server-deploy" -f /etc/baroda/deploy_key
fi
cp /etc/baroda/deploy_key.pub /etc/baroda/public/deploy_key.pub
echo "$REPO_SLUG" > /etc/baroda/public/repo.txt
[ -f /etc/baroda/public/update-status.json ] || echo '{"state":"never","access":"none","commit":"","checkedAt":""}' > /etc/baroda/public/update-status.json
chmod 644 /etc/baroda/public/*

step "6/8 Secrets (générés une seule fois, sur ce serveur)"
ENV_FILE="$APP_DIR/infra/.env.prod"
if [ ! -f "$ENV_FILE" ]; then
  umask 077
  cat > "$ENV_FILE" <<EOF
COMPOSE_PROJECT_NAME=baroda
API_DOMAIN=$API_DOMAIN
ADMIN_DOMAIN=$ADMIN_DOMAIN
ADMIN_ORIGIN=https://$ADMIN_DOMAIN
ADMIN_SETUP_EMAIL=$ADMIN_EMAIL
# Mots de passe internes (hexadécimal : sans caractère spécial dans les adresses de connexion)
POSTGRES_PASSWORD=$(openssl rand -hex 24)
REDIS_PASSWORD=$(openssl rand -hex 24)
# Secrets de l'API : PHONE_HASH_KEY et DATA_ENCRYPTION_KEY sont aussi visibles par le propriétaire
# dans le panneau (Services connectés) pour être sauvegardés hors du serveur.
JWT_ACCESS_SECRET=$(openssl rand -base64 48 | tr -d '\n')
PHONE_HASH_KEY=$(openssl rand -base64 48 | tr -d '\n')
DATA_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr -d '\n')
# LiveKit et Firebase : à saisir dans le panneau d'administration (Services connectés).
LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
FCM_PROJECT_ID=
FCM_SERVICE_ACCOUNT_BASE64=
APNS_KEY_ID=
APNS_TEAM_ID=
APNS_KEY_P8_BASE64=
APNS_BUNDLE_ID=ml.baroda.baroda
APNS_PRODUCTION=true
EOF
  umask 022
  echo "Secrets créés dans $ENV_FILE"
else
  echo "Secrets existants conservés."
fi
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" -p baroda)

step "7/8 Construction des images (l'une après l'autre, pour ménager la mémoire)"
"${COMPOSE[@]}" pull postgres redis nginx
"${COMPOSE[@]}" build api
"${COMPOSE[@]}" build admin

step "8/8 Certificats HTTPS puis démarrage"
public_ip() {
  curl -fsS --max-time 5 http://169.254.169.254/hetzner/v1/metadata/public-ipv4 2>/dev/null \
    || curl -fsS --max-time 5 -4 https://api.ipify.org
}
resolves_here() { [ "$(dig +short A "$1" @1.1.1.1 | tail -n1)" = "$MY_IP" ]; }
MY_IP="$(public_ip)"
echo "Adresse IP de ce serveur : $MY_IP"

deadline=$(( $(date +%s) + DNS_WAIT_HOURS * 3600 ))
until resolves_here "$API_DOMAIN" && resolves_here "$ADMIN_DOMAIN"; do
  if [ "$(date +%s)" -gt "$deadline" ]; then
    echo "Les domaines ne pointent toujours pas vers $MY_IP. Corrigez le DNS puis relancez ce script."
    exit 1
  fi
  echo "En attente du DNS : $API_DOMAIN et $ADMIN_DOMAIN doivent pointer vers $MY_IP (nouvel essai dans 30 s)…"
  sleep 30
done
echo "DNS correct."

for domain in "$API_DOMAIN" "$ADMIN_DOMAIN"; do
  if [ ! -f "/etc/letsencrypt/live/$domain/fullchain.pem" ]; then
    "${COMPOSE[@]}" stop nginx >/dev/null 2>&1 || true
    docker run --rm -p 80:80 -v /etc/letsencrypt:/etc/letsencrypt certbot/certbot certonly --standalone \
      --non-interactive --agree-tos --no-eff-email -m "$ADMIN_EMAIL" -d "$domain"
  fi
done

"${COMPOSE[@]}" up -d
echo "Services démarrés."

# Renouvellement automatique des certificats (deux fois par semaine), via le dossier partagé avec Nginx.
cat > /etc/cron.d/baroda-certbot <<EOF
17 3 * * 1,4 root docker run --rm -v /etc/letsencrypt:/etc/letsencrypt -v baroda_certbot-www:/var/www/certbot certbot/certbot renew --webroot -w /var/www/certbot --quiet && docker exec baroda-nginx-1 nginx -s reload >> /var/log/baroda-certbot.log 2>&1
EOF

# Sauvegarde quotidienne de la base, gardée 14 jours sur le serveur (les sauvegardes Hetzner couvrent le disque entier).
mkdir -p /var/backups/baroda && chmod 700 /var/backups/baroda
cat > /etc/cron.d/baroda-backup <<'EOF'
40 2 * * * root docker exec baroda-postgres-1 pg_dump -U baroda baroda | gzip > /var/backups/baroda/baroda-$(date +\%F).sql.gz && find /var/backups/baroda -name '*.sql.gz' -mtime +14 -delete
EOF

# Mises à jour automatiques : vérification de GitHub toutes les 5 minutes.
cat > /etc/systemd/system/baroda-update.service <<EOF
[Unit]
Description=Mise à jour automatique de BARODA depuis GitHub
After=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/bin/bash $APP_DIR/infra/update.sh
EOF
cat > /etc/systemd/system/baroda-update.timer <<'EOF'
[Unit]
Description=Vérifie les mises à jour de BARODA toutes les 5 minutes
[Timer]
OnBootSec=3min
OnUnitActiveSec=5min
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now baroda-update.timer

# Vérification finale : l'API doit répondre en HTTPS.
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "https://$API_DOMAIN/v1/countries" >/dev/null; then
    echo
    echo "BARODA est en ligne :"
    echo "  API   : https://$API_DOMAIN/v1/countries"
    echo "  Admin : https://$ADMIN_DOMAIN  (créez le compte propriétaire avec $ADMIN_EMAIL)"
    exit 0
  fi
  sleep 10
done
echo "Les services tournent mais l'API ne répond pas encore en HTTPS. Voir : ${COMPOSE[*]} logs api"
exit 1
