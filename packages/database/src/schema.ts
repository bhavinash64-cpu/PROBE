import {
  pgTable,
  text,
  integer,
  real,
  timestamp,
  jsonb,
  index,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    targetUrl: text('target_url').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('projects_user_idx').on(t.userId)]
);

export const runs = pgTable(
  'runs',
  {
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('queued'),
    executionMode: text('execution_mode').notNull().default('safe_cloud'),
    targetUrl: text('target_url').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    overallScore: integer('overall_score'),
    scoreCapApplied: text('score_cap_applied'),
    reportMetadata: jsonb('report_metadata'),
  },
  (t) => [
    index('runs_project_idx').on(t.projectId),
    index('runs_status_idx').on(t.status),
  ]
);

export const issues = pgTable(
  'issues',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    severity: text('severity').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    confidence: real('confidence').notNull(),
    source: text('source').notNull(),
    evidence: jsonb('evidence').notNull(),
    suggestedFix: text('suggested_fix').notNull(),
    copyFixPrompt: text('copy_fix_prompt').notNull(),
    sourceLocation: jsonb('source_location'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('issues_run_idx').on(t.runId)]
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    artifactType: text('artifact_type').notNull(),
    storageKey: text('storage_key').notNull(),
    mimeType: text('mime_type'),
    contentBase64: text('content_base64'),
    viewport: text('viewport'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('artifacts_run_idx').on(t.runId)]
);

export const usage = pgTable(
  'usage',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    runId: text('run_id')
      .notNull()
      .references(() => runs.id, { onDelete: 'cascade' }),
    computeUsageMs: integer('compute_usage_ms').default(0).notNull(),
    modelInputTokens: integer('model_input_tokens').default(0).notNull(),
    modelOutputTokens: integer('model_output_tokens').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('usage_user_idx').on(t.userId), index('usage_run_idx').on(t.runId)]
);

/**
 * Per-user Browser <-> Desktop Workspace Sync (strictly isolated per email + hashed sync key).
 * Never stores BYOK API keys — only preferences, pinned sites, drafts, triage, agents, automations & review history.
 */
export const workspaceSync = pgTable('workspace_sync', {
  accountKey: text('account_key').primaryKey(),
  email: text('email').notNull(),
  keyHash: text('key_hash').notNull(),
  payload: jsonb('payload').notNull(),
  updatedBy: text('updated_by').default('web').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
