import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageEditor } from '@/components/admin/cms/page-editor';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Sayfa düzenle' };

export default async function EditPagePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader title="Sayfa düzenle" />
      <PageEditor
        pageId={id}
        perms={{ create: can(me, 'content.create'), update: can(me, 'content.update'), publish: can(me, 'content.publish'), delete: can(me, 'content.delete') }}
      />
    </>
  );
}
