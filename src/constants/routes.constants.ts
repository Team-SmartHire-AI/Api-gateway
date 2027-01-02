export const API_ROUTES = {
  HEALTH: '/health',
  FAVICON: '/favicon.ico',
  API_V1_PREFIX: '/api/v1',
  AUTH_PREFIX: '/api/v1/auth',
  ADMIN_PREFIX: '/api/v1/admin',
  ORGANIZATION_PREFIX: '/api/v1/organization',
  ORGANIZATIONS_PREFIX: '/api/v1/organizations',
  IDENTITY_HEALTH: '/api/v1/identity/health',
  RECRUITMENT_HEALTH: '/api/v1/recruitment/health',
  INTERNAL_PREFIX: '/internal',
  API_INTERNAL_PREFIX: '/api/v1/internal',
} as const;

/**
 * Exact Identity Service organization RBAC sub-paths under /api/v1/organizations.
 * Scoped explicitly so future Recruitment Service routes (e.g., /:organizationId/jobs)
 * never collide or accidentally forward to Identity Service.
 */
export const IDENTITY_ORGANIZATION_RBAC_ROUTES = [
  '/:organizationId/permissions',
  '/:organizationId/me/permissions',
  '/:organizationId/roles/assignable',
  '/:organizationId/roles',
  '/:organizationId/roles/:roleId',
  '/:organizationId/members',
  '/:organizationId/members/:membershipId/role',
  '/:organizationId/members/:membershipId',
] as const;

export const PUBLIC_AUTH_ROUTES: readonly string[] = [
  `${API_ROUTES.ADMIN_PREFIX}/login`,
  `${API_ROUTES.AUTH_PREFIX}/register`,
  `${API_ROUTES.AUTH_PREFIX}/recruiter-register`,
  `${API_ROUTES.AUTH_PREFIX}/verify-otp`,
  `${API_ROUTES.AUTH_PREFIX}/resend-otp`,
  `${API_ROUTES.AUTH_PREFIX}/login`,
  `${API_ROUTES.AUTH_PREFIX}/forgot-password`,
  `${API_ROUTES.AUTH_PREFIX}/reset-password`,
  `${API_ROUTES.AUTH_PREFIX}/refresh`,
  `${API_ROUTES.AUTH_PREFIX}/logout`,
  `${API_ROUTES.AUTH_PREFIX}/google`,
  `${API_ROUTES.AUTH_PREFIX}/google/callback`,
  `${API_ROUTES.AUTH_PREFIX}/github`,
  `${API_ROUTES.AUTH_PREFIX}/github/callback`,
  API_ROUTES.IDENTITY_HEALTH,
];
