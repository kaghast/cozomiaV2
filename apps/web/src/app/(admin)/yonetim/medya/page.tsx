import { type Metadata } from 'next';
import { MediaLibrary } from '@/components/admin/cms/media-library';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Medya' };

export default async function MediaPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.read')) return <Forbidden permission="content.read" />;
  return (
    <>
      <PageHeader title="Medya kütüphanesi" />
      <MediaLibrary canManage={can(me, 'media.manage')} />
    </>
  );
}
