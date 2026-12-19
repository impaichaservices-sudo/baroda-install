/**
 * Données initiales : pays, catalogue des centres d'intérêt (section 3 du cahier des charges),
 * types de connexion, formules et versions. L'administrateur pourra tout modifier ensuite.
 */
export const COUNTRIES = [
  { code: 'ML', dialCode: '+223', name: 'Mali', timezone: 'Africa/Bamako', nationalNumberLength: 8, enabled: true },
];

export const INTEREST_CATALOG: { slug: string; name: string; interests: [string, string][] }[] = [
  {
    slug: 'relations-vie-sociale',
    name: 'Relations et vie sociale',
    interests: [
      ['relation-amoureuse', 'Relation amoureuse'],
      ['amitie', 'Amitié'],
      ['famille-vie-sociale', 'Famille et vie sociale'],
      ['rencontres-decouvertes', 'Rencontres et découvertes humaines'],
    ],
  },
  {
    slug: 'business-economie',
    name: 'Business et économie',
    interests: [
      ['business', 'Business'],
      ['entrepreneuriat', 'Entrepreneuriat'],
      ['commerce', 'Commerce'],
      ['investissement', 'Investissement'],
      ['marketing', 'Marketing'],
      ['finance', 'Finance'],
      ['agriculture', 'Agriculture'],
      ['immobilier', 'Immobilier'],
      ['opportunites-professionnelles', 'Opportunités professionnelles'],
      ['emploi-carriere', 'Emploi et carrière'],
    ],
  },
  {
    slug: 'sports',
    name: 'Sports',
    interests: [
      ['football', 'Football'],
      ['basketball', 'Basketball'],
      ['athletisme', 'Athlétisme'],
      ['sports-de-combat', 'Sports de combat'],
      ['fitness', 'Fitness'],
      ['jeux-sportifs', 'Jeux sportifs'],
      ['autres-sports', 'Autres sports'],
    ],
  },
  {
    slug: 'culture-divertissement',
    name: 'Culture et divertissement',
    interests: [
      ['musique', 'Musique'],
      ['cinema', 'Cinéma'],
      ['series', 'Séries'],
      ['danse', 'Danse'],
      ['humour', 'Humour'],
      ['art', 'Art'],
      ['photographie', 'Photographie'],
      ['mode', 'Mode'],
      ['culture-africaine', 'Culture africaine'],
      ['traditions', 'Traditions'],
    ],
  },
  {
    slug: 'technologies',
    name: 'Technologies',
    interests: [
      ['informatique', 'Informatique'],
      ['intelligence-artificielle', 'Intelligence artificielle'],
      ['programmation', 'Programmation'],
      ['technologie', 'Technologie'],
      ['jeux-video', 'Jeux vidéo'],
      ['innovation', 'Innovation'],
      ['cybersecurite', 'Cybersécurité'],
      ['internet-numerique', 'Internet et numérique'],
    ],
  },
  {
    slug: 'societe-connaissances',
    name: 'Société et connaissances',
    interests: [
      ['politique', 'Politique'],
      ['actualites', 'Actualités'],
      ['education', 'Éducation'],
      ['sciences', 'Sciences'],
      ['histoire', 'Histoire'],
      ['religion', 'Religion'],
      ['philosophie', 'Philosophie'],
      ['developpement-personnel', 'Développement personnel'],
      ['debats-idees', 'Débats et idées'],
    ],
  },
  {
    slug: 'voyages-loisirs',
    name: 'Voyages et loisirs',
    interests: [
      ['voyage', 'Voyage'],
      ['tourisme', 'Tourisme'],
      ['cuisine', 'Cuisine'],
      ['nature', 'Nature'],
      ['lecture', 'Lecture'],
      ['automobile', 'Automobile'],
      ['nouveaux-endroits', 'Découverte de nouveaux endroits'],
    ],
  },
];

/** Section 3 du cahier des charges : neuf types de connexion, jamais uniquement amoureux. */
export const CONNECTION_TYPES: [string, string][] = [
  ['amoureuse', 'Relation amoureuse'],
  ['amitie', 'Amitié'],
  ['professionnelle', 'Relations professionnelles'],
  ['opportunites-commerciales', 'Opportunités commerciales'],
  ['partenariats', "Partenariats d'affaires"],
  ['discussions-intellectuelles', 'Discussions intellectuelles'],
  ['echanges-culturels', 'Échanges culturels'],
  ['communautes', 'Communautés et passions communes'],
  ['decouvertes', 'Découvertes et rencontres humaines'],
];

export const PLANS = [
  { code: 'free', name: 'Gratuit', active: true, sort: 0, features: {} },
  { code: 'premium', name: 'Premium', active: false, sort: 1, features: {} },
  { code: 'vip', name: 'VIP', active: false, sort: 2, features: {} },
];

export const APP_VERSIONS = [
  { platform: 'android' as const, minVersion: '0.1.0', latestVersion: '0.1.0' },
  { platform: 'ios' as const, minVersion: '0.1.0', latestVersion: '0.1.0' },
];

/** Langues proposées dans les profils (codes ISO 639). */
export const PROFILE_LANGUAGES: Record<string, string> = {
  fr: 'Français',
  bm: 'Bambara',
  en: 'Anglais',
  ar: 'Arabe',
  ff: 'Peul',
  son: 'Songhaï',
  snk: 'Soninké',
  tmh: 'Tamasheq',
};

export const AVATAR_PRESETS = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'];

/** Durées de conservation retenues (points à valider du document d'architecture). */
export const RETENTION_SETTINGS = {
  likeExpiryDays: 30,
  notificationRetentionDays: 7,
  technicalLogRetentionDays: 30,
};
