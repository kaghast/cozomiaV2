'use client';

import { type AdminUserDto, ROLE_LABELS, SYSTEM_ROLES, type SystemRole } from '@cozomia/shared';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  ConfirmDialog,
  Spinner,
} from '@cozomia/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { STATUS_TONE } from './users-table';

export function UserDetail({
  id,
  selfId,
  canManageRoles,
  canManageUsers,
  isSuperAdmin,
}: {
  id: string;
  selfId: string;
  canManageRoles: boolean;
  canManageUsers: boolean;
  isSuperAdmin: boolean;
}) {
  const t = useTranslations('admin');
  const tc = useTranslations('common');
  const ta = useTranslations('account');
  const format = useFormatter();
  const qc = useQueryClient();
  const key = ['admin', 'users', id];
  const user = useQuery({ queryKey: key, queryFn: () => api<{ data: AdminUserDto }>(`/admin/users/${id}`).then((r) => r.data) });

  const [roles, setRoles] = useState<SystemRole[]>([]);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  useEffect(() => {
    if (user.data) setRoles(user.data.roles);
  }, [user.data]);

  const onDone = (data: AdminUserDto, text: string) => {
    qc.setQueryData(key, data);
    void qc.invalidateQueries({ queryKey: ['admin', 'users'], exact: false });
    setNotice({ tone: 'success', text });
  };
  const onError = (err: unknown) => setNotice({ tone: 'danger', text: errorMessage(err) });

  const saveRoles = useMutation({
    mutationFn: () => api<{ data: AdminUserDto }>(`/admin/users/${id}/roles`, { method: 'PUT', body: { roles } }),
    onSuccess: (r) => onDone(r.data, tc('saved')),
    onError,
  });
  const setStatus = useMutation({
    mutationFn: (status: 'ACTIVE' | 'SUSPENDED') =>
      api<{ data: AdminUserDto }>(`/admin/users/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: (r) => onDone(r.data, tc('saved')),
    onError,
  });
  const resetMfa = useMutation({
    mutationFn: () => api<{ data: AdminUserDto }>(`/admin/users/${id}/mfa`, { method: 'DELETE' }),
    onSuccess: (r) => onDone(r.data, 'İki adımlı doğrulama sıfırlandı; kullanıcı bir sonraki girişte yeniden kuracak.'),
    onError,
  });
  const revokeSessions = useMutation({
    mutationFn: () => api(`/admin/users/${id}/sessions/revoke`, { method: 'POST', body: {} }),
    onSuccess: () => setNotice({ tone: 'success', text: t('sessionsRevoked') }),
    onError,
  });

  if (user.isPending) return <Spinner className="size-6" />;
  if (user.error) return <Alert tone="danger">{errorMessage(user.error)}</Alert>;
  const u = user.data;
  const isSelf = u.id === selfId;
  const rolesDirty = [...roles].sort().join() !== [...u.roles].sort().join();

  return (
    <div className="grid gap-6">
      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3">
            {u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : u.email}
            <Badge tone={STATUS_TONE[u.status]}>{t(`status.${u.status}`)}</Badge>
            <Badge tone={u.mfaEnabled ? 'success' : 'neutral'}>{u.mfaEnabled ? '2FA açık' : '2FA kapalı'}</Badge>
          </CardTitle>
          <CardDescription>{u.email}</CardDescription>
        </CardHeader>
        <CardBody>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">{t('colCreated')}</dt>
              <dd>{format.dateTime(new Date(u.createdAt), { dateStyle: 'medium', timeStyle: 'short' })}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('colLastLogin')}</dt>
              <dd>{u.lastLoginAt ? format.dateTime(new Date(u.lastLoginAt), { dateStyle: 'medium', timeStyle: 'short' }) : t('never')}</dd>
            </div>
            <div>
              <dt className="text-muted">{ta('phone')}</dt>
              <dd>{u.profile?.phone ?? '—'}</dd>
            </div>
          </dl>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('rolesCard')}</CardTitle>
            <CardDescription>{canManageRoles ? t('rolesHint') : t('rolesReadOnly')}</CardDescription>
          </CardHeader>
          <CardBody>
            <fieldset className="grid gap-2" disabled={!canManageRoles || saveRoles.isPending}>
              <legend className="sr-only">{t('rolesCard')}</legend>
              {SYSTEM_ROLES.map((role) => {
                const locked = role === 'SUPER_ADMIN' && !isSuperAdmin;
                return (
                  <label key={role} className="flex items-center gap-3 text-sm">
                    <Checkbox
                      checked={roles.includes(role)}
                      disabled={locked}
                      onChange={(e) =>
                        setRoles((prev) => (e.target.checked ? [...prev, role] : prev.filter((r) => r !== role)))
                      }
                    />
                    {ROLE_LABELS[role]}
                    <span className="font-mono text-xs text-subtle">{role}</span>
                  </label>
                );
              })}
            </fieldset>
            {canManageRoles ? (
              <Button className="mt-5" disabled={!rolesDirty} loading={saveRoles.isPending} onClick={() => saveRoles.mutate()}>
                {t('saveRoles')}
              </Button>
            ) : null}
          </CardBody>
        </Card>

        {canManageUsers && !isSelf ? (
          <Card>
            <CardHeader>
              <CardTitle>{t('accountCard')}</CardTitle>
            </CardHeader>
            <CardBody className="flex flex-wrap gap-3">
              {u.status === 'SUSPENDED' ? (
                <Button variant="outline" loading={setStatus.isPending} onClick={() => setStatus.mutate('ACTIVE')}>
                  {t('activate')}
                </Button>
              ) : (
                <ConfirmDialog
                  trigger={<Button variant="danger">{t('suspend')}</Button>}
                  title={t('suspendTitle')}
                  description={t('suspendBody')}
                  confirmLabel={t('suspend')}
                  onConfirm={() => setStatus.mutateAsync('SUSPENDED').then(() => undefined)}
                />
              )}
              <ConfirmDialog
                trigger={<Button variant="outline">{t('revokeSessions')}</Button>}
                title={t('revokeSessionsTitle')}
                description={t('revokeSessionsBody')}
                confirmLabel={t('revokeSessions')}
                onConfirm={() => revokeSessions.mutateAsync().then(() => undefined)}
              />
              {u.mfaEnabled ? (
                <ConfirmDialog
                  trigger={<Button variant="outline">İki adımlı doğrulamayı sıfırla</Button>}
                  title="İki adımlı doğrulama sıfırlansın mı?"
                  description="Telefonunu kaybeden kullanıcılar için. Doğrulama uygulaması ve kurtarma kodları geçersiz olur, açık oturumları kapanır. Kimliğini başka bir kanaldan doğruladıktan sonra yapın."
                  confirmLabel="Sıfırla"
                  onConfirm={() => resetMfa.mutateAsync().then(() => undefined)}
                />
              ) : null}
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
