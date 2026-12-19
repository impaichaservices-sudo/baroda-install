import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/calls/call_screen.dart';
import '../features/calls/calls_screen.dart';
import '../features/calls/incoming_call_screen.dart';
import '../features/contacts/contacts_screen.dart';
import '../features/discover/discover_screen.dart';
import '../features/discover/profile_details_screen.dart';
import '../features/home/home_screen.dart';
import '../features/match/mutual_match_screen.dart';
import '../features/notifications/notifications_screen.dart';
import '../features/onboarding/login_screen.dart';
import '../features/onboarding/phone_screen.dart';
import '../features/onboarding/recover_screen.dart';
import '../features/onboarding/recovery_code_screen.dart';
import '../features/onboarding/splash_screen.dart';
import '../features/onboarding/welcome_screen.dart';
import '../features/profile/connection_type_screen.dart';
import '../features/profile/create_profile_screen.dart';
import '../features/profile/interests_screen.dart';
import '../features/profile/my_profile_screen.dart';
import '../features/profile/privacy_screen.dart';
import '../features/safety/blocked_users_screen.dart';
import '../features/safety/report_block_screen.dart';
import '../features/settings/help_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/shell/main_shell.dart';

/// Parcours d'inscription (4 étapes) : numéro + 18+ → profil → centres d'intérêt → type de connexion,
/// puis confidentialité et accès à l'application (barre de navigation à 5 onglets).
final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/splash',
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/welcome', builder: (_, __) => const WelcomeScreen()),
      GoRoute(path: '/register', builder: (_, __) => const PhoneScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/recover', builder: (_, state) => RecoverScreen(initialPhone: state.extra as String?)),
      GoRoute(
        path: '/recovery-code',
        builder: (_, state) => RecoveryCodeScreen(args: state.extra as RecoveryCodeArgs),
      ),
      GoRoute(path: '/onboarding/profile', builder: (_, __) => const CreateProfileScreen()),
      GoRoute(path: '/onboarding/interests', builder: (_, __) => const InterestsScreen()),
      GoRoute(path: '/onboarding/types', builder: (_, __) => const ConnectionTypeScreen()),
      GoRoute(path: '/onboarding/privacy', builder: (_, __) => const PrivacyScreen(onboarding: true)),
      GoRoute(path: '/settings/privacy', builder: (_, __) => const PrivacyScreen(onboarding: false)),
      GoRoute(path: '/profile/:id', builder: (_, state) => ProfileDetailsScreen(profileId: state.pathParameters['id']!)),
      GoRoute(path: '/match', builder: (_, state) => MutualMatchScreen(args: state.extra as MatchArgs)),
      GoRoute(path: '/notifications', builder: (_, __) => const NotificationsScreen()),
      GoRoute(path: '/safety', builder: (_, state) => ReportBlockScreen(args: state.extra as SafetyArgs)),
      GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
      GoRoute(path: '/settings/blocked', builder: (_, __) => const BlockedUsersScreen()),
      GoRoute(path: '/help', builder: (_, __) => const HelpScreen()),
      GoRoute(path: '/call', builder: (_, __) => const CallScreen()),
      GoRoute(path: '/call/incoming', builder: (_, __) => const IncomingCallScreen()),
      StatefulShellRoute.indexedStack(
        builder: (_, __, shell) => MainShell(shell: shell),
        branches: [
          StatefulShellBranch(routes: [GoRoute(path: '/home', builder: (_, __) => const HomeScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/discover', builder: (_, __) => const DiscoverScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/contacts', builder: (_, __) => const ContactsScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/calls', builder: (_, __) => const CallsScreen())]),
          StatefulShellBranch(routes: [GoRoute(path: '/me', builder: (_, __) => const MyProfileScreen())]),
        ],
      ),
    ],
  );
});
