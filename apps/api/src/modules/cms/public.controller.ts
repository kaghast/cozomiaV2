import { consentSubmitSchema, formSubmissionSchema } from '@cozomia/validation';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AppException } from '../../common/http/app-exception.js';
import { ApiZodBody, ApiZodQuery, zodPipe } from '../../common/http/zod.js';
import { clientIp } from '../../common/throttle/throttler.guard.js';
import { type AuthedRequest, Public, SkipCsrf } from '../identity/index.js';
import { CollectionsService } from './collections.service.js';
import { PagesService } from './pages.service.js';
import { PostsService } from './posts.service.js';
import { RedirectsService } from './redirects.service.js';
import { SiteService } from './site.service.js';

const slugQuery = z.object({ slug: z.string().trim().max(160).regex(/^[a-z0-9-]*$/).default('') });
const postsQuery = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(30).default(9),
  category: z.string().max(160).regex(/^[a-z0-9-]+$/).optional(),
  tag: z.string().max(160).regex(/^[a-z0-9-]+$/).optional(),
});

/**
 * Read-only public content API (consumed by the web app's server with ISR caching, and by
 * future mobile apps). Only published revisions are ever returned.
 */
@ApiTags('public: content')
@Public()
@Controller('public')
export class PublicContentController {
  constructor(
    private readonly pages: PagesService,
    private readonly posts: PostsService,
    private readonly site: SiteService,
    private readonly redirects: RedirectsService,
    private readonly collections: CollectionsService,
  ) {}

  @Get('pages')
  @ApiZodQuery(slugQuery)
  async page(@Query(zodPipe(slugQuery)) q: z.output<typeof slugQuery>) {
    const page = await this.pages.publicBySlug(q.slug || null);
    if (!page) throw AppException.notFound('Sayfa bulunamadı.');
    return { data: page };
  }

  @Get('posts')
  @ApiZodQuery(postsQuery)
  posts_(@Query(zodPipe(postsQuery)) q: z.output<typeof postsQuery>) {
    return this.posts.publicList(q);
  }

  @Get('posts/:slug')
  async post(@Param('slug') slug: string) {
    if (!/^[a-z0-9-]{1,160}$/.test(slug)) throw AppException.notFound('Yazı bulunamadı.');
    const post = await this.posts.publicBySlug(slug);
    if (!post) throw AppException.notFound('Yazı bulunamadı.');
    return { data: post };
  }

  @Get('taxonomies')
  async taxonomies() {
    const all = await this.posts.taxonomies();
    return { data: all.filter((t) => t.postCount > 0).map(({ id: _id, ...t }) => t) };
  }

  @Get('site')
  async siteData() {
    const [settings, navigation] = await Promise.all([this.site.publicSettings(), this.site.publicNavigation()]);
    return { data: { settings, navigation } };
  }

  @Get('redirects')
  async redirectMap() {
    return { data: await this.redirects.publicMap() };
  }

  @Get('sitemap')
  async sitemap() {
    const [pages, posts, items] = await Promise.all([this.pages.publishedIndex(), this.posts.publishedIndex(), this.collections.publishedIndex()]);
    return {
      data: [...pages, ...posts, ...items].filter((e) => !e.noindex).map((e) => ({ path: e.path, updatedAt: e.updatedAt })),
    };
  }

  @Get('forms/:key')
  async form(@Param('key') key: string) {
    const form = await this.site.publicForm(key);
    if (!form) throw AppException.notFound('Form bulunamadı.');
    return { data: form };
  }

  @SkipCsrf()
  @Throttle({ default: { limit: () => Math.max(1, Math.round((5 * Number(process.env.AUTH_RATE_LIMIT ?? 10)) / 10)), ttl: 60_000 } })
  @Post('forms/:key/submissions')
  @HttpCode(HttpStatus.CREATED)
  @ApiZodBody(formSubmissionSchema)
  async submit(@Param('key') key: string, @Body(zodPipe(formSubmissionSchema)) body: z.output<typeof formSubmissionSchema>, @Req() req: AuthedRequest) {
    return { data: await this.site.submit(key, body, clientIp(req)) };
  }

  @SkipCsrf()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('consents')
  @HttpCode(HttpStatus.CREATED)
  @ApiZodBody(consentSubmitSchema)
  async consent(@Body(zodPipe(consentSubmitSchema)) body: z.output<typeof consentSubmitSchema>, @Req() req: AuthedRequest) {
    await this.site.recordConsent(body, clientIp(req), req.headers['user-agent']);
    return { data: { status: 'recorded' } };
  }
}
