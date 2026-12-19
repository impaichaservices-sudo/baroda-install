import 'dart:io' show Platform;

import '../app/config.dart';
import '../core/api_client.dart';
import '../core/session_store.dart';
import 'models.dart';

String get _platform => Platform.isIOS ? 'ios' : 'android';

class AuthRepository {
  AuthRepository(this._api, this._session);
  final ApiClient _api;
  final SessionStore _session;

  Future<bool> hasSession() async => await _session.refreshToken() != null;

  /// Inscription : numéro + déclaration 18+. Pas de code SMS.
  Future<SessionResult> register({required String phoneNumber, required bool adultDeclaration}) async {
    final data = await _api.post('/auth/register', {
      'countryCode': AppConfig.defaultCountryCode,
      'phoneNumber': phoneNumber,
      'adultDeclaration': adultDeclaration,
      'installationId': await _session.installationId(),
      'platform': _platform,
    }, public: true);
    await _session.saveTokens(access: data['accessToken'], refresh: data['refreshToken']);
    return SessionResult(recoveryCode: data['recoveryCode'] as String);
  }

  Future<void> login(String phoneNumber) async {
    final data = await _api.post('/auth/login', {
      'countryCode': AppConfig.defaultCountryCode,
      'phoneNumber': phoneNumber,
      'installationId': await _session.installationId(),
    }, public: true);
    await _session.saveTokens(access: data['accessToken'], refresh: data['refreshToken']);
  }

  Future<SessionResult> recover({required String phoneNumber, required String recoveryCode}) async {
    final data = await _api.post('/auth/recover', {
      'countryCode': AppConfig.defaultCountryCode,
      'phoneNumber': phoneNumber,
      'recoveryCode': recoveryCode,
      'installationId': await _session.installationId(),
      'platform': _platform,
    }, public: true);
    await _session.saveTokens(access: data['accessToken'], refresh: data['refreshToken']);
    return SessionResult(recoveryCode: data['recoveryCode'] as String);
  }

  Future<void> logout() async {
    try {
      await _api.post('/auth/logout', null);
    } finally {
      await _session.clearTokens();
    }
  }
}

class ProfileRepository {
  ProfileRepository(this._api);
  final ApiClient _api;

  Future<Me> me() async => Me.fromJson(await _api.get('/me') as Map<String, dynamic>);

  Future<Me> updateProfile({String? pseudonym, String? avatarPreset, String? bio, List<String>? languages}) async {
    final body = <String, dynamic>{
      if (pseudonym != null) 'pseudonym': pseudonym,
      if (avatarPreset != null) 'avatarPreset': avatarPreset,
      if (bio != null) 'bio': bio,
      if (languages != null) 'languages': languages,
    };
    return Me.fromJson(await _api.patch('/me/profile', body) as Map<String, dynamic>);
  }

  Future<Me> setInterests(List<int> ids) async =>
      Me.fromJson(await _api.put('/me/interests', {'interestIds': ids}) as Map<String, dynamic>);

  Future<Me> setConnectionTypes(List<int> ids) async =>
      Me.fromJson(await _api.put('/me/connection-types', {'typeIds': ids}) as Map<String, dynamic>);

  Future<Me> updatePrivacy(Map<String, dynamic> patch) async =>
      Me.fromJson(await _api.patch('/me/privacy', patch) as Map<String, dynamic>);

  Future<void> deleteAccount() => _api.delete('/me');
}

class CatalogRepository {
  CatalogRepository(this._api);
  final ApiClient _api;

  Future<List<InterestCategory>> interests() async => (await _api.get('/interests', public: true) as List)
      .map((e) => InterestCategory.fromJson(e as Map<String, dynamic>))
      .toList();

  Future<List<ConnectionType>> connectionTypes() async => (await _api.get('/connection-types', public: true) as List)
      .map((e) => ConnectionType.fromJson(e as Map<String, dynamic>))
      .toList();

