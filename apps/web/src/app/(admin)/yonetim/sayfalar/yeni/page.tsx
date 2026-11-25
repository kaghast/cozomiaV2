import { type Metadata } from 'next';
import { PageEditor } from '@/components/admin/cms/page-editor';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yeni sayfa' };

export default async function NewPagePage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.create')) return <Forbidden permission="content.create" />;
  return (
    <>
      <PageHeader title="Yeni sayfa" />
      <PageEditor pageId={null} perms={{ create: true, update: can(me, 'content.update'), publish: can(me, 'content.publish'), delete: can(me, 'content.delete') }} />
    </>
  );
}
