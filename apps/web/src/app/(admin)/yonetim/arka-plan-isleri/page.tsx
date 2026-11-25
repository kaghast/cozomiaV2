import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Forbidden } from '@/components/admin/forbidden';
import { JobsTable } from '@/components/admin/log-tables';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Arka plan işleri' };

export default async function JobsPage() {
  const [t, me] = await Promise.all([getTranslations('admin'), getMe()]);
  if (!me) return null;
  if (!can(me, 'jobs.manage')) return <Forbidden permission="jobs.manage" />;
  return (
    <>
      <PageHeader title={t('jobsTitle')} lead={t('jobsLead')} />
      <JobsTable />
    </>
  );
}
