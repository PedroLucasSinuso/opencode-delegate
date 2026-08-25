#!/usr/bin/env node
// Appends one JSON-Lines record per dispatch to metrics/dispatch-log.jsonl.
// Call this after every dispatch resolves — success, partial, failure, or fallback —
// so summarize-log.mjs's output reflects real outcomes, not just the wins.
//
// Usage:
//   node log-dispatch.mjs --task-slug "..." --classification "mechanical|investigative|rewrite|judgment-not-delegated"
//     --model "..." --variant "..." --wall-seconds N --outcome "ok|partial|failed|fallback_no_retry" --verified true|false
//     [--project "..."] [--tokens-in N] [--tokens-out N] [--tokens-cache-read N] [--cost-usd 0] [--notes "..."]

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const LOG_PATH = join(SKILL_ROOT, 'metrics', 'dispatch-log.jsonl');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

function fail(msg) {
  console.error(`log-dispatch: ${msg}`);
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));

const required = ['task-slug', 'classification', 'model', 'variant', 'wall-seconds', 'outcome', 'verified'];
for (const key of required) {
  if (args[key] === undefined) fail(`--${key} is required`);
}

const validClassifications = ['mechanical', 'investigative', 'rewrite', 'judgment-not-delegated'];
if (!validClassifications.includes(args.classification)) {
  fail(`--classification must be one of: ${validClassifications.join(', ')}`);
}
const validOutcomes = ['ok', 'partial', 'failed', 'fallback_no_retry'];
if (!validOutcomes.includes(args.outcome)) {
  fail(`--outcome must be one of: ${validOutcomes.join(', ')}`);
}

const record = {
  ts: new Date().toISOString(),
  project: args.project && args.project !== true ? args.project : basename(process.cwd()),
  task_slug: args['task-slug'],
  task_classification: args.classification,
  model: args.model,
  variant: args.variant,
  wall_seconds: Number(args['wall-seconds']),
  opencode_tokens: {
    input: Number(args['tokens-in'] || 0),
    output: Number(args['tokens-out'] || 0),
    cache_read: Number(args['tokens-cache-read'] || 0),
  },
  cost_usd: Number(args['cost-usd'] || 0),
  outcome: args.outcome,
  verified: String(args.verified) === 'true',
  notes: args.notes && args.notes !== true ? args.notes : '',
};

mkdirSync(dirname(LOG_PATH), { recursive: true });
appendFileSync(LOG_PATH, JSON.stringify(record) + '\n', 'utf8');

console.log(`logged: ${LOG_PATH}`);
