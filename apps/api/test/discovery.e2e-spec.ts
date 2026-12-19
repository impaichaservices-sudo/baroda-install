/**
 * Découverte, cœur mutuel et contacts — tests 1, 2, 3 et 15 du cahier des charges,
 * + absence d'historique, blocages, expiration des cœurs et purge automatique.
 */
import Redis from 'ioredis';
import request from 'supertest';
import { PurgeService } from '../src/modules/maintenance/purge.service';
import { auth, registerCompleteUser, registerUser, startApp, TestApp, TestUser } from './helpers/app';
import { TEST_REDIS_URL } from './helpers/config';

describe('Découverte et cœur mutuel', () => {
  let t: TestApp;
  let redis: Redis;
  let interestIds: number[];
  let typeIds: number[];
  let seq = 0;
  const api = () => request(t.app.getHttpServer());
  const name = (base: string) => `${base}_${(seq += 1)}`;
  const person = (base: string, interests = interestIds.slice(10, 13), types = [typeIds[1]], profile = {}) =>
    registerCompleteUser(t.app, name(base), interests, types, profile);
  const like = (from: TestUser, to: TestUser) => api().post(`/v1/discover/${to.id}/like`).set(auth(from));
  const contactsOf = async (u: TestUser) =>
    (await api().get('/v1/contacts').set(auth(u)).expect(200)).body as { id: string; pseudonym: string }[];

  beforeAll(async () => {
    t = await startApp();
    redis = new Redis(TEST_REDIS_URL);
    const cats = (await api().get('/v1/interests').expect(200)).body;
    interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id));
    typeIds = (await api().get('/v1/connection-types').expect(200)).body.map((x: { id: number }) => x.id);
  });
  afterAll(async () => {
    await redis.quit();
    await t.close();
  });

  describe('Test 1 — deux cœurs réciproques créent une connexion mutuelle', () => {
    it('A puis B : la connexion apparaît chez les deux et chacun est notifié', async () => {
      const a = await person('Amadou');
      const b = await person('Bintou');

      const first = await like(a, b).expect(200);
      expect(first.body).toEqual({ mutual: false });
      expect(await contactsOf(a)).toEqual([]);

      const second = await like(b, a).expect(200);
      expect(second.body.mutual).toBe(true);
      expect(second.body.contact.id).toBe(a.id);

      expect((await contactsOf(a)).map((c) => c.id)).toEqual([b.id]);
      expect((await contactsOf(b)).map((c) => c.id)).toEqual([a.id]);

      for (const [u, peer] of [[a, b], [b, a]] as const) {
        const notes = (await api().get('/v1/notifications').set(auth(u)).expect(200)).body;
        expect(notes).toEqual([expect.objectContaining({ type: 'mutual_connection', payload: expect.objectContaining({ peerId: peer.id }) })]);
      }
      // Les deux cœurs sont effacés une fois la connexion créée.
      const { rows } = await t.pool.query('SELECT 1 FROM likes WHERE from_user IN ($1, $2)', [a.id, b.id]);
      expect(rows).toHaveLength(0);
    });

    it('deux cœurs envoyés au même instant créent une seule connexion', async () => {
      const a = await person('Simultane');
      const b = await person('Simultanee');
      const [r1, r2] = await Promise.all([like(a, b), like(b, a)]);
      expect([r1.body.mutual, r2.body.mutual].filter(Boolean).length).toBeGreaterThanOrEqual(1);
      const pair = [a.id, b.id].sort();
      const { rows } = await t.pool.query('SELECT 1 FROM connections WHERE user_a = $1 AND user_b = $2', pair);
      expect(rows).toHaveLength(1);
    });

    it('un nouveau cœur entre deux contacts ne crée pas de doublon', async () => {
      const a = await person('Double');
      const b = await person('Doublee');
      await like(a, b);
      await like(b, a);
      await like(a, b).expect(200);
      expect(await contactsOf(a)).toHaveLength(1);
    });
  });

  describe('Test 2 — un cœur seul ne crée rien', () => {
    it('aucune connexion, aucune notification, rien de visible pour la personne aimée', async () => {
      const a = await person('Admirateur');
      const c = await person('Celine');
      await like(a, c).expect(200);
      expect(await contactsOf(a)).toEqual([]);
      expect(await contactsOf(c)).toEqual([]);
      expect((await api().get('/v1/notifications').set(auth(c)).expect(200)).body).toEqual([]);
      const profileSeenByC = await api().get(`/v1/profiles/${a.id}`).set(auth(c)).expect(200);
      expect(JSON.stringify(profileSeenByC.body)).not.toMatch(/like|coeur|cœur|interest_from/i);
    });

    it('un cœur expiré ne compte plus', async () => {
      const a = await person('Ancien');
      const d = await person('Distrait');
      await t.pool.query("INSERT INTO likes (from_user, to_user, expires_at) VALUES ($1, $2, now() - interval '1 day')", [d.id, a.id]);
      expect((await like(a, d).expect(200)).body).toEqual({ mutual: false });
      expect(await contactsOf(a)).toEqual([]);
    });
  });

  describe('Test 3 — un contact supprimé disparaît correctement', () => {
    it('disparaît chez les deux et ne revient pas tout de suite dans la découverte', async () => {
      const a = await person('Supprimeur', interestIds.slice(20, 23));
      const b = await person('Supprime', interestIds.slice(20, 23));
      await like(a, b);
      await like(b, a);
      await api().delete(`/v1/contacts/${b.id}`).set(auth(a)).expect(204);
      expect(await contactsOf(a)).toEqual([]);
      expect(await contactsOf(b)).toEqual([]);
      expect((await api().get('/v1/notifications').set(auth(b)).expect(200)).body).toEqual([]);
      const found = (await api().get(`/v1/discover?interest=${interestIds[20]}&limit=20`).set(auth(b)).expect(200)).body;
      expect(found.map((p: { id: string }) => p.id)).not.toContain(a.id);
      await api().delete(`/v1/contacts/${b.id}`).set(auth(a)).expect(404);
    });
  });

  describe('Test 15 — les centres d’intérêt sont pris en compte', () => {
    it('le filtre par centre d’intérêt ne renvoie que des profils qui l’ont', async () => {
      const viewer = await person('Filtreur');
      const res = await api().get(`/v1/discover?interest=${interestIds[11]}&limit=20`).set(auth(viewer)).expect(200);
      expect(res.body.length).toBeGreaterThan(0);
      for (const p of res.body) expect(p.interests.map((i: { id: number }) => i.id)).toContain(interestIds[11]);
    });

    it('plus de centres d’intérêt en commun = proposé en premier', async () => {
      const rare = interestIds[interestIds.length - 1]; // utilisé uniquement dans ce test
      const shared = interestIds.slice(30, 33);
      const viewer = await person('Curieux', [rare, ...shared]);
      const close = await person('Proche', [rare, ...shared]);
      const far = await person('Lointain', [rare, ...interestIds.slice(40, 42)]);
      const res = await api().get(`/v1/discover?interest=${rare}&limit=20`).set(auth(viewer)).expect(200);
      const ids = res.body.map((p: { id: string }) => p.id);
      expect(ids).toEqual(expect.arrayContaining([close.id, far.id]));
      expect(ids.indexOf(close.id)).toBeLessThan(ids.indexOf(far.id));
      const closeCard = res.body.find((p: { id: string }) => p.id === close.id);
      expect(closeCard.interests.filter((i: { common: boolean }) => i.common)).toHaveLength(4);
    });

    it('filtre aussi par type de connexion et par langue', async () => {
      const viewer = await person('Polyglotte');
      await person('Peul', interestIds.slice(10, 13), [typeIds[6]], { languages: ['ff'] });
      const byType = (await api().get(`/v1/discover?type=${typeIds[6]}&limit=20`).set(auth(viewer)).expect(200)).body;
      expect(byType.length).toBeGreaterThan(0);
      for (const p of byType) expect(p.connectionTypes.map((x: { id: number }) => x.id)).toContain(typeIds[6]);
      const byLang = (await api().get('/v1/discover?language=ff&limit=20').set(auth(viewer)).expect(200)).body;
      expect(byLang.length).toBeGreaterThan(0);
      for (const p of byLang) expect(p.languages).toContain('ff');
    });
  });

  describe('Ce que la découverte ne montre jamais', () => {
    it('ni soi-même, ni les contacts, ni les cœurs déjà envoyés, ni les profils passés, bloqués, incomplets ou masqués', async () => {
      const rare = interestIds[interestIds.length - 2];
      const viewer = await person('Observateur', [rare, ...interestIds.slice(0, 2)]);
      const contact = await person('Contact', [rare, ...interestIds.slice(0, 2)]);
      const liked = await person('Aime', [rare, ...interestIds.slice(0, 2)]);
      const passed = await person('Passe', [rare, ...interestIds.slice(0, 2)]);
      const blocker = await person('Bloqueur', [rare, ...interestIds.slice(0, 2)]);
      const hidden = await person('Cache', [rare, ...interestIds.slice(0, 2)]);
      const visible = await person('Visible', [rare, ...interestIds.slice(0, 2)]);
      await registerUser(t.app); // incomplet

      await like(viewer, contact);
      await like(contact, viewer);
      await like(viewer, liked);
      await api().post(`/v1/discover/${passed.id}/pass`).set(auth(viewer)).expect(204);
      await t.pool.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker.id, viewer.id]);
      await api().patch('/v1/me/privacy').set(auth(hidden)).send({ discoverable: false }).expect(200);

      const ids = (await api().get(`/v1/discover?interest=${rare}&limit=20`).set(auth(viewer)).expect(200)).body.map(
        (p: { id: string }) => p.id,
      );
      expect(ids).toEqual([visible.id]);
    });

    it('refuse un cœur sur soi-même, sur un profil bloqué, ou depuis un profil incomplet', async () => {
      const a = await person('Solo');
      const b = await person('Bloquant');
      await like(a, a).expect(400);
      await t.pool.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [b.id, a.id]);
      await like(a, b).expect(404);
      const incomplete = await registerUser(t.app);
      await like(incomplete, a).expect(403);
      await api().get('/v1/discover').set(auth(incomplete)).expect(403);
    });
  });

  describe('Aucun historique', () => {
    it('passer un profil n’écrit rien en base, seulement une mémoire courte qui expire', async () => {
      const a = await person('Passeur');
      const b = await person('Passee');
      const before = await t.pool.query('SELECT (SELECT count(*) FROM likes) + (SELECT count(*) FROM notifications) AS n');
      await api().post(`/v1/discover/${b.id}/pass`).set(auth(a)).expect(204);
      const after = await t.pool.query('SELECT (SELECT count(*) FROM likes) + (SELECT count(*) FROM notifications) AS n');
      expect(after.rows[0].n).toBe(before.rows[0].n);
      const ttl = await redis.ttl(`seen:${a.id}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(3 * 24 * 3600);
    });

    it('aucune route ne liste les cœurs reçus, les profils vus ou les personnes passées', async () => {
      const a = await person('Indiscret');
      for (const path of ['/v1/likes', '/v1/discover/history', '/v1/discover/passed', '/v1/me/views', '/v1/messages']) {
        await api().get(path).set(auth(a)).expect(404);
      }
    });

    it('la purge efface les cœurs et notifications expirés', async () => {
      const a = await person('Purge');
      const b = await person('Purgee');
      await t.pool.query("INSERT INTO likes (from_user, to_user, expires_at) VALUES ($1, $2, now() - interval '1 hour')", [a.id, b.id]);
      await t.pool.query(
        "INSERT INTO notifications (user_id, type, expires_at) VALUES ($1, 'new_profiles', now() - interval '1 hour')",
        [a.id],
      );
      const purged = await t.app.get(PurgeService).purge();
      expect(purged.likes).toBeGreaterThanOrEqual(1);
      expect(purged.notifications).toBeGreaterThanOrEqual(1);
      const { rows } = await t.pool.query('SELECT 1 FROM likes WHERE from_user = $1', [a.id]);
      expect(rows).toHaveLength(0);
    });

    it('les statistiques sont des totaux, sans identifiant d’utilisateur', async () => {
      const { rows } = await t.pool.query('SELECT * FROM daily_stats');
      expect(rows.length).toBeGreaterThan(0);
      expect(Number(rows[0].signups)).toBeGreaterThan(0);
      expect(Number(rows[0].mutual_connections)).toBeGreaterThan(0);
      const cols = await t.pool.query(
        "SELECT data_type FROM information_schema.columns WHERE table_name = 'daily_stats' AND data_type = 'uuid'",
      );
      expect(cols.rows).toHaveLength(0);
    });
  });
});
