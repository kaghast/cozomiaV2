'use client';

import { type PageMeta } from '@cozomia/shared';
import { Button } from '@cozomia/ui';
import { useTranslations } from 'next-intl';

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  const t = useTranslations('common');
  if (meta.totalPages <= 1) return null;
  return (
    <nav aria-label="Sayfalama" className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
      <span className="text-muted">{t('pageOf', { page: meta.page, total: meta.totalPages })}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
          {t('previous')}
        </Button>
        <Button variant="outline" size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
          {t('next')}
        </Button>
      </div>
    </nav>
  );
}
