import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/config.dart';
import '../../app/theme.dart';

/// Champ « numéro mobile malien » : indicatif +223 fixe, 8 chiffres.
class PhoneField extends StatelessWidget {
  const PhoneField({super.key, required this.controller, this.onSubmitted});
  final TextEditingController controller;
  final VoidCallback? onSubmitted;

  static String? validate(String? value) {
    final digits = (value ?? '').replaceAll(RegExp(r'\D'), '');
    if (digits.length != AppConfig.defaultNationalLength) {
      return 'Saisissez les ${AppConfig.defaultNationalLength} chiffres de votre numéro.';
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Text('Numéro mobile malien',
          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: BarodaColors.darkText)),
      const SizedBox(height: 8),
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          height: 58,
          padding: const EdgeInsets.symmetric(horizontal: 14),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: BarodaColors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: BarodaColors.border, width: 1.5),
          ),
          child: const Text('ML ${AppConfig.defaultDialCode}', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: TextFormField(
            controller: controller,
            keyboardType: TextInputType.phone,
            autofillHints: const [AutofillHints.telephoneNumberNational],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: 1),
            decoration: const InputDecoration(hintText: '76 12 34 56'),
            validator: validate,
            onFieldSubmitted: (_) => onSubmitted?.call(),
          ),
        ),
      ]),
    ]);
  }
}
