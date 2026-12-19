import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livekit_client/livekit_client.dart';

import '../../app/theme.dart';
import '../../widgets/common.dart';
import 'call_controller.dart';

/// Écrans 14 et 15 — Appel audio et appel vidéo (même écran, selon le type d'appel en cours).
class CallScreen extends ConsumerStatefulWidget {
  const CallScreen({super.key});

  @override
  ConsumerState<CallScreen> createState() => _CallScreenState();
}

class _CallScreenState extends ConsumerState<CallScreen> {
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  String _status(CallState s) {
    switch (s.phase) {
      case CallPhase.outgoing:
        return 'Ça sonne…';
      case CallPhase.incoming:
      case CallPhase.connecting:
        return 'Connexion…';
      case CallPhase.ended:
        return s.endMessage ?? 'Appel terminé';
      case CallPhase.active:
        if (s.reconnecting) return 'Reconnexion…';
        final d = DateTime.now().difference(s.startedAt ?? DateTime.now());
        final m = d.inMinutes.toString().padLeft(2, '0');
        final sec = (d.inSeconds % 60).toString().padLeft(2, '0');
        return d.inHours > 0 ? '${d.inHours}:$m:$sec' : '$m:$sec';
      case CallPhase.idle:
        return '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = ref.watch(callControllerProvider);
    final c = ref.read(callControllerProvider.notifier);
    final peer = s.peer;
    final room = c.room;
    final remoteVideo = room?.remoteParticipants.values
        .expand((p) => p.videoTrackPublications)
        .map((pub) => pub.track)
        .whereType<VideoTrack>()
        .firstOrNull;
    final localVideo = room?.localParticipant?.videoTrackPublications.map((p) => p.track).whereType<VideoTrack>().firstOrNull;
    final showVideo = s.video && s.phase == CallPhase.active;

    return PopScope(
      canPop: s.phase == CallPhase.ended || s.phase == CallPhase.idle,
      child: Scaffold(
        backgroundColor: showVideo ? Colors.black : BarodaColors.navy,
        body: Stack(children: [
          if (showVideo && remoteVideo != null)
            Positioned.fill(child: VideoTrackRenderer(remoteVideo, fit: VideoViewFit.cover)),
          SafeArea(
            child: Column(children: [
              const SizedBox(height: 16),
              _Pill(
                icon: Icons.lock_outline_rounded,
                text: s.video ? 'Vidéo en direct · chiffrée · non enregistrée' : 'Appel en direct · chiffré · non enregistré',
              ),
              if (showVideo && localVideo != null && s.cameraOn)
                Align(
                  alignment: Alignment.topRight,
                  child: Container(
                    margin: const EdgeInsets.fromLTRB(0, 12, 20, 0),
                    width: 104,
                    height: 150,
                    clipBehavior: Clip.antiAlias,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: Colors.white70, width: 2),
                    ),
                    child: VideoTrackRenderer(localVideo, fit: VideoViewFit.cover, mirrorMode: VideoViewMirrorMode.mirror),
                  ),
                ),
              Expanded(
                child: showVideo && remoteVideo != null
                    ? Align(
                        alignment: Alignment.topLeft,
                        child: Padding(
                          padding: const EdgeInsets.all(20),
                          child: _Pill(text: '${peer?.pseudonym ?? ''} · ${_status(s)}', strong: true),
                        ),
                      )
                    : Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                        AvatarCircle(preset: peer?.avatarPreset ?? 'a1', initials: initialsOf(peer?.pseudonym), size: 140),
                        const SizedBox(height: 22),
                        Text(peer?.pseudonym ?? '',
                            style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w800, color: Colors.white)),
                        const SizedBox(height: 6),
                        Semantics(
                          liveRegion: true,
                          child: Text(_status(s),
                              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: Color(0xFFC3C8DC))),
                        ),
                        if (s.weakNetwork && s.phase == CallPhase.active) ...[
                          const SizedBox(height: 14),
                          const _Pill(icon: Icons.network_check_rounded, text: 'Réseau faible · priorité à l’audio', pink: true),
                        ],
                      ]),
              ),
              if (s.phase != CallPhase.ended) _Controls(state: s, controller: c),
              const SizedBox(height: 28),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Controls extends StatelessWidget {
  const _Controls({required this.state, required this.controller});
  final CallState state;
  final CallController controller;

  @override
  Widget build(BuildContext context) {
    final active = state.phase == CallPhase.active;
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 16),
      padding: const EdgeInsets.fromLTRB(8, 18, 8, 20),
      decoration: BoxDecoration(color: const Color(0xD110172F), borderRadius: BorderRadius.circular(28)),
      child: Column(children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
          if (state.video) _Round(icon: Icons.cameraswitch_outlined, label: 'Retourner', onTap: controller.switchCamera),
          if (state.video)
            _Round(
              icon: state.cameraOn ? Icons.videocam_outlined : Icons.videocam_off_outlined,
              label: 'Caméra',
              on: state.cameraOn,
              onTap: controller.toggleCamera,
            ),
          _Round(
            icon: state.micOn ? Icons.mic_none_rounded : Icons.mic_off_outlined,
            label: state.micOn ? 'Micro' : 'Micro coupé',
            on: !state.micOn,
            onTap: controller.toggleMic,
          ),
          if (!state.video)
            _Round(icon: Icons.volume_up_outlined, label: 'Haut-parleur', on: state.speakerOn, onTap: controller.toggleSpeaker),
          if (state.video && active) _Round(icon: Icons.call_outlined, label: 'Audio seul', onTap: controller.switchToAudio),
        ]),
        const SizedBox(height: 18),
        Semantics(
          button: true,
          label: 'Raccrocher',
          excludeSemantics: true,
          child: GestureDetector(
            onTap: controller.hangUp,
            child: Container(
              width: 76,
              height: 76,
              decoration: const BoxDecoration(color: BarodaColors.pinkButton, shape: BoxShape.circle),
              child: Transform.rotate(angle: 2.36, child: const Icon(Icons.call, color: Colors.white, size: 32)),
            ),
          ),
        ),
      ]),
    );
  }
}

class _Round extends StatelessWidget {
  const _Round({required this.icon, required this.label, required this.onTap, this.on = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool on;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      toggled: on,
      label: label,
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 62,
            height: 62,
            decoration: BoxDecoration(shape: BoxShape.circle, color: on ? Colors.white : const Color(0x1AFFFFFF)),
            child: Icon(icon, color: on ? BarodaColors.navy : Colors.white, size: 26),
          ),
          const SizedBox(height: 8),
          Text(label, style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: Color(0xFFC3C8DC))),
        ]),
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.text, this.icon, this.pink = false, this.strong = false});
  final String text;
  final IconData? icon;
  final bool pink;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      decoration: BoxDecoration(
        color: pink ? const Color(0x29F51F62) : const Color(0x9E10172F),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 15, color: pink ? const Color(0xFFF7A8C1) : const Color(0xFFC3C8DC)), const SizedBox(width: 8)],
        Text(text,
            style: TextStyle(
              fontSize: strong ? 15 : 12.5,
              fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
              color: pink ? const Color(0xFFF7A8C1) : (strong ? Colors.white : const Color(0xFFC3C8DC)),
            )),
      ]),
    );
  }
}
