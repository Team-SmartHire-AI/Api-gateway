import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { HTTP_STATUS } from '../../src/constants/index.js';
import { AppError } from '../../src/errors/app.error.js';
import { isPublicRoute, requireAuthUnlessPublic } from '../../src/middlewares/auth.middleware.js';

function createMockRequest(path: string, authorization?: string): Request {
  return {
    originalUrl: path,
    baseUrl: '',
    path,
    header: (name: string) => (name.toLowerCase() === 'authorization' ? authorization : undefined),
  } as unknown as Request;
}

describe('auth.middleware', () => {
  it('identifies designated public auth and identity health routes', () => {
    expect(isPublicRoute('/api/v1/auth/register')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/recruiter-register')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/verify-otp')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/resend-otp')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/login/')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/forgot-password')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/reset-password')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/refresh')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/logout')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/google')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/google/callback')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/github')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/github/callback')).toBe(true);
    expect(isPublicRoute('/api/v1/admin/login')).toBe(true);
    expect(isPublicRoute('/api/v1/admin/companies')).toBe(false);
    expect(isPublicRoute('/api/v1/admin/profile')).toBe(false);
    expect(isPublicRoute('/api/v1/organization/profile')).toBe(false);
    expect(isPublicRoute('/api/v1/organizations/org-1/permissions')).toBe(false);
    expect(isPublicRoute('/api/v1/organizations/org-1/me/permissions')).toBe(false);
    expect(isPublicRoute('/api/v1/organizations/org-1/roles')).toBe(false);
    expect(isPublicRoute('/api/v1/organizations/org-1/roles/assignable')).toBe(false);
    expect(isPublicRoute('/api/v1/organizations/org-1/members')).toBe(false);
    expect(isPublicRoute('/internal/v1/organizations/authorize')).toBe(false);
    expect(isPublicRoute('/api/v1/identity/health')).toBe(true);
    expect(isPublicRoute('/api/v1/auth/me')).toBe(false);
    expect(isPublicRoute('/api/v1/users')).toBe(false);
  });

  it('allows public authentication endpoints without an Authorization header', () => {
    const req = createMockRequest('/api/v1/auth/register');
    const next = vi.fn() as unknown as NextFunction;

    requireAuthUnlessPublic(req, {} as Response, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('rejects protected API routes missing a Bearer token with 401 AppError', () => {
    const req = createMockRequest('/api/v1/users/me');
    const next = vi.fn() as unknown as NextFunction;

    requireAuthUnlessPublic(req, {} as Response, next);

    expect(next).toHaveBeenCalledTimes(1);
    const passedErr = (next as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(passedErr).toBeInstanceOf(AppError);
    expect((passedErr as AppError).statusCode).toBe(HTTP_STATUS.UNAUTHORIZED);
  });

  it('allows protected API routes when a Bearer token is supplied', () => {
    const req = createMockRequest('/api/v1/users/me', 'Bearer valid-token');
    const next = vi.fn() as unknown as NextFunction;

    requireAuthUnlessPublic(req, {} as Response, next);

    expect(next).toHaveBeenCalledWith();
  });
});
