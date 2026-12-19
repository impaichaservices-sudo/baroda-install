import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import '../calls/call_controller.dart';

/// Écran 18 — Paramètres.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  Future<void> _deleteAccount(BuildContext context, WidgetRef ref) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Supprimer mon compte ?'),
        content: const Text(
            'Votre profil, vos contacts et vos données seront effacés définitivement. Cette action est irréversible.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Supprimer définitivement',
                style: TextStyle(color: BarodaColors.pinkText, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(profileRepositoryProvider).deleteAccount();
      ref.read(realtimeProvider).disconnect();
      await ref.read(sessionStoreProvider).clearTokens();
      if (context.mounted) context.go('/welcome');
    } on ApiException catch (e) {
      if (context.mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final phone = ref.watch(meProvider).valueOrNull?.phoneMasked ?? '';
    return Scaffold(
      appBar: AppBar(
        title: const Text('Paramètres', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
      ),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 20), children: [
          _Group('Compte', [
            _Row(Icons.smartphone_rounded, 'Numéro de téléphone', subtitle: phone),
            _Row(Icons.key_rounded, 'Code de récupération',
                subtitle: 'Gardez-le pour changer de téléphone',
                onTap: () => showDialog<void>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: const Text('Code de récupération'),
                        content: const Text(
                            'Pour votre sécurité, le code n’est affiché qu’une fois, à l’inscription. Un nouveau code est affiché '
                            'chaque fois que vous l’utilisez pour retrouver votre compte. Code perdu : contactez l’assistance.'),
                        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Compris'))],
                      ),
                    )),
          ]),
          _Group('Confidentialité et sécurité', [
            _Row(Icons.lock_outline_rounded, 'Confidentialité',
                subtitle: 'Visibilité, zone, disponibilité, vidéo', onTap: () => context.push('/settings/privacy')),
            _Row(Icons.block_rounded, 'Utilisateurs bloqués', onTap: () => context.push('/settings/blocked')),
          ]),
          _Group('Profil', [
            _Row(Icons.interests_outlined, 'Centres d’intérêt et recherche', onTap: () => context.push('/onboarding/interests')),
          ]),
          _Group('Assistance', [
            _Row(Icons.help_outline_rounded, 'Aide, conditions et confidentialité', onTap: () => context.push('/help')),
          ]),
          const SizedBox(height: 8),
          Container(
            decoration: BoxDecoration(
              color: BarodaColors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFE9EBF1)),
            ),
            child: Column(children: [
              _Row(Icons.logout_rounded, 'Se déconnecter', danger: true, onTap: () async {
                ref.read(realtimeProvider).disconnect();
                await ref.read(authRepositoryProvider).logout();
                if (context.mounted) context.go('/welcome');
              }),
              _Row(Icons.delete_outline_rounded, 'Supprimer mon compte et mes données',
                  danger: true, last: true, onTap: () => _deleteAccount(context, ref)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Group extends StatelessWidget {
  const _Group(this.title, this.rows);
  final String title;
  final List<_Row> rows;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 8),
          child: Text(title.toUpperCase(),
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: BarodaColors.darkText)),
        ),
        Container(
          decoration: BoxDecoration(
            color: BarodaColors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFE9EBF1)),
          ),
          child: Column(children: [
            for (var i = 0; i < rows.length; i++) i == rows.length - 1 ? rows[i].asLast() : rows[i],
          ]),
        ),
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.icon, this.title, {this.subtitle, this.onTap, this.danger = false, this.last = false});
  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;
  final bool danger;
  final bool last;

  _Row asLast() => _Row(icon, title, subtitle: subtitle, onTap: onTap, danger: danger, last: true);

  @override
  Widget build(BuildContext context) {
    final color = danger ? BarodaColors.pinkText : BarodaColors.navy;
    return Container(
      decoration: BoxDecoration(border: last ? null : const Border(bottom: BorderSide(color: Color(0xFFEEF0F4)))),
      child: ListTile(
        leading: Icon(icon, color: danger ? BarodaColors.pinkText : BarodaColors.deep),
        title: Text(title, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: color)),
        subtitle: subtitle == null ? null : Text(subtitle!, style: const TextStyle(fontSize: 12.5, color: BarodaColors.grayText)),
        trailing: onTap == null || danger ? null : const Icon(Icons.chevron_right_rounded, color: Color(0xFF9AA1B5)),
        onTap: onTap,
      ),
    );
  }
}
