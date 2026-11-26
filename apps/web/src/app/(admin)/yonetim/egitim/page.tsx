import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { LmsProgramsList } from '@/components/admin/lms/programs-list';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Eğitim yönetimi' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'lms.manage') && !can(me, 'lms.teach')) return <Forbidden permission="lms.teach" />;
  return (
    <>
      <PageHeader title="Eğitim yönetimi" lead="Müfredat, canlı dersler, yoklama, duyurular ve katılımcılar. Eğitmenler yalnızca atandıkları programları görür." />
      <LmsProgramsList />
    </>
  );
}
