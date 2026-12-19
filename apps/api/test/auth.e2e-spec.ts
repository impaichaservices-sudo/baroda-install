/**
 * Inscription et sessions — test 13 du cahier des charges (vérification 18+ obligatoire)
 * + inscription par numéro seul, sans code SMS.
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { auth, freshIp, randomMaliNumber, registerUser, startApp, TestApp } from './helpers/app';

describe('Inscription et sessions', () => {
  let t: TestApp;
  const api = () => request(t.app.getHttpServer());
  const body = (extra: Record<string, unknown> = {}) => ({
    countryCode: 'ML',
    phoneNumber: randomMaliNumber(),
    adultDeclaration: true,
    installationId: randomUUID(),
    platform: 'android',
    ...extra,
  });

  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t.close();
  });

  describe('Test 13 — la déclaration 18+ est obligatoire', () => {
    it.each([
      ['absente', undefined],
      ['false', false],
      ['texte "true"', 'true'],
      ['1', 1],
    ])('refuse l’inscription quand la déclaration est %s', async (_label, value) => {
      const payload: Record<string, unknown> = body();
      if (value === undefined) delete payload.adultDeclaration;
      else payload.adultDeclaration = value;
      const res = await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(payload).expect(400);
      expect(JSON.stringify(res.body)).toContain('18 ans');
    });

    it('n’accepte aucune date de naissance ni âge dans la requête', async () => {
      await api()
        .post('/v1/auth/register')
        .set('X-Forwarded-For', freshIp())
        .send(body({ birthDate: '2000-01-01' }))
        .expect(400);
      await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body({ age: 25 })).expect(400);
    });
  });

  describe('Numéro de téléphone', () => {
    it('accepte un numéro malien à 8 chiffres et renvoie un code de récupération', async () => {
      const res = await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body()).expect(201);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken).toEqual(expect.any(String));
      expect(res.body.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      expect(res.body.user.onboardingComplete).toBe(false);
    });

    it.each(['7645123', '764512389', '76A51238', ''])('refuse le numéro « %s »', async (phoneNumber) => {
      await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body({ phoneNumber })).expect(400);
    });

    it('refuse un pays non ouvert', async () => {
      const res = await api()
        .post('/v1/auth/register')
        .set('X-Forwarded-For', freshIp())
        .send(body({ countryCode: 'SN' }))
        .expect(400);
      expect(res.body.message).toContain('pas encore disponible');
    });

    it('reconnaît le même numéro écrit autrement (+223, espaces) et refuse le doublon', async () => {
      const phone = randomMaliNumber();
      await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body({ phoneNumber: phone })).expect(201);
      const formatted = `+223 ${phone.slice(0, 2)} ${phone.slice(2, 4)} ${phone.slice(4, 6)} ${phone.slice(6)}`;
      await api()
        .post('/v1/auth/register')
        .set('X-Forwarded-For', freshIp())
        .send(body({ phoneNumber: formatted }))
        .expect(409);
    });

    it('refuse un deuxième compte sur le même appareil', async () => {
      const installationId = randomUUID();
      await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body({ installationId })).expect(201);
      await api().post('/v1/auth/register').set('X-Forwarded-For', freshIp()).send(body({ installationId })).expect(409);
    });

    it('limite à 5 inscriptions par heure et par adresse IP', async () => {
      const ip = freshIp();
      for (let i = 0; i < 5; i += 1) {
        await api().post('/v1/auth/register').set('X-Forwarded-For', ip).send(body()).expect(201);
      }
      await api().post('/v1/auth/register').set('X-Forwarded-For', ip).send(body()).expect(429);
    });
  });

  describe('Connexion sans code SMS', () => {
    it('reconnecte l’appareil déjà connu, refuse un appareil inconnu', async () => {
      const u = await registerUser(t.app);
      await api()
        .post('/v1/auth/login')
        .set('X-Forwarded-For', freshIp())
        .send({ countryCode: 'ML', phoneNumber: u.phone, installationId: u.installationId })
        .expect(200);
      const res = await api()
        .post('/v1/auth/login')
        .set('X-Forwarded-For', freshIp())
        .send({ countryCode: 'ML', phoneNumber: u.phone, installationId: randomUUID() })
        .expect(401);
      expect(res.body.message).toContain('code de récupération');
    });

    it('le code de récupération ouvre un nouveau téléphone, ferme l’ancien, puis est remplacé', async () => {
      const u = await registerUser(t.app);
      const newInstall = randomUUID();
      const res = await api()
        .post('/v1/auth/recover')
        .set('X-Forwarded-For', freshIp())
        .send({ countryCode: 'ML', phoneNumber: u.phone, recoveryCode: u.recoveryCode.toLowerCase(), installationId: newInstall, platform: 'ios' })
        .expect(200);
      expect(res.body.recoveryCode).not.toEqual(u.recoveryCode);

      await api().get('/v1/me').set(auth(u)).expect(401); // ancien téléphone déconnecté
      await api().get('/v1/me').set(auth({ accessToken: res.body.accessToken })).expect(200);

      await api()
        .post('/v1/auth/recover')
        .set('X-Forwarded-For', freshIp())
        .send({ countryCode: 'ML', phoneNumber: u.phone, recoveryCode: u.recoveryCode, installationId: randomUUID(), platform: 'ios' })
        .expect(401); // l'ancien code ne marche plus
    });

    it('refuse un mauvais code de récupération', async () => {
      const u = await registerUser(t.app);
      await api()
        .post('/v1/auth/recover')
        .set('X-Forwarded-For', freshIp())
        .send({ countryCode: 'ML', phoneNumber: u.phone, recoveryCode: 'AAAA-BBBB-CCCC-DDDD', installationId: randomUUID(), platform: 'android' })
        .expect(401);
    });
  });

  describe('Jetons', () => {
    it('chaque jeton de renouvellement ne sert qu’une fois ; une réutilisation ferme la session', async () => {
      const u = await registerUser(t.app);
      const first = await api().post('/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(200);
      await api().post('/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(401); // réutilisation
      await api().post('/v1/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(401); // session fermée
    });

    it('la déconnexion invalide le jeton de renouvellement', async () => {
      const u = await registerUser(t.app);
      await api().post('/v1/auth/logout').set(auth(u)).expect(204);
      await api().post('/v1/auth/refresh').send({ refreshToken: u.refreshToken }).expect(401);
    });

    it('refuse les routes privées sans jeton ou avec un jeton falsifié', async () => {
      await api().get('/v1/me').expect(401);
      await api().get('/v1/me').set('Authorization', 'Bearer abc.def.ghi').expect(401);
    });
  });
});
