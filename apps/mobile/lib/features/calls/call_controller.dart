import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_callkit_incoming/entities/entities.dart';
import 'package:flutter_callkit_incoming/flutter_callkit_incoming.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livekit_client/livekit_client.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../../app/providers.dart';
import '../../app/router.dart';
import '../../core/api_client.dart';
import '../../core/realtime.dart';
import '../../data/models.dart';

enum CallPhase { idle, outgoing, incoming, connecting, active, ended }

/// État d'un appel. Rien n'est conservé après l'appel : ni durée, ni interlocuteur, ni historique.
@immutable
class CallState {
  const CallState({
    this.phase = CallPhase.idle,
    this.callId,
    this.peer,
    this.video = false,
    this.micOn = true,
    this.cameraOn = true,
    this.speakerOn = false,
    this.frontCamera = true,
    this.weakNetwork = false,
    this.reconnecting = false,
    this.startedAt,
    this.endMessage,
  });

  final CallPhase phase;
  final String? callId;
  final CallPeer? peer;
  final bool video;
  final bool micOn;
  final bool cameraOn;
  final bool speakerOn;
  final bool frontCamera;
  final bool weakNetwork;
  final bool reconnecting;
  final DateTime? startedAt;
  final String? endMessage;

  CallState copyWith({
    CallPhase? phase,
    String? callId,
    CallPeer? peer,
    bool? video,
    bool? micOn,
    bool? cameraOn,
    bool? speakerOn,
    bool? frontCamera,
    bool? weakNetwork,
    bool? reconnecting,
    DateTime? startedAt,
    String? endMessage,
  }) =>
      CallState(
        phase: phase ?? this.phase,
        callId: callId ?? this.callId,
        peer: peer ?? this.peer,
        video: video ?? this.video,
        micOn: micOn ?? this.micOn,
        cameraOn: cameraOn ?? this.cameraOn,
        speakerOn: speakerOn ?? this.speakerOn,
        frontCamera: frontCamera ?? this.frontCamera,
        weakNetwork: weakNetwork ?? this.weakNetwork,
        reconnecting: reconnecting ?? this.reconnecting,
        startedAt: startedAt ?? this.startedAt,
        endMessage: endMessage ?? this.endMessage,
      );
}

const _endMessages = <String, String>{
  'ended': 'Appel terminé',
  'declined': 'Appel refusé',
  'cancelled': 'Appel annulé',
  'no_answer': 'Pas de réponse',
  'blocked': 'Appel terminé',
  'contact_removed': 'Appel terminé',
  'unavailable': 'Personne indisponible',
};

final realtimeProvider = Provider<RealtimeClient>((ref) {
  final client = RealtimeClient(ref.watch(sessionStoreProvider));
  ref.onDispose(client.disconnect);
  return client;
});

final callControllerProvider = NotifierProvider<CallController, CallState>(CallController.new);

/// Pilote un appel : permissions, salle LiveKit, micro, caméra, haut-parleur, fin d'appel.
class CallController extends Notifier<CallState> {
  Room? _room;
  EventsListener<RoomEvent>? _roomEvents;
  StreamSubscription<RealtimeEvent>? _realtime;
  StreamSubscription<CallEvent?>? _callkit;

  Room? get room => _room;

  @override
  CallState build() {
    _realtime = ref.watch(realtimeProvider).events.listen(_onRealtime);
    _callkit = FlutterCallkitIncoming.onEvent.listen(_onCallkit);
    ref.onDispose(() {
      _realtime?.cancel();
      _callkit?.cancel();
    });
    return const CallState();
  }

  bool get busy => state.phase != CallPhase.idle && state.phase != CallPhase.ended;

  /* ---------- Appel sortant ---------- */

  Future<void> call(Contact contact, {required bool video}) async {
    if (busy) return;
    if (!await _permissions(video)) return;
    state = CallState(
      phase: CallPhase.outgoing,
      peer: CallPeer(id: contact.id, pseudonym: contact.pseudonym, avatarPreset: contact.avatarPreset),
      video: video,
      cameraOn: video,
    );
    _openScreen();
    try {
      final session = await ref.read(callsRepositoryProvider).start(contact.id, video: video);
      state = state.copyWith(callId: session.callId, peer: session.peer);
      // L'appelant rejoint la salle tout de suite : la connexion est prête quand l'autre décroche.
      await _join(session);
    } on ApiException catch (e) {
      _finish(e.message);
    }
  }

