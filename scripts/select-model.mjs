#!/usr/bin/env node
// Queries `opencode models <provider> --verbose` (read-only, no cost) and filters/ranks
// candidates for delegation: free by default, reasoning-capable if asked, never a
// Claude/Anthropic alias (that would burn the same quota this skill exists to save).
//
// Usage:
//   node select-model.mjs [--provider opencode] [--require-reasoning]
//     [--exclude-pattern '^opencode/claude-'] [--variant low]

import { execFileSync } from 'node:child_process';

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
const provider = args.provider && args.provider !== true ? args.provider : 'opencode';
const requireReasoning = Boolean(args['require-reasoning']);
const excludePattern = new RegExp(
  args['exclude-pattern'] && args['exclude-pattern'] !== true ? args['exclude-pattern'] : '^opencode/claude-'
);
const suggestedVariant = args.variant && args.variant !== true ? args.variant : 'low';

let raw;
try {
  // shell: true so this resolves on Windows, where `opencode` is a .cmd wrapper
  // (execFileSync without a shell can't exec .cmd files directly).
  raw = execFileSync('opencode', ['models', provider, '--verbose'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    shell: true,
  });
} catch (err) {
  console.error(`select-model: failed to run "opencode models ${provider} --verbose": ${err.message}`);
  process.exit(1);
}

// Output shape: repeated blocks of `<provider>/<id>\n{ ...json... }` — parse by splitting
// on lines that look like a bare "provider/id" header, then JSON.parse the block that follows.
const lines = raw.split('\n');
const models = [];
let i = 0;
while (i < lines.length) {
  const headerMatch = lines[i].match(/^([\w.-]+)\/([\w.-]+)\s*$/);
  if (headerMatch && lines[i + 1] && lines[i + 1].trim().startsWith('{')) {
    // collect until the matching closing brace at column 0
    let depth = 0;
    let jsonLines = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      jsonLines.push(lines[j]);
      for (const ch of lines[j]) {
        if (ch === '{') depth++;
        if (ch === '}') depth--;
      }
      if (depth === 0) break;
    }
    try {
      const parsed = JSON.parse(jsonLines.join('\n'));
      models.push({ fullId: `${headerMatch[1]}/${headerMatch[2]}`, ...parsed });
    } catch {
      // skip unparsable block
    }
    i = j + 1;
  } else {
    i++;
  }
}

if (models.length === 0) {
  console.error('select-model: parsed zero models from "opencode models --verbose" output — CLI output format may have changed.');
  process.exit(1);
}

const excluded = [];
const candidates = [];

for (const m of models) {
  if (excludePattern.test(m.fullId)) {
    excluded.push({ id: m.fullId, reason: `matches exclude pattern ${excludePattern} (would burn primary-model quota)` });
    continue;
  }
  const cost = m.cost || {};
  const isFree = (cost.input || 0) === 0 && (cost.output || 0) === 0;
  if (!isFree) {
    excluded.push({ id: m.fullId, reason: `not free (cost.input=${cost.input}, cost.output=${cost.output})` });
    continue;
  }
  if (requireReasoning && !(m.capabilities && m.capabilities.reasoning)) {
    excluded.push({ id: m.fullId, reason: 'capabilities.reasoning is not true' });
    continue;
  }
  candidates.push({
    id: m.fullId,
    context: (m.limit && m.limit.context) || 0,
    reasoning: Boolean(m.capabilities && m.capabilities.reasoning),
    hasVariant: Boolean(m.variants && m.variants[suggestedVariant]),
  });
}

candidates.sort((a, b) => b.context - a.context);

const top = candidates[0];

const result = {
  model: top ? top.id : null,
  variant: top && top.hasVariant ? suggestedVariant : top ? 'default' : null,
  candidates,
  excluded,
};

if (!top) {
  console.error('select-model: no candidate model survived filtering — see "excluded" for why. Falling back to doing the task directly is the correct move here.');
  console.log(JSON.stringify(result, null, 2));
  process.exit(2);
}

console.log(JSON.stringify(result, null, 2));
