import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app/providers.dart';
import 'app/router.dart';
import 'app/theme.dart';
import 'core/screen_guard.dart';

final messengerKey = GlobalKey<ScaffoldMessengerState>();

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final container = ProviderContainer();
  await container.read(pushManagerProvider).init();
  runApp(UncontrolledProviderScope(container: container, child: const BarodaApp()));
}

class BarodaApp extends ConsumerWidget {
  const BarodaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: 'BARODA',
      debugShowCheckedModeBanner: false,
      theme: buildBarodaTheme(),
      routerConfig: ref.watch(routerProvider),
      scaffoldMessengerKey: messengerKey,
      builder: (context, child) => ScreenGuard(messengerKey: messengerKey, child: child ?? const SizedBox.shrink()),
      locale: const Locale('fr'),
      supportedLocales: const [Locale('fr')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
    );
  }
}
