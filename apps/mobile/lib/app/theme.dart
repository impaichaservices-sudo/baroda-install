import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// Charte BARODA. Aucun vert, nulle part.
class BarodaColors {
  static const navy = Color(0xFF10172F); // Bleu nuit
  static const deep = Color(0xFF17234A); // Bleu profond
  static const pink = Color(0xFFF51F62); // Rose vif : icônes, accents
  static const pinkButton = Color(0xFFE0185A); // Rose des boutons (texte blanc lisible)
  static const pinkText = Color(0xFFC8124D); // Rose des petits textes et liens
  static const pinkSoft = Color(0xFFFDE3EB);
  static const white = Color(0xFFFFFFFF);
  static const grayBg = Color(0xFFF3F4F7); // Gris clair
  static const grayText = Color(0xFF6B7280); // Gris texte (sur blanc)
  static const darkText = Color(0xFF4B5263); // Texte secondaire sur fond gris
  static const border = Color(0xFFDDE0E8);
  static const onNavyMuted = Color(0xFF9AA1BF);
}

ThemeData buildBarodaTheme() {
  final base = ThemeData(useMaterial3: true, brightness: Brightness.light);
  final text = GoogleFonts.plusJakartaSansTextTheme(base.textTheme).apply(
    bodyColor: BarodaColors.navy,
    displayColor: BarodaColors.navy,
  );
  return base.copyWith(
    scaffoldBackgroundColor: BarodaColors.grayBg,
    colorScheme: const ColorScheme.light(
      primary: BarodaColors.pinkButton,
      onPrimary: BarodaColors.white,
      secondary: BarodaColors.deep,
      onSecondary: BarodaColors.white,
      surface: BarodaColors.white,
      onSurface: BarodaColors.navy,
      error: BarodaColors.pinkText,
    ),
    textTheme: text.copyWith(
      headlineMedium: text.headlineMedium?.copyWith(fontSize: 26, fontWeight: FontWeight.w800, height: 1.2),
      bodyLarge: text.bodyLarge?.copyWith(fontSize: 15, height: 1.5, color: BarodaColors.darkText),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: BarodaColors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: BarodaColors.border, width: 1.5),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: BarodaColors.pinkButton, width: 2),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: BarodaColors.pinkText, width: 1.5),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(16),
        borderSide: const BorderSide(color: BarodaColors.pinkText, width: 2),
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? BarodaColors.pinkButton : BarodaColors.white,
      ),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: const WidgetStatePropertyAll(BarodaColors.white),
      trackColor: WidgetStateProperty.resolveWith(
        (s) => s.contains(WidgetState.selected) ? BarodaColors.pinkButton : const Color(0xFFC9CDD8),
      ),
      trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
    ),
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: BarodaColors.navy,
      behavior: SnackBarBehavior.floating,
    ),
  );
}
