import type { RequestHandler } from 'express';
import { API_ROUTES } from '../constants/index.js';
import { createServiceProxy } from './service-proxy.js';

export function createIdentityHealthProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => {
    const queryIndex = path.indexOf('?');
    const query = queryIndex >= 0 ? path.slice(queryIndex) : '';
    return `${API_ROUTES.HEALTH}${query}`;
  });
}

export function createIdentityAdminProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => API_ROUTES.ADMIN_PREFIX + path);
}

export function createIdentityAuthProxy(targetUrl: string, timeoutMs: number): RequestHandler {
  return createServiceProxy(targetUrl, timeoutMs, (path) => `${API_ROUTES.AUTH_PREFIX}${path}`);
}
