import type { ClientRequest, IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import type { Request, RequestHandler, Response } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { logger } from '../config/logger.js';
import {
  API_ROUTES,
  ERROR_CODES,
  HTTP_HEADERS,
  HTTP_STATUS,
  LOG_MESSAGES,
  RESPONSE_MESSAGES,
} from '../constants/index.js';
import { sendError } from '../utils/api-response.js';
import { getSanitizedRequestPath } from '../utils/request.util.js';

interface ProxyNodeError extends Error {
  code?: string;
}

const timedOutRequests = new WeakSet<Request>();

/**
 * Untrusted headers that external clients must never use to spoof internal service identity.
 */
const STRIPPED_INTERNAL_HEADERS: readonly string[] = [
  'x-internal-service',
  'x-service-name',
  'x-user-id',
  'x-user-role',
  'x-organization-id',
  'x-organization-role',
  'x-organization-permissions',
  'x-membership-id',
];

function isTimeoutProxyError(err: ProxyNodeError): boolean {
  const code = err.code ?? '';
  const msg = err.message.toLowerCase();
  return (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    code === 'ECONNABORTED' ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
}

function createServiceProxy(
  targetUrl: string,
  timeoutMs: number,
  pathRewrite: (path: string, req: Request) => string,
): RequestHandler {
  return createProxyMiddleware<Request, Response>({
    target: targetUrl,
    changeOrigin: true,
    proxyTimeout: timeoutMs,
    xfwd: true,
    pathRewrite,
    on: {
      proxyReq: (proxyReq: ClientRequest, req: Request, res: Response) => {
        proxyReq.on('timeout', () => {
          timedOutRequests.add(req);
        });
        for (const header of STRIPPED_INTERNAL_HEADERS) {
          proxyReq.removeHeader(header);
        }
        const requestId = res.locals['requestId'];
        if (typeof requestId === 'string' && requestId.length > 0) {
          proxyReq.setHeader(HTTP_HEADERS.REQUEST_ID, requestId);
        }
      },
      proxyRes: (proxyRes: IncomingMessage, _req: Request, res: Response) => {
        const requestId = res.locals['requestId'];
        if (
          typeof requestId === 'string' &&
          !proxyRes.headers[HTTP_HEADERS.REQUEST_ID.toLowerCase()]
        ) {
          res.setHeader(HTTP_HEADERS.REQUEST_ID, requestId);
        }
      },
      error: (err: Error, req: Request, res: Response | Socket) => {
        const proxyErr = err as ProxyNodeError;
        const timedOut = timedOutRequests.has(req) || isTimeoutProxyError(proxyErr);
        const statusCode = timedOut ? HTTP_STATUS.GATEWAY_TIMEOUT : HTTP_STATUS.BAD_GATEWAY;
        const errorCode = timedOut ? ERROR_CODES.GATEWAY_TIMEOUT : ERROR_CODES.BAD_GATEWAY;
        const message = timedOut
          ? RESPONSE_MESSAGES.UPSTREAM_TIMEOUT
          : RESPONSE_MESSAGES.UPSTREAM_UNAVAILABLE;

        if (res instanceof Socket) {
          logger.error(
            {
              method: req.method,
              path: getSanitizedRequestPath(req),
              statusCode,
              errorCode,
              upstreamErrorCode: proxyErr.code,
            },
            LOG_MESSAGES.UPSTREAM_PROXY_ERROR,
          );
          res.destroy();
          return;
        }

        logger.error(
          {
            requestId: res.locals['requestId'],
            method: req.method,
            path: getSanitizedRequestPath(req),
            statusCode,
            errorCode,
            upstreamErrorCode: proxyErr.code,
          },
          LOG_MESSAGES.UPSTREAM_PROXY_ERROR,
        );

        if (res.headersSent) {
          return;
        }

        sendError(res, statusCode, message, errorCode);
      },
    },
  });
}

export function createIdentityHealthProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => {
    const queryIndex = path.indexOf('?');
    const query = queryIndex >= 0 ? path.slice(queryIndex) : '';
    return `${API_ROUTES.HEALTH}${query}`;
  });
}

export function createIdentityAuthProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => `${API_ROUTES.AUTH_PREFIX}${path}`);
}

export function createIdentityAdminProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => `${API_ROUTES.ADMIN_PREFIX}${path}`);
}

export function createIdentityOrganizationProxy(
  targetUrl: string,
  timeoutMs: number,
): RequestHandler {
  return createServiceProxy(
    targetUrl,
    timeoutMs,
    (path) => `${API_ROUTES.ORGANIZATION_PREFIX}${path}`,
  );
}

export function createIdentityOrganizationsProxy(
  targetUrl: string,
  timeoutMs: number,
): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (_path, req) => req.originalUrl);
}

export function createRecruitmentHealthProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => {
    const queryIndex = path.indexOf('?');
    const query = queryIndex >= 0 ? path.slice(queryIndex) : '';
    return `${API_ROUTES.HEALTH}${query}`;
  });
}
