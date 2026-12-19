'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorBox, Shell, useRole } from '@/components/Shell';
import { api, can } from '@/lib/api';

interface Item {
  id: number;
  name: string;
  slug: string;
  active: boolean;
  sort: number;
}
interface Catalog {
  categories: (Item & { interests: Item[] })[];
  connectionTypes: Item[];
}

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Gestion des catégories, centres d'intérêt et types de connexion (ajout, renommage, désactivation). */
export default function CatalogPage() {
  const role = useRole();
  const editable = can(role, 'admin');
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState('');
  const [newInterest, setNewInterest] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setCatalog(await api<Catalog>('/admin/catalog'));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const toggle = (kind: 'categories' | 'interests' | 'connection-types', item: Item) =>
    run(() => api(`/admin/${kind}/${item.id}`, { method: 'PATCH', body: { active: !item.active } }));
  const rename = (kind: 'categories' | 'interests' | 'connection-types', item: Item) => {
    const name = prompt('Nouveau nom', item.name);
    if (name && name.trim().length >= 2) run(() => api(`/admin/${kind}/${item.id}`, { method: 'PATCH', body: { name: name.trim() } }));
  };

  return (
    <Shell title="Centres d’intérêt" subtitle="Un élément désactivé disparaît de l’application, sans effacer les choix des membres.">
      <ErrorBox error={error} />
      {editable && (
        <form
          className="card row"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (newCategory.trim().length < 2) return;
            run(() => api('/admin/categories', { method: 'POST', body: { name: newCategory.trim(), slug: slugify(newCategory) } }));
            setNewCategory('');
          }}
        >
          <input placeholder="Nouvelle catégorie" value={newCategory} onChange={(e) => setNewCategory(e.target.value)} aria-label="Nouvelle catégorie" />
          <button className="primary" type="submit">Ajouter la catégorie</button>
        </form>
      )}
      {catalog?.categories.map((cat) => (
        <div className="card" key={cat.id}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 style={{ margin: 0, opacity: cat.active ? 1 : 0.5 }}>{cat.name}</h2>
            {editable && (
              <div className="row">
                <button onClick={() => rename('categories', cat)}>Renommer</button>
                <button onClick={() => toggle('categories', cat)}>{cat.active ? 'Désactiver' : 'Activer'}</button>
              </div>
            )}
          </div>
          <div className="row">
            {cat.interests.map((i) => (
              <span key={i.id} className={`badge ${i.active ? '' : 'pink'}`} style={{ padding: '6px 12px' }}>
                {i.name}
                {!i.active && ' (désactivé)'}
                {editable && (
                  <>
                    {' '}
                    <a href="#" onClick={(e) => { e.preventDefault(); rename('interests', i); }}>renommer</a>{' · '}
                    <a href="#" onClick={(e) => { e.preventDefault(); toggle('interests', i); }}>{i.active ? 'désactiver' : 'activer'}</a>
                  </>
                )}
              </span>
            ))}
          </div>
          {editable && (
            <form
              className="row"
              style={{ marginTop: 12 }}
              onSubmit={(e: FormEvent) => {
                e.preventDefault();
                const name = (newInterest[cat.id] ?? '').trim();
                if (name.length < 2) return;
                run(() => api('/admin/interests', { method: 'POST', body: { name, slug: slugify(name), categoryId: cat.id } }));
                setNewInterest({ ...newInterest, [cat.id]: '' });
              }}
            >
              <input
                placeholder="Nouveau centre d’intérêt"
                value={newInterest[cat.id] ?? ''}
                onChange={(e) => setNewInterest({ ...newInterest, [cat.id]: e.target.value })}
                aria-label={`Nouveau centre d’intérêt dans ${cat.name}`}
              />
              <button type="submit">Ajouter</button>
            </form>
          )}
        </div>
      ))}
      {catalog && (
        <div className="card">
          <h2>Types de connexion</h2>
          <div className="row">
            {catalog.connectionTypes.map((t) => (
              <span key={t.id} className={`badge ${t.active ? '' : 'pink'}`} style={{ padding: '6px 12px' }}>
                {t.name}
                {editable && (
                  <>
                    {' '}
                    <a href="#" onClick={(e) => { e.preventDefault(); toggle('connection-types', t); }}>{t.active ? 'désactiver' : 'activer'}</a>
                  </>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}
