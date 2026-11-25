'use client';

import { type AuditLogDto, type JobLogDto, type PageMeta } from '@cozomia/shared';
import { Alert, Badge, Card, EmptyState, Select, Spinner, Table, Td, Th } from '@cozomia/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { Pagination } from './pagination';

function usePaged<T>(key: string, path: string, extra: Record<string, string>) {
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: '50', ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)) });
  const query = useQuery({
    queryKey: ['admin', key, page, extra],
    queryFn: () => api<{ data: T[]; meta: PageMeta }>(`${path}?${params}`),
    placeholderData: keepPreviousData,
  });
  return { query, setPage };
}

function Loading() {
  return (
    <div className="grid place-items-center p-10">
      <Spinner className="size-6" />
    </div>
  );
}

function compact(value: unknown): string {
  if (value === null || value === undefined) return '';
  return JSON.stringify(value);
}

export function AuditTable() {
  const t = useTranslations('admin');
  const format = useFormatter();
  const { query, setPage } = usePaged<AuditLogDto>('audit', '/admin/audit-logs', {});
  return (
    <Card>
      {query.error ? <Alert tone="danger" className="m-4">{errorMessage(query.error)}</Alert> : null}
      {query.isPending ? (
        <Loading />
      ) : query.data?.data.length === 0 ? (
        <EmptyState title={t('noAudit')} />
      ) : query.data ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>{t('colTime')}</Th>
                <Th>{t('colActor')}</Th>
                <Th>{t('colAction')}</Th>
                <Th>{t('colEntity')}</Th>
                <Th>{t('colChange')}</Th>
              </tr>
            </thead>
            <tbody>
              {query.data.data.map((row) => (
                <tr key={row.id}>
                  <Td className="whitespace-nowrap text-muted">
                    {format.dateTime(new Date(row.createdAt), { dateStyle: 'short', timeStyle: 'medium' })}
                  </Td>
                  <Td>{row.actor?.email ?? <span className="text-muted">{t('system')}</span>}</Td>
                  <Td className="font-mono text-xs">{row.action}</Td>
                  <Td className="font-mono text-xs text-muted">
                    {row.entityType}
                    {row.entityId ? `:${row.entityId.slice(0, 8)}` : ''}
                  </Td>
                  <Td className="min-w-72 max-w-md font-mono text-xs text-muted">
                    {row.before || row.after ? (
                      <span className="break-all">
                        {compact(row.before)} → {compact(row.after)}
                      </span>
                    ) : null}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={query.data.meta} onPage={setPage} />
        </>
      ) : null}
    </Card>
  );
}

export function JobsTable() {
  const t = useTranslations('admin');
  const format = useFormatter();
  const [status, setStatus] = useState('');
  const { query, setPage } = usePaged<JobLogDto>('jobs', '/admin/jobs', { status });
  return (
    <Card>
      <div className="border-b border-line p-4">
        <Select aria-label={t('colStatus')} className="w-56" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{t('allStatuses')}</option>
          <option value="COMPLETED">{t('completed')}</option>
          <option value="FAILED">{t('failed')}</option>
        </Select>
      </div>
      {query.error ? <Alert tone="danger" className="m-4">{errorMessage(query.error)}</Alert> : null}
      {query.isPending ? (
        <Loading />
      ) : query.data?.data.length === 0 ? (
        <EmptyState title={t('noJobs')} />
      ) : query.data ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>{t('colTime')}</Th>
                <Th>{t('colQueue')}</Th>
                <Th>{t('colJob')}</Th>
                <Th>{t('colStatus')}</Th>
                <Th>{t('colAttempts')}</Th>
                <Th>{t('colDuration')}</Th>
                <Th>{t('colError')}</Th>
              </tr>
            </thead>
            <tbody>
              {query.data.data.map((row) => (
                <tr key={row.id}>
                  <Td className="whitespace-nowrap text-muted">
                    {format.dateTime(new Date(row.createdAt), { dateStyle: 'short', timeStyle: 'medium' })}
                  </Td>
                  <Td className="font-mono text-xs">{row.queue}</Td>
                  <Td className="font-mono text-xs">{row.name}</Td>
                  <Td>
                    <Badge tone={row.status === 'COMPLETED' ? 'success' : 'danger'}>
                      {row.status === 'COMPLETED' ? t('completed') : t('failed')}
                    </Badge>
                  </Td>
                  <Td className="tabular-nums">{row.attempts}</Td>
                  <Td className="tabular-nums text-muted">{row.durationMs} ms</Td>
                  <Td className="max-w-sm break-all font-mono text-xs text-danger">{row.error}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination meta={query.data.meta} onPage={setPage} />
        </>
      ) : null}
    </Card>
  );
}
