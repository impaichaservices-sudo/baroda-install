import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../widgets/common.dart';
import '../../widgets/profile_widgets.dart';
import '../match/mutual_match_screen.dart';
import '../safety/report_block_screen.dart';

final _profileProvider = FutureProvider.autoDispose.family((ref, String id) => ref.watch(discoveryRepositoryProvider).profile(id));

/// Écran 11 — Détails d'un profil. Renvoie `true` à l'écran précédent si un cœur a été envoyé.
class ProfileDetailsScreen extends ConsumerStatefulWidget {
  const ProfileDetailsScreen({super.key, required this.profileId});
  final String profileId;

  @override
  ConsumerState<ProfileDetailsScreen> createState() => _ProfileDetailsScreenState();
}

class _ProfileDetailsScreenState extends ConsumerState<ProfileDetailsScreen> {
  bool _sending = false;

  Future<void> _like() async {
    setState(() => _sending = true);
    try {
      final result = await ref.read(discoveryRepositoryProvider).like(widget.profileId);
      if (!mounted) return;
      if (result.mutual && result.contact != null) {
        ref.invalidate(contactsProvider);
        context.pushReplacement('/match', extra: MatchArgs(contact: result.contact!));
      } else {
        showError(context, 'Intérêt envoyé. Si c’est réciproque, vous serez connectés.');
        context.pop(true);
      }
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(_profileProvider(widget.profileId));
    return Scaffold(
      body: SafeArea(
        child: profile.when(
          loading: () => const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton)),
          error: (e, _) => RetryView(error: ApiException.from(e), onRetry: () => ref.invalidate(_profileProvider)),
          data: (p) => Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 0),
              child: Row(children: [
                RoundIconButton(icon: Icons.chevron_left_rounded, label: 'Retour', onPressed: () => context.pop()),
                const Spacer(),
                RoundIconButton(
                  icon: Icons.more_horiz_rounded,
                  label: 'Signaler ou bloquer',
                  onPressed: () => context.push(
                    '/safety',
                    extra: SafetyArgs(userId: p.id, pseudonym: p.pseudonym, avatarPreset: p.avatarPreset),
                  ),
                ),
              ]),
            ),
            Expanded(
              child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 16), children: [
                Row(children: [
                  AvatarCircle(preset: p.avatarPreset, initials: initialsOf(p.pseudonym), size: 84),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(p.pseudonym, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800)),
                      const SizedBox(height: 4),
                      const Row(children: [
                        Icon(Icons.verified_user_outlined, size: 16, color: BarodaColors.deep),
                        SizedBox(width: 6),
                        Text('Membre 18+', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: BarodaColors.deep)),
                      ]),
                    ]),
                  ),
                ]),
                if (p.bio != null) ...[
                  const SizedBox(height: 14),
                  _Card(child: Text('« ${p.bio} »', style: const TextStyle(fontSize: 14.5, height: 1.5))),
                ],
                const SizedBox(height: 12),
                _Card(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const SectionLabel('Recherche'),
                    const SizedBox(height: 10),
                    Wrap(spacing: 6, runSpacing: 6, children: [for (final t in p.connectionTypes) InfoChip(t.name)]),
                    const SizedBox(height: 14),
                    const SectionLabel('Centres d’intérêt'),
                    const SizedBox(height: 10),
                    InterestChips(interests: p.interests),
                    const SizedBox(height: 8),
                    const Text('En rose : centres d’intérêt en commun',
                        style: TextStyle(fontSize: 12, color: BarodaColors.grayText)),
                  ]),
                ),
                const SizedBox(height: 12),
                _Card(
                  child: Column(children: [
                    _Info(Icons.language_rounded, 'Langues', p.languages.map((l) => languageNames[l] ?? l).join(', ')),
                    if (p.availabilityNote != null) _Info(Icons.schedule_rounded, 'Disponibilité', p.availabilityNote!),
                    if (p.region != null) _Info(Icons.place_outlined, 'Zone', '${p.region} — zone approximative'),
                    _Info(Icons.videocam_outlined, 'Appels', p.acceptVideo ? 'Audio et vidéo' : 'Audio uniquement'),
                  ]),
                ),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
              child: Column(children: [
                const Text('Vous pourrez l’appeler uniquement si l’intérêt est mutuel.',
                    style: TextStyle(fontSize: 12.5, color: BarodaColors.darkText)),
                const SizedBox(height: 10),
                PrimaryButton(label: 'Manifester mon intérêt', icon: Icons.favorite_rounded, loading: _sending, onPressed: _like),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: BarodaColors.white,
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: const Color(0xFFE9EBF1)),
        ),
        child: child,
      );
}

class _Info extends StatelessWidget {
  const _Info(this.icon, this.label, this.value);
  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 19, color: BarodaColors.deep),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: BarodaColors.grayText)),
              Text(value, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
            ]),
          ),
        ]),
      );
}
