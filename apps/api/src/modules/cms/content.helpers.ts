import { ERROR_CODES } from '@cozomia/shared';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/http/app-exception.js';

/** First path segments owned by application routes; CMS pages may not use them as slugs. */
export const RESERVED_SLUGS = new Set([
  'api',
  'blog',
  'giris',
  'kayit',
  'hesabim',
  'yonetim',
  'onizleme',
  'sifremi-unuttum',
  'sifre-sifirla',
  'eposta-dogrula',
  'icons',
  'brand',
  'sitemap',
  'robots',
  'manifest',
  'offline',
  'sw',
  'egitimler',
  'atolyeler',
  'sepet',
  'odeme',
  'sertifika',
]);

export function assertSlugAllowed(slug: string) {
  if (RESERVED_SLUGS.has(slug)) {
    throw new AppException(ERROR_CODES.VALIDATION_FAILED, 'Bu kısa ad sistem tarafından kullanılıyor.', HttpStatus.UNPROCESSABLE_ENTITY, [
      { path: 'slug', message: 'Bu kısa ad sistem tarafından kullanılıyor; başka bir ad seçin.' },
    ]);
  }
}

/** Maps a Prisma unique violation on slug columns to a field error. */
export function rethrowSlugConflict(err: unknown, which: 'slug' | 'publishedSlug' = 'slug'): never {
  if ((err as { code?: string }).code === 'P2002') {
    const message =
      which === 'publishedSlug'
        ? 'Yayında olan başka bir içerik bu kısa adı kullanıyor.'
        : 'Bu kısa ad başka bir içerikte kullanılıyor.';
    throw new AppException(ERROR_CODES.CONFLICT, message, HttpStatus.CONFLICT, [{ path: 'slug', message }]);
  }
  throw err;
}

export type PublicStatus = 'DRAFT' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';

/** Status shown in admin lists, derived from the publishing pointers. */
export function deriveStatus(t: { publishedRevisionId: string | null; scheduledRevisionId: string | null; status: PublicStatus }): PublicStatus {
  if (t.status === 'ARCHIVED') return 'ARCHIVED';
  if (t.publishedRevisionId) return 'PUBLISHED';
  if (t.scheduledRevisionId) return 'SCHEDULED';
  return 'DRAFT';
}

export const pagePath = (slug: string, isHome: boolean) => (isHome ? '/' : `/${slug}`);
export const postPath = (slug: string) => `/blog/${slug}`;
