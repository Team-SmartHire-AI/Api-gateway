import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { test, expect } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { createContainer } from '../../src/container.js';
import { API_ROUTES } from '../../src/constants/index.js';

async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing address');
  return 'http://127.0.0.1:' + address.port;
}

test('only authenticated dashboard requests reach the dashboard proxy', async ({ request }) => {
  const seen: unknown[] = [];
  const upstream = createServer((req, res) => {
    seen.push([
      req.url,
      req.headers.authorization,
      req.headers.cookie,
      req.headers['x-request-id'],
    ]);
    res.setHeader('Cache-Control', 'private, no-store');
    res.writeHead(403).end();
  });
  const dashboardServiceUrl = await listen(upstream);
  const gateway = createServer(createApp(createContainer({ dashboardServiceUrl })));
  try {
    const url = (await listen(gateway)) + API_ROUTES.CANDIDATE_DASHBOARD;
    expect((await request.get(url)).status()).toBe(401);
    const authorization = 'Bearer ' + randomUUID();
    const result = await request.get(url + '?candidate_id=ignored', {
      headers: { authorization, cookie: 'session=private', 'x-request-id': 'check' },
    });
    expect(result.status()).toBe(403);
    expect(result.headers()['cache-control']).toContain('no-store');
    expect(seen).toEqual([[API_ROUTES.CANDIDATE_DASHBOARD, authorization, undefined, 'check']]);
  } finally {
    gateway.close();
    upstream.close();
  }
});
