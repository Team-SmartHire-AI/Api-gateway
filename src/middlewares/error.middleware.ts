import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  ERROR_CODES,
  HTTP_HEADERS,
  HTTP_STATUS,
  LOG_MESSAGES,
  RESPONSE_MESSAGES,
} from '../constants/index.js';
import { AppError } from '../errors/app.error.js';
import { sendError } from '../utils/api-response.js';
import { getSanitizedRequestPath } from '../utils/request.util.js';

export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId =
    typeof res.locals['requestId'] === 'string'
      ? res.locals['requestId']
      : res.getHeader(HTTP_HEADERS.REQUEST_ID);

  if (res.headersSent) {
    next(err);
    return;
  }

  const sanitizedPath = getSanitizedRequestPath(req);

  if (err instanceof AppError) {
    const logContext = {
      requestId,
      method: req.method,
      path: sanitizedPath,
      statusCode: err.statusCode,
      code: err.code,
    };

    if (err.statusCode >= HTTP_STATUS.INTERNAL_SERVER_ERROR) {
      logger.error({ ...logContext, err }, err.message);
    } else {
      logger.warn(logContext, err.message);
    }

    sendError(res, err.statusCode, err.message, err.code, err.details);
    return;
  }

  logger.error(
    {
      requestId,
      method: req.method,
      path: sanitizedPath,
      err: env.isProduction ? undefined : err,
    },
    LOG_MESSAGES.UNEXPECTED_ERROR,
  );

  sendError(
    res,
    HTTP_STATUS.INTERNAL_SERVER_ERROR,
    RESPONSE_MESSAGES.INTERNAL_SERVER_ERROR,
    ERROR_CODES.INTERNAL_SERVER_ERROR,
  );
}
