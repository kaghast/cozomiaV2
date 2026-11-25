import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { ContactsTable } from '@/components/admin/crm/contacts';

export const metadata: Metadata = { title: 'Kişiler' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Kişiler" lead="Bireysel ve kurumsal müşteriler, adaylar ve öğrenciler. Kayıt ve form gönderimlerinden otomatik oluşur." />
      {can(me, 'crm.create') ? (
        <div className="mb-4 flex justify-end">
          <Button asChild>
            <Link href="/yonetim/kisiler/yeni">Yeni kişi</Link>
          </Button>
        </div>
      ) : null}
      <ContactsTable canExport={can(me, 'crm.export')} />
    </>
  );
}
