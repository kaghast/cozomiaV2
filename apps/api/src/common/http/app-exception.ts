import { ERROR_CODES, type ErrorCode } from '@cozomia/shared';
import { HttpException, HttpStatus } from '@nestjs/common';

/** Domain error with a stable code and a Turkish, user-presentable message. */
export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: number,
    readonly fieldErrors?: { path: string; message: string }[],
  ) {
    super(message, status);
  }

  static unauthenticated(message = 'Oturum açmanız gerekiyor.') {
    return new AppException(ERROR_CODES.UNAUTHENTICATED, message, HttpStatus.UNAUTHORIZED);
  }
  static forbidden(message = 'Bu işlem için yetkiniz yok.') {
    return new AppException(ERROR_CODES.FORBIDDEN, message, HttpStatus.FORBIDDEN);
  }
  static notFound(message = 'Kayıt bulunamadı.') {
    return new AppException(ERROR_CODES.NOT_FOUND, message, HttpStatus.NOT_FOUND);
  }
  static conflict(message: string, code: ErrorCode = ERROR_CODES.CONFLICT) {
    return new AppException(code, message, HttpStatus.CONFLICT);
  }
  static badRequest(code: ErrorCode, message: string) {
    return new AppException(code, message, HttpStatus.BAD_REQUEST);
  }
}
