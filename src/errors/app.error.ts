import { ERROR_CODES, HTTP_STATUS, RESPONSE_MESSAGES } from '../constants/index.js';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR,
    code: string = ERROR_CODES.INTERNAL_SERVER_ERROR,
    details?: unknown,
    isOperational = true,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  public static unauthorized(
    message: string = RESPONSE_MESSAGES.UNAUTHORIZED,
    code: string = ERROR_CODES.UNAUTHORIZED,
  ): AppError {
    return new AppError(message, HTTP_STATUS.UNAUTHORIZED, code);
  }

  public static notFound(
    message: string = RESPONSE_MESSAGES.NOT_FOUND,
    code: string = ERROR_CODES.NOT_FOUND,
  ): AppError {
    return new AppError(message, HTTP_STATUS.NOT_FOUND, code);
  }
}
