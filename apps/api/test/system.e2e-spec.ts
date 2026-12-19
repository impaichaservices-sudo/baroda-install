/**
 * Mise en route sans terminal : premier Super Admin créé depuis le panneau,
 * clés LiveKit et Firebase saisies dans le panneau (chiffrées), clés de récupération.
 */
import request from 'supertest';
import { CryptoService } from '../src/common/crypto.service';
import { IntegrationsService } from '../src/common/integrations.service';
import { freshIp, registerCompleteUser, startApp, TestApp } from './helpers/app';
import { testConfig } from './helpers/config';

describe('Mise en route depuis le panneau', () => {
  let t: TestApp;
  const api = () => request(t.app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
  const OWNER = 'proprietaire@baroda.test';
  const PASSWORD = 'mot-de-passe-proprietaire-123';
  let ownerToken = '';

  beforeAll(async () => {
    t = await startApp({ ...testConfig(), adminSetupEmail: OWNER, livekit: undefined });
    await t.pool.query('DELETE FROM admins');
    await t.pool.query("DELETE FROM settings WHERE key = 'integrations'");
  });
  afterAll(async () => {
    await t.close();
  });

  it('propose la création du propriétaire tant qu’aucun administrateur n’existe', async () => {
    expect((await api().get('/v1/admin/setup').expect(200)).body).toEqual({ needed: true });
  });

  it('refuse une autre adresse que celle prévue à l’installation, et un mot de passe court', async () => {
    await api().post('/v1/admin/setup').set('X-Forwarded-For', freshIp()).send({ email: 'intrus@exemple.ml', password: PASSWORD }).expect(403);
    await api().post('/v1/admin/setup').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: 'court' }).expect(400);
  });

  it('crée le propriétaire une seule fois, même avec deux demandes simultanées', async () => {
    const [a, b] = await Promise.all([
      api().post('/v1/admin/setup').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: PASSWORD }),
      api().post('/v1/admin/setup').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: PASSWORD }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    const rows = await t.pool.query('SELECT role FROM admins');
    expect(rows.rows).toEqual([{ role: 'super_admin' }]);
    expect((await api().get('/v1/admin/setup').expect(200)).body).toEqual({ needed: false });
    await api().post('/v1/admin/setup').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: PASSWORD }).expect(409);
  });

  it('le propriétaire se connecte avec son mot de passe (double authentification facultative)', async () => {
    const first = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: PASSWORD }).expect(200);
    expect(first.body.admin.role).toBe('super_admin');
    ownerToken = first.body.accessToken;
    await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: 'mauvais-mot-de-passe' }).expect(401);
  });

  it('sans clés LiveKit, un appel répond « non configuré » ; avec les clés du panneau, il démarre', async () => {
    const cats = (await api().get('/v1/interests').expect(200)).body;
    const interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id)).slice(0, 3);
    const typeId = (await api().get('/v1/connection-types').expect(200)).body[0].id;
    const a = await registerCompleteUser(t.app, 'Appelant_Setup', interestIds, [typeId]);
    const b = await registerCompleteUser(t.app, 'Appele_Setup', interestIds, [typeId]);
    // Connexion mutuelle.
    await api().post(`/v1/discover/${b.id}/like`).set(bearer(a.accessToken)).expect((r) => expect(r.status).toBeLessThan(300));
    await api().post(`/v1/discover/${a.id}/like`).set(bearer(b.accessToken)).expect((r) => expect(r.status).toBeLessThan(300));

    expect((await api().get('/v1/admin/integrations').set(bearer(ownerToken)).expect(200)).body.livekit).toEqual({ configured: false, source: null });
    await api().post('/v1/calls').set(bearer(a.accessToken)).send({ calleeId: b.id, kind: 'audio' }).expect(503);

    const saved = await api()
      .put('/v1/admin/integrations/livekit')
      .set(bearer(ownerToken))
      .send({ url: 'ws://127.0.0.1:1', apiKey: 'APIpanneau', apiSecret: 'secret-saisi-dans-le-panneau-123456' })
      .expect(200);
    expect(saved.body.check).toBe('unreachable');
    expect(saved.body.status.livekit).toEqual({ configured: true, source: 'admin', url: 'ws://127.0.0.1:1', apiKey: 'APIpanneau' });
    // Le secret n'est jamais renvoyé, et il est chiffré en base.
    expect(JSON.stringify(saved.body)).not.toContain('secret-saisi');
    const stored = await t.pool.query("SELECT value::text AS v FROM settings WHERE key = 'integrations'");
    expect(stored.rows[0].v).not.toContain('secret-saisi');
    expect(stored.rows[0].v).toContain('v1.');

    const call = await api().post('/v1/calls').set(bearer(a.accessToken)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
    expect(call.body.livekitUrl).toBe('ws://127.0.0.1:1');
    await api().post(`/v1/calls/${call.body.callId}/end`).set(bearer(a.accessToken)).expect((r) => expect(r.status).toBeLessThan(300));
  });

  it('refuse une adresse LiveKit invalide et un faux fichier Firebase', async () => {
    await api().put('/v1/admin/integrations/livekit').set(bearer(ownerToken)).send({ url: 'http://exemple', apiKey: 'APIx', apiSecret: '12345678' }).expect(400);
    await api().put('/v1/admin/integrations/fcm').set(bearer(ownerToken)).send({ serviceAccountJson: 'ceci n’est pas du JSON du tout, vraiment pas du tout' }).expect(400);
    await api()
      .put('/v1/admin/integrations/fcm')
      .set(bearer(ownerToken))
      .send({ serviceAccountJson: JSON.stringify({ type: 'authorized_user', project_id: 'x', note: 'pas un compte de service Firebase' }) })
      .expect(400);
  });

  it('enregistre la clé Firebase sans jamais renvoyer la clé privée', async () => {
    const account = {
      type: 'service_account',
      project_id: 'baroda-76045',
      client_email: 'firebase-adminsdk@baroda-76045.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nCLE-PRIVEE-DE-TEST\n-----END PRIVATE KEY-----\n',
    };
    const res = await api().put('/v1/admin/integrations/fcm').set(bearer(ownerToken)).send({ serviceAccountJson: JSON.stringify(account) }).expect(200);
    expect(res.body.status.fcm).toEqual({ configured: true, source: 'admin', projectId: 'baroda-76045', clientEmail: account.client_email });
    expect(JSON.stringify(res.body)).not.toContain('CLE-PRIVEE');
    expect((await t.app.get(IntegrationsService).fcm())?.serviceAccount.private_key).toContain('CLE-PRIVEE-DE-TEST');
    await api().delete('/v1/admin/integrations/fcm').set(bearer(ownerToken)).expect(200);
    expect(await t.app.get(IntegrationsService).fcm()).toBeUndefined();
  });

  it('affiche la clé de déploiement et l’état des mises à jour déposés par le serveur', async () => {
    const { mkdtempSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'baroda-info-'));
    writeFileSync(join(dir, 'deploy_key.pub'), 'ssh-ed25519 AAAATEST baroda-server-deploy\n');
    writeFileSync(join(dir, 'repo.txt'), 'compte/depot\n');
    writeFileSync(join(dir, 'update-status.json'), '{"state":"up_to_date","access":"public","commit":"abc1234","checkedAt":"2026-12-19T15:00:00Z"}');
    const other = await startApp({ ...testConfig(), serverInfoDir: dir });
    try {
      const login = await request(other.app.getHttpServer()).post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email: OWNER, password: PASSWORD }).expect(200);
      const res = await request(other.app.getHttpServer()).get('/v1/admin/system/updates').set(bearer(login.body.accessToken)).expect(200);
      expect(res.body).toEqual({
        available: true,
        repo: 'compte/depot',
        deployKey: 'ssh-ed25519 AAAATEST baroda-server-deploy',
        status: { state: 'up_to_date', access: 'public', commit: 'abc1234', checkedAt: '2026-12-19T15:00:00Z' },
      });
    } finally {
      await other.close();
    }
    expect((await api().get('/v1/admin/system/updates').set(bearer(ownerToken)).expect(200)).body).toEqual({ available: false });
  });

  it('seul le Super Admin voit les intégrations et les clés de récupération', async () => {
    const email = 'admin.simple@baroda.test';
    const hash = await t.app.get(CryptoService).hashSecret(PASSWORD);
    await t.pool.query("INSERT INTO admins (email, password_hash, role) VALUES ($1, $2, 'admin')", [email, hash]);
    const s = await api().post('/v1/admin/auth/login').set('X-Forwarded-For', freshIp()).send({ email, password: PASSWORD }).expect(200);
    await api().get('/v1/admin/integrations').set(bearer(s.body.accessToken)).expect(403);
    await api().get('/v1/admin/system/recovery-keys').set(bearer(s.body.accessToken)).expect(403);
    await api().get('/v1/admin/integrations').expect(401);

    const keys = await api().get('/v1/admin/system/recovery-keys').set(bearer(ownerToken)).expect(200);
    expect(Object.keys(keys.body).sort()).toEqual(['DATA_ENCRYPTION_KEY', 'PHONE_HASH_KEY']);
    expect(Buffer.from(keys.body.DATA_ENCRYPTION_KEY, 'base64')).toHaveLength(32);
    const audit = await t.pool.query("SELECT action FROM admin_audit_log WHERE action = 'system.recovery_keys_viewed'");
    expect(audit.rowCount).toBeGreaterThan(0);
  });
});
