import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';

export * from './generated/prisma/client.js';

export interface CreatePrismaClientOptions {
  url: string;
  /** Max pool size per process. */
  max?: number;
  log?: boolean;
}

/**
 * node-postgres driver adapter (Prisma 7 has no Rust query engine).
 * Sessions are pinned to UTC: the adapter sends timestamps without a zone, so a server whose
 * default TimeZone is local (e.g. Europe/Istanbul) would otherwise shift every stored instant
 * and break comparisons with SQL `now()`.
 */
export function createPgAdapter(url: string, max = 10) {
  return new PrismaPg({ connectionString: url, max, options: '-c TimeZone=UTC' });
}

/** Creates a standalone Prisma client (scripts, seed). The API uses PrismaService instead. */
export function createPrismaClient({ url, max = 10, log = false }: CreatePrismaClientOptions) {
  const adapter = createPgAdapter(url, max);
  return new PrismaClient({
    adapter,
    log: log ? ['query', 'warn', 'error'] : ['warn', 'error'],
  });
}

export type DbClient = ReturnType<typeof createPrismaClient>;
