import { z } from 'zod';
export const pipelineModeSchema = z.enum(['trending', 'latest']);
export const pipelineRequestSchema = z.object({
  mode: pipelineModeSchema.default('trending'),
  parentJobId: z.uuid().optional(),
});
export type PipelineMode = z.infer<typeof pipelineModeSchema>;
export type PipelineRequest = z.infer<typeof pipelineRequestSchema>;

export const pipelineStageSchema = z.enum([
  'scraping', 'filtering', 'grouping', 'translating', 'completed', 'failed', 'timed-out',
]);
export const pipelineResultSchema = z.object({
  scrapedArticles: z.number(),
  activeSources: z.number(),
  failedSources: z.array(z.string()),
  selectedStories: z.number(),
  singleSourceStories: z.number().int().nonnegative().optional(),
  savedArticles: z.number(),
  insertedArticles: z.number(),
  updatedArticles: z.number(),
  unchangedArticles: z.number(),
  failedStories: z.number(),
  excludedArticles: z.number(),
  articleIds: z.array(z.string()),
  unavailableSources: z.array(z.string()).default([]),
});
export const pipelineJobSchema = z.object({
  id: z.uuid(),
  mode: pipelineModeSchema.default('trending'),
  fallbackUsed: z.boolean().default(false),
  stage: pipelineStageSchema,
  startedAt: z.iso.datetime(),
  deadlineAt: z.iso.datetime(),
  nextRunAt: z.iso.datetime(),
  processed: z.number(),
  total: z.number(),
  saved: z.number(),
  articleIds: z.array(z.string()),
  message: z.string().optional(),
  result: pipelineResultSchema.optional(),
});
export type PipelineJob = z.infer<typeof pipelineJobSchema>;
export const pipelineRefreshSchema = z.object({
  started: z.boolean(),
  reason: z.enum(['started', 'fresh', 'running', 'cooldown']),
  job: pipelineJobSchema.nullable(),
});
export type PipelineRefresh = z.infer<typeof pipelineRefreshSchema>;
export type PipelineResult = z.infer<typeof pipelineResultSchema>;
export type PipelineProgress = Partial<Pick<PipelineJob, 'stage' | 'processed' | 'total' | 'saved' | 'articleIds'>>;