  Future<List<LanguageOption>> languages() async {
    final data = await _api.get('/profile-options', public: true) as Map<String, dynamic>;
    return (data['languages'] as List).map((e) => LanguageOption(e['code'] as String, e['name'] as String)).toList();
  }
}

class DiscoveryRepository {
  DiscoveryRepository(this._api);
  final ApiClient _api;

  Future<List<PublicProfile>> discover({int? typeId, int? interestId, String? language, bool availableOnly = false}) async {
    final params = <String>[
      'limit=10',
      if (typeId != null) 'type=$typeId',
      if (interestId != null) 'interest=$interestId',
      if (language != null) 'language=$language',
      if (availableOnly) 'available=true',
    ].join('&');
    return (await _api.get('/discover?$params') as List)
        .map((e) => PublicProfile.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<PublicProfile> profile(String id) async =>
      PublicProfile.fromJson(await _api.get('/profiles/$id') as Map<String, dynamic>);

  Future<void> pass(String id) => _api.post('/discover/$id/pass', null);

  Future<LikeResult> like(String id) async {
    final data = await _api.post('/discover/$id/like', null) as Map<String, dynamic>;
    final contact = data['contact'];
    return LikeResult(
      mutual: data['mutual'] as bool,
      contact: contact == null ? null : PublicProfile.fromJson(contact as Map<String, dynamic>),
    );
  }
}

class ContactsRepository {
  ContactsRepository(this._api);
  final ApiClient _api;

  Future<List<Contact>> list() async =>
      (await _api.get('/contacts') as List).map((e) => Contact.fromJson(e as Map<String, dynamic>)).toList();

  Future<void> remove(String id) => _api.delete('/contacts/$id');
}

class NotificationsRepository {
  NotificationsRepository(this._api);
  final ApiClient _api;

  Future<List<AppNotification>> list() async => (await _api.get('/notifications') as List)
      .map((e) => AppNotification.fromJson(e as Map<String, dynamic>))
      .toList();

  Future<void> markAllRead() => _api.post('/notifications/read-all', null);
}

class BlockedUser {
  BlockedUser({required this.id, required this.pseudonym, required this.avatarPreset});
  final String id;
  final String pseudonym;
  final String avatarPreset;
}

/// Blocage et signalement : gratuits pour tous.
class SafetyRepository {
  SafetyRepository(this._api);
  final ApiClient _api;

  Future<void> block(String userId) => _api.post('/blocks', {'userId': userId});
  Future<void> unblock(String userId) => _api.delete('/blocks/$userId');

  Future<List<BlockedUser>> blocked() async => (await _api.get('/blocks') as List)
      .map((e) => BlockedUser(
            id: e['id'] as String,
            pseudonym: (e['pseudonym'] as String?) ?? '',
            avatarPreset: e['avatarPreset'] as String,
          ))
      .toList();

  Future<void> report({required String userId, required String reason, String? description, bool alsoBlock = false}) =>
      _api.post('/reports', {
        'userId': userId,
        'reason': reason,
        if (description != null && description.trim().isNotEmpty) 'description': description.trim(),
        'alsoBlock': alsoBlock,
      });
}

/// Appels : aucun historique n'existe ni côté serveur ni dans l'application.
class CallsRepository {
  CallsRepository(this._api);
  final ApiClient _api;

  Future<CallSession> start(String calleeId, {required bool video}) async => CallSession.fromJson(
      await _api.post('/calls', {'calleeId': calleeId, 'kind': video ? 'video' : 'audio'}) as Map<String, dynamic>);

  Future<CallSession> accept(String callId) async =>
      CallSession.fromJson(await _api.post('/calls/$callId/accept', null) as Map<String, dynamic>);

  Future<void> decline(String callId) => _api.post('/calls/$callId/decline', null);
  Future<void> end(String callId) => _api.post('/calls/$callId/end', null);
  Future<void> switchToAudio(String callId) => _api.post('/calls/$callId/switch-audio', null);
}
