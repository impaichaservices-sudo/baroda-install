# Publier BARODA sur le Play Store et l'App Store

## Avant tout

- [ ] Faire relire par un juriste les trois textes du dossier `docs/legal/` (ce sont des brouillons).
- [ ] Vérifier auprès de l'APDP (Autorité de protection des données à caractère personnel du Mali) les formalités à accomplir avant de traiter des données personnelles.
- [ ] Mettre en ligne la politique de confidentialité à une adresse publique (ex. `https://baroda.ml/confidentialite`) : les deux boutiques l'exigent.
- [ ] Remplacer dans l'application les mentions `[À FOURNIR]` (adresse d'assistance, liens vers les textes).
- [ ] Tester sur de vrais téléphones au Mali (voir « Tests réels » ci-dessous).

## Tests réels (section 15 du cahier des charges)

| Cas | Android → Android | Android → iPhone | iPhone → Android |
| --- | --- | --- | --- |
| Wi-Fi | [ ] | [ ] | [ ] |
| 4G Orange / Moov | [ ] | [ ] | [ ] |
| 3G | [ ] | [ ] | [ ] |
| Réseau faible (audio prioritaire) | [ ] | [ ] | [ ] |
| Coupure de 10 s puis reconnexion | [ ] | [ ] | [ ] |
| Appel reçu application fermée | [ ] | [ ] | [ ] |
| Micro ou caméra refusés | [ ] | [ ] | [ ] |
| Capture d'écran pendant un appel (image noire sur Android, contenu masqué en enregistrement sur iPhone) | [ ] | [ ] | [ ] |

Testez au moins un Android modeste (2 à 3 Go de RAM).

## Google Play

1. Compte Google Play Console (25 USD, pièce d'identité du titulaire).
2. Créer l'application « BARODA », catégorie **Rencontres** ou **Réseaux sociaux** selon le positionnement retenu.
3. Questionnaire de contenu : application réservée aux 18 ans et plus, pas de contenu généré partagé publiquement (pas de messagerie, pas de publication), communication en direct entre utilisateurs.
4. Section « Sécurité des données » : numéro de téléphone (chiffré, jamais partagé), pseudonyme et centres d'intérêt (publics dans l'app), aucune donnée vendue, suppression de compte possible dans l'app.
5. Construire l'App Bundle : `flutter build appbundle --release --dart-define=API_URL=https://api.baroda.ml/v1` (clé de signature : `keytool`, puis `android/key.properties`).
6. Publier d'abord en **test interne**, puis **test fermé** (obligatoire pour les nouveaux comptes personnels), puis production pour le Mali uniquement.

## App Store

1. Compte Apple Developer (99 USD/an).
2. Dans Xcode : identifiant `ml.baroda.baroda`, capacités Push Notifications et Background Modes (Audio, Voice over IP, Remote notifications). Clés Info.plist : voir `apps/mobile/ios/Runner/INFO_PLIST_A_AJOUTER.md`.
3. App Store Connect : classification **17+**, disponibilité **Mali** uniquement au lancement.
4. Lignes directrices Apple pour les applications de rencontre et de communication entre inconnus : prévoir dans la fiche de révision un compte de test, et expliquer le blocage, le signalement et la modération (déjà présents dans l'app).
5. Envoyer une version TestFlight, tester, puis soumettre.

## Points d'attention signalés pendant le développement

- **Inscription sans code SMS** : rien ne prouve que la personne possède le numéro. Les boutiques et la sécurité des membres y gagneraient si l'OTP était réactivé avant la publication.
- **Majorité déclarée** : une simple case à cocher. Les boutiques peuvent demander une vérification plus forte pour une application de rencontre.
