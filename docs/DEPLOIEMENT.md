# Mettre BARODA en ligne

## Méthode simple : installation automatique (sans terminal)

1. Créez un serveur Ubuntu 24.04 (2 vCPU, 4 Go) et, dans le champ « Cloud config » de l'hébergeur, collez :

```yaml
#cloud-config
runcmd:
  - curl -fsSL <adresse brute de infra/install.sh> | API_DOMAIN=api.exemple.com ADMIN_DOMAIN=admin.exemple.com ADMIN_EMAIL=<votre e-mail> REPO_URL=<adresse du dépôt> bash
```

2. Créez deux enregistrements DNS de type A (nuage gris chez Cloudflare) vers l'adresse IP du serveur.
   Le script attend que le DNS soit correct, obtient les certificats HTTPS et démarre tout (10 à 20 minutes).
3. Ouvrez `https://admin.exemple.com` : la page « Première mise en route » crée le compte propriétaire
   (seule l'adresse ADMIN_EMAIL est acceptée, une seule fois). Configurez la double authentification.
4. Menu **Services connectés** : collez les clés LiveKit, choisissez le fichier JSON Firebase, et copiez les
   deux **clés de sauvegarde** hors du serveur.

Le script (`infra/install.sh`) installe Docker, le pare-feu, fail2ban, les mises à jour de sécurité automatiques,
une sauvegarde quotidienne de la base (14 jours) et le renouvellement des certificats. Relancé, il met le code à jour
sans toucher aux secrets. Journal : `/var/log/baroda-install.log`.

## Méthode manuelle

Ce guide part d'un serveur vide jusqu'à une API, un panneau d'administration et des appels qui fonctionnent.
Comptez une demi-journée la première fois.

## 1. Les comptes à créer (par vous, au nom de BARODA)

| Service | Pourquoi | Où | Coût |
| --- | --- | --- | --- |
| Serveur Linux (Ubuntu 24.04, 2 vCPU, 4 Go de RAM minimum) | API, base de données, panneau d'administration | Hébergeur de votre choix, idéalement proche de l'Afrique de l'Ouest | Environ 20 à 60 USD/mois (estimation) |
| Nom de domaine | `api.baroda.ml`, `admin.baroda.ml` | Registraire de domaines | Environ 10 à 20 USD/an (estimation) |
| LiveKit Cloud | Serveur média des appels | https://cloud.livekit.io | Formule gratuite pour démarrer, puis à partir de 50 USD/mois |
| Firebase | Notifications Android et iOS | https://console.firebase.google.com | Gratuit |
| Google Play Console | Publier sur Android | https://play.google.com/console | 25 USD une fois |
| Apple Developer Program | Publier sur iPhone, clé APNs pour la sonnerie | https://developer.apple.com/programs | 99 USD par an |

Tarifs relevés en décembre 2026 : vérifiez-les au moment de souscrire.

## 2. Préparer le serveur

```bash
# Docker
curl -fsSL https://get.docker.com | sh
# Pare-feu : seulement SSH, HTTP et HTTPS
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
# Code
git clone <votre-dépôt> baroda && cd baroda/infra
cp .env.prod.example .env.prod
```

Remplissez `.env.prod`. Générez chaque secret avec `openssl rand -base64 32`.
**Sauvegardez `PHONE_HASH_KEY` et `DATA_ENCRYPTION_KEY` hors du serveur** : sans elles, les numéros chiffrés sont irrécupérables.

## 3. DNS et certificats HTTPS

1. Créez deux enregistrements DNS de type A vers l'adresse IP du serveur : `api.baroda.ml` et `admin.baroda.ml`.
2. Obtenez les certificats Let's Encrypt :

```bash
docker run --rm -p 80:80 -v /etc/letsencrypt:/etc/letsencrypt certbot/certbot certonly --standalone \
  -d api.baroda.ml -d admin.baroda.ml --agree-tos -m vous@exemple.ml
```

Renouvellement : ajoutez la même commande avec `renew` dans une tâche planifiée mensuelle.

## 4. Les clés des services

**LiveKit** : créez un projet, puis *Settings → Keys*. Copiez l'URL (`wss://…livekit.cloud`), la clé et le secret dans `.env.prod`.
Choisissez la région la plus proche du Mali et mesurez la latence depuis Bamako (Orange et Moov) avant le lancement.

**Firebase** :
1. Créez le projet BARODA, ajoutez une application Android (`ml.baroda.baroda`) et une application iOS (même identifiant).
2. *Paramètres du projet → Comptes de service → Générer une clé privée*. Encodez le fichier : `base64 -w0 cle.json`, puis copiez le résultat dans `FCM_SERVICE_ACCOUNT_BASE64`.
3. Dans l'application mobile : `dart pub global activate flutterfire_cli && flutterfire configure` (crée les fichiers de configuration Firebase).

**APNs (sonnerie iPhone)** : Apple Developer → *Certificates, Identifiers & Profiles → Keys* → nouvelle clé avec « Apple Push Notifications service ».
Téléchargez le fichier `.p8`, encodez-le en base64 dans `APNS_KEY_P8_BASE64`, et renseignez `APNS_KEY_ID` et `APNS_TEAM_ID`.
Téléversez aussi cette clé dans Firebase (*Cloud Messaging → Configuration de l'application Apple*).

## 5. Démarrer

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml exec api node dist/scripts/create-super-admin.js vous@exemple.ml
```

La deuxième commande affiche un mot de passe provisoire. Ouvrez `https://admin.baroda.ml`, connectez-vous et configurez la double authentification.
Changez ensuite le mot de passe (menu Équipe).

Vérifications : `curl https://api.baroda.ml/v1/countries` doit renvoyer le Mali.

## 6. Sauvegardes

La base PostgreSQL contient les comptes, profils, contacts et signalements. Aucun appel n'y figure.

```bash
docker compose -f docker-compose.prod.yml exec postgres pg_dump -U baroda baroda | gzip > baroda-$(date +%F).sql.gz
```

Planifiez cette commande chaque nuit. Gardez les sauvegardes 30 jours, chiffrées, hors du serveur : passé 30 jours,
un compte supprimé disparaît ainsi aussi des sauvegardes.

## 7. Serveur média auto-hébergé (plus tard, facultatif)

Si le volume d'appels rend LiveKit Cloud trop cher, le même code fonctionne avec un LiveKit installé sur votre serveur :
remplissez `infra/livekit/livekit.yaml`, ouvrez les ports indiqués dans ce fichier, lancez le profil `selfhosted-media` et changez `LIVEKIT_URL`.
L'application mobile n'a pas besoin d'être modifiée.
