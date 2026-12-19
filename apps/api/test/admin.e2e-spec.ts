/**
 * Administration (section 13) : double authentification, rôles limités, modération,
 * catalogue, réglages, audit. Et surtout : aucun accès au contenu des appels ni aux numéros.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CryptoService } from '../src/common/crypto.service';
import { totpCode, verifyTotp } from '../src/modules/admin/totp';
import { allKeys, auth, freshIp, registerCompleteUser, startApp, TestApp } from './helpers/app';

describe('Administration', () => {
  let t: TestApp;
  let interestIds: number[];
  let typeIds: number[];
  let seq = 0;
  const api = () => request(t.app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  /** Crée un administrateur, active sa double authentification depuis « Mon compte » et renvoie son jeton. */
  async function adminSession(role: 'super_admin' | 'admin' | 'moderator' | 'support') {
    const email = `${role}.${(seq += 1)}.${randomUUID().slice(0, 6)}@baroda.test`;
    const password = 'mot-de-passe-solide-123';
    const hash = await t.app.get(CryptoService).hashSecret(password);
    await t.pool.query('INSERT INTO admins (email, password_hash, role) VALUES ($1, $2, $3)', [email, hash, role]);
    // Double authentification facultative : le mot de passe suffit tant qu'elle n'est pas activée.
    const first = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email, password }).expect(200);
    expect(first.body.accessToken).toEqual(expect.any(String));
    const start = await api().post('/v1/admin/auth/totp/start').set(bearer(first.body.accessToken)).expect(200);
    expect(start.body.otpauthUrl).toContain('otpauth://totp/');
    const confirmed = await api()
      .post('/v1/admin/auth/totp/confirm')
      .set('X-Forwarded-For', freshIp())
      .send({ setupToken: start.body.setupToken, code: totpCode(start.body.secret) })
      .expect(200);
    return { token: confirmed.body.accessToken as string, email, password, secret: start.body.secret as string };
  }

  beforeAll(async () => {
    t = await startApp();
    const cats = (await api().get('/v1/interests').expect(200)).body;
    interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id));
    typeIds = (await api().get('/v1/connection-types').expect(200)).body.map((x: { id: number }) => x.id);
  });
  afterAll(async () => {
    await t.close();
  });

  describe('Double authentification', () => {
    it('le code TOTP suit la RFC 6238 (vecteur de test officiel)', () => {
      // RFC 6238, annexe B : secret ASCII "12345678901234567890", T = 59 s → 94287082 (8 chiffres) → 287082 (6 chiffres).
      expect(totpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082');
      expect(verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '287082', 59_000)).toBe(true);
      expect(verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', '000000', 59_000)).toBe(false);
    });

    it('après configuration, le mot de passe seul ne suffit plus', async () => {
      const s = await adminSession('admin');
      const noCode = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: s.email, password: s.password }).expect(200);
      expect(noCode.body).toEqual({ totpRequired: true });
      await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: s.email, password: s.password, code: '000000' }).expect(401);
      const ok = await api()
        .post('/v1/admin/auth/login')
        .set('X-Forwarded-For', freshIp())
        .send({ email: s.email, password: s.password, code: totpCode(s.secret) })
        .expect(200);
      expect(ok.body.admin.role).toBe('admin');
    });

    it('refuse un mauvais mot de passe et les jetons d’utilisateurs de l’application', async () => {
      const s = await adminSession('support');
      await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: s.email, password: 'faux' }).expect(401);
      const user = await registerCompleteUser(t.app, `Membre_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      await api().get('/v1/admin/stats').set(bearer(user.accessToken)).expect(401);
      // Et inversement : un jeton d'admin n'ouvre pas l'application.
      await api().get('/v1/me').set(bearer(s.token)).expect(401);
    });
  });

  describe('Rôles', () => {
    it.each([
      ['support', 'GET', '/v1/admin/users', 200],
      ['support', 'PATCH', '/v1/admin/users/00000000-0000-4000-8000-000000000000', 403],
      ['moderator', 'GET', '/v1/admin/reports', 200],
      ['moderator', 'DELETE', '/v1/admin/users/00000000-0000-4000-8000-000000000000', 403],
      ['moderator', 'POST', '/v1/admin/categories', 403],
      ['admin', 'GET', '/v1/admin/audit-log', 200],
      ['admin', 'GET', '/v1/admin/admins', 403],
      ['admin', 'PUT', '/v1/admin/settings', 403],
      ['admin', 'PATCH', '/v1/admin/plans/premium', 403],
      ['super_admin', 'GET', '/v1/admin/admins', 200],
    ] as const)('%s : %s %s → %i', async (role, method, path, expected) => {
      const s = await adminSession(role);
      const req = api()[method.toLowerCase() as 'get' | 'patch' | 'delete' | 'post' | 'put'](path).set(bearer(s.token));
      const res = await req.send(method === 'GET' ? undefined : {});
      if (expected === 403) expect(res.status).toBe(403);
      else expect(res.status).toBe(expected);
    });
  });

  describe('Modération', () => {
    it('suspendre ferme les sessions ; réactiver rend l’accès', async () => {
      const mod = await adminSession('moderator');
      const user = await registerCompleteUser(t.app, `Suspendu_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      await api().patch(`/v1/admin/users/${user.id}`).set(bearer(mod.token)).send({ status: 'suspended' }).expect(200);
      await api().get('/v1/me').set(auth(user)).expect(403);
      await api().post('/v1/auth/refresh').send({ refreshToken: user.refreshToken }).expect(401);
      await api().patch(`/v1/admin/users/${user.id}`).set(bearer(mod.token)).send({ status: 'active' }).expect(200);
      await api().get('/v1/me').set(auth(user)).expect(200);
    });

    it('traite un signalement prioritaire et remet le profil dans la découverte', async () => {
      const mod = await adminSession('moderator');
      const reporter = await registerCompleteUser(t.app, `Rapport_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      const target = await registerCompleteUser(t.app, `Vise_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      await api().post('/v1/reports').set(auth(reporter)).send({ userId: target.id, reason: 'seems_minor' }).expect(201);

      const list = (await api().get('/v1/admin/reports?status=open').set(bearer(mod.token)).expect(200)).body.items;
      const report = list.find((r: { reportedId: string }) => r.reportedId === target.id);
      expect(report).toMatchObject({ priority: true, reason: 'seems_minor' });
      expect(list[0].priority).toBe(true); // les prioritaires en premier

      await api().patch(`/v1/admin/reports/${report.id}`).set(bearer(mod.token)).send({ status: 'dismissed', releaseHold: true }).expect(200);
      const user = (await api().get(`/v1/admin/users/${target.id}`).set(bearer(mod.token)).expect(200)).body;
      expect(user.moderationHold).toBe(false);
    });

    it('la recherche par numéro trouve le compte sans jamais renvoyer le numéro', async () => {
      const support = await adminSession('support');
      const user = await registerCompleteUser(t.app, `Assiste_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      const res = await api().get(`/v1/admin/users?phone=${user.phone}`).set(bearer(support.token)).expect(200);
      expect(res.body.items.map((u: { id: string }) => u.id)).toEqual([user.id]);
      const detail = await api().get(`/v1/admin/users/${user.id}`).set(bearer(support.token)).expect(200);
      for (const body of [res.body, detail.body]) {
        expect(JSON.stringify(body)).not.toContain(user.phone);
        expect([...allKeys(body)].filter((k) => /phone|^age$|birth|call|recovery|token|device/i.test(k))).toEqual([]);
      }
    });

    it('un nouveau code de récupération peut être remis par un administrateur', async () => {
      const admin = await adminSession('admin');
      const user = await registerCompleteUser(t.app, `Perdu_${(seq += 1)}`, interestIds.slice(0, 3), [typeIds[0]]);
      const res = await api().post(`/v1/admin/users/${user.id}/recovery-code`).set(bearer(admin.token)).expect(201);
      await api().get('/v1/me').set(auth(user)).expect(401); // anciennes sessions fermées
      await api()
        .post('/v1/auth/recover')
        .set('X-Forwarded-For', '10.250.0.1')
        .send({ countryCode: 'ML', phoneNumber: user.phone, recoveryCode: res.body.recoveryCode, installationId: randomUUID(), platform: 'android' })
        .expect(200);
    });
  });

  describe('Catalogue et réglages', () => {
    it('désactiver un centre d’intérêt le retire du catalogue public', async () => {
      const admin = await adminSession('admin');
      const created = await api()
        .post('/v1/admin/interests')
        .set(bearer(admin.token))
        .send({ name: 'Échecs', slug: `echecs-${seq}`, categoryId: 1 })
        .expect(201);
      let pub = (await api().get('/v1/interests').expect(200)).body;
      expect(pub.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id))).toContain(created.body.id);
      await api().patch(`/v1/admin/interests/${created.body.id}`).set(bearer(admin.token)).send({ active: false }).expect(200);
      pub = (await api().get('/v1/interests').expect(200)).body;
      expect(pub.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id))).not.toContain(created.body.id);
    });

    it('le Super Admin règle les durées de conservation ; le blocage et le signalement restent gratuits', async () => {
      const sa = await adminSession('super_admin');
      const res = await api()
        .put('/v1/admin/settings')
        .set(bearer(sa.token))
        .send({ retention: { likeExpiryDays: 21, notificationRetentionDays: 7, technicalLogRetentionDays: 30 } })
        .expect(200);
      expect(res.body.retention.likeExpiryDays).toBe(21);
      await api().patch('/v1/admin/plans/premium').set(bearer(sa.token)).send({ features: { blocking: false } }).expect(400);
      await api().patch('/v1/admin/plans/premium').set(bearer(sa.token)).send({ features: { dailyLikes: 100 } }).expect(200);
      await api()
        .put('/v1/admin/settings')
        .set(bearer(sa.token))
        .send({ retention: { likeExpiryDays: 30, notificationRetentionDays: 7, technicalLogRetentionDays: 30 } })
        .expect(200);
    });

    it('le Super Admin crée un administrateur avec un mot de passe provisoire', async () => {
      const sa = await adminSession('super_admin');
      const res = await api().post('/v1/admin/admins').set(bearer(sa.token)).send({ email: `nouveau${seq}@baroda.test`, role: 'moderator' }).expect(201);
      expect(res.body.temporaryPassword).toEqual(expect.any(String));
      const login = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: `nouveau${seq}@baroda.test`, password: res.body.temporaryPassword }).expect(200);
      expect(login.body.admin.role).toBe('moderator');
    });

    it('la double authentification se désactive avec le mot de passe, puis le mot de passe seul suffit', async () => {
      const s = await adminSession('support');
      expect((await api().get('/v1/admin/auth/security').set(bearer(s.token)).expect(200)).body).toEqual({ totpEnabled: true });
      await api().post('/v1/admin/auth/totp/disable').set(bearer(s.token)).send({ password: 'faux' }).expect(401);
      await api().post('/v1/admin/auth/totp/disable').set(bearer(s.token)).send({ password: s.password }).expect(204);
      const login = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: s.email, password: s.password }).expect(200);
      expect(login.body.accessToken).toEqual(expect.any(String));
      expect((await api().get('/v1/admin/auth/security').set(bearer(login.body.accessToken)).expect(200)).body).toEqual({ totpEnabled: false });
    });

    it('chaque action est inscrite au journal d’audit', async () => {
      const admin = await adminSession('admin');
      const log = (await api().get('/v1/admin/audit-log').set(bearer(admin.token)).expect(200)).body.items;
      const actions = log.map((l: { action: string }) => l.action);
      expect(actions).toEqual(expect.arrayContaining(['user.update', 'report.update', 'settings.update', 'admin.create', 'catalog.interest_update']));
    });
  });

  describe('Aucun accès aux appels', () => {
    it('aucune route d’administration ne concerne le contenu ou la liste des appels', async () => {
      const instance = t.app.getHttpAdapter().getInstance();
      const stack = (instance.router ?? instance._router)?.stack ?? [];
      const adminRoutes: string[] = stack
        .filter((l: { route?: { path: string } }) => l.route?.path.startsWith('/v1/admin'))
        .map((l: { route: { path: string } }) => l.route.path);
      expect(adminRoutes.length).toBeGreaterThan(15);
      expect(adminRoutes.filter((r) => /call|record|listen|media|message|conversation/i.test(r))).toEqual([]);
    });
  });
});
