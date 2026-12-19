import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// Écran 8 — Type de connexion recherché (étape 4 sur 4). Plusieurs choix, jamais uniquement amoureux.
class ConnectionTypeScreen extends ConsumerStatefulWidget {
  const ConnectionTypeScreen({super.key});

  @override
  ConsumerState<ConnectionTypeScreen> createState() => _ConnectionTypeScreenState();
}

const _icons = <String, IconData>{
  'amoureuse': Icons.favorite_border_rounded,
  'amitie': Icons.sentiment_satisfied_alt_rounded,
  'professionnelle': Icons.work_outline_rounded,
  'opportunites-commerciales': Icons.storefront_outlined,
  'partenariats': Icons.handshake_outlined,
  'discussions-intellectuelles': Icons.menu_book_outlined,
  'echanges-culturels': Icons.public_rounded,
  'communautes': Icons.groups_outlined,
  'decouvertes': Icons.explore_outlined,
};

class _ConnectionTypeScreenState extends ConsumerState<ConnectionTypeScreen> {
  final Set<int> _selected = {};
  bool _loading = false;

  Future<void> _submit() async {
    setState(() => _loading = true);
    try {
      await ref.read(profileRepositoryProvider).setConnectionTypes(_selected.toList());
      if (mounted) context.go('/onboarding/privacy');
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final types = ref.watch(connectionTypesProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          StepHeader(step: 4, onBack: () => context.go('/onboarding/interests')),
          Expanded(
            child: types.when(
              loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
              error: (e, _) => RetryView(error: e, onRetry: () => ref.invalidate(connectionTypesProvider)),
              data: (list) => ListView(
                padding: const EdgeInsets.fromLTRB(24, 12, 24, 16),
                children: [
                  Text('Que recherchez-vous ?', style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 8),
                  Text('Plusieurs choix possibles. Affiché sur votre profil public.',
                      style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 16),
                  for (final type in list)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: _TypeTile(
                        icon: _icons[type.slug] ?? Icons.circle_outlined,
                        label: type.name,
                        selected: _selected.contains(type.id),
                        onTap: () => setState(
                            () => _selected.contains(type.id) ? _selected.remove(type.id) : _selected.add(type.id)),
                      ),
                    ),
                ],
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
            child: PrimaryButton(label: 'Continuer', loading: _loading, onPressed: _selected.isNotEmpty ? _submit : null),
          ),
        ]),
      ),
    );
  }
}

class _TypeTile extends StatelessWidget {
  const _TypeTile({required this.icon, required this.label, required this.selected, required this.onTap});
  final IconData icon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: BarodaColors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
          side: BorderSide(color: selected ? BarodaColors.pinkButton : const Color(0xFFE1E4EC), width: selected ? 2 : 1.5),
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            child: Row(children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: selected ? BarodaColors.pinkSoft : BarodaColors.grayBg,
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, color: selected ? BarodaColors.pinkText : BarodaColors.deep),
              ),
              const SizedBox(width: 14),
              Expanded(child: Text(label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
              Icon(
                selected ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded,
                color: selected ? BarodaColors.pinkButton : const Color(0xFFC9CDD8),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
