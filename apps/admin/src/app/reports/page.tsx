'use client';

import { useCallback, useEffect, useState } from 'react';
import { ErrorBox, Shell, useRole } from '@/components/Shell';
import { api, can, formatDate, REASON_LABELS, STATUS_LABELS } from '@/lib/api';

interface Report {
  id: string;
  reason: string;
  description: string | null;
  status: string;
  priority: boolean;
  createdAt: string;
  reportedId: string | null;
  reportedPseudonym: string | null;
}

/** Signalements : les prioritaires (« semble mineur ») apparaissent en premier. */
export default function ReportsPage() {
  const role = useRole();
  const [status, setStatus] = useState('open');
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api<{ items: Report[] }>(`/admin/reports${status ? `?status=${status}` : ''}`)).items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [status]);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(r: Report, next: string, releaseHold = false) {
    try {
      await api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status: next, releaseHold } });
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function suspend(r: Report) {
    if (!r.reportedId || !confirm(`Suspendre ${r.reportedPseudonym ?? 'ce compte'} ?`)) return;
    try {
      await api(`/admin/users/${r.reportedId}`, { method: 'PATCH', body: { status: 'suspended' } });
      await decide(r, 'resolved');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const canAct = can(role, 'admin', 'moderator');
  return (
    <Shell title="Signalements" subtitle="Les appels ne sont jamais enregistrés : la description du membre est le seul élément.">
      <ErrorBox error={error} />
      <div className="card row">
        <label className="field" style={{ flexDirection: 'row', alignItems: 'center' }}>
          État
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Ouverts</option>
            <option value="in_review">En cours</option>
            <option value="resolved">Traités</option>
            <option value="dismissed">Classés sans suite</option>
            <option value="">Tous</option>
          </select>
        </label>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Profil signalé</th><th>Motif</th><th>Description</th><th>État</th>{canAct && <th>Décision</th>}</tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td>{formatDate(r.createdAt)}</td>
                <td><strong>{r.reportedPseudonym ?? '(compte supprimé)'}</strong></td>
                <td>{r.priority && <span className="badge pink">Prioritaire</span>} {REASON_LABELS[r.reason]}</td>
                <td style={{ maxWidth: 320 }}>{r.description ?? '—'}</td>
                <td>{STATUS_LABELS[r.status]}</td>
                {canAct && (
                  <td>
                    <div className="row">
                      {r.status === 'open' && <button onClick={() => decide(r, 'in_review')}>Prendre en charge</button>}
                      {(r.status === 'open' || r.status === 'in_review') && (
                        <>
                          <button className="danger" onClick={() => suspend(r)}>Suspendre le compte</button>
                          <button onClick={() => decide(r, 'dismissed', true)}>Classer sans suite</button>
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={6} className="muted">Aucun signalement.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
