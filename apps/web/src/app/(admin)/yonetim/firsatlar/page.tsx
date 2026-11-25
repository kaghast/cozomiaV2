import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { LeadsBoard } from '@/components/admin/crm/leads';

export const metadata: Metadata = { title: 'Fırsatlar' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Fırsatlar" lead="Satış hattındaki fırsatlar. Kartın aşamasını seçim kutusundan veya ok düğmesiyle değiştirin." />
      <LeadsBoard canManage={can(me, 'leads.manage')} canExport={can(me, 'crm.export')} />
    </>
  );
}
