import { type Metadata } from 'next';
import { AbandonedCheckouts } from '@/components/admin/commerce/orders';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yarım kalan ödemeler' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'orders.read')) return <Forbidden permission="orders.read" />;
  return (
    <>
      <PageHeader title="Yarım kalan ödemeler" lead="Ödeme sayfasına gidip tamamlamayan ya da kartı reddedilen alıcılar. Aynı sepetten sonradan ödenenler listeden düşer." />
      <AbandonedCheckouts canUpdate={can(me, 'crm.update')} />
    </>
  );
}
