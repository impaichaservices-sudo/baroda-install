'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorBox, Shell } from '@/components/Shell';
import { api, formatDate, Role, ROLE_LABELS } from '@/lib/api';

interface Admin { id: string; email: string; role: Role; active: boolean; createdAt: string }

/** Équipe (Super Admin) : créer un administrateur, changer son rôle, le désactiver, réinitialiser sa double authentification. */
export default function TeamPage() {
  const [team, setTeam] = useState<Admin[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('moderator');
  const [created, setCreated] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwDone, setPwDone] = useState(false);

  const load = useCallback(async () => {
    try {
      setTeam(await api<Admin[]>('/admin/admins'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Shell title="Équipe" subtitle="Chaque rôle a des droits limités ; toutes les actions sont inscrites au journal d’audit.">
      <ErrorBox error={error} />
      <form
        className="card row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          run(async () => {
            setCreated(await api('/admin/admins', { method: 'POST', body: { email, role } }));
            setEmail('');
          });
        }}
      >
        <input type="email" required placeholder="adresse@exemple.ml" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Adresse e-mail" />
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="Rôle">
          {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
          ))}
        </select>
        <button className="primary" type="submit">Ajouter</button>
      </form>
      {created && (
        <div className="notice">
          Compte créé pour <strong>{created.email}</strong>. Mot de passe provisoire (affiché une seule fois) :{' '}
          <strong>{created.temporaryPassword}</strong>. La double authentification sera configurée à sa première connexion.
        </div>
      )}
      <div className="card table-wrap">
        <table>
          <thead><tr><th>E-mail</th><th>Rôle</th><th>État</th><th>Créé le</th><th /></tr></thead>
          <tbody>
            {team.map((a) => (
              <tr key={a.id}>
                <td>{a.email}</td>
                <td>
                  <select value={a.role} onChange={(e) => run(() => api(`/admin/admins/${a.id}`, { method: 'PATCH', body: { role: e.target.value } }))} aria-label={`Rôle de ${a.email}`}>
                    {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </td>
                <td><span className={`badge ${a.active ? 'dark' : 'pink'}`}>{a.active ? 'Actif' : 'Désactivé'}</span></td>
                <td>{formatDate(a.createdAt)}</td>
                <td className="row">
                  <button onClick={() => run(() => api(`/admin/admins/${a.id}`, { method: 'PATCH', body: { active: !a.active } }))}>
                    {a.active ? 'Désactiver' : 'Réactiver'}
                  </button>
                  <button onClick={() => confirm('Réinitialiser la double authentification ?') && run(() => api(`/admin/admins/${a.id}`, { method: 'PATCH', body: { resetTotp: true } }))}>
                    Réinitialiser la 2FA
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="card"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setPwDone(false);
          run(async () => {
            await api('/admin/auth/password', { method: 'POST', body: pw });
            setPw({ currentPassword: '', newPassword: '' });
            setPwDone(true);
          });
        }}
      >
        <h2>Mon mot de passe</h2>
        <div className="row">
          <input type="password" autoComplete="current-password" placeholder="Mot de passe actuel" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} aria-label="Mot de passe actuel" />
          <input type="password" autoComplete="new-password" minLength={12} placeholder="Nouveau (12 caractères minimum)" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} aria-label="Nouveau mot de passe" />
          <button type="submit">Changer</button>
        </div>
        {pwDone && <div className="notice" style={{ marginTop: 10 }}>Mot de passe changé.</div>}
      </form>
    </Shell>
  );
}
