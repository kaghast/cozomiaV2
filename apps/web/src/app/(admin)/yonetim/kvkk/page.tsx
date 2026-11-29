import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { DataRequestsAdmin } from '@/components/admin/privacy/data-requests-admin';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'KVKK başvuruları' };

export default async function PrivacyRequestsPage({ searchParams }: { searchParams: Promise<{ talep?: string }> }) {
  const [me, { talep }] = await Promise.all([getMe(), searchParams]);
  if (!me) return null;
  if (!can(me, 'privacy.manage')) return <Forbidden permission="privacy.manage" />;
  return (
    <>
      <PageHeader
        title="KVKK başvuruları"
        lead="İlgili kişi başvuruları (KVKK m. 11). Her başvuru en geç 30 gün içinde yanıtlanmalıdır; silme talepleri anonimleştirme ile tamamlanır."
      />
      <DataRequestsAdmin initialId={talep && /^[0-9a-f-]{36}$/.test(talep) ? talep : null} />
    </>
  );
}
