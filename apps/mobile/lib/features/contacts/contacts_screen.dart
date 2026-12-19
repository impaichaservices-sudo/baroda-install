import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';
import '../calls/call_controller.dart';
import '../safety/report_block_screen.dart';

/// Écran 13 — Mes contacts : uniquement les connexions mutuelles, sans aucun historique d'échanges.
class ContactsScreen extends ConsumerStatefulWidget {
  const ContactsScreen({super.key});

  @override
  ConsumerState<ContactsScreen> createState() => _ContactsScreenState();
}

class _ContactsScreenState extends ConsumerState<ContactsScreen> {
  String _query = '';

  Future<void> _remove(Contact c) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Supprimer ${c.pseudonym} ?'),
        content: const Text('Vous disparaîtrez aussi de ses contacts. Vous ne pourrez plus vous appeler.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Supprimer', style: TextStyle(color: BarodaColors.pinkText, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(contactsRepositoryProvider).remove(c.id);
      ref.invalidate(contactsProvider);
      if (mounted) showError(context, '${c.pseudonym} a été retiré de vos contacts.');
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    }
  }

  void _options(Contact c) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(
            leading: const Icon(Icons.person_remove_outlined, color: BarodaColors.deep),
            title: const Text('Supprimer la connexion'),
            onTap: () {
              Navigator.pop(ctx);
              _remove(c);
            },
          ),
          ListTile(
            leading: const Icon(Icons.flag_outlined, color: BarodaColors.deep),
            title: const Text('Bloquer ou signaler'),
            onTap: () {
              Navigator.pop(ctx);
              context.push(
                '/safety',
                extra: SafetyArgs(userId: c.id, pseudonym: c.pseudonym, avatarPreset: c.avatarPreset, isContact: true),
              );
            },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final contacts = ref.watch(contactsProvider);
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          color: BarodaColors.pinkButton,
          onRefresh: () => ref.refresh(contactsProvider.future),
          child: contacts.when(
            loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
            error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(contactsProvider)),
            data: (list) {
              final filtered = list.where((c) => c.pseudonym.toLowerCase().contains(_query)).toList();
              return ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 20), children: [
                const Text('Mes contacts', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
                Text(
                  list.length == 1 ? '1 connexion mutuelle' : '${list.length} connexions mutuelles',
                  style: const TextStyle(fontSize: 14, color: BarodaColors.darkText),
                ),
                const SizedBox(height: 14),
                if (list.isNotEmpty)
                  TextField(
                    onChanged: (v) => setState(() => _query = v.trim().toLowerCase()),
                    decoration: const InputDecoration(
                      hintText: 'Rechercher un pseudonyme',
                      prefixIcon: Icon(Icons.search_rounded),
                      contentPadding: EdgeInsets.symmetric(vertical: 12),
                    ),
                  ),
                const SizedBox(height: 12),
                if (list.isEmpty)
                  const Padding(
                    padding: EdgeInsets.only(top: 60),
                    child: Column(children: [
                      Icon(Icons.people_outline_rounded, size: 44, color: BarodaColors.deep),
                      SizedBox(height: 12),
                      Text('Pas encore de connexion mutuelle.',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                      SizedBox(height: 6),
                      Text('Manifestez votre intérêt dans Découvrir : si c’est réciproque, la personne apparaîtra ici.',
                          textAlign: TextAlign.center, style: TextStyle(color: BarodaColors.darkText)),
                    ]),
                  ),
                for (final c in filtered)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: ContactTile(
                      contact: c,
                      onMore: () => _options(c),
                      onCall: (video) => ref.read(callControllerProvider.notifier).call(c, video: video),
                    ),
                  ),
                const SizedBox(height: 8),
                const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(Icons.lock_outline_rounded, size: 16, color: BarodaColors.darkText),
                  SizedBox(width: 8),
                  Expanded(
                    child: Text('Seules les connexions mutuelles apparaissent ici. Aucun historique d’échanges n’est conservé.',
                        style: TextStyle(fontSize: 12.5, height: 1.45, color: BarodaColors.darkText)),
                  ),
                ]),
              ]);
            },
          ),
        ),
      ),
    );
  }
}

/// Ligne de contact : pseudonyme, intérêts communs, présence (si autorisée), boutons d'appel audio et vidéo.
class ContactTile extends StatelessWidget {
  const ContactTile({super.key, required this.contact, required this.onCall, this.onMore});
  final Contact contact;
  final void Function(bool video) onCall;
  final VoidCallback? onMore;

  @override
  Widget build(BuildContext context) {
    final c = contact;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: BarodaColors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE9EBF1)),
      ),
      child: Row(children: [
        Stack(children: [
          AvatarCircle(preset: c.avatarPreset, initials: initialsOf(c.pseudonym), size: 50),
          if (c.online)
            Positioned(
              right: 0,
              bottom: 0,
              child: Semantics(
                label: 'En ligne',
                child: Container(
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    color: BarodaColors.pink,
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white, width: 2),
                  ),
                ),
              ),
            ),
        ]),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(c.pseudonym, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
            const SizedBox(height: 2),
            Text(
              c.commonInterests.isEmpty ? (c.availabilityNote ?? 'Connexion mutuelle') : c.commonInterests.join(' · '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 12.5, color: BarodaColors.grayText),
            ),
          ]),
        ),
        _CallButton(icon: Icons.call_outlined, label: 'Appel audio ${c.pseudonym}', onTap: () => onCall(false)),
        const SizedBox(width: 6),
        _CallButton(
          icon: Icons.videocam_outlined,
          label: 'Appel vidéo ${c.pseudonym}',
          primary: true,
          onTap: c.acceptVideo ? () => onCall(true) : null,
        ),
        if (onMore != null)
          IconButton(
            tooltip: 'Options pour ${c.pseudonym}',
            onPressed: onMore,
            icon: const Icon(Icons.more_horiz_rounded, color: BarodaColors.grayText),
          )
        else
          const SizedBox(width: 8),
      ]),
    );
  }
}

class _CallButton extends StatelessWidget {
  const _CallButton({required this.icon, required this.label, required this.onTap, this.primary = false});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      excludeSemantics: true,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Container(
          width: 42,
          height: 42,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: primary ? (enabled ? BarodaColors.pinkButton : const Color(0xFFF0A3BC)) : BarodaColors.grayBg,
          ),
          child: Icon(icon, size: 19, color: primary ? Colors.white : BarodaColors.navy),
        ),
      ),
    );
  }
}
