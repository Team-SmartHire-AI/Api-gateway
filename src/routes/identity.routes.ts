import { Router } from 'express';
import { API_ROUTES } from '../constants/index.js';
import {
  createIdentityAdminProxy,
  createIdentityAuthProxy,
  createIdentityHealthProxy,
} from '../middlewares/identity-proxy.middleware.js';

export function createIdentityRouter(target: string, timeoutMs: number): Router {
  const router = Router();

  router.use(API_ROUTES.IDENTITY_HEALTH, createIdentityHealthProxy(target, timeoutMs));
  router.use(API_ROUTES.AUTH_PREFIX, createIdentityAuthProxy(target, timeoutMs));
  router.use(API_ROUTES.ADMIN_PREFIX, createIdentityAdminProxy(target, timeoutMs));

  return router;
}
