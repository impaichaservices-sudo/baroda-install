'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorBox, Shell, useRole } from '@/components/Shell';
import { api, can, formatDate, REASON_LABELS, STATUS_LABELS } from '@/lib/api';

interface UserRow {
  id: string;
  pseudonym: string | null;
  status: string;
  moderationHold: boolean;
  profileComplete: boolean;
  createdAt: string;
  openReports: number;
}
interface UserDetail {
  id: string;
  status: 'active' | 'suspended';
  moderationHold: boolean;
  plan: string;
  createdAt: string;
  profile: { pseudonym: string | null; bio: string | null; languages: string[]; complete: boolean; discoverable: boolean };
  contactsCount: number;
  reportsReceived: { id: string; reason: string; description: string | null; status: string; priority: boolean; createdAt: string }[];
}

/** Utilisateurs : recherche par pseudonyme ou par numéro (le numéro n'est jamais affiché). */
export default function UsersPage() {
  const role = useRole();
  const [q, setQ] = useState('');
  const [phone, setPhone] = useState('');
  const [filter, setFilter] = useState('');
  const [rows, setRows] = useState<UserRow[]>([]);
  const [selected, setSelected] = useState<UserDetail | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (phone) params.set('phone', phone);
    if (filter === 'suspended') params.set('status', 'suspended');
    if (filter === 'hold') params.set('hold', 'true');
    try {
      setRows((await api<{ items: UserRow[] }>(`/admin/users?${params}`)).items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [q, phone, filter]);

  useEffect(() => {
    load();
  }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(id: string) {
    setRecovery(null);
    try {
      setSelected(await api<UserDetail>(`/admin/users/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function update(body: Record<string, unknown>) {
    if (!selected) return;
    try {
      setSelected(await api<UserDetail>(`/admin/users/${selected.id}`, { method: 'PATCH', body }));
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove() {
    if (!selected || !confirm('Supprimer définitivement ce compte et toutes ses données ?')) return;
    try {
      await api(`/admin/users/${selected.id}`, { method: 'DELETE' });
      setSelected(null);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function resetRecovery() {
    if (!selected || !confirm('Générer un nouveau code de récupération ? Faites-le seulement après avoir vérifié l’identité de la personne.')) return;
    try {
      setRecovery((await api<{ recoveryCode: string }>(`/admin/users/${selected.id}/recovery-code`, { method: 'POST' })).recoveryCode);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Shell title="Utilisateurs" subtitle="Aucun numéro, aucun âge et aucun appel ne sont visibles ici.">
      <ErrorBox error={error} />
      <form
        className="card row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          load();
        }}
      >
        <input placeholder="Pseudonyme" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pseudonyme" />
        <input placeholder="Numéro (8 chiffres)" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Numéro de téléphone" />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtre">
          <option value="">Tous</option>
          <option value="suspended">Suspendus</option>
          <option value="hold">En retrait de la découverte</option>
        </select>
        <button className="primary" type="submit">Rechercher</button>
      </form>

      {selected && (
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2>{selected.profile.pseudonym ?? '(profil incomplet)'}</h2>
            <button onClick={() => setSelected(null)}>Fermer</button>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <span className={`badge ${selected.status === 'suspended' ? 'pink' : ''}`}>{STATUS_LABELS[selected.status]}</span>
            {selected.moderationHold && <span className="badge pink">En retrait de la découverte</span>}
            <span className="badge">{selected.contactsCount} contacts</span>
            <span className="muted">Inscrit le {formatDate(selected.createdAt)}</span>
          </div>
          {selected.profile.bio && <p>« {selected.profile.bio} »</p>}
          {can(role, 'admin', 'moderator') && (
            <div className="row" style={{ marginBottom: 14 }}>
              {selected.status === 'active' ? (
                <button className="danger" onClick={() => update({ status: 'suspended' })}>Suspendre</button>
              ) : (
                <button onClick={() => update({ status: 'active' })}>Réactiver</button>
              )}
              <button onClick={() => update({ moderationHold: !selected.moderationHold })}>
                {selected.moderationHold ? 'Remettre dans la découverte' : 'Retirer de la découverte'}
              </button>
              {can(role, 'admin') && <button onClick={resetRecovery}>Nouveau code de récupération</button>}
              {can(role, 'admin') && <button className="danger" onClick={remove}>Supprimer le compte</button>}
            </div>
          )}
          {recovery && (
            <div className="notice" style={{ marginBottom: 14 }}>
              Nouveau code à remettre à la personne (affiché une seule fois) : <strong>{recovery}</strong>
            </div>
          )}
          <h2>Signalements reçus</h2>
          {selected.reportsReceived.length === 0 ? (
            <div className="muted">Aucun.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Motif</th><th>Description</th><th>État</th></tr></thead>
                <tbody>
                  {selected.reportsReceived.map((r) => (
                    <tr key={r.id}>
                      <td>{formatDate(r.createdAt)}</td>
                      <td>{r.priority && <span className="badge pink">Prioritaire</span>} {REASON_LABELS[r.reason]}</td>
                      <td>{r.description ?? '—'}</td>
                      <td>{STATUS_LABELS[r.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="card table-wrap">
        <table>
          <thead>
            <tr><th>Pseudonyme</th><th>État</th><th>Profil</th><th>Signalements ouverts</th><th>Inscription</th></tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="clickable" onClick={() => open(u.id)}>
                <td><strong>{u.pseudonym ?? '—'}</strong></td>
                <td>
                  <span className={`badge ${u.status === 'suspended' ? 'pink' : ''}`}>{STATUS_LABELS[u.status]}</span>{' '}
                  {u.moderationHold && <span className="badge pink">Retrait</span>}
                </td>
                <td>{u.profileComplete ? 'Complet' : 'Incomplet'}</td>
                <td>{u.openReports}</td>
                <td>{formatDate(u.createdAt)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={5} className="muted">Aucun utilisateur trouvé.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
