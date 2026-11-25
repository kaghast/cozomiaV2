import { type Metadata } from 'next';
import { PostEditor } from '@/components/admin/cms/post-editor';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yeni yazı' };

export default async function NewPostPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'content.create')) return <Forbidden permission="content.create" />;
  return (
    <>
      <PageHeader title="Yeni yazı" />
      <PostEditor postId={null} perms={{ create: true, update: can(me, 'content.update'), publish: can(me, 'content.publish'), delete: can(me, 'content.delete') }} />
    </>
  );
}
