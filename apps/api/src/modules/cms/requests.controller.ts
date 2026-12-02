import { requestCreateSchema, requestReplySchema, requestResolveSchema } from '@cozomia/validation';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type z } from 'zod';
import { ApiZodBody, zodPipe } from '../../common/http/zod.js';
import { type AuthUser, CurrentUser } from '../identity/index.js';
import { RequestsService } from './requests.service.js';

type Out<T extends z.ZodType> = z.output<T>;
const uuid = new ParseUUIDPipe();

/** Hesabım → Taleplerim (ADR-057): the signed-in customer's own requests. */
@ApiTags('me: requests')
@Controller('me/requests')
export class MyRequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return { data: await this.requests.listMine(user.id) };
  }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiZodBody(requestCreateSchema)
  async create(
    @CurrentUser() user: AuthUser,
    @Body(zodPipe(requestCreateSchema)) body: Out<typeof requestCreateSchema>,
  ) {
    return { data: await this.requests.create(user, body) };
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @Param('id', uuid) id: string) {
    return { data: await this.requests.mine(user.id, id) };
  }

  @Post(':id/replies')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiZodBody(requestReplySchema)
  async reply(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(zodPipe(requestReplySchema)) body: Out<typeof requestReplySchema>,
  ) {
    return { data: await this.requests.replyMine(user.id, id, body.body) };
  }

  @Post(':id/resolve')
  @ApiZodBody(requestResolveSchema)
  async resolve(
    @CurrentUser() user: AuthUser,
    @Param('id', uuid) id: string,
    @Body(zodPipe(requestResolveSchema)) body: Out<typeof requestResolveSchema>,
  ) {
    return { data: await this.requests.resolveMine(user.id, id, body) };
  }
}
