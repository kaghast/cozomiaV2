import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProgramEditor } from '@/components/admin/commerce/programs';
import { Forbidden } from '@/components/admin/forbidden';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Program' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'catalog.read')) return <Forbidden permission="catalog.read" />;
  return <ProgramEditor id={id} canManage={can(me, 'catalog.manage')} />;
}
