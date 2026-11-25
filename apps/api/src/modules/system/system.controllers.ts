import { Controller, Get, HttpStatus, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { pageQuerySchema } from '@cozomia/validation';
import { type Response } from 'express';
import { z } from 'zod';
import { ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { RedisService } from '../../common/redis/redis.module.js';
import { Public, RequirePermissions } from '../identity/auth.decorators.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe (process is up)' })
  live() {
    return { data: { status: 'ok' } };
  }

  @Public()
  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe (database and Redis reachable)' })
  async ready(@Res({ passthrough: true }) res: Response) {
    const db = await this.prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const redis = await this.redis.ping();
    const ok = db && redis !== false;
    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { data: { status: ok ? 'ok' : 'degraded', checks: { database: db, redis } } };
  }
}

const auditQuery = pageQuerySchema.extend({
  action: z.string().max(64).optional(),
  entityType: z.string().max(64).optional(),
  entityId: z.string().max(64).optional(),
  actorUserId: z.uuid().optional(),
});

const jobsQuery = pageQuerySchema.extend({
  status: z.enum(['COMPLETED', 'FAILED']).optional(),
  queue: z.string().max(64).optional(),
});

@ApiTags('system')
@Controller('admin')
export class SystemAdminController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('audit-logs')
  @RequirePermissions('audit.read')
  @ApiZodQuery(auditQuery)
  async auditLogs(@Query(zodPipe(auditQuery)) q: z.output<typeof auditQuery>) {
    const where = {
      ...(q.action ? { action: q.action } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { actor: { select: { id: true, email: true } } },
      }),
    ]);
    return { data: rows, meta: pageMeta(q, total) };
  }

  @Get('jobs')
  @RequirePermissions('jobs.manage')
  @ApiZodQuery(jobsQuery)
  async jobs(@Query(zodPipe(jobsQuery)) q: z.output<typeof jobsQuery>) {
    const where = { ...(q.status ? { status: q.status } : {}), ...(q.queue ? { queue: q.queue } : {}) };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.backgroundJobLog.count({ where }),
      this.prisma.backgroundJobLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return { data: rows, meta: pageMeta(q, total) };
  }
}

export function pageMeta(q: { page: number; pageSize: number }, total: number) {
  return { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) };
}
