import { type Metadata } from 'next';
import { AdsReport } from '@/components/admin/crm/ads-report';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Reklam trafiği' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'analytics.read')) return <Forbidden permission="analytics.read" />;
  return (
    <>
      <PageHeader title="Reklam trafiği" />
      <AdsReport />
    </>
  );
}
