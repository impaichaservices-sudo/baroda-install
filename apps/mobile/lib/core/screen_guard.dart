import 'dart:async';
import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../app/theme.dart';

/// Protection des captures, côté Flutter (section 8).
///  - Android : FLAG_SECURE est posé dans MainActivity.kt (captures et enregistrements donnent une image noire).
///  - iOS : pendant un enregistrement ou une diffusion d'écran, le contenu est masqué ; une capture d'écran
///    déclenche un rappel discret.
///  - Les deux : quand l'app passe en arrière-plan, un écran neutre cache le contenu dans le sélecteur d'apps.
/// Limite assumée : personne ne peut empêcher de filmer l'écran avec un autre appareil.
class ScreenGuard extends StatefulWidget {
  const ScreenGuard({super.key, required this.child, this.messengerKey});
  final Widget child;
  final GlobalKey<ScaffoldMessengerState>? messengerKey;

  @override
  State<ScreenGuard> createState() => _ScreenGuardState();
}

class _ScreenGuardState extends State<ScreenGuard> {
  static const _channel = EventChannel('baroda/screen_capture');
  StreamSubscription<dynamic>? _sub;
  late final AppLifecycleListener _lifecycle;
  bool _captured = false;
  bool _backgrounded = false;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(
      // iOS prend la vignette du sélecteur d'apps dès l'état « inactive » ; sur Android, FLAG_SECURE s'en charge
      // déjà, on ne masque donc qu'en arrière-plan (évite un écran bleu en tirant le volet de notifications).
      onStateChange: (state) => setState(() => _backgrounded = Platform.isIOS
          ? state != AppLifecycleState.resumed
          : state == AppLifecycleState.paused || state == AppLifecycleState.hidden),
    );
    if (Platform.isIOS) {
      _sub = _channel.receiveBroadcastStream().listen(_onEvent, onError: (_) {});
    }
  }

  void _onEvent(dynamic event) {
    if (event is! Map) return;
    if (event['event'] == 'capture') {
      setState(() => _captured = event['active'] == true);
    } else if (event['event'] == 'screenshot') {
      widget.messengerKey?.currentState?.showSnackBar(const SnackBar(
        content: Text('Par respect pour les autres membres, ne partagez pas de captures de BARODA.'),
      ));
    }
  }

  @override
  void dispose() {
    _sub?.cancel();
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final hide = _captured || _backgrounded;
    return Stack(children: [
      widget.child,
      if (hide)
        Positioned.fill(
          child: ColoredBox(
            color: BarodaColors.navy,
            child: SafeArea(
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(32),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(24),
                      child: Image.asset('assets/images/logo.png', width: 88, height: 88, excludeFromSemantics: true),
                    ),
                    if (_captured) ...[
                      const SizedBox(height: 24),
                      const Text(
                        'Enregistrement d’écran détecté.\nLe contenu de BARODA est masqué pour protéger les membres.',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.white, fontSize: 15, height: 1.5, decoration: TextDecoration.none),
                      ),
                    ],
                  ]),
                ),
              ),
            ),
          ),
        ),
    ]);
  }
}
