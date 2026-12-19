import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';

/// Écran 16 — Notifications. Elles s'effacent automatiquement après quelques jours.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  late final _repo = ref.read(notificationsRepositoryProvider);

  @override
  void initState() {
    super.initState();
    _repo; // lu ici : `ref` n'est plus utilisable dans dispose()
  }

  @override
  void dispose() {
    // Ouvrir l'écran vaut lecture : le point rose de l'accueil disparaît en quittant l'écran.
    _repo.markAllRead().catchError((_) {});
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final notes = ref.watch(notificationsProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
      ),
      body: SafeArea(
        child: notes.when(
          loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
          error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(notificationsProvider)),
          data: (list) => ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 20), children: [
            if (list.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 60),
                child: Text('Aucune notification pour le moment.',
                    textAlign: TextAlign.center, style: TextStyle(color: BarodaColors.darkText)),
              ),
            for (final n in list) Padding(padding: const EdgeInsets.only(bottom: 10), child: _NotificationTile(n)),
            const SizedBox(height: 8),
            const InfoBox(
              icon: Icons.lock_outline_rounded,
              text: 'Les notifications s’effacent automatiquement après 7 jours. Sur l’écran verrouillé, '
                  'elles n’affichent jamais de pseudonyme ni d’information privée.',
            ),
          ]),
        ),
      ),
    );
  }
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile(this.n);
  final AppNotification n;

  String get _time {
    final now = DateTime.now();
    final d = n.createdAt;
    if (d.year == now.year && d.month == now.month && d.day == now.day) {
      return '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
    }
    final diff = now.difference(d).inDays;
    return diff <= 1 ? 'Hier' : 'Il y a $diff j';
  }

  @override
  Widget build(BuildContext context) {
    final (icon, title, body, onTap) = switch (n.type) {
      'mutual_connection' => (
          Icons.favorite_border_rounded,
          'Connexion mutuelle',
          '${n.payload['pseudonym'] ?? 'Quelqu’un'} et vous êtes maintenant connectés. Vous pouvez l’appeler.',
          () => context.go('/contacts'),
        ),
      'security' => (Icons.shield_outlined, 'Sécurité du compte', '${n.payload['message'] ?? ''}', null),
      'app_update' => (Icons.system_update_outlined, 'Mise à jour disponible', '${n.payload['message'] ?? ''}', null),
      _ => (Icons.explore_outlined, 'Nouveaux profils', 'De nouvelles personnes partagent vos centres d’intérêt.',
          () => context.go('/discover')),
    };
    final isMatch = n.type == 'mutual_connection';
    return Material(
      color: BarodaColors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: n.read ? const Color(0xFFE9EBF1) : const Color(0xFFF9B8CC)),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: isMatch ? BarodaColors.pinkSoft : const Color(0xFFE4E7F2),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(icon, color: isMatch ? BarodaColors.pinkText : BarodaColors.deep),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(title, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700))),
                  Text(_time, style: const TextStyle(fontSize: 12, color: BarodaColors.grayText)),
                ]),
                const SizedBox(height: 3),
                Text(body, style: const TextStyle(fontSize: 13, height: 1.45, color: BarodaColors.grayText)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
