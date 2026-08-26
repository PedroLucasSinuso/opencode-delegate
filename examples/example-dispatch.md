# Example dispatch, worked end to end

Generic scenario: you've already written a technical reference doc (`docs/api-reference.md`) and want it rewritten into a friendlier `docs/api-quickstart.md` for new users — no judgment call about *what* the API does, just a rewrite for a different audience. That's a clean "Yes, delegate, `low`" case per `SKILL.md`'s Step 0 table.

## Step 1 — pick a model

```bash
node scripts/select-model.mjs
```
```json
{
  "model": "opencode/x-preview-f-free",
  "variant": "low",
  "candidates": [{ "id": "opencode/x-preview-f-free", "context": 1000000, "reasoning": true, "hasVariant": true }, "..."],
  "excluded": [{ "id": "opencode/claude-sonnet-5", "reason": "matches exclude pattern ^opencode/claude- (would burn primary-model quota)" }, "..."]
}
```

## Step 2 — render the locked-down config

```bash
node scripts/render-agent-config.mjs \
  --allow "docs/api-quickstart.md,opencode-delegate-run/**" \
  --agent-name quickstart-worker \
  --handoff-dir opencode-delegate-run/quickstart \
  --description "Rewrites docs/api-reference.md into a quickstart guide" \
  --task-type-hint "This is a rewrite for a different audience — no judgment call about what changed, just tone/structure."
```
```
/your/project/opencode-delegate-run/quickstart-worker-config.json
```

## Step 3 — dispatch (backgrounded, always)

```bash
OPENCODE_CONFIG=/your/project/opencode-delegate-run/quickstart-worker-config.json \
timeout 900 opencode run --auto --agent quickstart-worker \
  --title "api-quickstart-rewrite" \
  "Read docs/api-reference.md in full. Write docs/api-quickstart.md: same information, \
   reordered around 'what a new user does first', shorter sentences, a runnable curl \
   example per endpoint pulled from the reference doc's existing examples (don't invent \
   new ones). When done, write the handoff at opencode-delegate-run/quickstart/handoff.md." \
  > opencode-delegate-run/quickstart/run.log 2>&1
```

Run this Bash call with `run_in_background: true`. Wait for the background-task notification or a scheduled wakeup — not the internal `timeout` alone.

## Step 4 — verify

```bash
git status --short
git diff --stat
cat opencode-delegate-run/quickstart/handoff.md
```

Confirm `docs/api-quickstart.md` appears in both the handoff's `files_written` and `git status` — if only one shows it, that's the mismatch to chase down before trusting the result.

## Step 5 — log it

```bash
node scripts/log-dispatch.mjs \
  --task-slug "api-quickstart-rewrite" --classification rewrite \
  --model "opencode/x-preview-f-free" --variant low \
  --wall-seconds 187 --outcome ok --verified true \
  --tokens-in 14200 --tokens-out 3100 --tokens-cache-read 92000 --cost-usd 0
```

```bash
node scripts/summarize-log.mjs
```

## Step 6 — clean up

```bash
node scripts/cleanup-run.mjs --dir opencode-delegate-run
```

`docs/api-quickstart.md` stays (that's the actual output); the rendered config, log, and handoff under `opencode-delegate-run/` are gone — nothing left for a stray `git add .` to pick up.
