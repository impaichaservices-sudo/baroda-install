import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// Écran 6 — Création du profil anonyme (étape 2 sur 4).
class CreateProfileScreen extends ConsumerStatefulWidget {
  const CreateProfileScreen({super.key});

  @override
  ConsumerState<CreateProfileScreen> createState() => _CreateProfileScreenState();
}

class _CreateProfileScreenState extends ConsumerState<CreateProfileScreen> {
  final _form = GlobalKey<FormState>();
  final _pseudo = TextEditingController();
  final _bio = TextEditingController();
  String _avatar = 'a1';
  final Set<String> _languages = {'fr'};
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _pseudo.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _pseudo.dispose();
    _bio.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    if (_languages.isEmpty) {
      showError(context, 'Choisissez au moins une langue.');
      return;
    }
    setState(() => _loading = true);
    try {
      await ref.read(profileRepositoryProvider).updateProfile(
            pseudonym: _pseudo.text.trim(),
            avatarPreset: _avatar,
            bio: _bio.text.trim(),
            languages: _languages.toList(),
          );
      if (mounted) context.go('/onboarding/interests');
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final languages = ref.watch(languagesProvider);
    return Scaffold(
      body: SafeArea(
        child: Form(
          key: _form,
          child: Column(children: [
            StepHeader(step: 2, onBack: () => context.go('/welcome')),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 12, 24, 16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Créez votre profil anonyme', style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 8),
                  Text('Utilisez un pseudonyme, jamais votre vrai nom.', style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 18),
                  const Text('Choisissez un avatar',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: BarodaColors.darkText)),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: AvatarCircle.presets.keys.map((preset) {
                      final selected = preset == _avatar;
                      return Semantics(
                        button: true,
                        selected: selected,
                        label: 'Avatar $preset',
                        child: GestureDetector(
                          onTap: () => setState(() => _avatar = preset),
                          child: Container(
                            padding: const EdgeInsets.all(2),
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              border: Border.all(color: selected ? BarodaColors.pinkButton : Colors.transparent, width: 2.5),
                            ),
                            child: AvatarCircle(preset: preset, initials: initialsOf(_pseudo.text), size: 44),
                          ),
                        ),
                      );
                    }).toList(),
                  ),
                  const SizedBox(height: 6),
                  const Text('L’ajout d’une photo (facultative) arrivera dans une prochaine version.',
                      style: TextStyle(fontSize: 12, color: BarodaColors.darkText)),
                  const SizedBox(height: 18),
                  TextFormField(
                    controller: _pseudo,
                    maxLength: 20,
                    inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9._]'))],
                    decoration: const InputDecoration(labelText: 'Pseudonyme', counterText: ''),
                    validator: (v) {
                      final value = (v ?? '').trim();
                      if (value.length < 3) return 'Au moins 3 caractères.';
                      if (RegExp(r'\d{5,}').hasMatch(value)) return 'Pas de longue suite de chiffres.';
                      if (RegExp(r'^[._]|[._]$').hasMatch(value)) return 'Ne commencez ni ne finissez par . ou _';
                      return null;
                    },
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _bio,
                    maxLength: 150,
                    maxLines: 3,
                    decoration: const InputDecoration(
                      labelText: 'Courte présentation (facultatif)',
                      helperText: 'Sans numéro, lien ni réseau social : BARODA fonctionne uniquement par appels.',
                      helperMaxLines: 2,
                    ),
                  ),
                  const SizedBox(height: 14),
                  const Text('Langues parlées',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: BarodaColors.darkText)),
                  const SizedBox(height: 8),
                  languages.when(
                    data: (list) => Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: list
                          .map((l) => SelectChip(
                                label: l.name,
                                selected: _languages.contains(l.code),
                                onTap: () => setState(() =>
                                    _languages.contains(l.code) ? _languages.remove(l.code) : _languages.add(l.code)),
                              ))
                          .toList(),
                    ),
                    loading: () => const LinearProgressIndicator(color: BarodaColors.pinkButton),
                    error: (e, _) => RetryView(error: e, onRetry: () => ref.invalidate(languagesProvider)),
                  ),
                ]),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: PrimaryButton(label: 'Continuer', loading: _loading, onPressed: _submit),
            ),
          ]),
        ),
      ),
    );
  }
}
