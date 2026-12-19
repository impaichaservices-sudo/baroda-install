import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import 'phone_field.dart';

/// Connexion sur un téléphone déjà utilisé avec ce compte. Sinon : code de récupération.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _phone = TextEditingController();
  bool _loading = false;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _loading = true);
    try {
      await ref.read(authRepositoryProvider).login(_phone.text);
      if (mounted) context.go('/splash');
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.statusCode == 401) {
        context.push('/recover', extra: _phone.text);
      } else {
        showError(context, e);
      }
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
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 12, 24, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              RoundIconButton(icon: Icons.chevron_left_rounded, label: 'Retour', onPressed: () => context.pop()),
              const SizedBox(height: 20),
              Text('Se connecter', style: Theme.of(context).textTheme.headlineMedium),
              const SizedBox(height: 10),
              Text('Saisissez le numéro de votre compte.', style: Theme.of(context).textTheme.bodyLarge),
              const SizedBox(height: 22),
              PhoneField(controller: _phone, onSubmitted: _submit),
              const SizedBox(height: 12),
              TextButton(
                onPressed: () => context.push('/recover', extra: _phone.text),
                child: const Text('Nouveau téléphone ? Utiliser mon code de récupération'),
              ),
              const Spacer(),
              PrimaryButton(label: 'Se connecter', loading: _loading, onPressed: _submit),
            ]),
          ),
        ),
      ),
    );
  }
}
