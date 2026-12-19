import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// Écran 7 — Centres d'intérêt (étape 3 sur 4). Au moins 3, modifiables à tout moment.
class InterestsScreen extends ConsumerStatefulWidget {
  const InterestsScreen({super.key});

  @override
  ConsumerState<InterestsScreen> createState() => _InterestsScreenState();
}

class _InterestsScreenState extends ConsumerState<InterestsScreen> {
  final Set<int> _selected = {};
  String _query = '';
  bool _loading = false;

  Future<void> _submit() async {
    setState(() => _loading = true);
    try {
      await ref.read(profileRepositoryProvider).setInterests(_selected.toList());
      if (mounted) context.go('/onboarding/types');
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final catalog = ref.watch(interestCatalogProvider);
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          StepHeader(step: 3, onBack: () => context.go('/onboarding/profile')),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 12, 24, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Vos centres d’intérêt', style: Theme.of(context).textTheme.headlineMedium),
              const SizedBox(height: 8),
              Text('Choisissez-en au moins 3. Modifiables à tout moment.', style: Theme.of(context).textTheme.bodyLarge),
              const SizedBox(height: 14),
              TextField(
                onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
                decoration: const InputDecoration(
                  hintText: 'Rechercher un centre d’intérêt',
                  prefixIcon: Icon(Icons.search_rounded),
                  contentPadding: EdgeInsets.symmetric(vertical: 12),
                ),
              ),
            ]),
          ),
          Expanded(
            child: catalog.when(
              loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
              error: (e, _) => RetryView(error: e, onRetry: () => ref.invalidate(interestCatalogProvider)),
              data: (categories) => ListView(
                padding: const EdgeInsets.fromLTRB(24, 16, 24, 16),
                children: [
                  for (final cat in categories)
                    if (cat.interests.any((i) => i.name.toLowerCase().contains(_query)))
                      Padding(
                        padding: const EdgeInsets.only(bottom: 18),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(cat.name.toUpperCase(),
                              style: const TextStyle(
                                  fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: BarodaColors.darkText)),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: cat.interests
                                .where((i) => i.name.toLowerCase().contains(_query))
                                .map((i) => SelectChip(
                                      label: i.name,
                                      selected: _selected.contains(i.id),
                                      onTap: () => setState(
                                          () => _selected.contains(i.id) ? _selected.remove(i.id) : _selected.add(i.id)),
                                    ))
                                .toList(),
                          ),
                        ]),
                      ),
                ],
              ),
            ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
            decoration: const BoxDecoration(
              color: BarodaColors.white,
              border: Border(top: BorderSide(color: Color(0xFFE6E8EE))),
            ),
            child: Column(children: [
              Text(
                _selected.length < 3
                    ? 'Encore ${3 - _selected.length} à choisir'
                    : '${_selected.length} centres d’intérêt sélectionnés',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: BarodaColors.grayText),
              ),
              const SizedBox(height: 10),
              PrimaryButton(label: 'Continuer', loading: _loading, onPressed: _selected.length >= 3 ? _submit : null),
            ]),
          ),
        ]),
      ),
    );
  }
}