  /* ---------- Appel entrant ---------- */

  void _onRealtime(RealtimeEvent e) {
    final callId = e.data['callId'] as String?;
    switch (e.name) {
      case 'call.incoming':
        if (busy) return; // le serveur refuse déjà les appels vers une personne occupée
        final caller = CallPeer.fromJson(Map<String, dynamic>.from(e.data['caller'] as Map));
        state = CallState(
          phase: CallPhase.incoming,
          callId: callId,
          peer: caller,
          video: e.data['kind'] == 'video',
          cameraOn: e.data['kind'] == 'video',
        );
        ref.read(routerProvider).push('/call/incoming');
      case 'call.accepted':
        if (callId != state.callId) return;
        if (e.data['answeredHere'] == false && state.phase == CallPhase.incoming) {
          _finish('Appel décroché sur un autre appareil');
        } else if (state.phase == CallPhase.outgoing) {
          state = state.copyWith(phase: CallPhase.active, startedAt: DateTime.now());
        }
      case 'call.ended':
        if (callId == state.callId) _finish(_endMessages[e.data['reason']] ?? 'Appel terminé');
      case 'call.switch_audio':
        if (callId == state.callId) _applyAudioOnly();
      default:
        break;
    }
  }

  /// Réponse depuis l'écran natif (CallKit sur iPhone, notification plein écran sur Android).
  void _onCallkit(CallEvent? event) {
    if (event == null) return;
    final body = Map<String, dynamic>.from((event.body as Map?) ?? const {});
    final callId = body['id'] as String?;
    if (callId == null) return;
    if (event.event == Event.actionCallAccept) {
      final extra = Map<String, dynamic>.from((body['extra'] as Map?) ?? const {});
      state = CallState(
        phase: CallPhase.incoming,
        callId: callId,
        peer: CallPeer(
          id: (extra['callerId'] as String?) ?? '',
          pseudonym: (body['nameCaller'] as String?) ?? '',
          avatarPreset: 'a1',
        ),
        video: extra['kind'] == 'video',
        cameraOn: extra['kind'] == 'video',
      );
      accept();
    } else if (event.event == Event.actionCallDecline) {
      ref.read(callsRepositoryProvider).decline(callId).catchError((_) {});
    }
  }

  Future<void> accept() async {
    final callId = state.callId;
    if (callId == null || state.phase != CallPhase.incoming) return;
    if (!await _permissions(state.video)) {
      await decline();
      return;
    }
    state = state.copyWith(phase: CallPhase.connecting);
    _openScreen(replace: true);
    try {
      final session = await ref.read(callsRepositoryProvider).accept(callId);
      await _join(session);
      state = state.copyWith(phase: CallPhase.active, startedAt: DateTime.now(), peer: session.peer);
    } on ApiException catch (e) {
      _finish(e.message);
    }
  }

  Future<void> decline() async {
    final callId = state.callId;
    if (callId != null) await ref.read(callsRepositoryProvider).decline(callId).catchError((_) {});
    _finish('Appel refusé');
  }

  /* ---------- Pendant l'appel ---------- */

  Future<void> toggleMic() async {
    final on = !state.micOn;
    await _room?.localParticipant?.setMicrophoneEnabled(on);
    state = state.copyWith(micOn: on);
  }

  Future<void> toggleCamera() async {
    if (!state.video) return;
    final on = !state.cameraOn;
    await _room?.localParticipant?.setCameraEnabled(on);
    state = state.copyWith(cameraOn: on);
  }

  Future<void> toggleSpeaker() async {
    final on = !state.speakerOn;
    await Hardware.instance.setSpeakerphoneOn(on);
    state = state.copyWith(speakerOn: on);
  }

  Future<void> switchCamera() async {
    final pub = _room?.localParticipant?.videoTrackPublications.firstOrNull;
    final track = pub?.track;
    if (track is LocalVideoTrack) {
      final front = !state.frontCamera;
      await track.setCameraPosition(front ? CameraPosition.front : CameraPosition.back);
      state = state.copyWith(frontCamera: front);
    }
  }

