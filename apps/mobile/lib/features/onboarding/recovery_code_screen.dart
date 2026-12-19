import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../app/theme.dart';
import '../../widgets/common.dart';

class RecoveryCodeArgs {
  RecoveryCodeArgs({required this.code, required this.nextRoute});
  final String code;
  final String nextRoute;
}

/// Code de récupération, affiché une seule fois. Sans code SMS, c'est le seul moyen
/// de retrouver son compte sur un nouveau téléphone.
class RecoveryCodeScreen extends StatefulWidget {
  const RecoveryCodeScreen({super.key, required this.args});
  final RecoveryCodeArgs args;

  @override
  State<RecoveryCodeScreen> createState() => _RecoveryCodeScreenState();
}

class _RecoveryCodeScreenState extends State<RecoveryCodeScreen> {
  bool _saved = false;

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 32, 24, 24),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(color: BarodaColors.navy, borderRadius: BorderRadius.circular(20)),
                child: const Icon(Icons.key_rounded, color: Colors.white, size: 30),
              ),
              const SizedBox(height: 18),
              Text('Gardez votre code de récupération', style: Theme.of(context).textTheme.headlineMedium),
              const SizedBox(height: 10),
              Text(
                'Il vous permettra de retrouver votre compte si vous changez de téléphone. '
                'Notez-le sur papier : il ne sera plus jamais affiché.',
                style: Theme.of(context).textTheme.bodyLarge,
              ),
              const SizedBox(height: 24),
              Semantics(
                label: 'Code de récupération ${widget.args.code.split('').join(' ')}',
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(vertical: 22),
                  decoration: BoxDecoration(
                    color: BarodaColors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(color: BarodaColors.pinkButton, width: 2),
                  ),
                  child: SelectableText(
                    widget.args.code,
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 2, fontFamily: 'monospace'),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextButton.icon(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: widget.args.code));
                  if (context.mounted) showError(context, 'Code copié. Collez-le dans un endroit sûr.');
                },
                icon: const Icon(Icons.copy_rounded, color: BarodaColors.pinkText),
                label: const Text('Copier le code',
                    style: TextStyle(color: BarodaColors.pinkText, fontWeight: FontWeight.w700)),
              ),
              const Spacer(),
              CheckboxListTile(
                value: _saved,
                onChanged: (v) => setState(() => _saved = v ?? false),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: EdgeInsets.zero,
                title: const Text('J’ai noté mon code dans un endroit sûr',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
              ),
              const SizedBox(height: 8),
              PrimaryButton(label: 'Continuer', onPressed: _saved ? () => context.go(widget.args.nextRoute) : null),
            ]),
          ),
        ),
      ),
    );
  }
}
