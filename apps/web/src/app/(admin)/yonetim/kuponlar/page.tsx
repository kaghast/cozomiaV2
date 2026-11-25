import { type Metadata } from 'next';
import { CouponsAdmin } from '@/components/admin/commerce/coupons';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Kuponlar' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'catalog.read')) return <Forbidden permission="catalog.read" />;
  return (
    <>
      <PageHeader title="Kuponlar" lead="Yüzde veya sabit tutar indirimleri. Ödenmiş ve ödeme bekleyen siparişler kullanım sayılır." />
      <CouponsAdmin canManage={can(me, 'catalog.manage')} />
    </>
  );
}
