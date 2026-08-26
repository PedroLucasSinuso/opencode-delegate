#!/usr/bin/env node
// Renders templates/agent-config.template.json + worker-prompt.template.md into one
// concrete OPENCODE_CONFIG json for a single opencode-delegate dispatch.
//
// Usage:
//   node render-agent-config.mjs --allow "docs/**,handoff/**" [--agent-name delegate-worker]
//     [--handoff-dir handoff] [--handoff-requires-orphans] [--description "..."]
//     [--task-type-hint "..."] [--out path/to/config.json]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      out[key] = true; // boolean flag
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

function fail(msg) {
  console.error(`render-agent-config: ${msg}`);
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));

if (!args.allow || args.allow === true) {
  fail('--allow "<glob1,glob2,...>" is required — this is the ONLY thing the delegate can write to.');
}

const allowGlobs = String(args.allow)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

for (const glob of allowGlobs) {
  const dotPrefixed = glob.split('/').some((seg) => seg.startsWith('.') && seg !== '.' && seg !== '..');
  if (dotPrefixed) {
    fail(
      `--allow entry "${glob}" has a dot-prefixed path segment. opencode's glob permission matcher ` +
        `is known to silently fail to match dot-prefixed directories (proven in production: ".doc-runs/**" ` +
        `denied writes that should have been allowed; renaming to "doc-runs/**" fixed it). Use a non-dot-prefixed path.`
    );
  }
}

const agentName = args['agent-name'] && args['agent-name'] !== true ? args['agent-name'] : 'delegate-worker';

let handoffDir = args['handoff-dir'] && args['handoff-dir'] !== true ? args['handoff-dir'] : null;
if (!handoffDir) {
  // Only safe to infer from the last --allow entry if it actually looks like a
  // directory (trailing "/" or "/**") — inferring from a literal filename (e.g.
  // "--allow quickstart.md") silently produced a broken path like "quickstart.md/handoff.md".
  const lastAllow = allowGlobs[allowGlobs.length - 1];
  if (/\/(\*\*)?$/.test(lastAllow)) {
    handoffDir = lastAllow.replace(/\/\*\*$|\/$/, '');
  } else {
    fail(
      `--handoff-dir not given and the last --allow entry ("${lastAllow}") doesn't look like a ` +
        `directory (no trailing "/" or "/**") — pass --handoff-dir explicitly so the handoff path is unambiguous.`
    );
  }
}
const handoffPath = `${handoffDir.replace(/\/\*\*$|\/$/, '')}/handoff.md`;
const description =
  args.description && args.description !== true
    ? args.description
    : 'Delegated worker for one opencode-delegate dispatch — permission-locked, no shell/git.';
const taskTypeHint = args['task-type-hint'] && args['task-type-hint'] !== true ? args['task-type-hint'] : '';
const orphansRequirement = args['handoff-requires-orphans']
  ? 'required — list anything from a prior run that this task made stale or unused'
  : '"none" unless genuinely applicable to this task';

// The handoff dir always gets write access below, even if --allow didn't cover it
// (otherwise the delegate can't write the one file this whole contract depends on)
// — computed once here and reused both for the prompt text and the actual permission grant.
const handoffGlob = `${handoffDir}/**`;
const permissionGlobs = allowGlobs.includes(handoffGlob) ? allowGlobs : [...allowGlobs, handoffGlob];
const allowedPathsDescription = permissionGlobs.join(', ');

// --- fill worker prompt template ---
const promptTemplatePath = join(SKILL_ROOT, 'templates', 'worker-prompt.template.md');
let workerPrompt = readFileSync(promptTemplatePath, 'utf8');
workerPrompt = workerPrompt
  .replaceAll('{{ALLOWED_PATHS_DESCRIPTION}}', allowedPathsDescription)
  .replaceAll('{{HANDOFF_PATH}}', handoffPath)
  .replaceAll('{{TASK_TYPE_HINT}}', taskTypeHint)
  .replaceAll('{{ORPHANS_REQUIREMENT}}', orphansRequirement)
  .replace(/\n{3,}/g, '\n\n') // collapse blank lines left behind when TASK_TYPE_HINT is empty
  .trim();

// --- fill agent config template (parsed as JSON, not string-substituted, to avoid escaping bugs) ---
const configTemplatePath = join(SKILL_ROOT, 'templates', 'agent-config.template.json');
const configText = readFileSync(configTemplatePath, 'utf8')
  .replace('"{{AGENT_NAME}}"', JSON.stringify(agentName));
const config = JSON.parse(configText);

const agentDef = config.agent[agentName];
agentDef.description = description;
agentDef.prompt = workerPrompt;

for (const glob of permissionGlobs) {
  config.permission.edit[glob] = 'allow';
  config.permission.write[glob] = 'allow';
}

const outPath =
  args.out && args.out !== true ? args.out : join(process.cwd(), 'opencode-delegate-run', `${agentName}-config.json`);

if (/(^|[\\/])\.[^\\/]/.test(outPath.replace(process.cwd(), ''))) {
  fail(`--out "${outPath}" has a dot-prefixed segment — avoid it for the same glob-matcher reason as --allow.`);
}

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(config, null, 2) + '\n', 'utf8');

console.log(outPath);
