import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';

/// Jetons et identifiant d'installation, gardés dans le coffre sécurisé du téléphone
/// (Keychain sur iOS, Keystore sur Android). Rien de tout cela n'est écrit en clair.
class SessionStore {
  SessionStore([FlutterSecureStorage? storage])
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
            );

  final FlutterSecureStorage _storage;
  static const _kInstallation = 'installation_id';
  static const _kAccess = 'access_token';
  static const _kRefresh = 'refresh_token';

  String? _accessCache;

  /// Identifiant aléatoire créé à la première ouverture : c'est lui qui « reconnaît » le téléphone
  /// puisque l'inscription se fait sans code SMS.
  Future<String> installationId() async {
    final existing = await _storage.read(key: _kInstallation);
    if (existing != null) return existing;
    final id = const Uuid().v4();
    await _storage.write(key: _kInstallation, value: id);
    return id;
  }

  Future<String?> accessToken() async => _accessCache ??= await _storage.read(key: _kAccess);
  Future<String?> refreshToken() => _storage.read(key: _kRefresh);

  Future<void> saveTokens({required String access, required String refresh}) async {
    _accessCache = access;
    await _storage.write(key: _kAccess, value: access);
    await _storage.write(key: _kRefresh, value: refresh);
  }

  /// Déconnexion : les jetons sont effacés, l'identifiant d'installation est gardé.
  Future<void> clearTokens() async {
    _accessCache = null;
    await _storage.delete(key: _kAccess);
    await _storage.delete(key: _kRefresh);
  }
}
