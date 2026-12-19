import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_callkit_incoming/entities/entities.dart';
import '../firebase_options.dart';
import 'package:flutter_callkit_incoming/flutter_callkit_incoming.dart';

import 'api_client.dart';

/// Notifications push (Firebase Cloud Messaging) et sonnerie native des appels.
///  - Android : un message « data » prioritaire ouvre l'écran d'appel natif plein écran.
///  - iPhone : la sonnerie arrive par PushKit (voir ios/Runner/AppDelegate.swift) et s'affiche avec CallKit.
/// Si Firebase n'est pas encore configuré (`flutterfire configure`), l'application fonctionne sans push :
/// les appels sonnent seulement quand l'application est ouverte.
class PushManager {
  PushManager(this._api);
  final ApiClient _api;
  bool _ready = false;

  Future<void> init() async {
    try {
      final options = DefaultFirebaseOptions.currentPlatform;
      if (options == null) throw StateError('plateforme non configurée');
      await Firebase.initializeApp(options: options);
      _ready = true;
    } catch (e) {
      debugPrint('Firebase non configuré : notifications push désactivées ($e)');
      return;
    }
    FirebaseMessaging.onBackgroundMessage(firebaseBackgroundHandler);
    FirebaseMessaging.onMessage.listen((m) => handleData(m.data));
    await FirebaseMessaging.instance.requestPermission(alert: true, badge: true, sound: true);
    // Android 14+ : autorisation d'afficher l'appel en plein écran.
    if (Platform.isAndroid) await FlutterCallkitIncoming.requestFullIntentPermission();
  }

  /// Envoie au serveur les jetons de l'appareil (après connexion).
  Future<void> registerTokens() async {
    if (!_ready) return;
    try {
      final push = await FirebaseMessaging.instance.getToken();
      final voip = Platform.isIOS ? await FlutterCallkitIncoming.getDevicePushTokenVoIP() as String? : null;
      await _api.put('/me/devices', {
        if (push != null) 'pushToken': push,
        if (voip != null && voip.isNotEmpty) 'voipToken': voip,
      });
      FirebaseMessaging.instance.onTokenRefresh.listen((t) => _api.put('/me/devices', {'pushToken': t}).catchError((_) {}));
    } catch (e) {
      debugPrint('Jetons push non enregistrés : $e');
    }
  }
}

/// Reçu même application fermée (Android). Doit rester une fonction de premier niveau.
@pragma('vm:entry-point')
Future<void> firebaseBackgroundHandler(RemoteMessage message) async {
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  await handleData(message.data);
}

Future<void> handleData(Map<String, dynamic> data) async {
  switch (data['type']) {
    case 'call':
      final video = data['kind'] == 'video';
      await FlutterCallkitIncoming.showCallkitIncoming(CallKitParams(
        id: data['callId'] as String,
        nameCaller: data['callerPseudonym'] as String? ?? 'BARODA',
        appName: 'BARODA',
        handle: video ? 'Appel vidéo BARODA' : 'Appel audio BARODA',
        type: video ? 1 : 0,
        duration: 45000,
        textAccept: 'Accepter',
        textDecline: 'Refuser',
        extra: <String, dynamic>{'kind': data['kind'], 'callerId': data['callerId']},
        missedCallNotification: const NotificationParams(showNotification: false),
        android: const AndroidParams(
          isCustomNotification: true,
          isShowLogo: false,
          backgroundColor: '#10172F',
          actionColor: '#E0185A',
          ringtonePath: 'system_ringtone_default',
          incomingCallNotificationChannelName: 'Appels entrants',
          isShowFullLockedScreen: true,
        ),
        ios: const IOSParams(handleType: 'generic', supportsVideo: true, maximumCallGroups: 1, maximumCallsPerCallGroup: 1),
      ));
    case 'call_cancelled':
      await FlutterCallkitIncoming.endCall(data['callId'] as String);
    default:
      break; // connexion mutuelle : la notification système s'affiche d'elle-même
  }
}
