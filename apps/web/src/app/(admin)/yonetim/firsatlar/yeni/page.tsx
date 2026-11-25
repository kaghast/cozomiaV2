import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { Card, CardBody } from '@cozomia/ui';
import { Suspense } from 'react';
import { NewLead } from '@/components/admin/crm/new-entities';

export const metadata: Metadata = { title: 'Yeni fırsat' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'leads.manage')) return <Forbidden permission="leads.manage" />;
  return (
    <>
      <PageHeader title="Yeni fırsat" />
      <Card>
        <CardBody>
          <Suspense>
            <NewLead />
          </Suspense>
        </CardBody>
      </Card>
    </>
  );
}
