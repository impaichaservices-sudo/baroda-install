import 'package:flutter/material.dart';

import '../app/theme.dart';

/// Bouton principal rose, arrondi, avec état de chargement.
class PrimaryButton extends StatelessWidget {
  const PrimaryButton({super.key, required this.label, required this.onPressed, this.loading = false, this.icon});
  final String label;
  final VoidCallback? onPressed;
  final bool loading;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 54,
      width: double.infinity,
      child: FilledButton(
        onPressed: loading ? null : onPressed,
        style: FilledButton.styleFrom(
          backgroundColor: BarodaColors.pinkButton,
          disabledBackgroundColor: const Color(0xFFF0A3BC),
          foregroundColor: BarodaColors.white,
          shape: const StadiumBorder(),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        child: loading
            ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
            : Row(mainAxisSize: MainAxisSize.min, children: [
                if (icon != null) ...[Icon(icon, size: 20), const SizedBox(width: 10)],
                Text(label),
              ]),
      ),
    );
  }
}

class SecondaryButton extends StatelessWidget {
  const SecondaryButton({super.key, required this.label, required this.onPressed});
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 54,
      width: double.infinity,
      child: OutlinedButton(
        onPressed: onPressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: BarodaColors.navy,
          backgroundColor: BarodaColors.white,
          side: const BorderSide(color: BarodaColors.border, width: 1.5),
          shape: const StadiumBorder(),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        child: Text(label),
      ),
    );
  }
}

/// En-tête des étapes d'inscription : bouton retour + barre de progression « Étape n sur 4 ».
class StepHeader extends StatelessWidget {
  const StepHeader({super.key, required this.step, this.total = 4, this.onBack});
  final int step;
  final int total;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 8),
      child: Row(children: [
        RoundIconButton(icon: Icons.chevron_left_rounded, label: 'Retour', onPressed: onBack ?? () => Navigator.of(context).maybePop()),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(
              children: List.generate(
                total,
                (i) => Expanded(
                  child: Container(
                    height: 4,
                    margin: EdgeInsets.only(right: i == total - 1 ? 0 : 4),
                    decoration: BoxDecoration(
                      color: i < step ? BarodaColors.pinkButton : const Color(0xFFE1E4EC),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text('Étape $step sur $total',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: BarodaColors.darkText)),
          ]),
        ),
      ]),
    );
  }
}

class RoundIconButton extends StatelessWidget {
  const RoundIconButton({super.key, required this.icon, required this.label, required this.onPressed});
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: label,
      child: Material(
        color: BarodaColors.white,
        shape: const CircleBorder(side: BorderSide(color: Color(0xFFE6E8EE))),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onPressed,
          child: SizedBox(width: 44, height: 44, child: Icon(icon, color: BarodaColors.navy)),
        ),
      ),
    );
  }
}

/// Puce sélectionnable (centres d'intérêt, langues, filtres).
class SelectChip extends StatelessWidget {
  const SelectChip({super.key, required this.label, required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: selected ? BarodaColors.pinkButton : BarodaColors.white,
        shape: StadiumBorder(side: BorderSide(color: selected ? BarodaColors.pinkButton : BarodaColors.border)),
        child: InkWell(
          customBorder: const StadiumBorder(),
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 40),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                if (selected) ...[const Icon(Icons.check_rounded, size: 16, color: Colors.white), const SizedBox(width: 6)],
                Text(label,
                    style: TextStyle(
                        fontSize: 14, fontWeight: FontWeight.w600, color: selected ? Colors.white : BarodaColors.navy)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Encadré d'information (confidentialité, sécurité).
class InfoBox extends StatelessWidget {
  const InfoBox({super.key, required this.icon, required this.text, this.dark = false});
  final IconData icon;
  final String text;
  final bool dark;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: dark ? BarodaColors.navy : BarodaColors.white,
        borderRadius: BorderRadius.circular(16),
        border: dark ? null : Border.all(color: const Color(0xFFE6E8EE)),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 20, color: dark ? const Color(0xFFF7A8C1) : BarodaColors.deep),
        const SizedBox(width: 12),
        Expanded(
          child: Text(text,
              style: TextStyle(fontSize: 13, height: 1.5, color: dark ? Colors.white : BarodaColors.grayText)),
        ),
      ]),
    );
  }
}

/// Avatars prédéfinis : initiales sur une couleur de la charte (jamais de vert).
class AvatarCircle extends StatelessWidget {
  const AvatarCircle({super.key, required this.preset, required this.initials, this.size = 48});
  final String preset;
  final String initials;
  final double size;

  static const presets = <String, (Color, Color)>{
    'a1': (BarodaColors.pinkButton, Colors.white),
    'a2': (BarodaColors.deep, Colors.white),
    'a3': (BarodaColors.pinkSoft, Color(0xFFB0103F)),
    'a4': (Color(0xFFE4E7F2), BarodaColors.deep),
    'a5': (Color(0xFF2A3560), Colors.white),
    'a6': (BarodaColors.navy, Color(0xFFF7A8C1)),
    'a7': (Color(0xFFF7A8C1), BarodaColors.navy),
    'a8': (Color(0xFF8B93B5), Colors.white),
  };

  @override
  Widget build(BuildContext context) {
    final (bg, fg) = presets[preset] ?? presets['a1']!;
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
      child: Text(initials.toUpperCase(),
          style: TextStyle(color: fg, fontWeight: FontWeight.w700, fontSize: size * 0.36, letterSpacing: 0.5)),
    );
  }
}

String initialsOf(String? pseudonym) {
  final letters = (pseudonym ?? '').replaceAll(RegExp(r'[^A-Za-z]'), '');
  if (letters.isEmpty) return '?';
  return letters.substring(0, letters.length >= 2 ? 2 : 1);
}

void showError(BuildContext context, Object error) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(error.toString())));
}

/// Écran d'erreur réseau avec bouton « Réessayer » : l'app ne plante jamais sur une coupure.
class RetryView extends StatelessWidget {
  const RetryView({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.wifi_off_rounded, size: 40, color: BarodaColors.deep),
          const SizedBox(height: 16),
          Text(error.toString(), textAlign: TextAlign.center, style: const TextStyle(color: BarodaColors.darkText)),
          const SizedBox(height: 20),
          SecondaryButton(label: 'Réessayer', onPressed: onRetry),
        ]),
      ),
    );
  }
}
