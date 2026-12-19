import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';

/// Écran 1 — Splash. Décide où aller : bienvenue, suite de l'inscription ou accueil.
class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  String? _error;

  @override
  void initState() {
    super.initState();
    _route();
  }

  Future<void> _route() async {
    setState(() => _error = null);
    final auth = ref.read(authRepositoryProvider);
    if (!await auth.hasSession()) {
      if (mounted) context.go('/welcome');
      return;
    }
    try {
      final me = await ref.read(profileRepositoryProvider).me();
      if (!mounted) return;
      if (me.onboardingComplete) {
        context.go('/home');
      } else if (me.pseudonym == null) {
        context.go('/onboarding/profile');
      } else if (me.interests.length < 3) {
        context.go('/onboarding/interests');
      } else {
        context.go('/onboarding/types');
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 401) {
        context.go('/welcome');
      } else {
        setState(() => _error = e.message);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: BarodaColors.navy,
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(36),
                child: Image.asset('assets/images/logo.png', width: 148, height: 148, semanticLabel: 'Logo BARODA'),
              ),
              const SizedBox(height: 28),
              const Text('BARODA',
                  style: TextStyle(fontSize: 36, fontWeight: FontWeight.w800, letterSpacing: 6, color: Colors.white)),
              const SizedBox(height: 10),
              const Text('Rencontrez, échangez et connectez-vous.',
                  style: TextStyle(fontSize: 15, color: BarodaColors.onNavyMuted)),
              if (_error != null) ...[
                const SizedBox(height: 32),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 32),
                  child: Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white)),
                ),
                TextButton(
                  onPressed: _route,
                  child: const Text('Réessayer', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
                ),
              ],
            ]),
          ),
          const Padding(
            padding: EdgeInsets.only(bottom: 32),
            child: Text('Réservé aux adultes · 18+', style: TextStyle(fontSize: 12, color: BarodaColors.onNavyMuted)),
          ),
        ]),
      ),
    );
  }
}
