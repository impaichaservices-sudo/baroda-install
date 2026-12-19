// Configuration Firebase de l'application BARODA (projet baroda-76045).
// Ces valeurs identifient l'application auprès de Firebase : elles ne sont pas secrètes
// (elles figurent dans toute application publiée). La clé du serveur, elle, n'est jamais ici.
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

class DefaultFirebaseOptions {
  /// Options pour la plateforme courante, ou null si elle n'est pas encore configurée (iPhone : à venir).
  static FirebaseOptions? get currentPlatform {
    if (kIsWeb) return null;
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      default:
        return null;
    }
  }

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyCF43CWcK7nkbt_WC_DRnBQx4vfLxPFwGI',
    appId: '1:424805101334:android:d8e42dd4e9f829a6a76a37',
    messagingSenderId: '424805101334',
    projectId: 'baroda-76045',
    storageBucket: 'baroda-76045.firebasestorage.app',
  );
}
