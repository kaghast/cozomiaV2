import { type Metadata } from 'next';
import { PricingAdmin } from '@/components/admin/commerce/pricing';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Fiyatlandırma' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'catalog.read')) return <Forbidden permission="catalog.read" />;
  return (
    <>
      <PageHeader
        title="Fiyatlandırma yönetimi"
        lead="Özel gün indirimleri (23 Nisan, 29 Ekim…) normal fiyatlara uygulanır ve tüm eğitimleri ya da seçtiklerinizi etkiler. Erken kayıt kademeleri her programın Fiyatlar bölümünde ayarlanır."
      />
      <PricingAdmin canManage={can(me, 'catalog.manage')} />
    </>
  );
}
