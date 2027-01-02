/* global fetch */
import { URL } from 'node:url';
import { performance } from 'node:perf_hooks';
// Run with sibling builds. Keep real HTTP, WS, token validation and authorization;
// inject isolated account and dashboard data instead of touching persistent stores.
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import express from 'express';
import gateway from '../../dist/app.js';
import container from '../../dist/container.js';
import routes from '../../dist/routes/dashboard-live.js';
import dashboardApp from '../../../Dashboard-service/dist/app.js';
import dashboardUseCase from '../../../Dashboard-service/dist/application/use-cases/candidate-dashboard.use-case.js';
import readers from '../../../Dashboard-service/dist/infrastructure/clients/dashboard.client.js';
import sockets from '../../../Dashboard-service/dist/presentation/websockets/dashboard.socket.js';
import constants from '../../../Dashboard-service/dist/shared/constants/routes.constants.js';
import events from '../../../Dashboard-service/dist/shared/constants/events.constants.js';
import { HmacTokenService } from '../../../Identity-service/dist/services/token.service.js';
import { CandidateAccountService } from '../../../Identity-service/dist/services/candidate-account.service.js';
import { requireCandidate } from '../../../Identity-service/dist/middlewares/require-candidate.middleware.js';
import { CandidateAccountController } from '../../../Identity-service/dist/controllers/candidate/candidate-account.controller.js';

const { WebSocket } = createRequire(
  new URL('../../../Dashboard-service/package.json', import.meta.url),
)('ws');
const { API_ROUTES } = constants;
const origin = 'http://localhost:5173';

test('gateway → dashboard → identity', { timeout: 25000 }, async (t) => {
  const servers = [];
  const clients = [];
  const live = new sockets.LiveDashboard();
  t.after(() => {
    for (const client of clients) client.terminate();
    live.close();
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  });
  async function listen(server) {
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'http://127.0.0.1:' + server.address().port;
  }
  const config = {
    accessSecret: randomUUID(),
    refreshSecret: randomUUID(),
    accessTtlSeconds: 120,
    refreshTtlSeconds: 300,
  };
  const tokens = new HmacTokenService(config);
  const records = new Map();
  function issue(role, status = 'ACTIVE', signer = tokens) {
    const id = randomUUID();
    records.set(id, { id, name: role, role, status, tokenVersion: 1 });
    return 'Bearer ' + signer.signAccessToken(id, id + '@example.invalid');
  }
  const accounts = new CandidateAccountService(tokens, {
    findByUserId: async (id) => records.get(id),
  });
  const identity = express();
  identity.get(
    API_ROUTES.IDENTITY,
    requireCandidate(accounts),
    new CandidateAccountController().me,
  );
  identity.use((err, _req, res, next) =>
    err.statusCode ? res.status(err.statusCode).end() : next(err),
  );
  const identityUrl = await listen(createServer(identity));
  let reads = 0;
  const dashboard = new dashboardUseCase.CandidateDashboard(
    new readers.IdentityReader({ IDENTITY_SERVICE_URL: identityUrl, DASHBOARD_TIMEOUT_MS: 2000 }),
    {},
    {
      find: async () => {
        reads++;
        return {
          fresh: true,
          observed: {},
          revision: 1,
          data: { jobs: [], applications: [], interviews: [] },
        };
      },
    },
  );
  const service = createServer(
    dashboardApp.createApp(
      dashboard,
      async () => ({ database: true, broker: true }),
      () => true,
    ),
  );
  live.attach(service, origin, dashboard);
  const dashboardServiceUrl = await listen(service);
  const server = createServer(
    gateway.createApp(container.createContainer({ dashboardServiceUrl })),
  );
  const drain = routes.attachDashboardLive(server, dashboardServiceUrl, [origin]);
  const url = await listen(server);
  const get = (authorization) =>
    fetch(url + API_ROUTES.DASHBOARD, { headers: authorization ? { authorization } : {} });
  async function connect() {
    const client = new WebSocket(url.replace('http:', 'ws:') + API_ROUTES.LIVE, { origin });
    clients.push(client);
    await once(client, 'open');
    return client;
  }
  await t.test('missing token', async () => assert.equal((await get()).status, 401));
  for (const [name, auth, status] of [
    [
      'invalid signature',
      issue('CANDIDATE', 'ACTIVE', new HmacTokenService({ ...config, accessSecret: randomUUID() })),
      401,
    ],
    [
      'expired token',
      issue('CANDIDATE', 'ACTIVE', new HmacTokenService({ ...config, accessTtlSeconds: -60 })),
      401,
    ],
    ['admin', issue('ADMIN'), 403],
    ['recruiter', issue('RECRUITER'), 403],
    ['suspended candidate', issue('CANDIDATE', 'SUSPENDED'), 403],
  ]) {
    await t.test(name + ' denied over HTTP and WebSocket', async () => {
      assert.equal((await get(auth)).status, status);
      const client = await connect();
      const messages = [];
      client.on('message', (msg) => messages.push(msg));
      const closed = once(client, 'close');
      client.send(auth);
      live.notify();
      assert.equal((await closed)[0], 1008);
      assert.deepEqual(messages, []);
      assert.equal(reads, 0);
    });
  }
  await t.test('silent socket gets no updates and times out', { timeout: 11000 }, async () => {
    const start = performance.now();
    const client = await connect();
    const messages = [];
    client.on('message', (msg) => messages.push(msg));
    const closed = once(client, 'close');
    live.notify();
    assert.equal((await closed)[0], 1006);
    assert.ok(performance.now() - start >= 6900);
    assert.deepEqual(messages, []);
  });
  await t.test('active candidate receives updates and gateway drains on shutdown', async () => {
    const auth = issue('CANDIDATE');
    assert.equal((await get(auth)).status, 200);
    assert.equal(reads, 1);
    const client = await connect();
    const connected = once(client, 'message');
    client.send(auth);
    assert.equal(JSON.parse((await connected)[0]).type, events.DashboardEvent.CONNECTED);
    const update = once(client, 'message');
    live.notify();
    assert.equal(JSON.parse((await update)[0]).type, events.DashboardEvent.UPDATED);
    const closed = once(client, 'close');
    drain();
    assert.equal((await closed)[0], 1001);
  });
});
