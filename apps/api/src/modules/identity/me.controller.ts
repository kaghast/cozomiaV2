import { STAFF_ROLES } from '@cozomia/shared';
import { changePasswordSchema, mfaCodeSchema, mfaDisableSchema, mfaEnableSchema, updateProfileSchema } from '@cozomia/validation';
import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Patch, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type z } from 'zod';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { type AuthUser, CurrentUser } from './auth.decorators.js';
import { AuthService } from './auth.service.js';
import { isStaffRole, MfaService } from './mfa.service.js';

const MFA_LIMIT = { default: { limit: () => Math.max(1, Number(process.env.AUTH_RATE_LIMIT ?? 10)), ttl: 60_000 } };

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Current user with roles and effective permissions' })
  async me(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { profile: true, mfa: { select: { enabledAt: true } } },
    });
    const isStaff = user.roles.some((r) => STAFF_ROLES.includes(r));
    const mfaEnabled = Boolean(u.mfa?.enabledAt);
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
        isStaff,
        mfaEnabled,
        mfaSetupRequired: this.config.staffMfaRequired && isStaff && !mfaEnabled,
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

  // ── two-step verification (ADR-036) ──

  @Get('mfa')
  @ApiOperation({ summary: 'Two-step verification state' })
  mfaStatus(@CurrentUser() user: AuthUser) {
    return this.mfa.status(user.id, user.roles).then((data) => ({ data }));
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start enrolment: new secret as QR (SVG) and text' })
  async mfaSetup(@CurrentUser() user: AuthUser) {
    return { data: await this.mfa.beginSetup(user.id, user.email) };
  }

  @Post('mfa/enable')
  @HttpCode(HttpStatus.OK)
  @Throttle(MFA_LIMIT)
  @ApiOperation({ summary: 'Confirm enrolment with the first code; returns 10 recovery codes once. Other sessions end.' })
  @ApiZodBody(mfaEnableSchema)
  async mfaEnable(@CurrentUser() user: AuthUser, @Body(zodPipe(mfaEnableSchema)) body: z.output<typeof mfaEnableSchema>) {
    return { data: await this.mfa.enable(user.id, user.sessionFamilyId, body.code, user.email) };
  }

  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @Throttle(MFA_LIMIT)
  @ApiZodBody(mfaDisableSchema)
  async mfaDisable(@CurrentUser() user: AuthUser, @Body(zodPipe(mfaDisableSchema)) body: z.output<typeof mfaDisableSchema>) {
    await this.mfa.disable(user.id, body.password, body.code, user.email);
    return { data: { status: 'disabled', stillRequired: this.config.staffMfaRequired && isStaffRole(user.roles) } };
  }

  @Post('mfa/recovery-codes')
  @HttpCode(HttpStatus.OK)
  @Throttle(MFA_LIMIT)
  @ApiOperation({ summary: 'Replace the recovery codes (old ones stop working)' })
  @ApiZodBody(mfaCodeSchema)
  async mfaRecovery(@CurrentUser() user: AuthUser, @Body(zodPipe(mfaCodeSchema)) body: z.output<typeof mfaCodeSchema>) {
    return { data: await this.mfa.regenerateRecoveryCodes(user.id, body.code) };
  }
}
