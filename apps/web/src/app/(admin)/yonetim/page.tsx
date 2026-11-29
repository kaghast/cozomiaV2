import { type ApiSuccess, type PageMeta } from '@cozomia/shared';
import { Badge, Card, CardBody, CardHeader, CardTitle } from '@cozomia/ui';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe, serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Yönetim' };

interface Health {
  status: 'ok' | 'degraded';
  checks: { database: boolean; redis: boolean | 'disabled' };
}

export default async function AdminOverviewPage() {
  const [t, me] = await Promise.all([getTranslations('admin'), getMe()]);
  if (!me) return null;
  const [health, users] = await Promise.all([
    serverApi<ApiSuccess<Health>>('/health/ready').catch(() => null),
    can(me, 'users.read') ? serverApi<ApiSuccess<unknown[], PageMeta>>('/admin/users?pageSize=1') : Promise.resolve(null),
  ]);
  const ok = (v: boolean | 'disabled' | undefined) =>
    v === 'disabled' ? <Badge>{t('queueDisabled')}</Badge> : v ? <Badge tone="success">{t('healthy')}</Badge> : <Badge tone="danger">{t('degraded')}</Badge>;

  return (
    <>
      <PageHeader title={t('overviewTitle')} lead={t('overviewLead')} />
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{t('health')}</CardTitle>
          </CardHeader>
          <CardBody>
            <dl className="grid gap-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-muted">{t('database')}</dt>
                <dd>{ok(health?.data.checks.database)}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-muted">{t('queue')}</dt>
                <dd>{ok(health?.data.checks.redis)}</dd>
              </div>
            </dl>
          </CardBody>
        </Card>
        {users?.meta ? (
          <Card>
            <CardHeader>
              <CardTitle>{t('usersTotal')}</CardTitle>
            </CardHeader>
            <CardBody>
              <p className="font-display text-3xl sm:text-4xl font-medium tabular-nums">{users.meta.total}</p>
            </CardBody>
          </Card>
        ) : null}
      </div>
    </>
  );
}
