import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/theme.dart';
import '../../widgets/common.dart';
import 'call_controller.dart';

/// Appel entrant (application ouverte). Application fermée : l'écran natif (CallKit / Android) prend le relais.
class IncomingCallScreen extends ConsumerWidget {
  const IncomingCallScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(callControllerProvider);
    final c = ref.read(callControllerProvider.notifier);
    final peer = s.peer;
    return PopScope(
      canPop: false,
      child: Scaffold(
        backgroundColor: BarodaColors.navy,
        body: SafeArea(
          child: Column(children: [
            const SizedBox(height: 48),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              decoration: BoxDecoration(color: const Color(0x14FFFFFF), borderRadius: BorderRadius.circular(999)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(s.video ? Icons.videocam_outlined : Icons.call_outlined, size: 16, color: const Color(0xFFF7A8C1)),
                const SizedBox(width: 8),
                Text(s.video ? 'Appel vidéo entrant' : 'Appel audio entrant',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Colors.white)),
              ]),
            ),
            Expanded(
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                AvatarCircle(preset: peer?.avatarPreset ?? 'a1', initials: initialsOf(peer?.pseudonym), size: 140),
                const SizedBox(height: 20),
                Semantics(
                  liveRegion: true,
                  child: Text(peer?.pseudonym ?? '',
                      style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: Colors.white)),
                ),
                if (s.phase == CallPhase.ended) ...[
                  const SizedBox(height: 10),
                  Text(s.endMessage ?? '', style: const TextStyle(color: Color(0xFFC3C8DC), fontSize: 16)),
                ],
              ]),
            ),
            if (s.video)
              const Padding(
                padding: EdgeInsets.fromLTRB(32, 0, 32, 24),
                child: Text('Votre caméra ne s’active qu’après votre accord.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: Color(0xFFC3C8DC))),
              ),
            if (s.phase == CallPhase.incoming)
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 52),
                child: Row(mainAxisAlignment: MainAxisAlignment.spaceAround, children: [
                  _Action(
                    label: 'Refuser',
                    color: const Color(0xFF2E3A66),
                    icon: Transform.rotate(angle: 2.36, child: const Icon(Icons.call, color: Colors.white, size: 28)),
                    onTap: c.decline,
                  ),
                  _Action(
                    label: 'Accepter',
                    color: BarodaColors.pinkButton,
                    icon: Icon(s.video ? Icons.videocam : Icons.call, color: Colors.white, size: 28),
                    onTap: c.accept,
                  ),
                ]),
              ),
          ]),
        ),
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({required this.label, required this.color, required this.icon, required this.onTap});
  final String label;
  final Color color;
  final Widget icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 72, height: 72, decoration: BoxDecoration(color: color, shape: BoxShape.circle), child: Center(child: icon)),
          const SizedBox(height: 8),
          Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Colors.white)),
        ]),
      ),
    );
  }
}
