import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { OrderDetail } from '@/components/admin/commerce/orders';
import { Forbidden } from '@/components/admin/forbidden';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Sipariş' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'orders.read')) return <Forbidden permission="orders.read" />;
  return <OrderDetail id={id} perms={{ refund: can(me, 'payments.refund'), payments: can(me, 'payments.read') }} />;
}
