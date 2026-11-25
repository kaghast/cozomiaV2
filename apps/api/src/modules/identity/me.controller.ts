import { STAFF_ROLES } from '@cozomia/shared';
import { changePasswordSchema, updateProfileSchema } from '@cozomia/validation';
import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type z } from 'zod';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthUser, CurrentUser } from './auth.decorators.js';
import { AuthService } from './auth.service.js';

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Current user with roles and effective permissions' })
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { profile: true },
    });
    return {
      data: {
        id: u.id,
        email: u.email,
        emailVerified: Boolean(u.emailVerifiedAt),
        status: u.status,
        locale: u.locale,
        firstName: u.profile?.firstName ?? '',
        lastName: u.profile?.lastName ?? '',
        phone: u.profile?.phone ?? null,
        roles: user.roles,
        permissions: user.isSuperAdmin ? ['*'] : [...user.permissions],
        isStaff: user.roles.some((r) => STAFF_ROLES.includes(r)),
        createdAt: u.createdAt,
      },
    };
  }

  @Patch()
  @ApiZodBody(updateProfileSchema)
  async update(
    @CurrentUser() user: AuthUser,
    @Body(zodPipe(updateProfileSchema)) body: z.output<typeof updateProfileSchema>,
  ) {
    await this.prisma.userProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, firstName: body.firstName ?? '', lastName: body.lastName ?? '', phone: body.phone ?? null },
      update: {
        ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
        ...(body.lastName !== undefined ? { lastName: body.lastName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
      },
    });
    return this.me(user);
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password; other sessions are signed out' })
  @ApiZodBody(changePasswordSchema)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body(zodPipe(changePasswordSchema)) body: z.output<typeof changePasswordSchema>,
  ) {
    await this.auth.changePassword(user.id, user.sessionFamilyId, body);
    return { data: { status: 'password_changed' } };
  }
}
