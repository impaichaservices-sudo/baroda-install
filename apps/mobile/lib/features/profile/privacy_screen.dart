import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../data/models.dart';
import '../../widgets/common.dart';

/// Écran 19 — Confidentialité. Utilisé en fin d'inscription puis depuis les paramètres.
class PrivacyScreen extends ConsumerStatefulWidget {
  const PrivacyScreen({super.key, required this.onboarding});
  final bool onboarding;

  @override
  ConsumerState<PrivacyScreen> createState() => _PrivacyScreenState();
}

class _PrivacyScreenState extends ConsumerState<PrivacyScreen> {
  Privacy? _privacy;
  final _region = TextEditingController();
  bool _discoverable = true, _showAvailability = true, _useLocation = false, _acceptVideo = true, _photoAfterMatch = false;
  Object? _loadError;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _region.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loadError = null);
    try {
      final me = await ref.read(profileRepositoryProvider).me();
      final p = me.privacy;
      if (!mounted) return;
      setState(() {
        _privacy = p;
        _discoverable = p.discoverable;
        _showAvailability = p.showAvailability;
        _useLocation = p.useLocation;
        _acceptVideo = p.acceptVideo;
        _photoAfterMatch = p.photoAfterMatch;
        _region.text = p.regionLabel ?? '';
      });
    } catch (e) {
      if (mounted) setState(() => _loadError = ApiException.from(e));
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(profileRepositoryProvider).updatePrivacy({
        'discoverable': _discoverable,
        'showAvailability': _showAvailability,
        'useLocation': _useLocation,
        'acceptVideo': _acceptVideo,
        'photoAfterMatch': _photoAfterMatch,
        'regionLabel': _region.text.trim(),
      });
      if (!mounted) return;
      if (widget.onboarding) {
        context.go('/home');
      } else {
        showError(context, 'Réglages enregistrés.');
      }
    } on ApiException catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Confidentialité', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        centerTitle: true,
        backgroundColor: BarodaColors.grayBg,
        automaticallyImplyLeading: !widget.onboarding,
      ),
      body: SafeArea(
        child: _loadError != null
            ? RetryView(error: _loadError!, onRetry: _load)
            : _privacy == null
                ? const Center(child: CircularProgressIndicator(color: BarodaColors.pinkButton))
                : Column(children: [
                    Expanded(
                      child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 16), children: [
                        Container(
                          decoration: BoxDecoration(
                            color: BarodaColors.white,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(color: const Color(0xFFE9EBF1)),
                          ),
                          child: Column(children: [
                            _toggle('Apparaître dans Découvrir', 'Les autres peuvent voir votre profil public', _discoverable,
                                (v) => setState(() => _discoverable = v)),
                            _toggle('Afficher ma disponibilité', 'Visible par vos contacts mutuels', _showAvailability,
                                (v) => setState(() => _showAvailability = v)),
                            _toggle('Utiliser ma zone géographique', 'Zone approximative uniquement, jamais l’adresse',
                                _useLocation, (v) => setState(() => _useLocation = v)),
                            if (_useLocation)
                              Padding(
                                padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                                child: TextField(
                                  controller: _region,
                                  maxLength: 64,
                                  decoration: const InputDecoration(labelText: 'Ma zone (ex. Bamako)', counterText: ''),
                                ),
                              ),
                            _toggle('Accepter les appels vidéo', 'Sinon, appels audio uniquement', _acceptVideo,
                                (v) => setState(() => _acceptVideo = v)),
                            _toggle('Photo visible après connexion', 'Votre photo n’apparaît qu’à vos contacts mutuels',
                                _photoAfterMatch, (v) => setState(() => _photoAfterMatch = v),
                                last: true),
                          ]),
                        ),
                        const SizedBox(height: 14),
                        const InfoBox(
                          dark: true,
                          icon: Icons.verified_user_outlined,
                          text: 'Jamais visible ni conservé : nom réel, numéro de téléphone, date de naissance et âge, '
                              'enregistrements ou contenu des appels, historique des profils consultés ou ignorés.',
                        ),
                      ]),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 24),
                      child: PrimaryButton(label: 'Enregistrer', loading: _saving, onPressed: _save),
                    ),
                  ]),
      ),
    );
  }

  Widget _toggle(String title, String subtitle, bool value, ValueChanged<bool> onChanged, {bool last = false}) {
    return Container(
      decoration: BoxDecoration(
        border: last ? null : const Border(bottom: BorderSide(color: Color(0xFFEEF0F4))),
      ),
      child: SwitchListTile(
        value: value,
        onChanged: onChanged,
        title: Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
        subtitle: Text(subtitle, style: const TextStyle(fontSize: 12.5, color: BarodaColors.grayText)),
      ),
    );
  }
}
