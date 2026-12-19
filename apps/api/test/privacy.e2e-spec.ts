/**
 * Confidentialité des profils — tests 12 (données privées jamais exposées) et 14 (l'âge n'apparaît jamais),
 * + règles des profils anonymes et suppression du compte.
 */
import request from 'supertest';
import { PUBLIC_PROFILE_KEYS } from '../src/modules/profiles/profile.view';
import { allKeys, auth, registerCompleteUser, registerUser, startApp, TestApp, TestUser } from './helpers/app';

const FORBIDDEN_KEYS =
  /^(age|birth.*|.*birth|.*naissance.*|.*phone.*|.*telephone.*|.*adult.*|.*recovery.*|.*installation.*|.*device.*|.*token.*|.*hash|.*encrypted|status|plan.*)$/i;

describe('Confidentialité des profils', () => {
  let t: TestApp;
  let interestIds: number[];
  let typeIds: number[];
  let awa: TestUser;
  let kora: TestUser;
  const api = () => request(t.app.getHttpServer());
  let seq = 0;
  const pseudo = (base: string) => `${base}_${(seq += 1)}`;

  beforeAll(async () => {
    t = await startApp();
    const cats = (await api().get('/v1/interests').expect(200)).body;
    interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id));
    typeIds = (await api().get('/v1/connection-types').expect(200)).body.map((x: { id: number }) => x.id);
    awa = await registerCompleteUser(t.app, pseudo('Awa.Design'), interestIds.slice(0, 4), [typeIds[1]], {
      bio: 'Photographe et entrepreneure.',
      languages: ['fr', 'bm'],
    });
    kora = await registerCompleteUser(t.app, pseudo('Kora'), interestIds.slice(2, 6), [typeIds[3], typeIds[4]]);
  });
  afterAll(async () => {
    await t.close();
  });

  describe('Test 12 — les données privées ne sont pas exposées', () => {
    it('le numéro n’est jamais stocké en clair dans la base', async () => {
      const { rows } = await t.pool.query('SELECT * FROM users WHERE id = $1', [awa.id]);
      const raw = JSON.stringify(rows[0]);
      expect(raw).not.toContain(awa.phone);
      expect(rows[0].phone_encrypted).toMatch(/^v1\./);
    });

    it('le profil vu par un autre utilisateur ne contient que les champs publics', async () => {
      const res = await api().get(`/v1/profiles/${awa.id}`).set(auth(kora)).expect(200);
      expect(Object.keys(res.body).sort()).toEqual([...PUBLIC_PROFILE_KEYS].sort());
      const keys = [...allKeys(res.body)];
      expect(keys.filter((k) => FORBIDDEN_KEYS.test(k))).toEqual([]);
      expect(JSON.stringify(res.body)).not.toContain(awa.phone);
    });

    it('le propriétaire ne voit son numéro que masqué', async () => {
      const res = await api().get('/v1/me').set(auth(awa)).expect(200);
      expect(JSON.stringify(res.body)).not.toContain(awa.phone);
      expect(res.body.phoneMasked).toBe(`+223 •• •• •• ${awa.phone.slice(-2)}`);
    });

    it('aucune réponse d’inscription ne renvoie le numéro', async () => {
      const u = await registerUser(t.app);
      const me = await api().get('/v1/me').set(auth(u)).expect(200);
      expect(JSON.stringify(me.body)).not.toContain(u.phone);
    });

    it('refuse les champs inconnus (pas d’écriture de champs protégés)', async () => {
      await api().patch('/v1/me/profile').set(auth(awa)).send({ completedAt: null }).expect(400);
      await api().patch('/v1/me/privacy').set(auth(awa)).send({ status: 'suspended' }).expect(400);
    });
  });

  describe('Test 14 — l’âge n’apparaît jamais', () => {
    it('ni dans le profil public, ni dans le profil privé', async () => {
      const pub = await api().get(`/v1/profiles/${awa.id}`).set(auth(kora)).expect(200);
      const me = await api().get('/v1/me').set(auth(awa)).expect(200);
      for (const body of [pub.body, me.body]) {
        expect([...allKeys(body)].filter((k) => /age$|^age|birth|naissance|adult/i.test(k))).toEqual([]);
      }
    });

    it('le schéma de la base ne contient aucune colonne d’âge ou de date de naissance', async () => {
      const { rows } = await t.pool.query(
        "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND (column_name ILIKE '%birth%' OR column_name ILIKE '%naissance%' OR column_name = 'age')",
      );
      expect(rows).toEqual([]);
    });
  });

  describe('Visibilité', () => {
    it('affiche les centres d’intérêt communs', async () => {
      const res = await api().get(`/v1/profiles/${awa.id}`).set(auth(kora)).expect(200);
      const common = res.body.interests.filter((i: { common: boolean }) => i.common).map((i: { id: number }) => i.id);
      expect(common.sort()).toEqual(interestIds.slice(2, 4).sort());
    });

    it('un profil incomplet est invisible', async () => {
      const incomplete = await registerUser(t.app);
      await api().get(`/v1/profiles/${incomplete.id}`).set(auth(kora)).expect(404);
    });

    it('un blocage rend le profil invisible dans les deux sens', async () => {
      const a = await registerCompleteUser(t.app, pseudo('Bloqueur'), interestIds.slice(0, 3), [typeIds[0]]);
      const b = await registerCompleteUser(t.app, pseudo('Bloque'), interestIds.slice(0, 3), [typeIds[0]]);
      await t.pool.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [a.id, b.id]);
      await api().get(`/v1/profiles/${b.id}`).set(auth(a)).expect(404);
      await api().get(`/v1/profiles/${a.id}`).set(auth(b)).expect(404);
    });

    it('un profil masqué de la découverte reste visible pour ses contacts mutuels seulement', async () => {
      const hidden = await registerCompleteUser(t.app, pseudo('Discret'), interestIds.slice(0, 3), [typeIds[0]]);
      await api().patch('/v1/me/privacy').set(auth(hidden)).send({ discoverable: false }).expect(200);
      await api().get(`/v1/profiles/${hidden.id}`).set(auth(kora)).expect(404);
      const [ua, ub] = [hidden.id, kora.id].sort();
      await t.pool.query('INSERT INTO connections (user_a, user_b) VALUES ($1, $2)', [ua, ub]);
      await api().get(`/v1/profiles/${hidden.id}`).set(auth(kora)).expect(200);
    });

    it('la disponibilité et la zone ne sont affichées que si l’utilisateur l’autorise', async () => {
      const u = await registerCompleteUser(t.app, pseudo('Zone'), interestIds.slice(0, 3), [typeIds[0]], {
        availabilityNote: 'En soirée',
      });
      await api().patch('/v1/me/privacy').set(auth(u)).send({ regionLabel: 'Bamako', useLocation: false, showAvailability: false }).expect(200);
      let res = await api().get(`/v1/profiles/${u.id}`).set(auth(kora)).expect(200);
      expect(res.body.region).toBeNull();
      expect(res.body.availabilityNote).toBeNull();
      await api().patch('/v1/me/privacy').set(auth(u)).send({ useLocation: true, showAvailability: true }).expect(200);
      res = await api().get(`/v1/profiles/${u.id}`).set(auth(kora)).expect(200);
      expect(res.body.region).toBe('Bamako');
      expect(res.body.availabilityNote).toBe('En soirée');
    });
  });

  describe('Profil anonyme et absence de messagerie déguisée', () => {
    it.each(['Awa76451238', 'whatsapp_moi', 'ab', 'nom avec espaces', '_soleil'])('refuse le pseudonyme « %s »', async (p) => {
      await api().patch('/v1/me/profile').set(auth(awa)).send({ pseudonym: p }).expect(400);
    });

    it('refuse un pseudonyme déjà pris, sans tenir compte des majuscules', async () => {
      const name = pseudo('Unique');
      await api().patch('/v1/me/profile').set(auth(awa)).send({ pseudonym: name }).expect(200);
      await api().patch('/v1/me/profile').set(auth(kora)).send({ pseudonym: name.toUpperCase() }).expect(409);
    });

    it.each([
      'Appelez-moi au 76 45 12 38',
      'Mon site : www.exemple.com',
      'Écris-moi sur WhatsApp',
      'Suivez @soleil_bko',
    ])('refuse une présentation contenant des coordonnées : « %s »', async (bio) => {
      await api().patch('/v1/me/profile').set(auth(awa)).send({ bio }).expect(400);
    });

    it('refuse une présentation de plus de 150 caractères', async () => {
      await api().patch('/v1/me/profile').set(auth(awa)).send({ bio: 'a'.repeat(151) }).expect(400);
    });

    it('exige au moins 3 centres d’intérêt existants', async () => {
      await api().put('/v1/me/interests').set(auth(awa)).send({ interestIds: interestIds.slice(0, 2) }).expect(400);
      await api().put('/v1/me/interests').set(auth(awa)).send({ interestIds: [...interestIds.slice(0, 2), 999999] }).expect(400);
    });
  });

  describe('Catalogue', () => {
    it('propose les 7 catégories et tous les centres d’intérêt du cahier des charges', async () => {
      const cats = (await api().get('/v1/interests').expect(200)).body;
      expect(cats).toHaveLength(7);
      expect(interestIds).toHaveLength(55);
    });

    it('propose les 9 types de connexion, pas seulement amoureux', async () => {
      const types = (await api().get('/v1/connection-types').expect(200)).body;
      expect(types).toHaveLength(9);
      expect(types.map((x: { slug: string }) => x.slug)).toEqual(
        expect.arrayContaining(['amitie', 'professionnelle', 'partenariats', 'amoureuse']),
      );
    });
  });

  describe('Suppression du compte', () => {
    it('efface toutes les données et libère le numéro', async () => {
      const u = await registerCompleteUser(t.app, pseudo('Partant'), interestIds.slice(0, 3), [typeIds[0]]);
      await api().delete('/v1/me').set(auth(u)).expect(204);
      await api().get('/v1/me').set(auth(u)).expect(401);
      for (const table of ['users', 'profiles', 'devices', 'refresh_tokens', 'user_interests']) {
        const col = table === 'users' ? 'id' : 'user_id';
        const { rows } = await t.pool.query(`SELECT 1 FROM ${table} WHERE ${col} = $1`, [u.id]);
        expect(rows).toHaveLength(0);
      }
      await registerUser(t.app, { phoneNumber: u.phone });
    });
  });
});
