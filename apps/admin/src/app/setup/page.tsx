'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { ErrorBox } from '@/components/Shell';
import { api } from '@/lib/api';

/** Première mise en route : création du compte propriétaire (Super Admin), possible une seule fois. */
export default function SetupPage() {
  const router = useRouter();
  const [needed, setNeeded] = useState<boolean | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ needed: boolean }>('/admin/setup')
      .then((r) => (r.needed ? setNeeded(true) : router.replace('/login/')))
      .catch((e) => setError((e as Error).message));
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    try {
      await api('/admin/setup', { method: 'POST', body: { email, password } });
      router.replace('/login/?created=1');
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
            <div className="muted">Première mise en route</div>
          </div>
        </div>
        <ErrorBox error={error} />
        {needed && (
          <>
            <div className="notice">
              Créez le compte du propriétaire. Il aura tous les droits. Cette page disparaît dès que le compte est créé.
            </div>
            <label className="field">
              Votre adresse e-mail
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              Mot de passe (12 caractères minimum)
              <input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="field">
              Le même mot de passe
              <input type="password" autoComplete="new-password" minLength={12} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? 'Création…' : 'Créer le compte propriétaire'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}
