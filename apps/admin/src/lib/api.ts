/** Client de l'API d'administration. La session (8 h) est gardée dans l'onglet du navigateur uniquement. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/v1';

export type Role = 'super_admin' | 'admin' | 'moderator' | 'support';
export interface AdminSession {
  accessToken: string;
  admin: { id: string; email: string; role: Role };
}

const KEY = 'baroda_admin_session';

export function getSession(): AdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AdminSession) : null;
  } catch {
    return null;
  }
}

export function setSession(s: AdminSession | null): void {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible : la session reste en mémoire le temps de la page */
  }
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const session = getSession();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.accessToken}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError('API injoignable. Vérifiez la connexion ou l’adresse du serveur.', 0);
  }
  if (res.status === 401 && session) {
    setSession(null);
    if (typeof window !== 'undefined') window.location.href = '/login/';
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const m = (data as { message?: string | string[] }).message;
    throw new ApiError(Array.isArray(m) ? m.join(' ') : m ?? `Erreur ${res.status}`, res.status);
  }
  return data as T;
}

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin: 'Administrateur',
  moderator: 'Modérateur',
  support: 'Support',
};

export const REASON_LABELS: Record<string, string> = {
  harassment: 'Harcèlement ou insultes',
  inappropriate_call_behavior: 'Comportement inapproprié pendant un appel',
  fake_profile: 'Faux profil ou usurpation',
  scam: 'Arnaque ou fraude',
  seems_minor: 'Personne qui semble mineure',
  shocking_content: 'Contenu choquant',
  other: 'Autre',
};

export const STATUS_LABELS: Record<string, string> = {
  open: 'Ouvert',
  in_review: 'En cours',
  resolved: 'Traité',
  dismissed: 'Classé sans suite',
  active: 'Actif',
  suspended: 'Suspendu',
};

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', { timeZone: 'Africa/Bamako', dateStyle: 'short', timeStyle: 'short' });
}

/** Rôles autorisés par écran, identiques aux règles du serveur. */
export function can(role: Role | undefined, ...allowed: Role[]): boolean {
  return role === 'super_admin' || (role !== undefined && allowed.includes(role));
}
