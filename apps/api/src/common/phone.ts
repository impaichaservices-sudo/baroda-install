/** Normalisation des numéros nationaux vers le format E.164, selon le pays (Mali : +223 et 8 chiffres). */
export interface CountryRule {
  code: string;
  dialCode: string;
  nationalNumberLength: number;
  enabled: boolean;
}

export function toE164(nationalNumber: string, country: CountryRule): string | null {
  const digits = nationalNumber.replace(/[\s.\-()]/g, '');
  const dial = country.dialCode.replace('+', '');
  let national = digits;
  if (national.startsWith('+' + dial)) national = national.slice(dial.length + 1);
  else if (national.startsWith('00' + dial)) national = national.slice(dial.length + 2);
  if (!/^\d+$/.test(national) || national.length !== country.nationalNumberLength) return null;
  return `+${dial}${national}`;
}

/** Version masquée pour l'affichage au propriétaire du compte : +223 •• •• •• 38. */
export function maskE164(e164: string, dialCode: string): string {
  const national = e164.slice(dialCode.length);
  return `${dialCode} •• •• •• ${national.slice(-2)}`;
}
