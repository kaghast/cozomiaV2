import { PERMISSIONS, PERMISSION_KEYS, permissionModule } from '@cozomia/shared';
import { listUsersQuerySchema, setUserRolesSchema, setUserStatusSchema } from '@cozomia/validation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type z } from 'zod';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { type AuthedRequest, type AuthUser, CurrentUser, RequirePermissions } from './auth.decorators.js';
import { UsersService } from './users.service.js';

@ApiTags('admin: users & roles')
@Controller('admin')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('users')
  @RequirePermissions('users.read')
  @ApiZodQuery(listUsersQuerySchema)
  list(@Query(zodPipe(listUsersQuerySchema)) q: z.output<typeof listUsersQuerySchema>) {
    return this.users.list(q);
  }

  @Get('users/:id')
  @RequirePermissions('users.read')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.users.get(id) };
  }

  @Put('users/:id/roles')
  @RequirePermissions('roles.manage')
  @ApiZodBody(setUserRolesSchema)
  async setRoles(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zodPipe(setUserRolesSchema)) body: z.output<typeof setUserRolesSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.users.setRoles(actor, id, body.roles, req) };
  }

  @Patch('users/:id/status')
  @RequirePermissions('users.manage')
  @ApiZodBody(setUserStatusSchema)
  async setStatus(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zodPipe(setUserStatusSchema)) body: z.output<typeof setUserStatusSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.users.setStatus(actor, id, body.status, req) };
  }

  @Delete('users/:id/mfa')
  @RequirePermissions('users.manage')
  async resetMfa(@CurrentUser() actor: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return { data: await this.users.resetMfa(actor, id) };
  }

  @Post('users/:id/sessions/revoke')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('users.manage')
  async revokeSessions(
    @CurrentUser() actor: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthedRequest,
  ) {
    await this.users.revokeSessions(actor, id, req);
    return { data: { status: 'revoked' } };
  }

  @Get('roles')
  @RequirePermissions('users.read')
  async roles() {
    return { data: await this.users.roles() };
  }

  @Get('permissions')
  @RequirePermissions('users.read')
  permissions() {
    return {
      data: PERMISSION_KEYS.map((key) => ({ key, module: permissionModule(key), description: PERMISSIONS[key] })),
    };
  }
}
