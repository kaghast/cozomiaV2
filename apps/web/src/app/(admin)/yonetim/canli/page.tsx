import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { LiveVisitors } from '@/components/admin/crm/live-visitors';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Canlı ziyaretçiler' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'analytics.read')) return <Forbidden permission="analytics.read" />;
  return (
    <>
      <PageHeader title="Canlı ziyaretçiler" />
      <LiveVisitors canInvite={can(me, 'chat.handle')} />
    </>
  );
}
