import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Forbidden } from '@/components/admin/forbidden';
import { can, getMe } from '@/lib/api/server';
import { Suspense } from 'react';
import { LeadDetailView } from '@/components/admin/crm/leads';

export const metadata: Metadata = { title: 'Fırsat' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <Suspense>
        <LeadDetailView id={id} canManage={can(me, 'leads.manage')} canUpdate={can(me, 'crm.update')} />
      </Suspense>
    </>
  );
}
