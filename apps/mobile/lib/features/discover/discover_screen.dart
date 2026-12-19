import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';
import '../../widgets/profile_widgets.dart';
import '../match/mutual_match_screen.dart';

/// Écran 10 — Découvrir : une carte à la fois, trois actions (Passer, Détails, Cœur).
class DiscoverScreen extends ConsumerStatefulWidget {
  const DiscoverScreen({super.key});

  @override
  ConsumerState<DiscoverScreen> createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends ConsumerState<DiscoverScreen> {
  final List<PublicProfile> _queue = [];
  int? _typeFilter;
  bool _loading = true;
  bool _acting = false;
  bool _exhausted = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    setState(() {
      _queue.clear();
      _exhausted = false;
    });
    await _fetchMore();
  }

  Future<void> _fetchMore() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final batch = await ref.read(discoveryRepositoryProvider).discover(typeId: _typeFilter);
      if (!mounted) return;
      final known = _queue.map((p) => p.id).toSet();
      setState(() {
        _queue.addAll(batch.where((p) => !known.contains(p.id)));
        _exhausted = batch.isEmpty;
      });
    } catch (e) {
      if (mounted) setState(() => _error = ApiException.from(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _act(PublicProfile p, {required bool like}) async {
    if (_acting) return;
    setState(() => _acting = true);
    try {
      final repo = ref.read(discoveryRepositoryProvider);
      LikeResult? result;
      if (like) {
        result = await repo.like(p.id);
      } else {
        await repo.pass(p.id);
      }
      if (!mounted) return;
      setState(() => _queue.removeWhere((x) => x.id == p.id));
      if (result?.mutual == true) {
        ref.invalidate(contactsProvider);
        await context.push('/match', extra: MatchArgs(contact: result!.contact ?? p));
      }
      if (_queue.length < 3 && !_exhausted) _fetchMore();
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _acting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final types = ref.watch(connectionTypesProvider).valueOrNull ?? const [];
    final current = _queue.isEmpty ? null : _queue.first;
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('Découvrir', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
            const SizedBox(height: 12),
            SizedBox(
              height: 40,
              child: ListView(scrollDirection: Axis.horizontal, children: [
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: SelectChip(label: 'Tous', selected: _typeFilter == null, onTap: () => _setFilter(null)),
                ),
                for (final t in types)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: SelectChip(label: t.name, selected: _typeFilter == t.id, onTap: () => _setFilter(t.id)),
                  ),
              ]),
            ),
            const SizedBox(height: 14),
            Expanded(child: _body(current)),
            if (current != null) ...[
              const SizedBox(height: 12),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                _ActionButton(icon: Icons.close_rounded, label: 'Passer', onTap: () => _act(current, like: false)),
                const SizedBox(width: 28),
                _ActionButton(
                  icon: Icons.visibility_outlined,
                  label: 'Détails',
                  onTap: () async {
                    final liked = await context.push<bool>('/profile/${current.id}');
                    if (liked == true) setState(() => _queue.removeWhere((x) => x.id == current.id));
                  },
                ),
                const SizedBox(width: 28),
                _ActionButton(
                    icon: Icons.favorite_rounded, label: 'Intérêt', primary: true, onTap: () => _act(current, like: true)),
              ]),
            ],
          ]),
        ),
      ),
    );
  }

  void _setFilter(int? id) {
    if (_typeFilter == id) return;
    _typeFilter = id;
    _reload();
  }

  Widget _body(PublicProfile? current) {
    if (_error != null && _queue.isEmpty) return RetryView(error: _error!, onRetry: _fetchMore);
    if (current == null) {
      if (_loading) return const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton));
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.explore_outlined, size: 44, color: BarodaColors.deep),
          const SizedBox(height: 12),
          const Text('Plus personne à découvrir pour l’instant.',
              textAlign: TextAlign.center, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          const Text('Revenez plus tard ou changez de filtre.',
              textAlign: TextAlign.center, style: TextStyle(color: BarodaColors.darkText)),
          const SizedBox(height: 16),
          SecondaryButton(label: 'Actualiser', onPressed: _reload),
        ]),
      );
    }
    return _ProfileCard(profile: current);
  }
}

class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.profile});
  final PublicProfile profile;

  @override
  Widget build(BuildContext context) {
    final p = profile;
    return Container(
      decoration: BoxDecoration(
        color: BarodaColors.white,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: const Color(0xFFE9EBF1)),
        boxShadow: const [BoxShadow(color: Color(0x1410172F), blurRadius: 30, offset: Offset(0, 12))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          height: 180,
          color: BarodaColors.navy,
          alignment: Alignment.center,
          child: Stack(alignment: Alignment.center, children: [
            AvatarCircle(preset: p.avatarPreset, initials: initialsOf(p.pseudonym), size: 108),
            if (p.availabilityNote != null)
              Positioned(
                left: 14,
                top: 14,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: BoxDecoration(color: const Color(0x1FFFFFFF), borderRadius: BorderRadius.circular(999)),
                  child: Text(p.availabilityNote!,
                      style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                ),
              ),
          ]),
        ),
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(p.pseudonym, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(
                [
                  p.languages.map((l) => languageNames[l] ?? l).join(' · '),
                  if (p.region != null) '${p.region} (approx.)',
                ].where((s) => s.isNotEmpty).join('  ·  '),
                style: const TextStyle(fontSize: 13, color: BarodaColors.grayText),
              ),
              const SizedBox(height: 10),
              Text('Recherche : ${p.connectionTypes.map((t) => t.name.toLowerCase()).join(' · ')}',
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: BarodaColors.deep)),
              const SizedBox(height: 12),
              if (p.commonCount > 0)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(
                    p.commonCount == 1 ? '1 centre d’intérêt en commun' : '${p.commonCount} centres d’intérêt en commun',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: BarodaColors.pinkText),
                  ),
                ),
              InterestChips(interests: p.interests),
              if (p.bio != null) ...[
                const SizedBox(height: 12),
                Text('« ${p.bio} »', style: const TextStyle(fontSize: 14, height: 1.5)),
              ],
            ]),
          ),
        ),
      ]),
    );
  }
}

class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.icon, required this.label, required this.onTap, this.primary = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool primary;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap,
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: primary ? BarodaColors.pinkButton : BarodaColors.white,
              border: primary ? null : Border.all(color: BarodaColors.border, width: 1.5),
            ),
            child: Icon(icon, size: 26, color: primary ? Colors.white : BarodaColors.navy),
          ),
          const SizedBox(height: 6),
          Text(label,
              style: TextStyle(
                  fontSize: 12, fontWeight: FontWeight.w700, color: primary ? BarodaColors.pinkText : BarodaColors.darkText)),
        ]),
      ),
    );
  }
}
