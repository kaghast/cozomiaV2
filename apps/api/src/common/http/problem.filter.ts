import { ERROR_CODES, type ProblemDetails } from '@cozomia/shared';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { type Request, type Response } from 'express';
import { type Logger } from 'pino';
import { AppException } from './app-exception.js';

const DEFAULT_TITLES: Record<number, { code: string; title: string }> = {
  400: { code: ERROR_CODES.VALIDATION_FAILED, title: 'Geçersiz istek.' },
  401: { code: ERROR_CODES.UNAUTHENTICATED, title: 'Oturum açmanız gerekiyor.' },
  403: { code: ERROR_CODES.FORBIDDEN, title: 'Bu işlem için yetkiniz yok.' },
  404: { code: ERROR_CODES.NOT_FOUND, title: 'Kayıt bulunamadı.' },
  409: { code: ERROR_CODES.CONFLICT, title: 'İşlem mevcut durumla çakışıyor.' },
  429: { code: ERROR_CODES.RATE_LIMITED, title: 'Çok fazla istek gönderildi. Lütfen biraz bekleyin.' },
};

/** Renders every error as RFC 9457 `application/problem+json` with a stable `code`. */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { id?: string }>();
    const requestId = typeof req.id === 'string' ? req.id : undefined;

    let problem: ProblemDetails;
    if (exception instanceof AppException) {
      problem = {
        type: `about:blank`,
        title: exception.message,
        status: exception.getStatus(),
        code: exception.code,
        ...(exception.fieldErrors ? { errors: exception.fieldErrors } : {}),
      };
    } else if (exception instanceof ThrottlerException) {
      problem = { type: 'about:blank', status: 429, ...DEFAULT_TITLES[429]! };
    } else if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const d = DEFAULT_TITLES[status] ?? { code: ERROR_CODES.INTERNAL, title: exception.message };
      problem = { type: 'about:blank', status, ...d };
    } else {
      this.logger.error({ err: exception, requestId }, 'Unhandled exception');
      problem = {
        type: 'about:blank',
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ERROR_CODES.INTERNAL,
        title: 'Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.',
      };
    }
    if (requestId) problem.requestId = requestId;
    res.status(problem.status).type('application/problem+json').json(problem);
  }
}
