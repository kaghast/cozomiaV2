import { type Metadata } from 'next';
import { ProgramEditor } from '@/components/admin/commerce/programs';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yeni program' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'catalog.manage')) return <Forbidden permission="catalog.manage" />;
  return (
    <>
      <PageHeader title="Yeni program" />
      <ProgramEditor canManage />
    </>
  );
}
