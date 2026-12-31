import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const originItemSchema = z.string().refine(
  (value) => {
    if (value === '*') {
      return true;
    }
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },
  { message: 'Each CORS origin must be "*" or a valid http/https URL' },
);

const httpUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Must be a valid http or https URL' },
  );

const serviceUrl = httpUrlSchema.refine((value) => {
  const url = new URL(value);
  return url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
}, 'Provide a service origin without path or credentials');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SERVICE_NAME: z.string().trim().min(1).default('api-gateway'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  DASHBOARD_SERVICE_URL: serviceUrl.default('http://127.0.0.1:3006'),
  IDENTITY_SERVICE_URL: serviceUrl.default('http://localhost:3001'),
  PROXY_TIMEOUT_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),
});

function parseCorsOrigins(rawCorsOrigin: string): string[] {
  const origins = rawCorsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.length === 0) {
    throw new Error(
      'Invalid environment configuration:\n- CORS_ORIGIN: At least one origin is required',
    );
  }

  for (const origin of origins) {
    const result = originItemSchema.safeParse(origin);
    if (!result.success) {
      throw new Error(
        `Invalid environment configuration:\n- CORS_ORIGIN: ${result.error.issues[0]?.message ?? 'Invalid origin'} (${origin})`,
      );
    }
  }

  return origins;
}

export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  serviceName: string;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  corsOrigins: string[];
  dashboardServiceUrl: string;
  identityServiceUrl: string;
  proxyTimeoutMs: number;
  isDevelopment: boolean;
  isTest: boolean;
  isProduction: boolean;
}

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formattedIssues = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formattedIssues}`);
  }

  const corsOrigins = parseCorsOrigins(parsed.data.CORS_ORIGIN);

  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    serviceName: parsed.data.SERVICE_NAME,
    logLevel: parsed.data.LOG_LEVEL,
    corsOrigins,
    dashboardServiceUrl: parsed.data.DASHBOARD_SERVICE_URL,
    identityServiceUrl: parsed.data.IDENTITY_SERVICE_URL.replace(/\/+$/, ''),
    proxyTimeoutMs: parsed.data.PROXY_TIMEOUT_MS,
    isDevelopment: parsed.data.NODE_ENV === 'development',
    isTest: parsed.data.NODE_ENV === 'test',
    isProduction: parsed.data.NODE_ENV === 'production',
  };
}

export const env: EnvConfig = parseEnv();
