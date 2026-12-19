import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';
import '../calls/call_controller.dart';

class MatchArgs {
  MatchArgs({required this.contact});
  final PublicProfile contact;
}

/// Écran 12 — « Connexion mutuelle ! ». Jamais présentée comme forcément amoureuse :
/// l'écran rappelle ce qui rapproche les deux personnes (types de connexion, intérêts communs).
class MutualMatchScreen extends ConsumerWidget {
  const MutualMatchScreen({super.key, required this.args});
  final MatchArgs args;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider).valueOrNull;
    final c = args.contact;
    final common = c.interests.where((i) => i.common).map((i) => i.name).toList();
    final reduceMotion = MediaQuery.of(context).disableAnimations;

    return Scaffold(
      backgroundColor: BarodaColors.navy,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(28, 48, 28, 24),
          child: Column(children: [
            TweenAnimationBuilder<double>(
              tween: Tween(begin: reduceMotion ? 1 : 0.6, end: 1),
              duration: Duration(milliseconds: reduceMotion ? 0 : 600),
              curve: Curves.easeOutBack,
              builder: (_, scale, child) => Transform.scale(scale: scale, child: child),
              child: SizedBox(
                width: 290,
                height: 160,
                child: Stack(alignment: Alignment.center, children: [
                  Positioned(
                    left: 20,
                    child: _Ring(child: AvatarCircle(preset: me?.avatarPreset ?? 'a1', initials: initialsOf(me?.pseudonym), size: 110)),
                  ),
                  Positioned(
                    right: 20,
                    child: _Ring(child: AvatarCircle(preset: c.avatarPreset, initials: initialsOf(c.pseudonym), size: 110)),
                  ),
                  Positioned(
                    bottom: 0,
                    child: Container(
                      width: 58,
                      height: 58,
                      decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                      child: const Icon(Icons.favorite_rounded, color: BarodaColors.pink, size: 30),
                    ),
                  ),
                ]),
              ),
            ),
            const SizedBox(height: 26),
            Semantics(
              liveRegion: true,
              child: const Text('Connexion mutuelle !',
                  style: TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: Colors.white)),
            ),
            const SizedBox(height: 10),
            Text('${c.pseudonym} et vous avez manifesté un intérêt réciproque. Vous pouvez maintenant vous appeler.',
                textAlign: TextAlign.center, style: const TextStyle(fontSize: 15.5, height: 1.5, color: Color(0xFFC3C8DC))),
            const SizedBox(height: 22),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: const Color(0x0FFFFFFF),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: const Color(0x1FFFFFFF)),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('CE QUI VOUS RAPPROCHE',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: BarodaColors.onNavyMuted)),
                const SizedBox(height: 10),
                _Line(Icons.handshake_outlined, c.connectionTypes.map((t) => t.name).join(' · ')),
                if (common.isNotEmpty) ...[const SizedBox(height: 8), _Line(Icons.star_outline_rounded, common.join(', '))],
              ]),
            ),
            const Spacer(),
            Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _call(ref, c, video: false),
                  icon: const Icon(Icons.call_outlined),
                  label: const Text('Audio'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    minimumSize: const Size.fromHeight(54),
                    side: const BorderSide(color: Color(0x73FFFFFF), width: 1.5),
                    shape: const StadiumBorder(),
                    textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: PrimaryButton(
                  label: 'Vidéo',
                  icon: Icons.videocam_outlined,
                  onPressed: c.acceptVideo ? () => _call(ref, c, video: true) : null,
                ),
              ),
            ]),
            const SizedBox(height: 6),
            TextButton(
              onPressed: () => context.pop(),
              child: const Text('Continuer à découvrir',
                  style: TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w700)),
            ),
          ]),
        ),
      ),
    );
  }
}

void _call(WidgetRef ref, PublicProfile p, {required bool video}) {
  ref.read(callControllerProvider.notifier).call(
        Contact(
          id: p.id,
          pseudonym: p.pseudonym,
          avatarPreset: p.avatarPreset,
          commonInterests: const [],
          availabilityNote: p.availabilityNote,
          acceptVideo: p.acceptVideo,
          online: false,
        ),
        video: video,
      );
}

class _Ring extends StatelessWidget {
  const _Ring({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(4),
        decoration: const BoxDecoration(color: BarodaColors.navy, shape: BoxShape.circle),
        child: child,
      );
}

class _Line extends StatelessWidget {
  const _Line(this.icon, this.text);
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 18, color: const Color(0xFFF7A8C1)),
        const SizedBox(width: 8),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: Colors.white))),
      ]);
}
