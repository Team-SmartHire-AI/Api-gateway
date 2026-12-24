export const API_ROUTES = {
  HEALTH: '/health',
  FAVICON: '/favicon.ico',
  API_V1_PREFIX: '/api/v1',
  AUTH_PREFIX: '/api/v1/auth',
  IDENTITY_HEALTH: '/api/v1/identity/health',
} as const;

export const PUBLIC_AUTH_ROUTES: readonly string[] = [
  `${API_ROUTES.AUTH_PREFIX}/register`,
  `${API_ROUTES.AUTH_PREFIX}/verify-otp`,
  `${API_ROUTES.AUTH_PREFIX}/resend-otp`,
  `${API_ROUTES.AUTH_PREFIX}/login`,
  `${API_ROUTES.AUTH_PREFIX}/forgot-password`,
  `${API_ROUTES.AUTH_PREFIX}/reset-password`,
  `${API_ROUTES.AUTH_PREFIX}/refresh`,
  `${API_ROUTES.AUTH_PREFIX}/logout`,
  API_ROUTES.IDENTITY_HEALTH,
];
