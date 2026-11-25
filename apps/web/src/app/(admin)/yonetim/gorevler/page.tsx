import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { TasksList } from '@/components/admin/crm/misc';

export const metadata: Metadata = { title: 'Görevler' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Görevler" />
      <TasksList />
    </>
  );
}
