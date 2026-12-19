'use client';

import { useEffect, useState } from 'react';
import { ErrorBox, Shell } from '@/components/Shell';
import { api, formatDate } from '@/lib/api';

interface Entry {
  id: number;
  adminEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

const ACTIONS: Record<string, string> = {
  'admin.login': 'Connexion',
  'admin.totp_enabled': 'Double authentification activée',
  'admin.password_changed': 'Mot de passe changé',
  'admin.create': 'Administrateur créé',
  'admin.update': 'Administrateur modifié',
  'user.update': 'Utilisateur modifié',
  'user.delete': 'Utilisateur supprimé',
  'user.recovery_code_reset': 'Nouveau code de récupération',
  'report.update': 'Signalement traité',
  'settings.update': 'Réglages modifiés',
  'country.create': 'Pays ajouté',
  'country.update': 'Pays modifié',
  'plan.update': 'Formule modifiée',
  'app_version.update': 'Version modifiée',
};

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Entry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ items: Entry[] }>(`/admin/audit-log?page=${page}`)
      .then((r) => setItems(r.items))
      .catch((e) => setError(e.message));
  }, [page]);

  return (
    <Shell title="Journal d’audit" subtitle="Toutes les actions des administrateurs, les plus récentes en premier.">
      <ErrorBox error={error} />
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Administrateur</th><th>Action</th><th>Cible</th><th>Détails</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id}>
                <td>{formatDate(e.createdAt)}</td>
                <td>{e.adminEmail ?? '—'}</td>
                <td>{ACTIONS[e.action] ?? e.action}</td>
                <td>{e.targetType ? `${e.targetType} ${e.targetId?.slice(0, 8)}` : '—'}</td>
                <td><code style={{ fontSize: 12 }}>{Object.keys(e.metadata).length ? JSON.stringify(e.metadata) : ''}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 12 }}>
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>Précédent</button>
          <span className="muted">Page {page}</span>
          <button disabled={items.length < 100} onClick={() => setPage(page + 1)}>Suivant</button>
        </div>
      </div>
    </Shell>
  );
}
