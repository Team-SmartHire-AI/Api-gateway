import { env } from './config/env';
import { HealthController } from './controllers/health.controller';
import { HealthService } from './services/health.service';
import type { IHealthService } from './services/interfaces/health.service.interface';

export interface AppContainer {
  healthService: IHealthService;
  healthController: HealthController;
  identityServiceUrl: string;
  proxyTimeoutMs: number;
}

export type ContainerOverrides = Partial<AppContainer>;

export function createContainer(overrides: ContainerOverrides = {}): AppContainer {
  const healthService = overrides.healthService ?? new HealthService(env.serviceName);
  const healthController = overrides.healthController ?? new HealthController(healthService);

  return {
    healthService,
    healthController,
    identityServiceUrl: overrides.identityServiceUrl ?? env.identityServiceUrl,
    proxyTimeoutMs: overrides.proxyTimeoutMs ?? env.proxyTimeoutMs,
  };
}