  /// Passer en audio : la caméra s'éteint des deux côtés.
  Future<void> switchToAudio() async {
    final callId = state.callId;
    if (callId == null || !state.video) return;
    await _applyAudioOnly();
    await ref.read(callsRepositoryProvider).switchToAudio(callId).catchError((_) {});
  }

  Future<void> _applyAudioOnly() async {
    await _room?.localParticipant?.setCameraEnabled(false);
    state = state.copyWith(video: false, cameraOn: false);
  }

  Future<void> hangUp() async {
    final callId = state.callId;
    if (callId != null) await ref.read(callsRepositoryProvider).end(callId).catchError((_) {});
    _finish('Appel terminé');
  }

  /* ---------- Interne ---------- */

  Future<bool> _permissions(bool video) async {
    final statuses = await [Permission.microphone, if (video) Permission.camera].request();
    final ok = statuses.values.every((s) => s.isGranted);
    if (!ok) {
      state = state.copyWith(
        phase: CallPhase.ended,
        endMessage: video
            ? 'Autorisez le micro et la caméra dans les réglages du téléphone pour passer un appel vidéo.'
            : 'Autorisez le micro dans les réglages du téléphone pour passer un appel.',
      );
    }
    return ok;
  }

  Future<void> _join(CallSession session) async {
    final room = Room(
      roomOptions: const RoomOptions(
        adaptiveStream: true, // qualité adaptée à la taille d'affichage et au réseau
        dynacast: true,
        defaultAudioPublishOptions: AudioPublishOptions(dtx: true), // économise les données pendant les silences
        defaultVideoPublishOptions: VideoPublishOptions(simulcast: true),
        defaultCameraCaptureOptions: CameraCaptureOptions(params: VideoParametersPresets.h360_169),
      ),
    );
    _room = room;
    _roomEvents = room.createListener()
      ..on<RoomReconnectingEvent>((_) => state = state.copyWith(reconnecting: true))
      ..on<RoomReconnectedEvent>((_) => state = state.copyWith(reconnecting: false))
      ..on<ParticipantConnectedEvent>((_) {
        if (state.phase != CallPhase.active) state = state.copyWith(phase: CallPhase.active, startedAt: DateTime.now());
      })
      ..on<ParticipantConnectionQualityUpdatedEvent>((e) {
        if (e.participant is LocalParticipant) {
          state = state.copyWith(weakNetwork: e.connectionQuality == ConnectionQuality.poor);
        }
      })
      ..on<RoomDisconnectedEvent>((_) {
        if (busy) hangUp();
      })
      ..on<TrackSubscribedEvent>((_) => state = state.copyWith()) // rafraîchit l'affichage vidéo
      ..on<TrackUnsubscribedEvent>((_) => state = state.copyWith());

    await room.connect(session.livekitUrl, session.token);
    await room.localParticipant?.setMicrophoneEnabled(true);
    if (session.isVideo) await room.localParticipant?.setCameraEnabled(true);
    await Hardware.instance.setSpeakerphoneOn(session.isVideo);
    state = state.copyWith(speakerOn: session.isVideo);
    await WakelockPlus.enable();
  }

  /// Fin d'appel : flux arrêtés, salle quittée, ressources libérées, rien n'est conservé.
  void _finish(String message) {
    final callId = state.callId;
    _roomEvents?.dispose();
    _roomEvents = null;
    final room = _room;
    _room = null;
    room?.disconnect();
    room?.dispose();
    WakelockPlus.disable();
    if (callId != null) FlutterCallkitIncoming.endCall(callId).catchError((_) {});
    state = CallState(phase: CallPhase.ended, endMessage: message);
    Future.delayed(const Duration(milliseconds: 1600), () {
      if (state.phase == CallPhase.ended) {
        state = const CallState();
        final router = ref.read(routerProvider);
        if (router.canPop()) router.pop();
      }
    });
  }

  void _openScreen({bool replace = false}) {
    final router = ref.read(routerProvider);
    replace ? router.pushReplacement('/call') : router.push('/call');
  }
}
