import { mediaFolderSchema, mediaListQuerySchema, mediaUpdateSchema, uuidSchema } from '@cozomia/validation';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { type z } from 'zod';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { StorageService } from '../../common/storage/storage.service.js';
import { type AuthUser, CurrentUser, Public, RequirePermissions } from '../identity/index.js';
import { MediaService } from './media.service.js';

/**
 * Upload size cap enforced by multer while receiving (files are buffered in memory, so the
 * cap must be applied before the body is read). Same MEDIA_MAX_MB the service validates against.
 */
const UPLOAD_HARD_LIMIT = Math.min(100, Number(process.env.MEDIA_MAX_MB ?? 15)) * 1024 * 1024 + 1;

@ApiTags('cms: media')
@Controller('cms/media')
export class MediaAdminController {
  constructor(private readonly media: MediaService) {}

  @Get()
  @RequirePermissions('content.read')
  @ApiZodQuery(mediaListQuerySchema)
  list(@Query(zodPipe(mediaListQuerySchema)) q: z.output<typeof mediaListQuerySchema>) {
    return this.media.list(q);
  }

  @Post()
  @RequirePermissions('media.manage')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' }, alt: { type: 'string' } } } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: UPLOAD_HARD_LIMIT, files: 1 } }))
  async upload(
    @UploadedFile() file: { buffer: Buffer; originalname: string; size: number } | undefined,
    @Body('alt') alt: string | undefined,
    @Body('folderId') folderId: string | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    const folder = folderId && uuidSchema.safeParse(folderId).success ? folderId : null;
    return { data: await this.media.upload(file, user.id, alt?.slice(0, 300), folder) };
  }

  @Get('folders')
  @RequirePermissions('content.read')
  async folders() {
    return { data: await this.media.folders() };
  }

  @Post('folders')
  @RequirePermissions('media.manage')
  @ApiZodBody(mediaFolderSchema)
  async createFolder(@Body(zodPipe(mediaFolderSchema)) body: z.output<typeof mediaFolderSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.media.createFolder(body.name, user.id) };
  }

  @Put('folders/:id')
  @RequirePermissions('media.manage')
  @ApiZodBody(mediaFolderSchema)
  async renameFolder(@Param('id', ParseUUIDPipe) id: string, @Body(zodPipe(mediaFolderSchema)) body: z.output<typeof mediaFolderSchema>, @CurrentUser() user: AuthUser) {
    return { data: await this.media.renameFolder(id, body.name, user.id) };
  }

  @Delete('folders/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('media.manage')
  async deleteFolder(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.media.deleteFolder(id, user.id);
    return { data: { status: 'deleted' } };
  }

  @Get(':id')
  @RequirePermissions('content.read')
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const [media, usage] = await Promise.all([this.media.get(id), this.media.usage(id)]);
    return { data: { ...media, usage } };
  }

  @Patch(':id')
  @RequirePermissions('media.manage')
  @ApiZodBody(mediaUpdateSchema)
  async update(@Param('id', ParseUUIDPipe) id: string, @Body(zodPipe(mediaUpdateSchema)) body: z.output<typeof mediaUpdateSchema>) {
    return { data: await this.media.update(id, body) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('media.manage')
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    await this.media.remove(id, user.id);
    return { data: { status: 'deleted' } };
  }
}

/** Serves public media when the local storage driver is used (S3 serves its own URLs). */
@ApiTags('cms: media')
@Controller('media/files')
export class MediaFilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get('*path')
  async file(@Param('path') path: string | string[], @Res() res: Response) {
    const rel = Array.isArray(path) ? path.join('/') : path;
    if (!/^[0-9]{4}\/[0-9]{2}\/[0-9a-f-]{36}\/[a-z0-9]+\.(webp|jpg|png|pdf)$/.test(rel)) throw new NotFoundException();
    const obj = await this.storage.get(`public/${rel}`);
    if (!obj) throw new NotFoundException();
    const ext = rel.split('.').pop()!;
    res.setHeader('Content-Type', { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' }[ext]!);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Media is embedded by the web origin; helmet's default same-origin CORP would block it.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (ext === 'pdf') res.setHeader('Content-Disposition', 'inline');
    if (obj.size) res.setHeader('Content-Length', String(obj.size));
    obj.body.pipe(res);
  }
}
