import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api_client.dart';
import '../core/push.dart';
import '../core/session_store.dart';
import '../data/repositories.dart';
import 'router.dart';

final sessionStoreProvider = Provider<SessionStore>((ref) => SessionStore());

final apiClientProvider = Provider<ApiClient>((ref) {
  return ApiClient(
    ref.watch(sessionStoreProvider),
    // Session expirée et non renouvelable : retour à l'écran de bienvenue.
    onSessionExpired: () => ref.read(routerProvider).go('/welcome'),
  );
});

final authRepositoryProvider =
    Provider((ref) => AuthRepository(ref.watch(apiClientProvider), ref.watch(sessionStoreProvider)));
final profileRepositoryProvider = Provider((ref) => ProfileRepository(ref.watch(apiClientProvider)));
final catalogRepositoryProvider = Provider((ref) => CatalogRepository(ref.watch(apiClientProvider)));

final interestCatalogProvider = FutureProvider((ref) => ref.watch(catalogRepositoryProvider).interests());
final connectionTypesProvider = FutureProvider((ref) => ref.watch(catalogRepositoryProvider).connectionTypes());
final languagesProvider = FutureProvider((ref) => ref.watch(catalogRepositoryProvider).languages());

final discoveryRepositoryProvider = Provider((ref) => DiscoveryRepository(ref.watch(apiClientProvider)));
final contactsRepositoryProvider = Provider((ref) => ContactsRepository(ref.watch(apiClientProvider)));
final notificationsRepositoryProvider = Provider((ref) => NotificationsRepository(ref.watch(apiClientProvider)));

final meProvider = FutureProvider.autoDispose((ref) => ref.watch(profileRepositoryProvider).me());
final contactsProvider = FutureProvider.autoDispose((ref) => ref.watch(contactsRepositoryProvider).list());
final notificationsProvider = FutureProvider.autoDispose((ref) => ref.watch(notificationsRepositoryProvider).list());

final safetyRepositoryProvider = Provider((ref) => SafetyRepository(ref.watch(apiClientProvider)));
final blockedUsersProvider = FutureProvider.autoDispose((ref) => ref.watch(safetyRepositoryProvider).blocked());

final callsRepositoryProvider = Provider((ref) => CallsRepository(ref.watch(apiClientProvider)));

final pushManagerProvider = Provider((ref) => PushManager(ref.watch(apiClientProvider)));
