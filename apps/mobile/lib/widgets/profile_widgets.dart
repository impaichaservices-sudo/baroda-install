import 'package:flutter/material.dart';

import '../app/theme.dart';
import '../data/models.dart';

const languageNames = <String, String>{
  'fr': 'Français',
  'bm': 'Bambara',
  'en': 'Anglais',
  'ar': 'Arabe',
  'ff': 'Peul',
  'son': 'Songhaï',
  'snk': 'Soninké',
  'tmh': 'Tamasheq',
};

/// Puce d'information. Les centres d'intérêt communs sont en rose.
class InfoChip extends StatelessWidget {
  const InfoChip(this.label, {super.key, this.common = false});
  final String label;
  final bool common;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: common ? BarodaColors.pinkSoft : BarodaColors.white,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: common ? const Color(0xFFF9B8CC) : BarodaColors.border),
      ),
      child: Text(label,
          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: common ? BarodaColors.pinkText : BarodaColors.navy)),
    );
  }
}

class InterestChips extends StatelessWidget {
  const InterestChips({super.key, required this.interests});
  final List<ProfileInterest> interests;

  @override
  Widget build(BuildContext context) {
    final sorted = [...interests]..sort((a, b) => (b.common ? 1 : 0) - (a.common ? 1 : 0));
    return Wrap(spacing: 6, runSpacing: 6, children: [for (final i in sorted) InfoChip(i.name, common: i.common)]);
  }
}

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(text.toUpperCase(),
      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 0.6, color: BarodaColors.darkText));
}
