import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { AnalyticsReport } from '@/components/admin/crm/analytics-report';

export const metadata: Metadata = { title: 'Web analitiği' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'analytics.read')) return <Forbidden permission="analytics.read" />;
  return (
    <>
      <PageHeader title="Web analitiği" />
      <AnalyticsReport />
    </>
  );
}
