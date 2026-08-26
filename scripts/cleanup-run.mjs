#!/usr/bin/env node
// Deletes a per-dispatch run directory (rendered config + handoff + .log) after
// you've read/acted on the handoff and logged the dispatch via log-dispatch.mjs.
// Nothing in a run dir needs to survive past its own dispatch — leaving it around
// is how it ends up caught by a stray `git add .` in whatever project it ran in.
//
// Usage: node cleanup-run.mjs --dir <path> [--keep-log]
//   --keep-log: copies any *.log files found inside --dir to "<dir>.kept-logs/"
//               (a sibling of --dir, so it survives the rmSync below) before deleting.

import { rmSync, existsSync, readdirSync, statSync, copyFileSync, mkdirSync } from 'node:fs';
import { resolve, join, basename, relative, isAbsolute } from 'node:path';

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
  console.error(`cleanup-run: ${msg}`);
  process.exit(1);
}

function findLogFiles(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) found.push(...findLogFiles(full));
    else if (entry.endsWith('.log')) found.push(full);
  }
  return found;
}

const args = parseArgs(process.argv.slice(2));
if (!args.dir || args.dir === true) fail('--dir <path> is required.');

const cwd = resolve(process.cwd());
const target = resolve(String(args.dir));

// Safety: only ever delete something clearly inside the current project, never
// the project root itself or anything above/outside it.
if (target === cwd) fail(`refusing to delete the current working directory itself (${cwd}).`);
const rel = relative(cwd, target);
if (rel.startsWith("..") || isAbsolute(rel)) {
  fail(`refusing to delete "${target}" - it is outside the current working directory (${cwd}). Pass a path inside your project.`);
}

if (!existsSync(target)) {
  console.log(`nothing to clean up — "${target}" doesn't exist.`);
  process.exit(0);
}

if (args['keep-log']) {
  const logs = findLogFiles(target);
  if (logs.length > 0) {
    const keepDir = `${target}.kept-logs`;
    mkdirSync(keepDir, { recursive: true });
    for (const logPath of logs) {
      copyFileSync(logPath, join(keepDir, basename(logPath)));
    }
    console.log(`kept ${logs.length} log file(s) in ${keepDir}`);
  }
}

rmSync(target, { recursive: true, force: true });
console.log(`removed ${target}`);
