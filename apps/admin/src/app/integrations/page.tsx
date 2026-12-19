'use client';

import { FormEvent, useEffect, useState } from 'react';
import { ErrorBox, Shell } from '@/components/Shell';
import { api } from '@/lib/api';

interface Status {
  livekit: { configured: boolean; source: 'admin' | 'server' | null; url?: string; apiKey?: string };
  fcm: { configured: boolean; source: 'admin' | 'server' | null; projectId?: string; clientEmail?: string };
}

interface Updates {
  available: boolean;
  repo?: string | null;
  deployKey?: string | null;
  status?: { state: string; access: string; commit: string; checkedAt: string } | null;
}

const UPDATE_LABELS: Record<string, string> = {
  never: 'Pas encore vérifié',
  up_to_date: 'À jour',
  updating: 'Mise à jour en cours…',
  updated: 'Mis à jour',
  failed: 'Échec de la dernière mise à jour (l’ancienne version continue de tourner)',
  no_access: 'GitHub inaccessible : ajoutez la clé ci-dessous au dépôt',
};

const CHECK_LABELS: Record<string, string> = {
  ok: 'Clés vérifiées auprès de LiveKit : les appels sont prêts.',
  invalid_keys: 'Enregistré, mais LiveKit refuse ces clés : vérifiez la clé et le secret.',
  unreachable: 'Enregistré, mais LiveKit ne répond pas à cette adresse : vérifiez l’URL.',
};

/** Clés des services externes, réservé au Super Admin. Les secrets ne sont jamais réaffichés. */
export default function IntegrationsPage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lk, setLk] = useState({ url: '', apiKey: '', apiSecret: '' });
  const [fcmJson, setFcmJson] = useState('');
  const [keys, setKeys] = useState<Record<string, string> | null>(null);
  const [updates, setUpdates] = useState<Updates | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Status>('/admin/integrations').then(setStatus).catch((e) => setError((e as Error).message));
    api<Updates>('/admin/system/updates').then(setUpdates).catch(() => undefined);
  }, []);

  async function run(fn: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function saveLivekit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const r = await api<{ check: string; status: Status }>('/admin/integrations/livekit', { method: 'PUT', body: lk });
      setStatus(r.status);
      setLk({ url: '', apiKey: '', apiSecret: '' });
      setNotice(CHECK_LABELS[r.check] ?? 'Enregistré.');
    });
  }

  function saveFcm(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const r = await api<{ status: Status }>('/admin/integrations/fcm', { method: 'PUT', body: { serviceAccountJson: fcmJson } });
      setStatus(r.status);
      setFcmJson('');
      setNotice('Clé Firebase enregistrée : les notifications d’appel sont actives.');
    });
  }

  async function readFile(file: File | undefined) {
    if (file) setFcmJson(await file.text());
  }

  const source = (s: 'admin' | 'server' | null) => (s === 'admin' ? 'saisies ici' : s === 'server' ? 'fichier du serveur' : '');

  return (
    <Shell title="Services connectés" subtitle="Clés des appels (LiveKit) et des notifications (Firebase). Elles sont chiffrées et jamais réaffichées.">
      <ErrorBox error={error} />
      {notice && <div className="notice">{notice}</div>}

      <form className="card" onSubmit={saveLivekit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Appels audio et vidéo : LiveKit</h2>
        <div>
          {status?.livekit.configured ? (
            <span className="badge dark">
              Configuré ({source(status.livekit.source)}) : {status.livekit.url}, clé {status.livekit.apiKey}
            </span>
          ) : (
            <span className="badge pink">Non configuré : les appels sont désactivés</span>
          )}
        </div>
        <div className="muted">
          Dans LiveKit Cloud : Paramètres, puis Clés. Collez les trois valeurs du bloc « Variables environnementales ».
        </div>
        <label className="field">
          LIVEKIT_URL
          <input required placeholder="wss://baroda-xxxx.livekit.cloud" value={lk.url} onChange={(e) => setLk({ ...lk, url: e.target.value.trim() })} />
        </label>
        <label className="field">
          LIVEKIT_API_KEY
          <input required autoComplete="off" value={lk.apiKey} onChange={(e) => setLk({ ...lk, apiKey: e.target.value.trim() })} />
        </label>
        <label className="field">
          LIVEKIT_API_SECRET
          <input required type="password" autoComplete="new-password" value={lk.apiSecret} onChange={(e) => setLk({ ...lk, apiSecret: e.target.value.trim() })} />
        </label>
        <div className="row">
          <button className="primary" disabled={busy}>Enregistrer les clés LiveKit</button>
        </div>
      </form>

      <form className="card" onSubmit={saveFcm} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Sonnerie des appels : Firebase</h2>
        <div>
          {status?.fcm.configured ? (
            <span className="badge dark">
              Configuré ({source(status.fcm.source)}) : projet {status.fcm.projectId}
            </span>
          ) : (
            <span className="badge pink">Non configuré : pas de sonnerie quand l’application est fermée</span>
          )}
        </div>
        <div className="muted">
          Choisissez le fichier « baroda-firebase-serveur.json » (Firebase, Paramètres du projet, Comptes de service, Générer une nouvelle clé privée).
        </div>
        <input type="file" accept="application/json,.json" onChange={(e) => readFile(e.target.files?.[0])} />
        {fcmJson && <div className="muted">Fichier chargé ({fcmJson.length} caractères).</div>}
        <div className="row">
          <button className="primary" disabled={busy || !fcmJson}>Enregistrer la clé Firebase</button>
        </div>
      </form>

      {updates?.available && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Mises à jour automatiques</h2>
          <div>
            <span className={updates.status?.state === 'failed' || updates.status?.state === 'no_access' ? 'badge pink' : 'badge dark'}>
              {UPDATE_LABELS[updates.status?.state ?? 'never'] ?? updates.status?.state}
            </span>{' '}
            {updates.status?.commit && <span className="muted">version {updates.status.commit}</span>}
            {updates.status?.checkedAt && <span className="muted"> · vérifié le {new Date(updates.status.checkedAt).toLocaleString('fr-FR', { timeZone: 'Africa/Bamako' })}</span>}
          </div>
          <div className="muted">
            Le serveur vérifie le dépôt GitHub {updates.repo} toutes les 5 minutes et se met à jour tout seul.
            {updates.status?.access === 'public'
              ? ' Le dépôt est lu en public : pour le passer en privé, ajoutez d’abord cette clé dans GitHub (dépôt, Settings, Deploy keys, Add deploy key, sans cocher « Allow write access »).'
              : ' Accès par la clé de déploiement ci-dessous.'}
          </div>
          {updates.deployKey && (
            <label className="field">
              Clé de déploiement du serveur (publique, lecture seule)
              <code className="secret">{updates.deployKey}</code>
            </label>
          )}
        </div>
      )}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Clés de sauvegarde du serveur</h2>
        <div className="muted">
          Sans ces deux clés, les numéros de téléphone chiffrés seraient perdus en cas de réinstallation. Copiez-les une fois
          dans un endroit sûr, hors de ce serveur (gestionnaire de mots de passe, fichier sur une clé USB).
        </div>
        {keys ? (
          Object.entries(keys).map(([k, v]) => (
            <label key={k} className="field">
              {k}
              <code className="secret">{v}</code>
            </label>
          ))
        ) : (
          <div className="row">
            <button disabled={busy} onClick={() => run(async () => setKeys(await api('/admin/system/recovery-keys')))}>
              Afficher les clés de sauvegarde
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}
