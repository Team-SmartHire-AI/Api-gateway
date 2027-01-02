import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { API_ROUTES, HTTP_STATUS, IDENTITY_ORGANIZATION_RBAC_ROUTES } from './constants/index.js';
import { createContainer, type AppContainer } from './container.js';
import { requireAuthUnlessPublic } from './middlewares/auth.middleware.js';
import { errorMiddleware } from './middlewares/error.middleware.js';
import {
  createIdentityAdminProxy,
  createIdentityAuthProxy,
  createIdentityHealthProxy,
  createIdentityOrganizationProxy,
  createIdentityOrganizationsProxy,
  createRecruitmentHealthProxy,
} from './middlewares/identity-proxy.middleware.js';
import { notFoundMiddleware } from './middlewares/not-found.middleware.js';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware.js';
import { createHealthRouter } from './routes/health.routes.js';

export function createApp(container: AppContainer = createContainer()): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? '*' : env.corsOrigins,
      credentials: !env.corsOrigins.includes('*'),
    }),
  );

  app.use(requestLoggerMiddleware);

  app.get(API_ROUTES.FAVICON, (_req, res) => {
    res.status(HTTP_STATUS.NO_CONTENT).end();
  });

  app.use(API_ROUTES.HEALTH, createHealthRouter(container.healthController));

  // Explicitly block any internal service namespaces from public access.
  app.use([API_ROUTES.INTERNAL_PREFIX, API_ROUTES.API_INTERNAL_PREFIX], notFoundMiddleware);

  // Proxy routes must run before any body parser so request streams, headers, and malformed bodies forward intact.
  app.use(
    API_ROUTES.IDENTITY_HEALTH,
    createIdentityHealthProxy(container.identityServiceUrl, container.proxyTimeoutMs),
  );
  app.use(
    API_ROUTES.RECRUITMENT_HEALTH,
    createRecruitmentHealthProxy(container.recruitmentServiceUrl, container.proxyTimeoutMs),
  );
  app.use(
    API_ROUTES.AUTH_PREFIX,
    requireAuthUnlessPublic,
    createIdentityAuthProxy(container.identityServiceUrl, container.proxyTimeoutMs),
  );
  app.use(
    API_ROUTES.ADMIN_PREFIX,
    requireAuthUnlessPublic,
    createIdentityAdminProxy(container.identityServiceUrl, container.proxyTimeoutMs),
  );
  app.use(
    API_ROUTES.ORGANIZATION_PREFIX,
    requireAuthUnlessPublic,
    createIdentityOrganizationProxy(container.identityServiceUrl, container.proxyTimeoutMs),
  );

  // Match only Identity Service's explicit organization RBAC routes so shared-prefix
  // recruitment routes (e.g., /:organizationId/jobs) never collide.
  const identityOrgRbacProxy = createIdentityOrganizationsProxy(
    container.identityServiceUrl,
    container.proxyTimeoutMs,
  );
  const organizationsRouter = express.Router();
  organizationsRouter.use(requireAuthUnlessPublic);
  for (const routePattern of IDENTITY_ORGANIZATION_RBAC_ROUTES) {
    organizationsRouter.all(routePattern, identityOrgRbacProxy);
  }
  app.use(API_ROUTES.ORGANIZATIONS_PREFIX, organizationsRouter);

  app.use(API_ROUTES.API_V1_PREFIX, requireAuthUnlessPublic);

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
