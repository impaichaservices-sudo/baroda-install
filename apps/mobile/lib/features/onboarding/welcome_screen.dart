import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../app/theme.dart';
import '../../widgets/common.dart';

/// Écran 2 — Bienvenue.
class WelcomeScreen extends StatelessWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BarodaColors.white,
      body: Column(children: [
        Container(
          color: BarodaColors.navy,
          height: MediaQuery.of(context).padding.top + 260,
          alignment: Alignment.center,
          padding: EdgeInsets.only(top: MediaQuery.of(context).padding.top),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(24),
            child: Image.asset('assets/images/logo.png', width: 104, height: 104, excludeFromSemantics: true),
          ),
        ),
        Expanded(
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Des connexions humaines, sociales et professionnelles',
                    style: Theme.of(context).textTheme.headlineMedium),
                const SizedBox(height: 20),
                const _Feature(Icons.explore_outlined, 'Découvrez selon vos passions', 'Amitié, business, culture, sport, amour…'),
                const _Feature(Icons.favorite_border_rounded, 'Le cœur mutuel',
                    'Une connexion naît seulement si l’intérêt est réciproque.'),
                const _Feature(Icons.videocam_outlined, 'Appels audio et vidéo en direct',
                    'Pas de messagerie, aucun historique conservé.'),
                const SizedBox(height: 24),
                PrimaryButton(label: 'Créer mon compte', onPressed: () => context.push('/register')),
                const SizedBox(height: 10),
                SecondaryButton(label: 'J’ai déjà un compte', onPressed: () => context.push('/login')),
              ]),
            ),
          ),
        ),
      ]),
    );
  }
}

class _Feature extends StatelessWidget {
  const _Feature(this.icon, this.title, this.subtitle);
  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(color: BarodaColors.pinkSoft, borderRadius: BorderRadius.circular(14)),
          child: Icon(icon, color: BarodaColors.pinkText),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 2),
            Text(subtitle, style: const TextStyle(fontSize: 13.5, height: 1.45, color: BarodaColors.grayText)),
          ]),
        ),
      ]),
    );
  }
}
