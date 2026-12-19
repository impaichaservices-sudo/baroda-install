import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';
import '../contacts/contacts_screen.dart';
import 'call_controller.dart';

/// Onglet Appels : contacts disponibles maintenant, puis tous les contacts. Aucun historique d'appels.
class CallsScreen extends ConsumerWidget {
  const CallsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final contacts = ref.watch(contactsProvider);
    final controller = ref.read(callControllerProvider.notifier);
    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          color: BarodaColors.pinkButton,
          onRefresh: () => ref.refresh(contactsProvider.future),
          child: ListView(padding: const EdgeInsets.all(20), children: [
            const Text('Appels', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
            const SizedBox(height: 14),
            const InfoBox(
              dark: true,
              icon: Icons.lock_outline_rounded,
              text: 'Les appels se font en direct uniquement. Aucun historique d’appels n’est conservé.',
            ),
            const SizedBox(height: 18),
            ...contacts.when(
              loading: () => [const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton))],
              error: (e, _) => [RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(contactsProvider))],
              data: (list) {
                if (list.isEmpty) {
                  return [
                    const Text('Vos connexions mutuelles apparaîtront ici. Vous pourrez alors les appeler.',
                        style: TextStyle(color: BarodaColors.darkText)),
                  ];
                }
                final online = list.where((c) => c.online).toList();
                final others = list.where((c) => !c.online).toList();
                Widget tile(Contact c) => Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: ContactTile(contact: c, onCall: (video) => controller.call(c, video: video)),
                    );
                return [
                  if (online.isNotEmpty) ...[
                    const Text('Disponibles maintenant', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 10),
                    for (final c in online) tile(c),
                    const SizedBox(height: 12),
                  ],
                  const Text('Tous mes contacts', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 10),
                  for (final c in others) tile(c),
                ];
              },
            ),
          ]),
        ),
      ),
    );
  }
}
