'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorBox, Shell, useRole } from '@/components/Shell';
import { api, can } from '@/lib/api';

interface Retention {
  likeExpiryDays: number;
  notificationRetentionDays: number;
  technicalLogRetentionDays: number;
}
interface Country { code: string; name: string; dialCode: string; enabled: boolean }
interface Plan { code: string; name: string; active: boolean; features: Record<string, unknown> }
interface Version { platform: 'android' | 'ios'; minVersion: string; latestVersion: string }

/** Réglages : durées de conservation, pays ouverts, formules, versions de l'application. */
export default function SettingsPage() {
  const role = useRole();
  const superAdmin = can(role);
  const [retention, setRetention] = useState<Retention | null>(null);
  const [countries, setCountries] = useState<Country[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, c, p, v] = await Promise.all([
        api<{ retention: Retention }>('/admin/settings'),
        api<Country[]>('/admin/countries'),
        api<Plan[]>('/admin/plans'),
        api<Version[]>('/admin/app-versions'),
      ]);
      setRetention(s.retention);
      setCountries(c);
      setPlans(p);
      setVersions(v);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<unknown>, message: string) {
    setError(null);
    setSaved(null);
    try {
      await fn();
      setSaved(message);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Shell title="Réglages" subtitle={superAdmin ? undefined : 'Lecture seule : seul le Super Admin modifie ces réglages (sauf les versions).'}>
      <ErrorBox error={error} />
      {saved && <div className="notice">{saved}</div>}

      {retention && (
        <form
          className="card"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            run(() => api('/admin/settings', { method: 'PUT', body: { retention } }), 'Durées de conservation enregistrées.');
          }}
        >
          <h2>Durées de conservation (jours)</h2>
          <div className="grid">
            <label className="field">Cœur non réciproque<input type="number" min={1} max={365} value={retention.likeExpiryDays} disabled={!superAdmin} onChange={(e) => setRetention({ ...retention, likeExpiryDays: Number(e.target.value) })} /></label>
            <label className="field">Notifications<input type="number" min={1} max={90} value={retention.notificationRetentionDays} disabled={!superAdmin} onChange={(e) => setRetention({ ...retention, notificationRetentionDays: Number(e.target.value) })} /></label>
            <label className="field">Journaux techniques<input type="number" min={1} max={365} value={retention.technicalLogRetentionDays} disabled={!superAdmin} onChange={(e) => setRetention({ ...retention, technicalLogRetentionDays: Number(e.target.value) })} /></label>
          </div>
          {superAdmin && <button className="primary" type="submit" style={{ marginTop: 14 }}>Enregistrer</button>}
        </form>
      )}

      <div className="card">
        <h2>Pays autorisés</h2>
        <table>
          <thead><tr><th>Pays</th><th>Indicatif</th><th>État</th>{superAdmin && <th />}</tr></thead>
          <tbody>
            {countries.map((c) => (
              <tr key={c.code}>
                <td>{c.name} ({c.code})</td>
                <td>{c.dialCode}</td>
                <td><span className={`badge ${c.enabled ? 'dark' : ''}`}>{c.enabled ? 'Ouvert' : 'Fermé'}</span></td>
                {superAdmin && (
                  <td>
                    <button onClick={() => run(() => api(`/admin/countries/${c.code}`, { method: 'PATCH', body: { enabled: !c.enabled } }), 'Pays mis à jour.')}>
                      {c.enabled ? 'Fermer' : 'Ouvrir'}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Formules</h2>
        <div className="notice" style={{ marginBottom: 12 }}>
          Le paiement (Orange Money, Moov Money) n’est pas encore branché. Le blocage et le signalement restent gratuits pour tous.
        </div>
        <table>
          <thead><tr><th>Formule</th><th>Fonctionnalités</th><th>État</th>{superAdmin && <th />}</tr></thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.code}>
                <td><strong>{p.name}</strong></td>
                <td><code>{JSON.stringify(p.features)}</code></td>
                <td><span className={`badge ${p.active ? 'dark' : ''}`}>{p.active ? 'Active' : 'Inactive'}</span></td>
                {superAdmin && (
                  <td className="row">
                    <button onClick={() => run(() => api(`/admin/plans/${p.code}`, { method: 'PATCH', body: { active: !p.active } }), 'Formule mise à jour.')}>
                      {p.active ? 'Désactiver' : 'Activer'}
                    </button>
                    <button
                      onClick={() => {
                        const raw = prompt('Fonctionnalités (JSON), ex. {"dailyLikes": 100}', JSON.stringify(p.features));
                        if (raw === null) return;
                        try {
                          const features = JSON.parse(raw);
                          run(() => api(`/admin/plans/${p.code}`, { method: 'PATCH', body: { features } }), 'Fonctionnalités enregistrées.');
                        } catch {
                          setError('JSON invalide.');
                        }
                      }}
                    >
                      Modifier
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Versions de l’application</h2>
        <p className="muted">En dessous de la version minimale, l’application demande une mise à jour.</p>
        {versions.map((v) => (
          <form
            key={v.platform}
            className="row"
            style={{ marginBottom: 10 }}
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              run(
                () => api(`/admin/app-versions/${v.platform}`, { method: 'PUT', body: { minVersion: data.get('min'), latestVersion: data.get('latest') } }),
                `Version ${v.platform} enregistrée.`,
              );
            }}
          >
            <strong style={{ width: 70 }}>{v.platform === 'ios' ? 'iOS' : 'Android'}</strong>
            <label className="field">Minimale<input name="min" defaultValue={v.minVersion} pattern="\d+\.\d+\.\d+" /></label>
            <label className="field">Dernière<input name="latest" defaultValue={v.latestVersion} pattern="\d+\.\d+\.\d+" /></label>
            {can(role, 'admin') && <button type="submit">Enregistrer</button>}
          </form>
        ))}
      </div>
    </Shell>
  );
}
