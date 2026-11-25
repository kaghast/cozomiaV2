import { type Metadata } from 'next';
import { OrdersTable } from '@/components/admin/commerce/orders';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Siparişler' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'orders.read')) return <Forbidden permission="orders.read" />;
  return (
    <>
      <PageHeader title="Siparişler" />
      <OrdersTable />
    </>
  );
}
