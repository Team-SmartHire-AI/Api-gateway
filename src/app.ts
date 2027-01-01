import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { createContainer, type AppContainer } from './container';
import { errorMiddleware } from './middlewares/error.middleware';
import { notFoundMiddleware } from './middlewares/not-found.middleware';
import { requestLoggerMiddleware } from './middlewares/request-logger.middleware';
import { createRouter } from './routes/index';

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
  app.use(createRouter(container));

  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}
