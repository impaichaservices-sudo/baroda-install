import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import 'phone_field.dart';
import 'recovery_code_screen.dart';

/// Écran 3 — Inscription (étape 1 sur 4) : numéro + déclaration 18+. Pas de code SMS.
class PhoneScreen extends ConsumerStatefulWidget {
  const PhoneScreen({super.key});

  @override
  ConsumerState<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends ConsumerState<PhoneScreen> {
  final _form = GlobalKey<FormState>();
  final _phone = TextEditingController();
  bool _adult = false;
  bool _loading = false;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    if (!_adult) {
      showError(context, 'Vous devez confirmer avoir 18 ans ou plus pour utiliser BARODA.');
      return;
    }
    setState(() => _loading = true);
    try {
      final result = await ref.read(authRepositoryProvider).register(phoneNumber: _phone.text, adultDeclaration: true);
      if (!mounted) return;
      context.go('/recovery-code',
          extra: RecoveryCodeArgs(code: result.recoveryCode!, nextRoute: '/onboarding/profile'));
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 409) {
        _showAlreadyRegistered(e.message);
      } else {
        showError(context, e);
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showAlreadyRegistered(String message) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Compte existant'),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fermer')),
          TextButton(
            onPressed: () {
              Navigator.pop(ctx);
              context.go('/login');
            },
            child: const Text('Me connecter'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Form(
          key: _form,
          child: Column(children: [
            StepHeader(step: 1, onBack: () => context.pop()),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 16, 24, 16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Votre numéro de téléphone', style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 10),
                  Text('Votre numéro suffit pour créer votre compte. Il n’est jamais visible par les autres utilisateurs.',
                      style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 22),
                  PhoneField(controller: _phone, onSubmitted: _submit),
                  const SizedBox(height: 22),
                  const InfoBox(
                    icon: Icons.shield_outlined,
                    text: 'Au lancement, BARODA est disponible uniquement avec un numéro malien (+223).',
                  ),
                ]),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: Column(children: [
                _AdultCheckbox(value: _adult, onChanged: (v) => setState(() => _adult = v)),
                const SizedBox(height: 12),
                PrimaryButton(label: 'Continuer', loading: _loading, onPressed: _submit),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class _AdultCheckbox extends StatelessWidget {
  const _AdultCheckbox({required this.value, required this.onChanged});
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: BarodaColors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: value ? BarodaColors.pinkButton : const Color(0xFFE1E4EC), width: 1.5),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => onChanged(!value),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(
              width: 24,
              height: 24,
              child: Checkbox(value: value, onChanged: (v) => onChanged(v ?? false)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text.rich(
                TextSpan(
                  style: const TextStyle(fontSize: 14, height: 1.45, fontWeight: FontWeight.w600, color: BarodaColors.navy),
                  children: [
                    const TextSpan(text: 'Je confirme avoir 18 ans ou plus et j’accepte les '),
                    TextSpan(
                      text: 'Conditions d’utilisation',
                      style: const TextStyle(color: BarodaColors.pinkText, decoration: TextDecoration.underline),
                      recognizer: TapGestureRecognizer()
                        ..onTap = () => showDialog<void>(
                              context: context,
                              builder: (ctx) => AlertDialog(
                                title: const Text('Conditions d’utilisation'),
                                content: const Text(
                                    'Le texte des conditions d’utilisation sera fourni par BARODA avant la publication.'),
                                actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Fermer'))],
                              ),
                            ),
                    ),
                    const TextSpan(text: '.'),
                  ],
                ),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
