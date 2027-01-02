import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';
import { createApp } from '../../src/app.js';
import { createContainer } from '../../src/container.js';

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function startMockServer(
  handler: (req: IncomingMessage, res: ServerResponse, body: string) => void,
): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        handler(req, res, Buffer.concat(chunks).toString('utf8'));
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

test('proxies explicit organization RBAC routes, strips spoofed headers, blocks internal routes, and prevents prefix collisions', async ({
  request,
}) => {
  const identityRequests: RecordedRequest[] = [];
  const recruitmentRequests: RecordedRequest[] = [];

  const identity = await startMockServer((req, res, body) => {
    identityRequests.push({
      method: req.method ?? '',
      url: req.url ?? '',
      headers: req.headers,
      body,
    });
    if (req.url?.includes('/forbidden')) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, message: 'Permission denied' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, path: req.url }));
  });

  const recruitment = await startMockServer((req, res, body) => {
    recruitmentRequests.push({
      method: req.method ?? '',
      url: req.url ?? '',
      headers: req.headers,
      body,
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true, service: 'recruitment' }));
  });

  const app = createApp(
    createContainer({
      identityServiceUrl: identity.url,
      recruitmentServiceUrl: recruitment.url,
      proxyTimeoutMs: 2_000,
    }),
  );
  const gatewayServer = http.createServer(app);
  await new Promise<void>((resolve) => gatewayServer.listen(0, '127.0.0.1', resolve));
  const gatewayUrl = `http://127.0.0.1:${(gatewayServer.address() as AddressInfo).port}`;

  try {
    const orgId = '00000000-0000-4000-8000-000000000001';
    const roleId = '00000000-0000-4000-8000-000000000010';
    const memberId = '00000000-0000-4000-8000-000000000020';

    // 1. Missing Bearer token rejected with 401
    const unauthRes = await request.get(`${gatewayUrl}/api/v1/organizations/${orgId}/roles`);
    expect(unauthRes.status()).toBe(401);
    expect(identityRequests).toHaveLength(0);

    // 2. Internal endpoints blocked with 404 and never proxied
    const internalRes1 = await request.post(`${gatewayUrl}/internal/v1/organizations/authorize`, {
      headers: { Authorization: 'Bearer tok' },
      data: { userId: 'u', organizationId: orgId, permission: 'job:view' },
    });
    expect(internalRes1.status()).toBe(404);

    const internalRes2 = await request.post(
      `${gatewayUrl}/api/v1/internal/organizations/authorize`,
      {
        headers: { Authorization: 'Bearer tok' },
        data: { userId: 'u', organizationId: orgId, permission: 'job:view' },
      },
    );
    expect(internalRes2.status()).toBe(404);
    expect(identityRequests).toHaveLength(0);

    // 3. Unregistered sub-path under /api/v1/organizations is NOT forwarded to Identity Service
    const jobsRes = await request.get(`${gatewayUrl}/api/v1/organizations/${orgId}/jobs`, {
      headers: { Authorization: 'Bearer tok' },
    });
    expect(jobsRes.status()).toBe(404);
    expect(identityRequests).toHaveLength(0);

    // 4. Organization RBAC routes forward intact with spoofed headers stripped
    const createRoleRes = await request.post(`${gatewayUrl}/api/v1/organizations/${orgId}/roles`, {
      headers: {
        Authorization: 'Bearer real-token',
        'X-Request-Id': 'req-abc',
        'x-user-id': 'spoofed-user',
        'x-organization-role': 'OWNER',
        'x-internal-service': 'recruitment-service',
      },
      data: { name: 'Sourcer', permissions: ['job:view'] },
    });
    expect(createRoleRes.status()).toBe(200);
    const forwarded = identityRequests.at(-1)!;
    expect(forwarded.method).toBe('POST');
    expect(forwarded.url).toBe(`/api/v1/organizations/${orgId}/roles`);
    expect(forwarded.headers['authorization']).toBe('Bearer real-token');
    expect(forwarded.headers['x-request-id']).toBe('req-abc');
    expect(forwarded.headers['x-user-id']).toBeUndefined();
    expect(forwarded.headers['x-organization-role']).toBeUndefined();
    expect(forwarded.headers['x-internal-service']).toBeUndefined();
    expect(JSON.parse(forwarded.body)).toEqual({ name: 'Sourcer', permissions: ['job:view'] });

    // 5. Static, dynamic, and member endpoints all proxy cleanly with query strings
    expect(
      (
        await request.get(`${gatewayUrl}/api/v1/organizations/${orgId}/me/permissions`, {
          headers: { Authorization: 'Bearer tok' },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await request.get(`${gatewayUrl}/api/v1/organizations/${orgId}/roles/assignable`, {
          headers: { Authorization: 'Bearer tok' },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await request.get(`${gatewayUrl}/api/v1/organizations/${orgId}/roles/${roleId}`, {
          headers: { Authorization: 'Bearer tok' },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await request.get(
          `${gatewayUrl}/api/v1/organizations/${orgId}/members?page=2&status=ACTIVE`,
          { headers: { Authorization: 'Bearer tok' } },
        )
      ).status(),
    ).toBe(200);
    expect(identityRequests.at(-1)?.url).toBe(
      `/api/v1/organizations/${orgId}/members?page=2&status=ACTIVE`,
    );
    expect(
      (
        await request.patch(
          `${gatewayUrl}/api/v1/organizations/${orgId}/members/${memberId}/role`,
          { headers: { Authorization: 'Bearer tok' }, data: { roleId } },
        )
      ).status(),
    ).toBe(200);

    // 6. Upstream 403 preserved verbatim
    const forbiddenRes = await request.get(
      `${gatewayUrl}/api/v1/organizations/${orgId}/roles/forbidden`,
      { headers: { Authorization: 'Bearer tok' } },
    );
    expect(forbiddenRes.status()).toBe(403);

    // 7. Recruitment Service health proxy works
    const recHealth = await request.get(`${gatewayUrl}/api/v1/recruitment/health`);
    expect(recHealth.status()).toBe(200);
    expect(recruitmentRequests.at(-1)?.url).toBe('/health');
  } finally {
    await new Promise<void>((done) => gatewayServer.close(() => done()));
    await identity.close();
    await recruitment.close();
  }
});
