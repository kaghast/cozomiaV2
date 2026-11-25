import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { ActivityFeed } from '@/components/admin/crm/misc';

export const metadata: Metadata = { title: 'Etkinlik akışı' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Etkinlik akışı" lead="Tüm kişilerin hesap, form, fırsat ve not etkinlikleri." />
      <ActivityFeed />
    </>
  );
}
