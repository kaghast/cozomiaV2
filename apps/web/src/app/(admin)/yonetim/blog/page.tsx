import { Button } from '@cozomia/ui';
import { Plus } from 'lucide-react';
import { type Metadata } from 'next';
import Link from 'next/link';
import { ContentTable } from '@/components/admin/cms/content-table';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Blog' };

export default async function BlogAdminPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader
        title="Blog"
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/yonetim/blog/kategoriler">Kategoriler ve etiketler</Link>
            </Button>
            {can(me, 'content.create') ? (
              <Button asChild>
                <Link href="/yonetim/blog/yeni">
                  <Plus /> Yeni yazı
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <ContentTable resource="posts" editBase="/yonetim/blog" />
    </>
  );
}
