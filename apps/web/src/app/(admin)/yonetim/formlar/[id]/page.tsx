import { type Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SubmissionDetail } from '@/components/admin/cms/site-admin';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Form gönderimi' };

export default async function SubmissionPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, getMe()]);
  if (!me) return null;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!can(me, 'crm.read')) return <Forbidden permission="crm.read" />;
  return (
    <>
      <PageHeader title="Form gönderimi" />
      <SubmissionDetail id={id} canUpdate={can(me, 'crm.update')} />
    </>
  );
}
