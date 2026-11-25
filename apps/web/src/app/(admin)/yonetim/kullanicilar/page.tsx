import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { UsersTable } from '@/components/admin/users-table';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Kullanıcılar' };

export default async function UsersPage() {
  const [t, me] = await Promise.all([getTranslations('admin'), getMe()]);
  if (!me) return null;
  if (!can(me, 'users.read')) return <Forbidden permission="users.read" />;
  return (
    <>
      <PageHeader title={t('usersTitle')} />
      <UsersTable />
    </>
  );
}
