import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// Utilisateurs bloqués. Débloquer ne recrée pas la connexion : il faudra deux nouveaux cœurs.
class BlockedUsersScreen extends ConsumerWidget {
  const BlockedUsersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final blocked = ref.watch(blockedUsersProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Utilisateurs bloqués', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
      ),
      body: SafeArea(
        child: blocked.when(
          loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
          error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(blockedUsersProvider)),
          data: (list) => ListView(padding: const EdgeInsets.all(20), children: [
            if (list.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 40),
                child: Text('Vous n’avez bloqué personne.',
                    textAlign: TextAlign.center, style: TextStyle(color: BarodaColors.darkText)),
              ),
            for (final u in list)
              Container(
                margin: const EdgeInsets.only(bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: BarodaColors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFFE9EBF1)),
                ),
                child: Row(children: [
                  AvatarCircle(preset: u.avatarPreset, initials: initialsOf(u.pseudonym), size: 44),
                  const SizedBox(width: 12),
                  Expanded(child: Text(u.pseudonym, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700))),
                  TextButton(
                    onPressed: () async {
                      try {
                        await ref.read(safetyRepositoryProvider).unblock(u.id);
                        ref.invalidate(blockedUsersProvider);
                      } on ApiException catch (e) {
                        if (context.mounted) showError(context, e);
                      }
                    },
                    child: const Text('Débloquer'),
                  ),
                ]),
              ),
            const SizedBox(height: 8),
            const InfoBox(
              icon: Icons.info_outline_rounded,
              text: 'Débloquer ne recrée pas la connexion. Pour vous appeler à nouveau, il faudra deux nouveaux cœurs.',
            ),
          ]),
        ),
      ),
    );
  }
}
