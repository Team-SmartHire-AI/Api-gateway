import type { NextFunction, Request, Response } from 'express';
import { HTTP_HEADERS, PUBLIC_AUTH_ROUTES } from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import { getSanitizedRequestPath } from '../utils/request.util.js';

export function isPublicRoute(path: string): boolean {
  const normalized = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return PUBLIC_AUTH_ROUTES.includes(normalized);
}

/**
 * Bypass access-token requirement for designated public auth & health endpoints
 * while requiring a Bearer token on protected API gateway routes.
 */
export function requireAuthUnlessPublic(req: Request, _res: Response, next: NextFunction): void {
  const sanitizedPath = getSanitizedRequestPath(req);
  if (isPublicRoute(sanitizedPath)) {
    next();
    return;
  }

  const authHeader = req.header(HTTP_HEADERS.AUTHORIZATION);
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length === 0) {
    next(AppError.unauthorized());
    return;
  }

  next();
}
