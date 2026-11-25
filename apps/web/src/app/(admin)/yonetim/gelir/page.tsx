import { type Metadata } from 'next';
import { RevenueReport } from '@/components/admin/commerce/revenue';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Gelir raporu' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'payments.read')) return <Forbidden permission="payments.read" />;
  return (
    <>
      <PageHeader title="Gelir raporu" />
      <RevenueReport />
    </>
  );
}
