import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

class SafetyArgs {
  SafetyArgs({required this.userId, required this.pseudonym, required this.avatarPreset, this.isContact = false});
  final String userId;
  final String pseudonym;
  final String avatarPreset;
  final bool isContact;
}

const _reasons = <(String, String)>[
  ('harassment', 'Harcèlement ou insultes'),
  ('inappropriate_call_behavior', 'Comportement inapproprié pendant un appel'),
  ('fake_profile', 'Faux profil ou usurpation'),
  ('scam', 'Arnaque ou fraude'),
  ('seems_minor', 'Personne qui semble mineure'),
  ('shocking_content', 'Contenu choquant'),
  ('other', 'Autre'),
];

/// Écran 20 — Bloquer ou signaler. La personne signalée n'est jamais prévenue.
class ReportBlockScreen extends ConsumerStatefulWidget {
  const ReportBlockScreen({super.key, required this.args});
  final SafetyArgs args;

  @override
  ConsumerState<ReportBlockScreen> createState() => _ReportBlockScreenState();
}

class _ReportBlockScreenState extends ConsumerState<ReportBlockScreen> {
  String _reason = 'harassment';
  bool _alsoBlock = true;
  bool _busy = false;
  final _description = TextEditingController();

  @override
  void dispose() {
    _description.dispose();
    super.dispose();
  }

  void _done(String message) {
    ref.invalidate(contactsProvider);
    ref.invalidate(blockedUsersProvider);
    showError(context, message);
    // Retour à l'onglet d'où l'on vient : le profil n'est plus visible.
    context.go(widget.args.isContact ? '/contacts' : '/discover');
  }

  Future<void> _run(Future<void> Function() action, String message) async {
    setState(() => _busy = true);
    try {
      await action();
      if (mounted) _done(message);
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _report() => _run(
        () => ref.read(safetyRepositoryProvider).report(
              userId: widget.args.userId,
              reason: _reason,
              description: _description.text,
              alsoBlock: _alsoBlock,
            ),
        'Signalement envoyé. Merci : un modérateur va l’examiner.',
      );

  Future<void> _blockOnly() => _run(
        () => ref.read(safetyRepositoryProvider).block(widget.args.userId),
        '${widget.args.pseudonym} est bloqué(e).',
      );

  Future<void> _removeContact() => _run(
        () => ref.read(contactsRepositoryProvider).remove(widget.args.userId),
        '${widget.args.pseudonym} a été retiré(e) de vos contacts.',
      );

  @override
  Widget build(BuildContext context) {
    final a = widget.args;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bloquer ou signaler', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
      ),
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 12), children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: BarodaColors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFFE9EBF1)),
                ),
                child: Row(children: [
                  AvatarCircle(preset: a.avatarPreset, initials: initialsOf(a.pseudonym), size: 46),
                  const SizedBox(width: 12),
                  Expanded(child: Text(a.pseudonym, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
                  if (a.isContact)
                    TextButton(onPressed: _busy ? null : _removeContact, child: const Text('Supprimer le contact')),
                ]),
              ),
              const SizedBox(height: 18),
              const Text('MOTIF DU SIGNALEMENT',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: BarodaColors.darkText)),
              const SizedBox(height: 8),
              Container(
                decoration: BoxDecoration(
                  color: BarodaColors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFFE9EBF1)),
                ),
                child: Column(children: [
                  for (final (code, label) in _reasons)
                    // ignore: deprecated_member_use
                    RadioListTile<String>(
                      value: code,
                      // ignore: deprecated_member_use
                      groupValue: _reason,
                      // ignore: deprecated_member_use
                      onChanged: (v) => setState(() => _reason = v ?? _reason),
                      title: Text(label, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
                      activeColor: BarodaColors.pinkButton,
                      dense: true,
                    ),
                ]),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _description,
                maxLength: 500,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Que s’est-il passé ? (facultatif)',
                  helperText: 'Les appels ne sont jamais enregistrés : votre description aide le modérateur.',
                  helperMaxLines: 2,
                ),
              ),
              CheckboxListTile(
                value: _alsoBlock,
                onChanged: (v) => setState(() => _alsoBlock = v ?? true),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: EdgeInsets.zero,
                title: const Text('Bloquer aussi cette personne', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
              ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
            child: Column(children: [
              PrimaryButton(label: 'Envoyer le signalement', icon: Icons.flag_outlined, loading: _busy, onPressed: _report),
              const SizedBox(height: 8),
              SecondaryButton(label: 'Bloquer sans signaler', onPressed: _busy ? null : _blockOnly),
              const SizedBox(height: 8),
              const Text('Une personne bloquée ne peut plus vous voir ni vous appeler. Elle n’est pas prévenue.',
                  textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: BarodaColors.darkText)),
            ]),
          ),
        ]),
      ),
    );
  }
}
