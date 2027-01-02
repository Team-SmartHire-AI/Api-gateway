import { Router } from 'express';
import { API_ROUTES, HTTP_STATUS } from '../constants/index';
import type { AppContainer } from '../container';
import { requireAuthUnlessPublic } from '../middlewares/auth.middleware';
import { createCandidateRouter } from './candidate.routes';
import { createHealthRouter } from './health.routes';
import { createIdentityRouter } from './identity.routes';

export function createRouter(container: AppContainer): Router {
  const router = Router();

  router.get(API_ROUTES.FAVICON, (_req, res) => {
    res.status(HTTP_STATUS.NO_CONTENT).end();
  });
  router.use(API_ROUTES.HEALTH, createHealthRouter(container.healthController));
  router.use(API_ROUTES.API_V1_PREFIX, requireAuthUnlessPublic);

  // Keep proxy streams intact by mounting these routes before any body parser.
  router.use(createIdentityRouter(container.identityServiceUrl, container.proxyTimeoutMs));
  router.use(createCandidateRouter(container.dashboardServiceUrl, container.proxyTimeoutMs));

  return router;
}
