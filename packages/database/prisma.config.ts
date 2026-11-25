import { defineConfig } from 'prisma/config';

// DATABASE_MIGRATION_URL lets production run migrations with a privileged role
// while the app connects with a restricted one. Falls back to DATABASE_URL.
const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` does not need a database; a placeholder keeps it working in CI/Docker builds.
  datasource: { url: url ?? 'postgresql://placeholder:placeholder@localhost:5432/placeholder' },
});
