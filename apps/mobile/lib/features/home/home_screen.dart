import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';

/// Écran 9 — Accueil.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final contacts = ref.watch(contactsProvider).valueOrNull ?? const [];
    final unread = (ref.watch(notificationsProvider).valueOrNull ?? const []).any((n) => !n.read);

    return Scaffold(
      body: SafeArea(
        child: me.when(
          loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
          error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(meProvider)),
          data: (m) => RefreshIndicator(
            color: BarodaColors.pinkButton,
            onRefresh: () async {
              ref.invalidate(contactsProvider);
              ref.invalidate(notificationsProvider);
              ref.invalidate(meProvider);
              await ref.read(meProvider.future);
            },
            child: ListView(padding: const EdgeInsets.all(20), children: [
              Row(children: [
                ClipRRect(
                  borderRadius: BorderRadius.circular(11),
                  child: Image.asset('assets/images/logo.png', width: 40, height: 40, excludeFromSemantics: true),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('Bonjour,', style: TextStyle(fontSize: 13, color: BarodaColors.darkText)),
                    Text(m.pseudonym ?? '', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  ]),
                ),
                Stack(children: [
                  RoundIconButton(
                    icon: Icons.notifications_none_rounded,
                    label: unread ? 'Notifications, nouvelles' : 'Notifications',
                    onPressed: () async {
                      await context.push('/notifications');
                      ref.invalidate(notificationsProvider);
                    },
                  ),
                  if (unread)
                    Positioned(
                      right: 10,
                      top: 9,
                      child: Container(
                        width: 10,
                        height: 10,
                        decoration: BoxDecoration(
                          color: BarodaColors.pink,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2),
                        ),
                      ),
                    ),
                ]),
              ]),
              const SizedBox(height: 20),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(color: BarodaColors.navy, borderRadius: BorderRadius.circular(22)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('AUJOURD’HUI',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: Color(0xFFF7A8C1))),
                  const SizedBox(height: 10),
                  const Text('Des personnes partagent vos centres d’intérêt',
                      style: TextStyle(fontSize: 21, height: 1.3, fontWeight: FontWeight.w800, color: Colors.white)),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    onPressed: () => context.go('/discover'),
                    icon: const Icon(Icons.explore_outlined, size: 18),
                    label: const Text('Découvrir'),
                    style: FilledButton.styleFrom(
                      backgroundColor: BarodaColors.pinkButton,
                      minimumSize: const Size(0, 44),
                      shape: const StadiumBorder(),
                      textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                  ),
                ]),
              ),
              const SizedBox(height: 22),
              Row(children: [
                const Expanded(
                  child: Text('Connexions mutuelles', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
                ),
                TextButton(onPressed: () => context.go('/contacts'), child: const Text('Tout voir')),
              ]),
              const SizedBox(height: 8),
              if (contacts.isEmpty)
                const Text('Vos connexions mutuelles apparaîtront ici.', style: TextStyle(color: BarodaColors.darkText))
              else
                SizedBox(
                  height: 86,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: contacts.length,
                    separatorBuilder: (_, __) => const SizedBox(width: 12),
                    itemBuilder: (_, i) {
                      final c = contacts[i];
                      return SizedBox(
                        width: 66,
                        child: Column(children: [
                          AvatarCircle(preset: c.avatarPreset, initials: initialsOf(c.pseudonym), size: 58),
                          const SizedBox(height: 6),
                          Text(c.pseudonym,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                        ]),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 22),
              const Text('Vos centres d’intérêt', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800)),
              const SizedBox(height: 10),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final i in m.interests)
                  ActionChip(
                    label: Text(i.name),
                    backgroundColor: BarodaColors.white,
                    side: const BorderSide(color: BarodaColors.border),
                    shape: const StadiumBorder(),
                    onPressed: () => context.go('/discover'),
                  ),
              ]),
            ]),
          ),
        ),
      ),
    );
  }
}
