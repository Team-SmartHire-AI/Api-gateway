import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type APIRequestContext,
  expect,
  request as playwrightRequest,
  test,
} from '@playwright/test';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createApp } from '../../src/app.js';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_HEADERS,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../../src/constants/index.js';
import { createContainer } from '../../src/container.js';

async function listenOnEphemeralPort(server: Server): Promise<number> {
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  return (server.address() as AddressInfo).port;
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

test.describe('API Gateway → Identity Service Proxy', () => {
  test('forwards /api/v1/identity/health, public auth methods/bodies/cookies/status, CORS headers, and malformed JSON errors', async () => {
    const upstreamApp = express();
    upstreamApp.use(express.json());
    upstreamApp.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (err instanceof SyntaxError) {
        res.status(HTTP_STATUS.BAD_REQUEST).json({
          success: false,
          message: RESPONSE_MESSAGES.INVALID_JSON,
          error: { code: ERROR_CODES.INVALID_JSON },
        });
        return;
      }
      next(err);
    });

    upstreamApp.get('/health', (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: RESPONSE_MESSAGES.HEALTH_OK,
        data: {
          service: 'identity-service',
          status: 'UP',
          forwardedRequestId: req.header(HTTP_HEADERS.REQUEST_ID) ?? null,
        },
      });
    });

    upstreamApp.post('/api/v1/auth/register', (req, res) => {
      res.setHeader(
        'Set-Cookie',
        'refreshToken=test-http-only-token; HttpOnly; Path=/api/v1/auth; SameSite=Lax',
      );
      res.status(201).json({
        success: true,
        message: 'Registered via upstream',
        data: {
          body: req.body,
          query: req.query,
          cookieHeader: req.headers.cookie ?? null,
        },
      });
    });

    for (const authPath of [
      '/api/v1/auth/recruiter-register',
      '/api/v1/auth/verify-otp',
      '/api/v1/auth/resend-otp',
      '/api/v1/auth/forgot-password',
      '/api/v1/auth/reset-password',
    ]) {
      upstreamApp.post(authPath, (req, res) => {
        res.status(HTTP_STATUS.OK).json({
          success: true,
          message: `Forwarded ${authPath}`,
          data: req.body,
        });
      });
    }

    upstreamApp.get('/api/v1/auth/google', (_req, res) => {
      res.setHeader('Set-Cookie', 'smarthire_google=flow-cookie; HttpOnly; Path=/; SameSite=Lax');
      res.redirect(302, 'https://accounts.google.com/o/oauth2/v2/auth?state=test');
    });

    upstreamApp.get('/api/v1/auth/google/callback', (req, res) => {
      res.setHeader(
        'Set-Cookie',
        'refreshToken=oauth-refresh-token; HttpOnly; Path=/api/v1/auth; SameSite=Lax',
      );
      res.redirect(
        302,
        `http://localhost:5173/?code=${String(req.query['code'] ?? '')}&cookie=${encodeURIComponent(req.headers.cookie ?? '')}`,
      );
    });

    upstreamApp.get('/api/v1/auth/github', (_req, res) => {
      res.redirect(302, 'https://github.com/login/oauth/authorize');
    });

    upstreamApp.post('/api/v1/admin/login', (req, res) => {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Admin logged in',
        data: { email: req.body?.email ?? null },
      });
    });

    upstreamApp.get('/api/v1/admin/companies', (req, res) => {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Companies retrieved',
        data: {
          authorization: req.header('authorization') ?? null,
          query: req.query,
        },
      });
    });

    const upstreamServer = createServer(upstreamApp);
    const upstreamPort = await listenOnEphemeralPort(upstreamServer);

    const gatewayApp = createApp(
      createContainer({
        identityServiceUrl: `http://127.0.0.1:${upstreamPort}`,
        proxyTimeoutMs: 2_000,
      }),
    );
    const gatewayServer = createServer(gatewayApp);
    const gatewayPort = await listenOnEphemeralPort(gatewayServer);

    let apiContext: APIRequestContext | undefined;
    try {
      apiContext = await playwrightRequest.newContext({
        baseURL: `http://127.0.0.1:${gatewayPort}`,
      });

      // 1. Proxied Identity health check + CORS + credentials
      const healthRes = await apiContext.get(API_ROUTES.IDENTITY_HEALTH, {
        headers: { Origin: 'http://localhost:5173' },
      });
      const healthBody = (await healthRes.json()) as {
        success: boolean;
        data: { service: string; status: string; forwardedRequestId: string | null };
      };
      expect(healthRes.status()).toBe(HTTP_STATUS.OK);
      expect(healthRes.headers()['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(healthRes.headers()['access-control-allow-credentials']).toBe('true');
      expect(healthBody.success).toBe(true);
      expect(healthBody.data.service).toBe('identity-service');
      expect(healthBody.data.status).toBe('UP');
      expect(healthBody.data.forwardedRequestId).toBeTruthy();

      // 2. Public auth route works without Authorization token and preserves body, query, cookies, Set-Cookie, status
      const registerRes = await apiContext.post(`${API_ROUTES.AUTH_PREFIX}/register?source=web`, {
        headers: {
          Cookie: 'sessionHint=abc123',
        },
        data: {
          fullName: 'Jane Doe',
          email: 'jane@example.com',
          password: 'Password1',
          role: 'candidate',
        },
      });
      const registerBody = (await registerRes.json()) as {
        success: boolean;
        data: {
          body: Record<string, unknown>;
          query: Record<string, unknown>;
          cookieHeader: string | null;
        };
      };
      expect(registerRes.status()).toBe(201);
      expect(registerRes.headers()['set-cookie']).toContain('refreshToken=test-http-only-token');
      expect(registerRes.headers()['set-cookie']).toContain('HttpOnly');
      expect(registerBody.data.body).toEqual({
        fullName: 'Jane Doe',
        email: 'jane@example.com',
        password: 'Password1',
        role: 'candidate',
      });
      expect(registerBody.data.query).toEqual({ source: 'web' });
      expect(registerBody.data.cookieHeader).toBe('sessionHint=abc123');

      for (const pathSuffix of [
        '/recruiter-register',
        '/verify-otp',
        '/resend-otp',
        '/forgot-password',
        '/reset-password',
      ]) {
        const publicRes = await apiContext.post(`${API_ROUTES.AUTH_PREFIX}${pathSuffix}`, {
          data: { email: 'jane@example.com' },
        });
        expect(publicRes.status()).toBe(HTTP_STATUS.OK);
      }

      const googleStartRes = await apiContext.get(`${API_ROUTES.AUTH_PREFIX}/google`, {
        maxRedirects: 0,
      });
      expect(googleStartRes.status()).toBe(302);
      expect(googleStartRes.headers()['location']).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth?state=test',
      );
      expect(googleStartRes.headers()['set-cookie']).toContain('smarthire_google=flow-cookie');

      const googleCallbackRes = await apiContext.get(
        `${API_ROUTES.AUTH_PREFIX}/google/callback?state=abc&code=xyz`,
        {
          headers: { Cookie: 'smarthire_google=flow-cookie' },
          maxRedirects: 0,
        },
      );
      expect(googleCallbackRes.status()).toBe(302);
      expect(googleCallbackRes.headers()['set-cookie']).toContain(
        'refreshToken=oauth-refresh-token',
      );
      expect(googleCallbackRes.headers()['location']).toContain('code=xyz');
      expect(googleCallbackRes.headers()['location']).toContain(
        encodeURIComponent('smarthire_google=flow-cookie'),
      );

      const githubStartRes = await apiContext.get(`${API_ROUTES.AUTH_PREFIX}/github`, {
        maxRedirects: 0,
      });
      expect(githubStartRes.status()).toBe(302);

      // 3. Malformed JSON forwards cleanly to Identity Service parser
      const malformedRes = await apiContext.post(`${API_ROUTES.AUTH_PREFIX}/register`, {
        headers: { 'Content-Type': 'application/json' },
        data: '{"bad": ',
      });
      const malformedBody = (await malformedRes.json()) as {
        success: boolean;
        error: { code: string };
      };
      expect(malformedRes.status()).toBe(HTTP_STATUS.BAD_REQUEST);
      expect(malformedBody.success).toBe(false);
      expect(malformedBody.error.code).toBe(ERROR_CODES.INVALID_JSON);

      // 4. Protected routes without token return 401; admin login is public, admin companies forwards Bearer token
      const protectedRes = await apiContext.get(`${API_ROUTES.API_V1_PREFIX}/users/profile`);
      expect(protectedRes.status()).toBe(HTTP_STATUS.UNAUTHORIZED);

      const unauthenticatedAdminCompaniesRes = await apiContext.get(
        `${API_ROUTES.ADMIN_PREFIX}/companies`,
      );
      expect(unauthenticatedAdminCompaniesRes.status()).toBe(HTTP_STATUS.UNAUTHORIZED);

      const adminLoginRes = await apiContext.post(`${API_ROUTES.ADMIN_PREFIX}/login`, {
        data: { email: 'admin@smarthire.ai', password: 'Password@123456' },
      });
      expect(adminLoginRes.status()).toBe(HTTP_STATUS.OK);

      const adminCompaniesRes = await apiContext.get(
        `${API_ROUTES.ADMIN_PREFIX}/companies?tab=pending`,
        {
          headers: { Authorization: 'Bearer admin-jwt-token' },
        },
      );
      expect(adminCompaniesRes.status()).toBe(HTTP_STATUS.OK);
      const adminCompaniesBody = (await adminCompaniesRes.json()) as {
        data: { authorization: string | null; query: Record<string, unknown> };
      };
      expect(adminCompaniesBody.data.authorization).toBe('Bearer admin-jwt-token');
      expect(adminCompaniesBody.data.query).toEqual({ tab: 'pending' });
    } finally {
      await apiContext?.dispose();
      await closeServer(gatewayServer);
      await closeServer(upstreamServer);
    }
  });

  test('returns 502 BAD_GATEWAY when Identity Service is unavailable', async () => {
    const unusedProbe = createServer();
    const closedPort = await listenOnEphemeralPort(unusedProbe);
    await closeServer(unusedProbe);

    const gatewayApp = createApp(
      createContainer({
        identityServiceUrl: `http://127.0.0.1:${closedPort}`,
        proxyTimeoutMs: 1_000,
      }),
    );
    const gatewayServer = createServer(gatewayApp);
    const gatewayPort = await listenOnEphemeralPort(gatewayServer);

    let apiContext: APIRequestContext | undefined;
    try {
      apiContext = await playwrightRequest.newContext({
        baseURL: `http://127.0.0.1:${gatewayPort}`,
      });

      const res = await apiContext.get(API_ROUTES.IDENTITY_HEALTH);
      const body = (await res.json()) as {
        success: boolean;
        message: string;
        error: { code: string };
      };

      expect(res.status()).toBe(HTTP_STATUS.BAD_GATEWAY);
      expect(body).toEqual({
        success: false,
        message: RESPONSE_MESSAGES.UPSTREAM_UNAVAILABLE,
        error: { code: ERROR_CODES.BAD_GATEWAY },
      });
      expect(JSON.stringify(body)).not.toContain(String(closedPort));
    } finally {
      await apiContext?.dispose();
      await closeServer(gatewayServer);
    }
  });

  test('returns 504 GATEWAY_TIMEOUT when Identity Service exceeds proxyTimeoutMs', async () => {
    const slowApp = express();
    slowApp.get('/health', (_req, res) => {
      setTimeout(() => {
        if (!res.headersSent) {
          res.status(200).json({ success: true });
        }
      }, 600);
    });
    const slowServer = createServer(slowApp);
    const slowPort = await listenOnEphemeralPort(slowServer);

    const gatewayApp = createApp(
      createContainer({
        identityServiceUrl: `http://127.0.0.1:${slowPort}`,
        proxyTimeoutMs: 150,
      }),
    );
    const gatewayServer = createServer(gatewayApp);
    const gatewayPort = await listenOnEphemeralPort(gatewayServer);

    let apiContext: APIRequestContext | undefined;
    try {
      apiContext = await playwrightRequest.newContext({
        baseURL: `http://127.0.0.1:${gatewayPort}`,
      });

      const res = await apiContext.get(API_ROUTES.IDENTITY_HEALTH);
      const body = (await res.json()) as {
        success: boolean;
        message: string;
        error: { code: string };
      };

      expect(res.status()).toBe(HTTP_STATUS.GATEWAY_TIMEOUT);
      expect(body).toEqual({
        success: false,
        message: RESPONSE_MESSAGES.UPSTREAM_TIMEOUT,
        error: { code: ERROR_CODES.GATEWAY_TIMEOUT },
      });
    } finally {
      await apiContext?.dispose();
      await closeServer(gatewayServer);
      await closeServer(slowServer);
    }
  });
});
