import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { UserDetail } from '@/components/admin/user-detail';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Kullanıcı' };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t, me] = await Promise.all([params, getTranslations('admin'), getMe()]);
  if (!me) return null;
  if (!can(me, 'users.read')) return <Forbidden permission="users.read" />;
  return (
    <>
      <PageHeader title={t('userDetail')} />
      <UserDetail
        id={id}
        selfId={me.id}
        canManageRoles={can(me, 'roles.manage')}
        canManageUsers={can(me, 'users.manage')}
        isSuperAdmin={me.permissions.includes('*')}
      />
    </>
  );
}
