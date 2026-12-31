import { env } from './config/env.js';
import { HealthController } from './controllers/health.controller.js';
import { HealthService } from './services/health.service.js';
import type { IHealthService } from './services/interfaces/health.service.interface.js';

export interface AppContainer {
  dashboardServiceUrl: string;
  healthService: IHealthService;
  healthController: HealthController;
  identityServiceUrl: string;
  proxyTimeoutMs: number;
}

export type ContainerOverrides = Partial<AppContainer>;

export function createContainer(overrides: ContainerOverrides = {}): AppContainer {
  const healthService = overrides.healthService ?? new HealthService(env.serviceName);
  const healthController = overrides.healthController ?? new HealthController(healthService);

  const identityServiceUrl = overrides.identityServiceUrl ?? env.identityServiceUrl;
  return {
    dashboardServiceUrl: overrides.dashboardServiceUrl ?? env.dashboardServiceUrl,
    healthService,
    healthController,
    identityServiceUrl,
    proxyTimeoutMs: overrides.proxyTimeoutMs ?? env.proxyTimeoutMs,
  };
}
