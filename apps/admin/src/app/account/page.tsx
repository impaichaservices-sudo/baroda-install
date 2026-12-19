'use client';

import QRCode from 'qrcode';
import { FormEvent, useEffect, useState } from 'react';
import { ErrorBox, Shell } from '@/components/Shell';
import { AdminSession, api, getSession, setSession } from '@/lib/api';

/** Mon compte : double authentification (facultative) et mot de passe. */
export default function AccountPage() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ setupToken: string; secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ totpEnabled: boolean }>('/admin/auth/security').then((r) => setEnabled(r.totpEnabled)).catch((e) => setError((e as Error).message));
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

  const start = () =>
    run(async () => {
      const r = await api<{ setupToken: string; secret: string; otpauthUrl: string }>('/admin/auth/totp/start', { method: 'POST' });
      setSetup({ setupToken: r.setupToken, secret: r.secret, qr: await QRCode.toDataURL(r.otpauthUrl) });
    });

  function confirm(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const session = await api<AdminSession>('/admin/auth/totp/confirm', { method: 'POST', body: { setupToken: setup!.setupToken, code } });
      setSession(session);
      setSetup(null);
      setCode('');
      setEnabled(true);
      setNotice('Double authentification activée. Le code sera demandé à chaque connexion.');
    });
  }

  function disable(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api('/admin/auth/totp/disable', { method: 'POST', body: { password } });
      setPassword('');
      setEnabled(false);
      setNotice('Double authentification désactivée.');
    });
  }

  return (
    <Shell title="Mon compte" subtitle={getSession()?.admin.email}>
      <ErrorBox error={error} />
      {notice && <div className="notice">{notice}</div>}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Double authentification</h2>
        {enabled === false && !setup && (
          <>
            <div>
              <span className="badge pink">Désactivée : le mot de passe seul suffit</span>
            </div>
            <div className="muted">
              Recommandé : un code à 6 chiffres, donné par une application sur votre téléphone (Google Authenticator ou Microsoft
              Authenticator), sera demandé en plus du mot de passe.
            </div>
            <div className="row">
              <button className="primary" disabled={busy} onClick={start}>Activer la double authentification</button>
            </div>
          </>
        )}
        {setup && (
          <form onSubmit={confirm} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="notice">
              Dans l’application d’authentification, ajoutez un compte en scannant ce code, puis saisissez le code à 6 chiffres affiché.
              <div style={{ textAlign: 'center', margin: '12px 0' }}>
                <img src={setup.qr} alt="QR code de double authentification" width={180} height={180} />
              </div>
              Ou saisissez cette clé : <code className="secret">{setup.secret}</code>
            </div>
            <label className="field">
              Code à 6 chiffres
              <input inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </label>
            <div className="row">
              <button className="primary" disabled={busy}>Confirmer</button>
              <button type="button" onClick={() => setSetup(null)}>Annuler</button>
            </div>
          </form>
        )}
        {enabled && (
          <form onSubmit={disable} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <span className="badge dark">Activée</span>
            </div>
            <label className="field">
              Pour la désactiver, saisissez votre mot de passe
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <div className="row">
              <button className="danger" disabled={busy}>Désactiver</button>
            </div>
          </form>
        )}
      </div>
    </Shell>
  );
}
