import { Button } from '@cozomia/ui';
import { Plus } from 'lucide-react';
import { type Metadata } from 'next';
import Link from 'next/link';
import { ContentTable } from '@/components/admin/cms/content-table';
import { ImportPageButton } from '@/components/admin/cms/page-transfer';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Sayfalar' };

export default async function PagesPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader
        title="Sayfalar"
        lead="Sitedeki tüm sayfalar. Değişiklikler önce taslak olarak kaydedilir, yayınladığınızda ziyaretçilere görünür."
        actions={
          <div className="flex flex-wrap items-start gap-2">
            {can(me, 'content.create') && can(me, 'content.update') && can(me, 'media.manage') ? (
              <ImportPageButton />
            ) : null}
            {can(me, 'content.create') ? (
              <Button asChild>
                <Link href="/yonetim/sayfalar/yeni">
                  <Plus /> Yeni sayfa
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <ContentTable resource="pages" editBase="/yonetim/sayfalar" />
    </>
  );
}
