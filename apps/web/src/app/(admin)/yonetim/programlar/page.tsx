import { type Metadata } from 'next';
import { Button } from '@cozomia/ui';
import Link from 'next/link';
import { ProgramsTable } from '@/components/admin/commerce/programs';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Programlar' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'catalog.read')) return <Forbidden permission="catalog.read" />;
  return (
    <>
      <PageHeader title="Programlar" lead="Eğitim programları, atölyeler, dönemler ve fiyatlar. Yayındaki programlar /egitimler sayfasında listelenir." />
      {can(me, 'catalog.manage') ? (
        <div className="mb-4 flex justify-end">
          <Button asChild>
            <Link href="/yonetim/programlar/yeni">Yeni program</Link>
          </Button>
        </div>
      ) : null}
      <ProgramsTable />
    </>
  );
}
