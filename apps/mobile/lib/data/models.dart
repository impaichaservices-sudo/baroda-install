/// Modèles renvoyés par l'API. Aucun ne contient d'âge, de date de naissance ni de numéro en clair.

class InterestCategory {
  InterestCategory({required this.id, required this.name, required this.interests});
  final int id;
  final String name;
  final List<Interest> interests;

  factory InterestCategory.fromJson(Map<String, dynamic> j) => InterestCategory(
        id: j['id'] as int,
        name: j['name'] as String,
        interests: (j['interests'] as List).map((e) => Interest.fromJson(e as Map<String, dynamic>)).toList(),
      );
}

class Interest {
  Interest({required this.id, required this.name});
  final int id;
  final String name;
  factory Interest.fromJson(Map<String, dynamic> j) => Interest(id: j['id'] as int, name: j['name'] as String);
}

class ConnectionType {
  ConnectionType({required this.id, required this.slug, required this.name});
  final int id;
  final String slug;
  final String name;
  factory ConnectionType.fromJson(Map<String, dynamic> j) =>
      ConnectionType(id: j['id'] as int, slug: j['slug'] as String, name: j['name'] as String);
}

class LanguageOption {
  LanguageOption(this.code, this.name);
  final String code;
  final String name;
}

class Privacy {
  Privacy({
    required this.discoverable,
    required this.showAvailability,
    required this.useLocation,
    required this.regionLabel,
    required this.acceptVideo,
    required this.photoAfterMatch,
  });
  final bool discoverable;
  final bool showAvailability;
  final bool useLocation;
  final String? regionLabel;
  final bool acceptVideo;
  final bool photoAfterMatch;

  factory Privacy.fromJson(Map<String, dynamic> j) => Privacy(
        discoverable: j['discoverable'] as bool,
        showAvailability: j['showAvailability'] as bool,
        useLocation: j['useLocation'] as bool,
        regionLabel: j['regionLabel'] as String?,
        acceptVideo: j['acceptVideo'] as bool,
        photoAfterMatch: j['photoAfterMatch'] as bool,
      );
}

class Me {
  Me({
    required this.id,
    required this.phoneMasked,
    required this.onboardingComplete,
    required this.pseudonym,
    required this.avatarPreset,
    required this.bio,
    required this.languages,
    required this.privacy,
    required this.interests,
    required this.connectionTypes,
  });
  final String id;
  final String phoneMasked;
  final bool onboardingComplete;
  final String? pseudonym;
  final String avatarPreset;
  final String? bio;
  final List<String> languages;
  final Privacy privacy;
  final List<Interest> interests;
  final List<Interest> connectionTypes;

  factory Me.fromJson(Map<String, dynamic> j) {
    final p = j['profile'] as Map<String, dynamic>;
    return Me(
      id: j['id'] as String,
      phoneMasked: j['phoneMasked'] as String,
      onboardingComplete: j['onboardingComplete'] as bool,
      pseudonym: p['pseudonym'] as String?,
      avatarPreset: p['avatarPreset'] as String,
      bio: p['bio'] as String?,
      languages: (p['languages'] as List).cast<String>(),
      privacy: Privacy.fromJson(j['privacy'] as Map<String, dynamic>),
      interests: (j['interests'] as List).map((e) => Interest.fromJson(e as Map<String, dynamic>)).toList(),
      connectionTypes: (j['connectionTypes'] as List).map((e) => Interest.fromJson(e as Map<String, dynamic>)).toList(),
    );
  }
}

/// Résultat d'une inscription ou d'une récupération : le code est affiché une seule fois.
class SessionResult {
  SessionResult({this.recoveryCode});
  final String? recoveryCode;
}

/// Profil vu par un autre utilisateur (liste blanche côté serveur : jamais de numéro ni d'âge).
class PublicProfile {
  PublicProfile({
    required this.id,
    required this.pseudonym,
    required this.avatarPreset,
    required this.bio,
    required this.languages,
    required this.interests,
    required this.connectionTypes,
    required this.availabilityNote,
    required this.region,
    required this.acceptVideo,
  });
  final String id;
  final String pseudonym;
  final String avatarPreset;
  final String? bio;
  final List<String> languages;
  final List<ProfileInterest> interests;
  final List<Interest> connectionTypes;
  final String? availabilityNote;
  final String? region;
  final bool acceptVideo;

