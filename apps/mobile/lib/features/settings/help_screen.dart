import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../widgets/common.dart';

const _faq = <(String, String)>[
  (
    'Mes appels sont-ils enregistrés ?',
    'Non. Les appels sont en direct uniquement. Aucun enregistrement, aucune transcription et aucun historique ne sont '
        'conservés. Personne chez BARODA ne peut écouter ou regarder vos appels.'
  ),
  (
    'Comment fonctionne le cœur mutuel ?',
    'Manifestez votre intérêt avec le cœur. La personne n’en sait rien tant qu’elle ne fait pas de même. Si l’intérêt est '
        'réciproque, vous devenez contacts et pouvez vous appeler. Une connexion peut être amicale, professionnelle, '
        'culturelle ou amoureuse : c’est vous qui choisissez.'
  ),
  (
    'Pourquoi n’y a-t-il pas de messagerie ?',
    'BARODA est fait pour des échanges humains et directs, par la voix et la vidéo. Sans messages écrits, il n’y a pas de '
        'conversation à conserver, à copier ou à faire circuler.'
  ),
  (
    'Comment bloquer ou signaler quelqu’un ?',
    'Depuis un profil ou depuis Mes contacts, touchez « … » puis « Bloquer ou signaler ». La personne n’est jamais prévenue. '
        'Un modérateur examine chaque signalement.'
  ),
  (
    'J’ai changé de téléphone',
    'Sur le nouveau téléphone, touchez « J’ai déjà un compte », puis « Utiliser mon code de récupération ». Saisissez le code '
        'reçu à l’inscription. Un nouveau code vous sera donné.'
  ),
  (
    'Supprimer mon compte et mes données',
    'Profil › Paramètres › Supprimer mon compte et mes données. Tout est effacé définitivement : profil, contacts, '
        'centres d’intérêt et sessions.'
  ),
];

/// Écran 21 — Aide et assistance.
class HelpScreen extends StatelessWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Aide et assistance', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
      ),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 20), children: [
          Container(
            decoration: BoxDecoration(
              color: BarodaColors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFE9EBF1)),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(children: [
              for (final (q, a) in _faq)
                ExpansionTile(
                  title: Text(q, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  iconColor: BarodaColors.pinkText,
                  collapsedIconColor: const Color(0xFF9AA1B5),
                  shape: const Border(),
                  childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
                  expandedCrossAxisAlignment: CrossAxisAlignment.start,
                  children: [Text(a, style: const TextStyle(fontSize: 13.5, height: 1.5, color: BarodaColors.grayText))],
                ),
            ]),
          ),
          const SizedBox(height: 14),
          const InfoBox(
            dark: true,
            icon: Icons.support_agent_rounded,
            text: 'Besoin d’aide ? Notre équipe d’assistance vous répond en français. '
                'Adresse de contact : [ADRESSE D’ASSISTANCE À FOURNIR PAR BARODA].',
          ),
          const SizedBox(height: 14),
          const InfoBox(
            icon: Icons.description_outlined,
            text: 'Conditions d’utilisation, politique de confidentialité et règles de la communauté : '
                '[TEXTES À FOURNIR PAR BARODA AVANT LA PUBLICATION].',
          ),
        ]),
      ),
    );
  }
}
