import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { PipelineSettings } from '@/components/admin/crm/leads';

export const metadata: Metadata = { title: 'Satış hatları' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'leads.manage')) return <Forbidden permission="leads.manage" />;
  return (
    <>
      <PageHeader title="Satış hatları" lead="Aşamaları yeniden adlandırın, sıralayın veya ekleyin. İçinde fırsat bulunan aşama silinemez." />
      <PipelineSettings />
    </>
  );
}
