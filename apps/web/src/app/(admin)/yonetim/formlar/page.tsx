import { type Metadata } from 'next';
import { SubmissionsTable } from '@/components/admin/cms/site-admin';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Form gönderimleri' };

export default async function SubmissionsPage() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Form gönderimleri" lead="İletişim ve kurumsal eğitim formlarından gelen talepler. CRM modülüyle (Faz 2) müşteri kayıtlarına bağlanacak." />
      <SubmissionsTable />
    </>
  );
}
