# BARODA

Rencontrez, échangez et connectez-vous. Application mobile de connexions humaines, sociales et professionnelles
entre adultes, avec des **appels audio et vidéo en direct uniquement**. Lancement au Mali.

## Contenu

```text
baroda/
├── apps/
│   ├── api/        # Backend NestJS · PostgreSQL (Drizzle) · Redis · WebSocket · LiveKit · FCM/APNs
│   ├── admin/      # Panneau d'administration Web (Next.js, export statique)
│   └── mobile/     # Application Flutter (Android et iOS)
├── infra/          # Docker Compose (développement et production), Nginx HTTPS, LiveKit auto-hébergé
├── docs/           # Mise en ligne, publication sur les boutiques, textes légaux (brouillons)
└── .github/        # Tests automatiques et construction de l'APK
```

## État

| Phase | État | Vérification |
| --- | --- | --- |
| 1. Architecture | Faite | Document « BARODA — Phase 1 : Architecture technique » |
| 2. Maquettes | Faites | Canevas « BARODA — Maquettes de l'application » |
| 3. Inscription et profil | Faite | Tests automatiques |
| 4. Découverte et cœur mutuel | Faite | Tests automatiques |
| 5. Appels audio et vidéo | Faite, **à brancher sur LiveKit et Firebase** | Tests automatiques (signalisation) ; flux média à tester sur téléphones |
| 6. Sécurité | Faite | Tests automatiques |
| 7. Administration | Faite | Tests automatiques + essai réel dans un navigateur |
| 8. Déploiement et publication | Préparés | Guides dans `docs/`, CI dans `.github/` |

**113 tests automatiques** (API, sur une vraie base PostgreSQL et un vrai Redis) couvrent les 15 tests de la section 19 du cahier des charges
qui peuvent être vérifiés sans téléphone. Les tests 8, 9, 10 et 11 (appels, permissions, notifications) se terminent sur de vrais téléphones :
voir `docs/PUBLICATION.md`.

**Limite importante :** l'application Flutter et le code natif Android/iOS ont été écrits sans pouvoir être compilés
(le SDK Flutter n'était pas téléchargeable dans l'environnement de développement). Le premier `flutter analyze`
signalera probablement quelques corrections ; la CI (`.github/workflows/ci.yml`) le lance automatiquement.

## Ce que fait l'application

- **Inscription** : numéro malien (+223) + case « 18 ans ou plus ». Pas de code SMS, pas de pièce d'identité. Un code de récupération (affiché une fois) permet de changer de téléphone.
- **Profil anonyme** : pseudonyme, avatar, présentation (sans numéro, lien ni réseau social), langues, 55 centres d'intérêt en 7 catégories, 9 types de connexion.
- **Découvrir** : classement par intérêts, types de connexion, langues et zone en commun ; filtres ; Passer, Détails, Cœur.
- **Cœur mutuel** : un cœur seul ne crée rien et reste invisible ; deux cœurs créent la connexion, annoncée en direct aux deux personnes.
- **Mes contacts** : connexions mutuelles, présence (si autorisée), appel audio ou vidéo, suppression, blocage, signalement.
- **Appels** : sonnerie en direct (WebSocket) ou application fermée (Android plein écran, iPhone CallKit) ; micro, haut-parleur, caméra avant/arrière, passage en audio ; état « occupé » ; délai sans réponse ; coupure immédiate en cas de blocage. Jetons LiveKit sans canal de données ni partage d'écran.
- **Aucun historique** : ni appel, ni profil consulté, ni personne passée. L'état d'un appel n'existe que dans Redis pendant l'appel. Seuls des totaux journaliers anonymes sont gardés.
- **Aucune messagerie, aucun média** : le serveur refuse tout envoi qui n'est pas du JSON et toute requête de plus de 20 Ko ; les tests inspectent toutes les routes et toutes les tables.
- **Captures** : Android `FLAG_SECURE` ; iPhone masquage pendant l'enregistrement d'écran ; contenu caché dans le sélecteur d'apps.
- **Administration** : double authentification obligatoire (TOTP), 4 rôles, statistiques agrégées, utilisateurs (sans numéro ni âge), signalements prioritaires, catalogue, durées de conservation, pays, formules (paiement non branché), versions, équipe, journal d'audit.

## Développement

Prérequis : Node.js 22, Docker, Flutter 3.24 ou plus.

```bash
# Base de données et Redis
cd infra && docker compose up -d

# API
cd ../apps/api
cp .env.example .env          # remplir les 3 secrets (openssl rand -base64 32) ; LiveKit et Firebase facultatifs
npm install
npm run db:migrate && npm run db:seed
npm run admin:create -- vous@exemple.ml   # premier Super Admin
npm run dev                   # http://localhost:3000/v1

# Tests (base et Redis de test entièrement effacés à chaque lancement)
docker compose -f ../../infra/docker-compose.yml exec postgres createdb -U baroda baroda_test
TEST_DATABASE_URL=postgres://baroda:baroda@localhost:5432/baroda_test TEST_REDIS_URL=redis://localhost:6379/15 npm test

# Panneau d'administration
cd ../admin && npm install && NEXT_PUBLIC_API_URL=http://localhost:3000/v1 npm run dev   # http://localhost:3001

# Application mobile
cd ../mobile
flutter create --org ml.baroda --project-name baroda --platforms android,ios .   # complète android/ et ios/ sans toucher aux fichiers présents
flutterfire configure        # facultatif tant que Firebase n'est pas créé
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:3000/v1
```

Sur iPhone, ajoutez les clés de `apps/mobile/ios/Runner/INFO_PLIST_A_AJOUTER.md` dans `Info.plist`.

## Mise en ligne et publication

- `docs/DEPLOIEMENT.md` : comptes à créer, clés, coûts, serveur, HTTPS, sauvegardes.
- `docs/PUBLICATION.md` : tests sur téléphones, Google Play, App Store.
- `docs/legal/` : conditions d'utilisation, politique de confidentialité, règles de la communauté (**brouillons à faire relire par un juriste**).

## Choix techniques à connaître

- **Drizzle ORM** (au lieu de Prisma) : schéma typé et migrations SQL versionnées dans `apps/api/drizzle/`.
- **Durées de conservation** (modifiables par le Super Admin) : cœur non réciproque 30 jours, notifications 7 jours, journaux techniques 30 jours.
- **Sans LiveKit configuré**, l'API répond « appels non configurés » (503) ; **sans Firebase/APNs**, les appels sonnent seulement application ouverte.
- **Android** : désinstaller l'application efface l'identifiant d'installation ; il faut alors le code de récupération.
