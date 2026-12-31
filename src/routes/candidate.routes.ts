import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import { createServiceProxy } from '../middlewares/service-proxy.js';

export function createCandidateRouter(target: string, timeoutMs: number): Router {
  const router = Router();
  router.get(
    API_ROUTES.CANDIDATE_DASHBOARD,
    createServiceProxy(target, timeoutMs, () => API_ROUTES.CANDIDATE_DASHBOARD, true),
  );
  return router;
}
