import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import 'phone_field.dart';
import 'recovery_code_screen.dart';

/// Récupération du compte sur un nouveau téléphone : numéro + code de récupération.
/// Un nouveau code est ensuite affiché (l'ancien ne fonctionne plus).
class RecoverScreen extends ConsumerStatefulWidget {
  const RecoverScreen({super.key, this.initialPhone});
  final String? initialPhone;

  @override
  ConsumerState<RecoverScreen> createState() => _RecoverScreenState();
}

class _RecoverScreenState extends ConsumerState<RecoverScreen> {
  final _form = GlobalKey<FormState>();
  late final _phone = TextEditingController(text: widget.initialPhone);
  final _code = TextEditingController();
  bool _loading = false;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      final result =
          await ref.read(authRepositoryProvider).recover(phoneNumber: _phone.text, recoveryCode: _code.text);
      if (!mounted) return;
      context.go('/recovery-code', extra: RecoveryCodeArgs(code: result.recoveryCode!, nextRoute: '/splash'));
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Form(
          key: _form,
          child: Column(children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 12, 24, 16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  RoundIconButton(icon: Icons.chevron_left_rounded, label: 'Retour', onPressed: () => context.pop()),
                  const SizedBox(height: 20),
                  Text('Retrouver mon compte', style: Theme.of(context).textTheme.headlineMedium),
                  const SizedBox(height: 10),
                  Text('Utilisez le code de récupération reçu lors de votre inscription.',
                      style: Theme.of(context).textTheme.bodyLarge),
                  const SizedBox(height: 22),
                  PhoneField(controller: _phone),
                  const SizedBox(height: 18),
                  TextFormField(
                    controller: _code,
                    textCapitalization: TextCapitalization.characters,
                    inputFormatters: [
                      FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9\- ]')),
                      LengthLimitingTextInputFormatter(24),
                    ],
                    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, letterSpacing: 1.5),
                    decoration: const InputDecoration(labelText: 'Code de récupération', hintText: 'ABCD-EFGH-JKLM-NPQR'),
                    validator: (v) => (v ?? '').replaceAll(RegExp(r'[^A-Za-z0-9]'), '').length == 16
                        ? null
                        : 'Le code contient 16 caractères.',
                  ),
                  const SizedBox(height: 18),
                  const InfoBox(
                    icon: Icons.lock_outline_rounded,
                    text: 'Votre ancien téléphone sera déconnecté. Code perdu ? Contactez l’assistance BARODA.',
                  ),
                ]),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: PrimaryButton(label: 'Retrouver mon compte', loading: _loading, onPressed: _submit),
            ),
          ]),
        ),
      ),
    );
  }
}
