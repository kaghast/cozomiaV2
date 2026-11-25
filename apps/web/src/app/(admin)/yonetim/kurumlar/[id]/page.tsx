import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Forbidden } from '@/components/admin/forbidden';
import { can, getMe } from '@/lib/api/server';
import { CompanyDetail } from '@/components/admin/crm/misc';

export const metadata: Metadata = { title: 'Kurum' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <CompanyDetail id={id} perms={{ update: can(me, 'crm.update'), delete: can(me, 'crm.delete') }} />
    </>
  );
}
