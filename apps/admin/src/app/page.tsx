'use client';

import { useEffect, useState } from 'react';
import { ErrorBox, Shell } from '@/components/Shell';
import { api } from '@/lib/api';

interface Stats {
  registeredUsers: number;
  activeUsers7d: number;
  mutualConnections: number;
  openReports: number;
  profilesOnHold: number;
  daily: { day: string; signups: number; mutualConnections: number; calls: number; callMinutes: number }[];
}

/** Tableau de bord : totaux agrégés. Aucune donnée individuelle d'appel n'existe. */
export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Stats>('/admin/stats?days=30').then(setStats).catch((e) => setError(e.message));
  }, []);

  const totals = stats?.daily.reduce(
    (acc, d) => ({ calls: acc.calls + d.calls, minutes: acc.minutes + d.callMinutes, signups: acc.signups + d.signups }),
    { calls: 0, minutes: 0, signups: 0 },
  );
  const maxSignups = Math.max(1, ...(stats?.daily.map((d) => d.signups) ?? [1]));

  return (
    <Shell title="Tableau de bord" subtitle="Chiffres agrégés, sans aucune donnée individuelle d’appel.">
      <ErrorBox error={error} />
      {stats && totals && (
        <>
          <div className="grid">
            <Stat label="Inscrits" value={stats.registeredUsers} />
            <Stat label="Actifs (7 jours)" value={stats.activeUsers7d} />
            <Stat label="Connexions mutuelles" value={stats.mutualConnections} />
            <Stat label="Appels (30 jours)" value={totals.calls} />
            <Stat label="Minutes d’appel (30 jours)" value={totals.minutes} />
            <Stat label="Signalements ouverts" value={stats.openReports} pink={stats.openReports > 0} />
            <Stat label="Profils en retrait" value={stats.profilesOnHold} pink={stats.profilesOnHold > 0} />
          </div>
          <div className="card">
            <h2>Inscriptions par jour (30 derniers jours) — {totals.signups} au total</h2>
            {stats.daily.length === 0 ? (
              <div className="muted">Pas encore de données.</div>
            ) : (
              <div className="bars" role="img" aria-label="Inscriptions par jour">
                {stats.daily.map((d) => (
                  <div key={d.day} title={`${d.day} : ${d.signups}`} style={{ height: `${(d.signups / maxSignups) * 100}%` }} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}

function Stat({ label, value, pink }: { label: string; value: number; pink?: boolean }) {
  return (
    <div className="card stat">
      <div className="value" style={pink ? { color: 'var(--pink-text)' } : undefined}>
        {value.toLocaleString('fr-FR')}
      </div>
      <div className="label">{label}</div>
    </div>
  );
}
