import { categoryKeys, scienceTopicKeys } from '@dorpon/shared';
import pg from 'pg';

export let pool: pg.Pool;
export const schema = `
CREATE TABLE IF NOT EXISTS articles (
  _id text PRIMARY KEY, title text NOT NULL, summary text[] NOT NULL,
  translation text[] NOT NULL DEFAULT '{}', body jsonb NOT NULL DEFAULT '[]',
  "translationVersion" integer DEFAULT 1, "coverImages" jsonb NOT NULL DEFAULT '[]',
  "translatedSource" jsonb, category text NOT NULL CHECK (category IN ('${categoryKeys.join("','")}')),
  topic text CHECK (topic IN ('${scienceTopicKeys.join("','")}')),
  "sourceCount" integer NOT NULL CHECK ("sourceCount" >= 1), "originalSources" jsonb NOT NULL,
  "publishedDate" timestamptz NOT NULL, "editionDay" text, "editionSlot" integer,
  "sourceWords" integer, "featureKey" text UNIQUE, "evidenceTitle" text NOT NULL,
  "evidenceSnippet" text DEFAULT '', "selectionMode" text DEFAULT 'trending' CHECK ("selectionMode" IN ('trending','latest','discovery','popular','feature')),
  "createdAt" timestamptz NOT NULL, "updatedAt" timestamptz NOT NULL,
  UNIQUE ("editionDay", category, "editionSlot")
);
CREATE UNIQUE INDEX IF NOT EXISTS translated_url ON articles (("translatedSource"->>'url'));
CREATE INDEX IF NOT EXISTS edition_counts ON articles ("createdAt", category);
CREATE INDEX IF NOT EXISTS published ON articles ("publishedDate" DESC, _id DESC);
CREATE INDEX IF NOT EXISTS article_topic ON articles (category, topic, "publishedDate" DESC);
CREATE TABLE IF NOT EXISTS sources (
  _id text PRIMARY KEY, name varchar(100) NOT NULL, url varchar(2048) UNIQUE NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true, "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS pipeline_jobs (_id text PRIMARY KEY, data jsonb NOT NULL);
CREATE INDEX IF NOT EXISTS latest_job ON pipeline_jobs ((data->>'startedAt') DESC);
CREATE TABLE IF NOT EXISTS pipeline_leases (_id text PRIMARY KEY, owner text NOT NULL, "expiresAt" timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS gemini_budgets (_id text PRIMARY KEY, calls integer NOT NULL CHECK (calls >= 0));
`;

export async function connectDatabase(connectionString: string) {
  pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 30000 });
  pool.on('error', error => console.error('PostgreSQL idle connection error', error.name));
  await pool.query(schema);
}

export async function disconnectDatabase() {
  await pool?.end();
}

export async function databaseIsConnected() {
  return pool.query('SELECT 1').then(() => true, () => false);
}

export function databaseStartupHint(error: unknown) {
  if (error instanceof pg.DatabaseError || (error instanceof Error && 'code' in error)) {
    return 'Check DATABASE_URL, PostgreSQL access and schema permissions.';
  }
}

export async function rows<T extends pg.QueryResultRow>(sql: string, values: unknown[] = []) {
  return (await pool.query<T>(sql, values)).rows;
}

export const db = { rows };
