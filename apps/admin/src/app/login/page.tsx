'use client';

import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { FormEvent, useEffect, useState } from 'react';
import { ErrorBox } from '@/components/Shell';
import { AdminSession, api, setSession } from '@/lib/api';

type LoginReply = AdminSession | { totpRequired: true } | { setupRequired: true; setupToken: string; secret: string; otpauthUrl: string };

/** Connexion : e-mail + mot de passe, puis code de double authentification (configuré à la première connexion). */
export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'password' | 'code' | 'setup'>('password');
  const [setup, setSetup] = useState<{ setupToken: string; secret: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);

  // Serveur neuf : aucun administrateur, on propose la création du compte propriétaire.
  useEffect(() => {
    setCreated(new URLSearchParams(window.location.search).has('created'));
    api<{ needed: boolean }>('/admin/setup')
      .then((r) => r.needed && router.replace('/setup/'))
      .catch(() => undefined);
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      let reply: LoginReply;
      if (step === 'setup' && setup) {
        reply = await api<AdminSession>('/admin/auth/totp/confirm', { method: 'POST', body: { setupToken: setup.setupToken, code } });
      } else {
        reply = await api<LoginReply>('/admin/auth/login', {
          method: 'POST',
          body: { email, password, ...(step === 'code' ? { code } : {}) },
        });
      }
      if ('accessToken' in reply) {
        setSession(reply);
        router.replace('/');
      } else if ('totpRequired' in reply) {
        setStep('code');
      } else {
        setSetup({ setupToken: reply.setupToken, secret: reply.secret, qr: await QRCode.toDataURL(reply.otpauthUrl) });
        setStep('setup');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div className="row">
          <img src="/logo.png" alt="" width={40} height={40} style={{ borderRadius: 10 }} />
          <div>
            <h1 style={{ fontSize: 20 }}>BARODA</h1>
            <div className="muted">Administration</div>
          </div>
        </div>
        <ErrorBox error={error} />
        {created && step === 'password' && (
          <div className="notice">Compte créé. Connectez-vous, puis configurez la double authentification.</div>
        )}
        {step === 'password' && (
          <>
            <label className="field">
              Adresse e-mail
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              Mot de passe
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </>
        )}
        {step === 'setup' && setup && (
          <div className="notice">
            <strong>Activez la double authentification.</strong> Scannez ce code avec une application d’authentification
            (Google Authenticator, Microsoft Authenticator…), puis saisissez le code à 6 chiffres.
            <div style={{ textAlign: 'center', margin: '12px 0' }}>
              <img src={setup.qr} alt="QR code de double authentification" width={180} height={180} />
            </div>
            Ou saisissez cette clé : <code className="secret">{setup.secret}</code>
          </div>
        )}
        {step !== 'password' && (
          <label className="field">
            Code à 6 chiffres
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
        )}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Connexion…' : step === 'setup' ? 'Activer et se connecter' : 'Se connecter'}
        </button>
      </form>
    </div>
  );
}
