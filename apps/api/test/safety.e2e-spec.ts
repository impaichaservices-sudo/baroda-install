/**
 * Sécurité — tests 4, 5, 6 et 7 du cahier des charges :
 *  4. un utilisateur bloqué ne peut plus appeler l'autre ;
 *  5. aucun historique d'appel n'est conservé ;
 *  6. aucun média ne peut être envoyé ;
 *  7. aucune messagerie n'existe.
 * + signalement, mise en retrait automatique, déblocage.
 */
import request from 'supertest';
import { CallPolicyService } from '../src/modules/calls/call-policy.service';
import { auth, registerCompleteUser, startApp, TestApp, TestUser } from './helpers/app';

/** Liste toutes les routes HTTP réellement montées dans l'application. */
function mountedRoutes(t: TestApp): string[] {
  const instance = t.app.getHttpAdapter().getInstance();
  const stack = (instance.router ?? instance._router)?.stack ?? [];
  return stack
    .filter((layer: { route?: { path: string } }) => layer.route)
    .map((layer: { route: { path: string; methods: Record<string, boolean> } }) =>
      `${Object.keys(layer.route.methods).join(',').toUpperCase()} ${layer.route.path}`,
    );
}

describe('Sécurité', () => {
  let t: TestApp;
  let interestIds: number[];
  let typeIds: number[];
  let policy: CallPolicyService;
  let seq = 0;
  const api = () => request(t.app.getHttpServer());
  const person = (base: string, profile = {}) =>
    registerCompleteUser(t.app, `${base}_${(seq += 1)}`, interestIds.slice(44, 47), [typeIds[2]], profile);
  const connect = async (a: TestUser, b: TestUser) => {
    await api().post(`/v1/discover/${b.id}/like`).set(auth(a)).expect(200);
    const res = await api().post(`/v1/discover/${a.id}/like`).set(auth(b)).expect(200);
    expect(res.body.mutual).toBe(true);
  };

  beforeAll(async () => {
    t = await startApp();
    policy = t.app.get(CallPolicyService);
    const cats = (await api().get('/v1/interests').expect(200)).body;
    interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id));
    typeIds = (await api().get('/v1/connection-types').expect(200)).body.map((x: { id: number }) => x.id);
  });
  afterAll(async () => {
    await t.close();
  });

  describe('Règle d’appel', () => {
    it('seuls deux contacts mutuels peuvent s’appeler ; la vidéo respecte le choix de la personne appelée', async () => {
      const a = await person('Appelant');
      const b = await person('Appele', {});
      expect(await policy.check(a.id, b.id, 'audio')).toEqual({ allowed: false, reason: 'not_connected' });
      await connect(a, b);
      expect(await policy.check(a.id, b.id, 'audio')).toEqual({ allowed: true });
      expect(await policy.check(b.id, a.id, 'video')).toEqual({ allowed: true });
      await api().patch('/v1/me/privacy').set(auth(b)).send({ acceptVideo: false }).expect(200);
      expect(await policy.check(a.id, b.id, 'video')).toEqual({ allowed: false, reason: 'video_refused' });
      expect(await policy.check(a.id, a.id, 'audio')).toEqual({ allowed: false, reason: 'self' });
    });
  });

  describe('Test 4 — un utilisateur bloqué ne peut plus appeler l’autre', () => {
    it('le blocage coupe la connexion, les appels et la visibilité dans les deux sens', async () => {
      const a = await person('Bloqueuse');
      const b = await person('Importun');
      await connect(a, b);
      await api().post('/v1/blocks').set(auth(a)).send({ userId: b.id }).expect(204);

      expect(await policy.check(b.id, a.id, 'audio')).toEqual({ allowed: false, reason: 'blocked' });
      expect(await policy.check(a.id, b.id, 'video')).toEqual({ allowed: false, reason: 'blocked' });
      expect((await api().get('/v1/contacts').set(auth(a)).expect(200)).body).toEqual([]);
      expect((await api().get('/v1/contacts').set(auth(b)).expect(200)).body).toEqual([]);
      await api().get(`/v1/profiles/${a.id}`).set(auth(b)).expect(404);
      await api().post(`/v1/discover/${a.id}/like`).set(auth(b)).expect(404);

      const blocked = (await api().get('/v1/blocks').set(auth(a)).expect(200)).body;
      expect(blocked.map((x: { id: string }) => x.id)).toEqual([b.id]);
      expect((await api().get('/v1/blocks').set(auth(b)).expect(200)).body).toEqual([]); // b ne sait pas qu'il est bloqué
    });

    it('débloquer ne recrée pas la connexion', async () => {
      const a = await person('Indulgente');
      const b = await person('Pardonne');
      await connect(a, b);
      await api().post('/v1/blocks').set(auth(a)).send({ userId: b.id }).expect(204);
      await api().delete(`/v1/blocks/${b.id}`).set(auth(a)).expect(204);
      expect(await policy.check(a.id, b.id, 'audio')).toEqual({ allowed: false, reason: 'not_connected' });
      await api().get(`/v1/profiles/${b.id}`).set(auth(a)).expect(200);
    });

    it('refuse de se bloquer soi-même ou un compte inconnu', async () => {
      const a = await person('Seule');
      await api().post('/v1/blocks').set(auth(a)).send({ userId: a.id }).expect(400);
      await api().post('/v1/blocks').set(auth(a)).send({ userId: '00000000-0000-4000-8000-000000000000' }).expect(404);
    });
  });

  describe('Signalement', () => {
    it('enregistre un signalement sans prévenir la personne signalée, et peut bloquer en même temps', async () => {
      const a = await person('Temoin');
      const b = await person('Accuse');
      await connect(a, b);
      const res = await api()
        .post('/v1/reports')
        .set(auth(a))
        .send({ userId: b.id, reason: 'harassment', description: 'Insultes pendant l’appel.', alsoBlock: true })
        .expect(201);
      expect(res.body).toEqual({ received: true });
      expect(await policy.check(b.id, a.id, 'audio')).toEqual({ allowed: false, reason: 'blocked' });
      expect((await api().get('/v1/notifications').set(auth(b)).expect(200)).body).toEqual([]);
      const { rows } = await t.pool.query('SELECT reason, description, priority FROM reports WHERE reported_id = $1', [b.id]);
      expect(rows).toEqual([{ reason: 'harassment', description: 'Insultes pendant l’appel.', priority: false }]);
    });

    it('un deuxième signalement identique n’est pas compté deux fois', async () => {
      const a = await person('Insistant');
      const b = await person('Cible');
      for (let i = 0; i < 3; i += 1) {
        await api().post('/v1/reports').set(auth(a)).send({ userId: b.id, reason: 'fake_profile' }).expect(201);
      }
      const { rows } = await t.pool.query('SELECT moderation_hold FROM users WHERE id = $1', [b.id]);
      expect(rows[0].moderation_hold).toBe(false);
    });

    it('« semble mineur » est prioritaire et retire immédiatement le profil de la découverte', async () => {
      const a = await person('Vigilant');
      const b = await person('Jeune');
      await api().post('/v1/reports').set(auth(a)).send({ userId: b.id, reason: 'seems_minor' }).expect(201);
      const { rows } = await t.pool.query(
        'SELECT u.moderation_hold, r.priority FROM users u JOIN reports r ON r.reported_id = u.id WHERE u.id = $1',
        [b.id],
      );
      expect(rows[0]).toEqual({ moderation_hold: true, priority: true });
      const viewer = await person('Explorateur');
      const found = (await api().get(`/v1/discover?interest=${interestIds[44]}&limit=20`).set(auth(viewer)).expect(200)).body;
      expect(found.map((p: { id: string }) => p.id)).not.toContain(b.id);
    });

    it('3 personnes différentes = retrait de la découverte en attendant un modérateur', async () => {
      const target = await person('TresVise');
      for (let i = 0; i < 3; i += 1) {
        const r = await person('Rapporteur');
        await api().post('/v1/reports').set(auth(r)).send({ userId: target.id, reason: 'scam' }).expect(201);
      }
      const { rows } = await t.pool.query('SELECT moderation_hold FROM users WHERE id = $1', [target.id]);
      expect(rows[0].moderation_hold).toBe(true);
    });

    it('valide le motif et la longueur de la description', async () => {
      const a = await person('Exigeant');
      const b = await person('Autre');
      await api().post('/v1/reports').set(auth(a)).send({ userId: b.id, reason: 'boring' }).expect(400);
      await api().post('/v1/reports').set(auth(a)).send({ userId: b.id, reason: 'other', description: 'x'.repeat(501) }).expect(400);
      await api().post('/v1/reports').set(auth(a)).send({ userId: a.id, reason: 'other' }).expect(400);
    });

    it('aucune route ne permet de voir les signalements reçus', async () => {
      const a = await person('Curieuse');
      await api().get('/v1/reports').set(auth(a)).expect(404);
    });
  });

  describe('Test 5 — aucun historique d’appel n’est conservé', () => {
    it('la base ne contient aucune table d’appels, d’enregistrements ou de transcriptions', async () => {
      const { rows } = await t.pool.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name ~* '(call|record|transcri|history|histor)'",
      );
      expect(rows).toEqual([]);
    });

    it('seuls des totaux journaliers sans identifiant mesurent les appels', async () => {
      const { rows } = await t.pool.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~* 'call'",
      );
      expect(rows.map((r: { column_name: string }) => r.column_name).sort()).toEqual(['call_seconds', 'calls']);
    });
  });

  describe('Test 6 — aucun média ne peut être envoyé', () => {
    it('aucune route d’envoi de photo, vidéo, fichier ou message vocal', () => {
      const routes = mountedRoutes(t);
      expect(routes.length).toBeGreaterThan(20);
      const forbidden = /^(upload|uploads|media|files?|photos?|images?|videos?|audios?|voice|attachments?|stor(y|ies)|recordings?)$/i;
      expect(routes.filter((r) => r.split(' ')[1].split('/').some((segment) => forbidden.test(segment)))).toEqual([]);
    });

    it('refuse l’envoi d’un fichier et les requêtes trop volumineuses', async () => {
      const a = await person('Expediteur');
      const upload = await api()
        .patch('/v1/me/profile')
        .set(auth(a))
        .attach('file', Buffer.from('fausse image'), 'photo.jpg');
      expect(upload.status).toBe(415);
      await api().patch('/v1/me/profile').set(auth(a)).send({ bio: 'a'.repeat(30_000) }).expect(413);
    });
  });

  describe('Test 7 — aucune messagerie n’existe', () => {
    it('aucune route de message, discussion, groupe, publication ou statut', () => {
      const routes = mountedRoutes(t);
      expect(
        routes.filter((r) => /message|chat|conversation|inbox|sms|group|post(s)?\b|publication|status|thread|comment/i.test(r.split(' ')[1])),
      ).toEqual([]);
    });

    it('aucune table de messages dans la base', async () => {
      const { rows } = await t.pool.query(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name ~* '(message|chat|conversation|group|post|story|stories|media|attachment)'",
      );
      expect(rows).toEqual([]);
    });
  });
});
