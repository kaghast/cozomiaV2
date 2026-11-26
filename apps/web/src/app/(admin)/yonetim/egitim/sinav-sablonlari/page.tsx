import { type Metadata } from 'next';
import { Forbidden } from '@/components/admin/forbidden';
import { TemplateLibrary } from '@/components/admin/lms/templates';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Sınav şablonları' };

export default async function Page() {
  const me = await getMe();
  if (!me) return null;
  if (!can(me, 'assessments.manage') && !can(me, 'lms.teach') && !can(me, 'lms.manage')) return <Forbidden permission="assessments.manage" />;
  return (
    <>
      <PageHeader title="Sınav şablonları" lead="Ön test, son test, ders testi ve memnuniyet anketlerinde kullanılan soru setleri. Programa Eğitim yönetimi → Değerlendirmeler sekmesinden eklenir." />
      <TemplateLibrary />
    </>
  );
}
