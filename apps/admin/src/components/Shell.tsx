'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { AdminSession, can, getSession, Role, ROLE_LABELS, setSession } from '@/lib/api';

const NAV: { href: string; label: string; roles: Role[] }[] = [
  { href: '/', label: 'Tableau de bord', roles: ['admin', 'moderator', 'support'] },
  { href: '/users/', label: 'Utilisateurs', roles: ['admin', 'moderator', 'support'] },
  { href: '/reports/', label: 'Signalements', roles: ['admin', 'moderator', 'support'] },
  { href: '/catalog/', label: 'Centres d’intérêt', roles: ['admin', 'moderator', 'support'] },
  { href: '/settings/', label: 'Réglages', roles: ['admin'] },
  { href: '/team/', label: 'Équipe', roles: [] },
  { href: '/integrations/', label: 'Services connectés', roles: [] },
  { href: '/account/', label: 'Mon compte', roles: ['admin', 'moderator', 'support'] },
  { href: '/audit/', label: 'Journal d’audit', roles: ['admin'] },
];

/** Mise en page commune : menu latéral, contrôle de session. */
export function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [session, setS] = useState<AdminSession | null>(null);

  useEffect(() => {
    const s = getSession();
    if (!s) router.replace('/login/');
    else setS(s);
  }, [router]);

  if (!session) return null;
  const role = session.admin.role;
  return (
    <div className="layout">
      <nav className="sidebar" aria-label="Menu d’administration">
        <div className="brand">
          <img src="/logo.png" alt="" />
          BARODA
        </div>
        {NAV.filter((n) => can(role, ...n.roles)).map((n) => (
          <Link key={n.href} href={n.href} className={path === n.href ? 'active' : ''}>
            {n.label}
          </Link>
        ))}
        <div className="who">
          {session.admin.email}
          <br />
          {ROLE_LABELS[role]}
          <br />
          <button
            style={{ marginTop: 10, minHeight: 34, padding: '6px 14px' }}
            onClick={() => {
              setSession(null);
              router.replace('/login/');
            }}
          >
            Se déconnecter
          </button>
        </div>
      </nav>
      <main className="content">
        <div>
          <h1>{title}</h1>
          {subtitle && <div className="muted">{subtitle}</div>}
        </div>
        {children}
      </main>
    </div>
  );
}

export function useRole(): Role | undefined {
  const [role, setRole] = useState<Role>();
  useEffect(() => setRole(getSession()?.admin.role), []);
  return role;
}

export function ErrorBox({ error }: { error: string | null }) {
  return error ? (
    <div className="error" role="alert">
      {error}
    </div>
  ) : null;
}
