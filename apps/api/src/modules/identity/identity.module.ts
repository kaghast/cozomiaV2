import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { MeController } from './me.controller.js';
import { MfaService } from './mfa.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Global()
@Module({
  controllers: [AuthController, MeController, UsersController],
  providers: [AccessService, AuthGuard, AuthService, MfaService, PasswordService, SessionService, TokenService, UsersService],
  exports: [AccessService, AuthGuard, MfaService, PasswordService, SessionService, TokenService],
})
export class IdentityModule {}
