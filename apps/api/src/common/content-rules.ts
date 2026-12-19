/**
 * Règles de contenu des profils. BARODA n'a pas de messagerie : un profil ne doit donc pas servir
 * à contourner cette règle en affichant un numéro, un lien ou un identifiant de réseau social.
 */

/** 6 chiffres ou plus (éventuellement séparés par des espaces, points ou tirets) = probable numéro. */
const PHONE_LIKE = /(?:\d[\s.\-()]*){6,}/;
const URL_LIKE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ml|fr|io|me|app|link|ly)\b)/i;
const HANDLE_LIKE = /(^|\s)@[a-z0-9_.]{2,}/i;
const CONTACT_WORDS = /\b(whats\s?app|telegram|snap(chat)?|insta(gram)?|facebook|tiktok|signal|viber|imo)\b/i;

export function containsContactDetails(text: string): boolean {
  return PHONE_LIKE.test(text) || URL_LIKE.test(text) || HANDLE_LIKE.test(text) || CONTACT_WORDS.test(text);
}

/** Pseudonyme : 3 à 20 caractères, lettres, chiffres, point et tiret bas ; pas de suite de chiffres. */
export const PSEUDONYM_PATTERN = /^[A-Za-z0-9._]{3,20}$/;

const CONTACT_FRAGMENTS = /(whats\s?app|telegram|snap|insta|facebook|tiktok|signal|viber)/i;

export function isAcceptablePseudonym(pseudonym: string): boolean {
  return (
    PSEUDONYM_PATTERN.test(pseudonym) &&
    !/\d{5,}/.test(pseudonym) &&
    !/^[._]|[._]$/.test(pseudonym) &&
    !CONTACT_FRAGMENTS.test(pseudonym)
  );
}

/** Violation de contrainte d'unicité PostgreSQL (le code peut être porté par l'erreur ou sa cause). */
export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === '23505' || err?.cause?.code === '23505';
}
