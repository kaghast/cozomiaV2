import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Forbidden } from '@/components/admin/forbidden';
import { AuditTable } from '@/components/admin/log-tables';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Denetim kayıtları' };

export default async function AuditPage() {
  const [t, me] = await Promise.all([getTranslations('admin'), getMe()]);
  if (!me) return null;
  if (!can(me, 'audit.read')) return <Forbidden permission="audit.read" />;
  return (
    <>
      <PageHeader title={t('auditTitle')} lead={t('auditLead')} />
      <AuditTable />
    </>
  );
}
