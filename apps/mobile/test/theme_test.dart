import 'package:baroda/app/theme.dart';
import 'package:baroda/features/onboarding/phone_field.dart';
import 'package:baroda/widgets/common.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Une couleur est « verte » si sa teinte est entre 75° et 165° avec une saturation visible.
bool isGreen(Color c) {
  final hsl = HSLColor.fromColor(c);
  return hsl.saturation > 0.2 && hsl.hue >= 75 && hsl.hue <= 165;
}

void main() {
  test('la charte ne contient aucun vert', () {
    const palette = [
      BarodaColors.navy,
      BarodaColors.deep,
      BarodaColors.pink,
      BarodaColors.pinkButton,
      BarodaColors.pinkText,
      BarodaColors.pinkSoft,
      BarodaColors.grayBg,
      BarodaColors.grayText,
      BarodaColors.darkText,
      BarodaColors.border,
      BarodaColors.onNavyMuted,
    ];
    for (final c in palette) {
      expect(isGreen(c), isFalse, reason: '$c ressemble à du vert');
    }
    for (final (bg, fg) in AvatarCircle.presets.values) {
      expect(isGreen(bg) || isGreen(fg), isFalse);
    }
  });

  test('le numéro malien doit compter 8 chiffres', () {
    expect(PhoneField.validate('76451238'), isNull);
    expect(PhoneField.validate('76 45 12 38'), isNull);
    expect(PhoneField.validate('7645123'), isNotNull);
    expect(PhoneField.validate(''), isNotNull);
  });

  test('les initiales de l’avatar viennent du pseudonyme', () {
    expect(initialsOf('Soleil_Bko'), 'So');
    expect(initialsOf(null), '?');
  });
}
