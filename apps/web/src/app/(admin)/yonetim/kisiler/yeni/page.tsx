import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';
import { Card, CardBody } from '@cozomia/ui';
import { NewContact } from '@/components/admin/crm/new-entities';

export const metadata: Metadata = { title: 'Yeni kişi' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'crm.create')) return <Forbidden permission="crm.create" />;
  return (
    <>
      <PageHeader title="Yeni kişi" />
      <Card>
        <CardBody>
          <NewContact />
        </CardBody>
      </Card>
    </>
  );
}