  int get commonCount => interests.where((i) => i.common).length;

  factory PublicProfile.fromJson(Map<String, dynamic> j) => PublicProfile(
        id: j['id'] as String,
        pseudonym: j['pseudonym'] as String,
        avatarPreset: j['avatarPreset'] as String,
        bio: j['bio'] as String?,
        languages: (j['languages'] as List).cast<String>(),
        interests: (j['interests'] as List).map((e) => ProfileInterest.fromJson(e as Map<String, dynamic>)).toList(),
        connectionTypes:
            (j['connectionTypes'] as List).map((e) => Interest.fromJson(e as Map<String, dynamic>)).toList(),
        availabilityNote: j['availabilityNote'] as String?,
        region: j['region'] as String?,
        acceptVideo: j['acceptVideo'] as bool,
      );
}

class ProfileInterest {
  ProfileInterest({required this.id, required this.name, required this.common});
  final int id;
  final String name;
  final bool common;
  factory ProfileInterest.fromJson(Map<String, dynamic> j) =>
      ProfileInterest(id: j['id'] as int, name: j['name'] as String, common: j['common'] as bool);
}

class LikeResult {
  LikeResult({required this.mutual, this.contact});
  final bool mutual;
  final PublicProfile? contact;
}

/// Contact mutuel. Ce n'est pas un historique : aucune date ni durée d'appel.
class Contact {
  Contact({
    required this.id,
    required this.pseudonym,
    required this.avatarPreset,
    required this.commonInterests,
    required this.availabilityNote,
    required this.acceptVideo,
    required this.online,
  });
  final String id;
  final String pseudonym;
  final String avatarPreset;
  final List<String> commonInterests;
  final String? availabilityNote;
  final bool acceptVideo;
  final bool online;

  factory Contact.fromJson(Map<String, dynamic> j) => Contact(
        id: j['id'] as String,
        pseudonym: j['pseudonym'] as String,
        avatarPreset: j['avatarPreset'] as String,
        commonInterests: (j['commonInterests'] as List).cast<String>(),
        availabilityNote: j['availabilityNote'] as String?,
        acceptVideo: j['acceptVideo'] as bool,
        online: (j['online'] as bool?) ?? false,
      );
}

class AppNotification {
  AppNotification({required this.id, required this.type, required this.payload, required this.createdAt, required this.read});
  final String id;
  final String type;
  final Map<String, dynamic> payload;
  final DateTime createdAt;
  final bool read;

  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: j['id'] as String,
        type: j['type'] as String,
        payload: (j['payload'] as Map).cast<String, dynamic>(),
        createdAt: DateTime.parse(j['createdAt'] as String).toLocal(),
        read: j['read'] as bool,
      );
}

/// Personne affichée pendant un appel (pseudonyme et avatar seulement).
class CallPeer {
  CallPeer({required this.id, required this.pseudonym, required this.avatarPreset});
  final String id;
  final String pseudonym;
  final String avatarPreset;
  factory CallPeer.fromJson(Map<String, dynamic> j) =>
      CallPeer(id: j['id'] as String, pseudonym: j['pseudonym'] as String, avatarPreset: j['avatarPreset'] as String);
}

/// Session d'appel renvoyée par le serveur : salle LiveKit et jeton d'accès (valable 2 minutes pour rejoindre).
class CallSession {
  CallSession({
    required this.callId,
    required this.kind,
    required this.room,
    required this.token,
    required this.livekitUrl,
    required this.peer,
  });
  final String callId;
  final String kind; // audio | video
  final String room;
  final String token;
  final String livekitUrl;
  final CallPeer peer;

  bool get isVideo => kind == 'video';

  factory CallSession.fromJson(Map<String, dynamic> j) => CallSession(
        callId: j['callId'] as String,
        kind: j['kind'] as String,
        room: j['room'] as String,
        token: j['token'] as String,
        livekitUrl: j['livekitUrl'] as String,
        peer: CallPeer.fromJson(j['peer'] as Map<String, dynamic>),
      );
}
