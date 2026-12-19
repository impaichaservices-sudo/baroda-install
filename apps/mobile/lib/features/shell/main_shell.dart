import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/realtime.dart';
import '../../data/models.dart';
import '../calls/call_controller.dart';
import '../match/mutual_match_screen.dart';

/// Barre de navigation inférieure : Accueil, Découvrir, Contacts, Appels, Profil (section 11).
/// Ouvre aussi le temps réel (sonnerie, connexion mutuelle) et enregistre les jetons de notification.
class MainShell extends ConsumerStatefulWidget {
  const MainShell({super.key, required this.shell});
  final StatefulNavigationShell shell;

  @override
  ConsumerState<MainShell> createState() => _MainShellState();
}

class _MainShellState extends ConsumerState<MainShell> with WidgetsBindingObserver {
  StreamSubscription<RealtimeEvent>? _sub;

  static const _items = [
    (Icons.home_outlined, Icons.home_rounded, 'Accueil'),
    (Icons.explore_outlined, Icons.explore, 'Découvrir'),
    (Icons.people_outline_rounded, Icons.people_rounded, 'Contacts'),
    (Icons.call_outlined, Icons.call, 'Appels'),
    (Icons.person_outline_rounded, Icons.person_rounded, 'Profil'),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    final realtime = ref.read(realtimeProvider);
    ref.read(callControllerProvider); // écoute les appels entrants dès l'ouverture
    realtime.connect();
    ref.read(pushManagerProvider).registerTokens();
    _sub = realtime.events.listen(_onEvent);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) ref.read(realtimeProvider).connect();
  }

  void _onEvent(RealtimeEvent e) {
    switch (e.name) {
      case 'match.created':
        ref.invalidate(contactsProvider);
        ref.invalidate(notificationsProvider);
        final contact = e.data['contact'];
        if (contact is Map && mounted) {
          context.push('/match', extra: MatchArgs(contact: PublicProfile.fromJson(Map<String, dynamic>.from(contact))));
        }
      case 'contact.removed':
        ref.invalidate(contactsProvider);
      default:
        break;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final shell = widget.shell;
    return Scaffold(
      body: shell,
      bottomNavigationBar: NavigationBarTheme(
        data: NavigationBarThemeData(
          backgroundColor: BarodaColors.white,
          indicatorColor: BarodaColors.pinkSoft,
          labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
                fontSize: 11,
                fontWeight: s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w600,
                color: s.contains(WidgetState.selected) ? BarodaColors.pinkText : BarodaColors.grayText,
              )),
          iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(
                color: s.contains(WidgetState.selected) ? BarodaColors.pinkText : BarodaColors.grayText,
              )),
        ),
        child: NavigationBar(
          height: 68,
          selectedIndex: shell.currentIndex,
          onDestinationSelected: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
          destinations: [
            for (final (icon, selected, label) in _items)
              NavigationDestination(icon: Icon(icon), selectedIcon: Icon(selected), label: label),
          ],
        ),
      ),
    );
  }
}
