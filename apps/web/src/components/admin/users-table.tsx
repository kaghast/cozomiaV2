'use client';

import { type AdminUserDto, type PageMeta, ROLE_LABELS, SYSTEM_ROLES, type SystemRole } from '@cozomia/shared';
import { Alert, Badge, Button, Card, EmptyState, Input, Select, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { Pagination } from './pagination';

export const STATUS_TONE = { ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'danger' } as const;

export function UsersTable() {
  const t = useTranslations('admin');
  const format = useFormatter();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ q: '', role: '', status: '', page: 1 });

  const params = new URLSearchParams({ page: String(filters.page), pageSize: '25' });
  if (filters.q) params.set('q', filters.q);
  if (filters.role) params.set('role', filters.role);
  if (filters.status) params.set('status', filters.status);

  const query = useQuery({
    queryKey: ['admin', 'users', filters],
    queryFn: () => api<{ data: AdminUserDto[]; meta: PageMeta }>(`/admin/users?${params}`),
    placeholderData: keepPreviousData,
  });

  return (
    <Card>
      <form
        role="search"
        className="flex flex-wrap items-end gap-3 border-b border-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: search.trim(), page: 1 }));
        }}
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="user-search" className="sr-only">
            {t('search')}
          </label>
          <Input id="user-search" type="search" placeholder={t('searchPlaceholder')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select aria-label={t('colRoles')} className="w-48" value={filters.role} onChange={(e) => setFilters((f) => ({ ...f, role: e.target.value, page: 1 }))}>
          <option value="">{t('allRoles')}</option>
          {SYSTEM_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
        <Select aria-label={t('colStatus')} className="w-48" value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}>
          <option value="">{t('allStatuses')}</option>
          {(['ACTIVE', 'PENDING', 'SUSPENDED'] as const).map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="outline">
          {t('search')}
        </Button>
      </form>

      {query.error ? <Alert tone="danger" className="m-4">{errorMessage(query.error)}</Alert> : null}
      {query.isPending ? (
        <div className="grid place-items-center p-10">
          <Spinner className="size-6" />
        </div>
      ) : query.data && query.data.data.length === 0 ? (
        <EmptyState title={t('noUsers')} />
      ) : query.data ? (
        <>
          <Table aria-busy={query.isFetching}>
            <thead>
              <tr>
                <Th>{t('colUser')}</Th>
                <Th>{t('colRoles')}</Th>
                <Th>{t('colStatus')}</Th>
                <Th>{t('colLastLogin')}</Th>
                <Th>{t('colCreated')}</Th>
              </tr>
            </thead>
            <tbody>
              {query.data.data.map((u) => (
                <tr key={u.id} className="hover:bg-sunken/60">
                  <Td>
                    <Link href={`/yonetim/kullanicilar/${u.id}`} className="font-medium underline-offset-4 hover:underline">
                      {u.profile ? `${u.profile.firstName} ${u.profile.lastName}` : u.email}
                    </Link>
                    <p className="text-xs text-muted">{u.email}</p>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {u.roles.map((r: SystemRole) => (
                        <Badge key={r}>{ROLE_LABELS[r]}</Badge>
                      ))}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={STATUS_TONE[u.status]}>{t(`status.${u.status}`)}</Badge>
                  </Td>
                  <Td className="text-muted">
                    {u.lastLoginAt ? format.dateTime(new Date(u.lastLoginAt), { dateStyle: 'medium', timeStyle: 'short' }) : t('never')}
                  </Td>
                  <Td className="text-muted">{format.dateTime(new Date(u.createdAt), { dateStyle: 'medium' })}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={query.data.meta} onPage={(page) => setFilters((f) => ({ ...f, page }))} />
        </>
      ) : null}
    </Card>
  );
}
