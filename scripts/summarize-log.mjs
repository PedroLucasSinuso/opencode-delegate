#!/usr/bin/env node
// Reads metrics/dispatch-log.jsonl and prints a Markdown summary table —
// the "N dispatches, $0 spent, X% fell back to Claude" numbers, computed from
// real accumulated usage rather than written by hand.
//
// Usage: node summarize-log.mjs [--days N] [--project name]

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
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

const args = parseArgs(process.argv.slice(2));

if (!existsSync(LOG_PATH)) {
  console.log('No dispatches logged yet — run log-dispatch.mjs after your first delegation.');
  process.exit(0);
}

let records = readFileSync(LOG_PATH, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

if (args.days && args.days !== true) {
  const cutoff = Date.now() - Number(args.days) * 24 * 60 * 60 * 1000;
  records = records.filter((r) => new Date(r.ts).getTime() >= cutoff);
}
if (args.project && args.project !== true) {
  records = records.filter((r) => r.project === args.project);
}

if (records.length === 0) {
  console.log('No dispatches match the given filters.');
  process.exit(0);
}

const total = records.length;
const byOutcome = {};
let totalWallSeconds = 0;
let totalCost = 0;
const byModel = {};
const byClassification = {};

for (const r of records) {
  byOutcome[r.outcome] = (byOutcome[r.outcome] || 0) + 1;
  totalWallSeconds += r.wall_seconds || 0;
  totalCost += r.cost_usd || 0;
  const modelKey = `${r.model} (${r.variant})`;
  byModel[modelKey] = (byModel[modelKey] || 0) + 1;
  byClassification[r.task_classification] = (byClassification[r.task_classification] || 0) + 1;
}

const pct = (n) => `${((n / total) * 100).toFixed(0)}%`;
const fmtMinutes = (s) => `${Math.floor(s / 60)}min${Math.round(s % 60)}s`;

const fallbackCount = byOutcome.fallback_no_retry || 0;
const okCount = byOutcome.ok || 0;

console.log(`## opencode-delegate — usage summary`);
console.log();
console.log(`| Metric | Value |`);
console.log(`|---|---|`);
console.log(`| Total dispatches | ${total} |`);
console.log(`| Success rate | ${okCount}/${total} (${pct(okCount)}) |`);
console.log(`| Fell back to primary model (no retry) | ${fallbackCount}/${total} (${pct(fallbackCount)}) |`);
console.log(`| Total wall time | ${fmtMinutes(totalWallSeconds)} |`);
console.log(`| Total cost | $${totalCost.toFixed(4)} |`);
console.log();
console.log(`### By outcome`);
console.log();
console.log(`| Outcome | Count |`);
console.log(`|---|---|`);
for (const [outcome, count] of Object.entries(byOutcome)) {
  console.log(`| ${outcome} | ${count} |`);
}
console.log();
console.log(`### By model`);
console.log();
console.log(`| Model (variant) | Count |`);
console.log(`|---|---|`);
for (const [model, count] of Object.entries(byModel)) {
  console.log(`| ${model} | ${count} |`);
}
console.log();
console.log(`### By task classification`);
console.log();
console.log(`| Classification | Count |`);
console.log(`|---|---|`);
for (const [cls, count] of Object.entries(byClassification)) {
  console.log(`| ${cls} | ${count} |`);
}
