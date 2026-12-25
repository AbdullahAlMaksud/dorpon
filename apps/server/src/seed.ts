import { connectDatabase, databaseStartupHint, disconnectDatabase } from './config/db.js';
import { databaseEnvSchema } from './config/env.js';
import { seedDefaultSources } from './services/default-sources.service.js';

async function seed() {
  const env = databaseEnvSchema.safeParse(process.env);
  if (!env.success) {
    console.error('Seed failed. Set DATABASE_URL in apps/server/.env to a postgresql:// connection string.');
    process.exitCode = 1;
    return;
  }

  try {
    await connectDatabase(env.data.DATABASE_URL);
    await seedDefaultSources();
  } finally {
    await disconnectDatabase();
  }
}

seed().catch((error: unknown) => {
  console.error(databaseStartupHint(error) ?? 'Seed failed while registering default RSS sources.', {
    errorType: error instanceof Error ? error.name : 'Unknown',
  });
  process.exitCode = 1;
});
