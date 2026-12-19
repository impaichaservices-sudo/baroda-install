import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import '../../widgets/profile_widgets.dart';

/// Écran 17 — Mon profil.
class MyProfileScreen extends ConsumerWidget {
  const MyProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    return Scaffold(
      body: SafeArea(
        child: me.when(
          loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
          error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(meProvider)),
          data: (m) => ListView(padding: const EdgeInsets.all(20), children: [
            Row(children: [
              const Expanded(child: Text('Mon profil', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800))),
              RoundIconButton(icon: Icons.settings_outlined, label: 'Paramètres', onPressed: () => context.push('/settings')),
            ]),
            const SizedBox(height: 16),
            Row(children: [
              AvatarCircle(preset: m.avatarPreset, initials: initialsOf(m.pseudonym), size: 80),
              const SizedBox(width: 16),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(m.pseudonym ?? '', style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 4),
                  Text('Membre 18+ · ${m.phoneMasked}', style: const TextStyle(fontSize: 13, color: BarodaColors.darkText)),
                ]),
              ),
            ]),
            if (m.bio != null) ...[const SizedBox(height: 14), Text('« ${m.bio} »', style: const TextStyle(height: 1.5))],
            const SizedBox(height: 18),
            const SectionLabel('Centres d’intérêt'),
            const SizedBox(height: 10),
            Wrap(spacing: 6, runSpacing: 6, children: [for (final i in m.interests) InfoChip(i.name)]),
            const SizedBox(height: 16),
            const SectionLabel('Recherche'),
            const SizedBox(height: 10),
            Wrap(spacing: 6, runSpacing: 6, children: [for (final t in m.connectionTypes) InfoChip(t.name)]),
            const SizedBox(height: 22),
            SecondaryButton(label: 'Modifier mes centres d’intérêt', onPressed: () => context.push('/onboarding/interests')),
            const SizedBox(height: 10),
            SecondaryButton(label: 'Confidentialité', onPressed: () => context.push('/settings/privacy')),
          ]),
        ),
      ),
    );
  }
}
