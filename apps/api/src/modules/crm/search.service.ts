import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import { AccessService, type AuthUser } from '../identity/index.js';

export interface SearchHit {
  type: 'contact' | 'company' | 'lead' | 'page' | 'post' | 'user';
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

/**
 * Admin global search. Each section is included only if the user holds the permission to see
 * it, so search never reveals records the user couldn't open directly.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async search(q: string, user: AuthUser): Promise<SearchHit[]> {
    const like = { contains: q, mode: 'insensitive' as const };
    const can = (p: Parameters<AccessService['can']>[1][number]) => this.access.can(user, [p]);
    const tasks: Promise<SearchHit[]>[] = [];

    if (can('crm.read')) {
      tasks.push(
        this.prisma.contact
          .findMany({ where: { deletedAt: null, OR: [{ firstName: like }, { lastName: like }, { email: { contains: q.toLowerCase() } }, { phone: { contains: q.replace(/[\s()-]/g, '') } }] }, take: 6, select: { id: true, firstName: true, lastName: true, email: true } })
          .then((rows) => rows.map((r) => ({ type: 'contact' as const, id: r.id, title: `${r.firstName} ${r.lastName}`.trim(), subtitle: r.email, href: `/yonetim/kisiler/${r.id}` }))),
        this.prisma.company
          .findMany({ where: { deletedAt: null, name: like }, take: 4, select: { id: true, name: true, sector: true } })
          .then((rows) => rows.map((r) => ({ type: 'company' as const, id: r.id, title: r.name, subtitle: r.sector, href: `/yonetim/kurumlar/${r.id}` }))),
        this.prisma.lead
          .findMany({ where: { deletedAt: null, title: like }, take: 4, select: { id: true, title: true, stage: { select: { name: true } } } })
          .then((rows) => rows.map((r) => ({ type: 'lead' as const, id: r.id, title: r.title, subtitle: r.stage.name, href: `/yonetim/firsatlar/${r.id}` }))),
      );
    }
    if (can('content.read')) {
      tasks.push(
        this.prisma.pageTranslation
          .findMany({ where: { page: { deletedAt: null }, OR: [{ title: like }, { slug: { contains: q.toLowerCase() } }] }, take: 4, select: { pageId: true, title: true, slug: true } })
          .then((rows) => rows.map((r) => ({ type: 'page' as const, id: r.pageId, title: r.title, subtitle: `/${r.slug}`, href: `/yonetim/sayfalar/${r.pageId}` }))),
        this.prisma.postTranslation
          .findMany({ where: { post: { deletedAt: null }, title: like }, take: 4, select: { postId: true, title: true, slug: true } })
          .then((rows) => rows.map((r) => ({ type: 'post' as const, id: r.postId, title: r.title, subtitle: `/blog/${r.slug}`, href: `/yonetim/blog/${r.postId}` }))),
      );
    }
    if (can('users.read')) {
      tasks.push(
        this.prisma.user
          .findMany({ where: { deletedAt: null, OR: [{ email: { contains: q.toLowerCase() } }, { profile: { firstName: like } }, { profile: { lastName: like } }] }, take: 4, select: { id: true, email: true, profile: { select: { firstName: true, lastName: true } } } })
          .then((rows) => rows.map((r) => ({ type: 'user' as const, id: r.id, title: r.profile ? `${r.profile.firstName} ${r.profile.lastName}` : r.email, subtitle: r.email, href: `/yonetim/kullanicilar/${r.id}` }))),
      );
    }
    return (await Promise.all(tasks)).flat();
  }
}
