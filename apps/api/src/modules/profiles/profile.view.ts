/**
 * Ce qu'un autre utilisateur peut voir d'un profil. Liste blanche explicite : un champ ajouté
 * plus tard au schéma ne peut pas fuiter par erreur. Jamais : nom réel, numéro, date de naissance, âge.
 */
export interface PublicProfile {
  id: string;
  pseudonym: string;
  avatarPreset: string;
  bio: string | null;
  languages: string[];
  interests: { id: number; name: string; common: boolean }[];
  connectionTypes: { id: number; name: string }[];
  availabilityNote: string | null;
  region: string | null;
  acceptVideo: boolean;
}

export const PUBLIC_PROFILE_KEYS: (keyof PublicProfile)[] = [
  'id',
  'pseudonym',
  'avatarPreset',
  'bio',
  'languages',
  'interests',
  'connectionTypes',
  'availabilityNote',
  'region',
  'acceptVideo',
];

interface ProfileRow {
  userId: string;
  pseudonym: string | null;
  avatarPreset: string;
  bio: string | null;
  languages: string[];
  availabilityNote: string | null;
  regionLabel: string | null;
  showAvailability: boolean;
  useLocation: boolean;
  acceptVideo: boolean;
}

export function toPublicProfile(
  row: ProfileRow,
  interests: { id: number; name: string }[],
  connectionTypes: { id: number; name: string }[],
  viewerInterestIds: Set<number>,
): PublicProfile {
  return {
    id: row.userId,
    pseudonym: row.pseudonym ?? '',
    avatarPreset: row.avatarPreset,
    bio: row.bio,
    languages: row.languages,
    interests: interests.map((i) => ({ id: i.id, name: i.name, common: viewerInterestIds.has(i.id) })),
    connectionTypes,
    availabilityNote: row.showAvailability ? row.availabilityNote : null,
    region: row.useLocation ? row.regionLabel : null,
    acceptVideo: row.acceptVideo,
  };
}
