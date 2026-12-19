/**
 * Appels audio et vidéo — tests 4, 5, 8 et 9 du cahier des charges, côté serveur :
 * sonnerie en temps réel, accepter, refuser, raccrocher, délai sans réponse, passage en audio,
 * blocage pendant un appel, jetons LiveKit sans canal de données ni partage d'écran, aucun historique.
 *
 * Limite : le flux audio/vidéo lui-même passe par LiveKit, absent de cet environnement de test.
 * Il se vérifie sur de vrais téléphones (phase 8).
 */
import { TokenVerifier } from 'livekit-server-sdk';
import Redis from 'ioredis';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { PushService } from '../src/modules/push/push.service';
import { auth, registerCompleteUser, startApp, TestApp, TestUser } from './helpers/app';
import { TEST_REDIS_URL } from './helpers/config';

const LK_KEY = 'test-key';
const LK_SECRET = 'test-secret-at-least-32-characters-long!';

describe('Appels', () => {
  let t: TestApp;
  let url: string;
  let redis: Redis;
  let interestIds: number[];
  let typeIds: number[];
  const sockets: Socket[] = [];
  let seq = 0;
  const api = () => request(t.app.getHttpServer());

  const person = (base: string, profile = {}) =>
    registerCompleteUser(t.app, `${base}_${(seq += 1)}`, interestIds.slice(47, 50), [typeIds[3]], profile);
  const connect = async (a: TestUser, b: TestUser) => {
    await api().post(`/v1/discover/${b.id}/like`).set(auth(a)).expect(200);
    await api().post(`/v1/discover/${a.id}/like`).set(auth(b)).expect(200);
  };

  /** Ouvre le WebSocket d'un utilisateur et enregistre tous les événements reçus. */
  async function online(u: TestUser) {
    const events: { name: string; data: Record<string, unknown> }[] = [];
    const socket = io(url, { path: '/v1/realtime', transports: ['websocket'], auth: { token: u.accessToken }, forceNew: true });
    socket.onAny((name, data) => events.push({ name, data }));
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });
    await new Promise((r) => setTimeout(r, 100)); // le serveur finit de rejoindre la salle
    const waitFor = async (name: string, timeout = 3000) => {
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const found = events.find((e) => e.name === name);
        if (found) return found.data;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`Événement ${name} non reçu (reçus : ${events.map((e) => e.name).join(', ')})`);
    };
    return { socket, events, waitFor };
  }

  beforeAll(async () => {
    t = await startApp();
    await t.app.listen(0, '127.0.0.1');
    url = await t.app.getUrl();
    redis = new Redis(TEST_REDIS_URL);
    const cats = (await api().get('/v1/interests').expect(200)).body;
    interestIds = cats.flatMap((c: { interests: { id: number }[] }) => c.interests.map((i) => i.id));
    typeIds = (await api().get('/v1/connection-types').expect(200)).body.map((x: { id: number }) => x.id);
  });
  afterAll(async () => {
    sockets.forEach((s) => s.disconnect());
    await redis.quit();
    await t.close();
  });

  it('refuse un WebSocket sans jeton valide', async () => {
    const socket = io(url, { path: '/v1/realtime', transports: ['websocket'], auth: { token: 'faux' }, forceNew: true });
    sockets.push(socket);
    const expired = await new Promise<boolean>((resolve) => {
      socket.on('session.expired', () => resolve(true));
      socket.on('disconnect', () => resolve(true));
      setTimeout(() => resolve(false), 2000);
    });
    expect(expired).toBe(true);
  });

  describe('Tests 8 et 9 — appel audio et appel vidéo', () => {
    it('vidéo : sonnerie, accepter, raccrocher ; la salle et l’état disparaissent, seuls les totaux augmentent', async () => {
      const a = await person('Appelante');
      const b = await person('Appelee');
      await connect(a, b);
      const sa = await online(a);
      const sb = await online(b);
      const before = await t.pool.query("SELECT coalesce(sum(calls),0)::int AS calls FROM daily_stats");

      const started = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'video' }).expect(201);
      expect(started.body).toMatchObject({ kind: 'video', livekitUrl: 'ws://127.0.0.1:1', peer: { id: b.id } });

      const incoming = await sb.waitFor('call.incoming');
      expect(incoming).toMatchObject({ callId: started.body.callId, kind: 'video', caller: { id: a.id } });
      expect(JSON.stringify(incoming)).not.toMatch(/phone|token/i);

      const accepted = await api().post(`/v1/calls/${started.body.callId}/accept`).set(auth(b)).expect(200);
      await sa.waitFor('call.accepted');
      expect(accepted.body.room).toBe(started.body.room);

      // Les deux jetons LiveKit : même salle, identités différentes, pas de canal de données, pas de partage d'écran.
      const verifier = new TokenVerifier(LK_KEY, LK_SECRET);
      for (const [token, who] of [[started.body.token, a.id], [accepted.body.token, b.id]] as const) {
        const claims = await verifier.verify(token);
        expect(claims.sub).toBe(who);
        expect(claims.video).toMatchObject({ room: started.body.room, roomJoin: true, canPublishData: false, roomRecord: false });
        expect(claims.video?.canPublishSources).toEqual(['microphone', 'camera']);
      }

      await new Promise((r) => setTimeout(r, 1100));
      await api().post(`/v1/calls/${started.body.callId}/end`).set(auth(a)).expect(204);
      expect(await sb.waitFor('call.ended')).toEqual({ callId: started.body.callId, reason: 'ended' });

      // Test 5 : rien ne reste de l'appel.
      expect(await redis.keys(`call:${started.body.callId}`)).toEqual([]);
      expect(await redis.get(`busy:${a.id}`)).toBeNull();
      expect(await redis.get(`busy:${b.id}`)).toBeNull();
      const after = await t.pool.query('SELECT coalesce(sum(calls),0)::int AS calls, coalesce(sum(call_seconds),0)::int AS s FROM daily_stats');
      expect(after.rows[0].calls).toBe(before.rows[0].calls + 1);
      expect(after.rows[0].s).toBeGreaterThanOrEqual(1);
    });

    it('audio : le jeton n’autorise que le micro ; refuser prévient l’appelant', async () => {
      const a = await person('Audio');
      const b = await person('Refuse');
      await connect(a, b);
      const sa = await online(a);
      await online(b);
      const started = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      const claims = await new TokenVerifier(LK_KEY, LK_SECRET).verify(started.body.token);
      expect(claims.video?.canPublishSources).toEqual(['microphone']);
      await api().post(`/v1/calls/${started.body.callId}/decline`).set(auth(b)).expect(204);
      expect(await sa.waitFor('call.ended')).toEqual({ callId: started.body.callId, reason: 'declined' });
    });

    it('sans réponse, l’appel s’arrête tout seul', async () => {
      const a = await person('Patient');
      const b = await person('Absent');
      await connect(a, b);
      const sa = await online(a);
      const started = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      expect(await sa.waitFor('call.ended', 4000)).toEqual({ callId: started.body.callId, reason: 'no_answer' });
      expect(await redis.get(`busy:${a.id}`)).toBeNull();
    });

    it('passer de la vidéo à l’audio prévient l’autre personne', async () => {
      const a = await person('Camera');
      const b = await person('Ecoute');
      await connect(a, b);
      await online(a);
      const sb = await online(b);
      const started = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'video' }).expect(201);
      await api().post(`/v1/calls/${started.body.callId}/switch-audio`).set(auth(a)).expect(409); // pas encore décroché
      await api().post(`/v1/calls/${started.body.callId}/accept`).set(auth(b)).expect(200);
      await api().post(`/v1/calls/${started.body.callId}/switch-audio`).set(auth(a)).expect(204);
      expect(await sb.waitFor('call.switch_audio')).toEqual({ callId: started.body.callId });
      await api().post(`/v1/calls/${started.body.callId}/end`).set(auth(b)).expect(204);
    });

    it('une personne déjà en appel est « occupée »', async () => {
      const a = await person('Premier');
      const b = await person('Occupe');
      const c = await person('Second');
      await connect(a, b);
      await connect(c, b);
      const call = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      const busy = await api().post('/v1/calls').set(auth(c)).send({ calleeId: b.id, kind: 'audio' }).expect(409);
      expect(busy.body.message).toContain('déjà en appel');
      await api().post(`/v1/calls/${call.body.callId}/end`).set(auth(a)).expect(204);
      const now = await api().post('/v1/calls').set(auth(c)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      await api().post(`/v1/calls/${now.body.callId}/end`).set(auth(c)).expect(204);
    });

    it('seuls les contacts mutuels s’appellent ; la vidéo respecte le choix de la personne appelée', async () => {
      const a = await person('Inconnu');
      const b = await person('Prudente', {});
      await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(403);
      await connect(a, b);
      await api().patch('/v1/me/privacy').set(auth(b)).send({ acceptVideo: false }).expect(200);
      const res = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'video' }).expect(403);
      expect(res.body.message).toContain('audio');
    });

    it('un tiers ne peut ni décrocher ni raccrocher un appel qui n’est pas le sien', async () => {
      const a = await person('Prive');
      const b = await person('Privee');
      const intrus = await person('Intrus');
      await connect(a, b);
      const call = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      await api().post(`/v1/calls/${call.body.callId}/accept`).set(auth(intrus)).expect(404);
      await api().post(`/v1/calls/${call.body.callId}/end`).set(auth(intrus)).expect(404);
      await api().post(`/v1/calls/${call.body.callId}/accept`).set(auth(a)).expect(404); // l'appelant ne décroche pas son propre appel
      await api().post(`/v1/calls/${call.body.callId}/end`).set(auth(a)).expect(204);
    });
  });

  describe('Test 4 — bloquer pendant un appel coupe l’appel', () => {
    it('l’appel en cours se termine pour les deux et un nouvel appel est refusé', async () => {
      const a = await person('Coupeuse');
      const b = await person('Coupe');
      await connect(a, b);
      await online(a);
      const sb = await online(b);
      const call = await api().post('/v1/calls').set(auth(b)).send({ calleeId: a.id, kind: 'audio' }).expect(201);
      await api().post(`/v1/calls/${call.body.callId}/accept`).set(auth(a)).expect(200);
      await api().post('/v1/blocks').set(auth(a)).send({ userId: b.id }).expect(204);
      expect(await sb.waitFor('call.ended')).toEqual({ callId: call.body.callId, reason: 'blocked' });
      await sb.waitFor('contact.removed');
      await api().post('/v1/calls').set(auth(b)).send({ calleeId: a.id, kind: 'audio' }).expect(403);
    });
  });

  describe('Temps réel et notifications', () => {
    it('la connexion mutuelle est annoncée en direct à l’autre personne', async () => {
      const a = await person('Direct');
      const b = await person('Directe');
      const sa = await online(a);
      await api().post(`/v1/discover/${b.id}/like`).set(auth(a)).expect(200);
      await api().post(`/v1/discover/${a.id}/like`).set(auth(b)).expect(200);
      const event = await sa.waitFor('match.created');
      expect((event.contact as { id: string }).id).toBe(b.id);
    });

    it('hors ligne, la sonnerie part en notification push ; en ligne, par le WebSocket seulement', async () => {
      const push = t.app.get(PushService);
      const spy = jest.spyOn(push, 'sendIncomingCall');
      const a = await person('Pousse');
      const b = await person('HorsLigne');
      await connect(a, b);
      const call = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      expect(spy).toHaveBeenCalledWith(b.id, expect.objectContaining({ callId: call.body.callId, kind: 'audio' }));
      await api().post(`/v1/calls/${call.body.callId}/end`).set(auth(a)).expect(204);

      spy.mockClear();
      await online(b);
      const call2 = await api().post('/v1/calls').set(auth(a)).send({ calleeId: b.id, kind: 'audio' }).expect(201);
      expect(spy).not.toHaveBeenCalled();
      await api().post(`/v1/calls/${call2.body.callId}/end`).set(auth(a)).expect(204);
      spy.mockRestore();
    });

    it('« Mes contacts » indique qui est en ligne, seulement si la personne l’autorise', async () => {
      const a = await person('Regarde');
      const b = await person('Visible');
      const c = await person('Discrete');
      await connect(a, b);
      await connect(a, c);
      await api().patch('/v1/me/privacy').set(auth(c)).send({ showAvailability: false }).expect(200);
      await online(b);
      await online(c);
      const contacts = (await api().get('/v1/contacts').set(auth(a)).expect(200)).body as { id: string; online: boolean }[];
      expect(contacts.find((x) => x.id === b.id)?.online).toBe(true);
      expect(contacts.find((x) => x.id === c.id)?.online).toBe(false);
    });

    it('le téléphone ne peut rien envoyer d’autre qu’un signal de présence', async () => {
      const a = await person('Bavard');
      const b = await person('Silencieux');
      await connect(a, b);
      const sa = await online(a);
      const sb = await online(b);
      sa.socket.emit('message', { to: b.id, text: 'Bonjour' });
      sa.socket.emit('chat', { to: b.id, text: 'Bonjour' });
      await new Promise((r) => setTimeout(r, 300));
      expect(sb.events.filter((e) => /message|chat/.test(e.name))).toEqual([]);
    });
  });
});
