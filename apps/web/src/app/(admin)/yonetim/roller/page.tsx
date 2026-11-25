import { type ApiSuccess, type PermissionDto, type RoleDto } from '@cozomia/shared';
import { Card, Table, Td, Th } from '@cozomia/ui';
import { Check } from 'lucide-react';
import { type Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Forbidden } from '@/components/admin/forbidden';
import { PageHeader } from '@/components/admin/page-header';
import { can, getMe, serverApi } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Roller ve yetkiler' };

/** Read-only permission matrix (custom roles are a later feature, see ROADMAP). */
export default async function RolesPage() {
  const [t, me] = await Promise.all([getTranslations('admin'), getMe()]);
  if (!me) return null;
  if (!can(me, 'users.read')) return <Forbidden permission="users.read" />;
  const [roles, permissions] = await Promise.all([
    serverApi<ApiSuccess<RoleDto[]>>('/admin/roles'),
    serverApi<ApiSuccess<PermissionDto[]>>('/admin/permissions'),
  ]);
  if (!roles || !permissions) return null;

  const modules = [...new Set(permissions.data.map((p) => p.module))];
  return (
    <>
      <PageHeader title={t('rolesTitle')} lead={t('rolesLead')} />
      <Card>
        <Table>
          <caption className="sr-only">{t('rolesTitle')}</caption>
          <thead>
            <tr>
              <Th className="sticky left-0 min-w-64 bg-surface">Yetki</Th>
              {roles.data.map((r) => (
                <Th key={r.id} className="text-center normal-case tracking-normal">
                  <span className="block text-ink">{r.name}</span>
                  <span className="block font-normal">{t('usersCount', { count: r.userCount })}</span>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((mod) => (
              <ModuleRows key={mod} module={mod} permissions={permissions.data.filter((p) => p.module === mod)} roles={roles.data} />
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

function ModuleRows({ module, permissions, roles }: { module: string; permissions: PermissionDto[]; roles: RoleDto[] }) {
  return (
    <>
      <tr>
        <Td colSpan={roles.length + 1} className="bg-sunken py-1.5 font-mono text-xs uppercase tracking-wide text-muted">
          {module}
        </Td>
      </tr>
      {permissions.map((p) => (
        <tr key={p.key}>
          <Td className="sticky left-0 min-w-64 bg-surface">
            <span className="block">{p.description}</span>
            <span className="font-mono text-xs text-subtle">{p.key}</span>
          </Td>
          {roles.map((r) => {
            const has = r.key === 'SUPER_ADMIN' || r.permissions.includes(p.key);
            return (
              <Td key={r.id} className="text-center">
                {has ? <Check aria-label="Var" className="mx-auto size-4 text-success" /> : <span className="sr-only">Yok</span>}
              </Td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
