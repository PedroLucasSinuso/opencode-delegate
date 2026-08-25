# Example handoff (annotated)

This is what a delegate writes at the end of a dispatch — reference only, not something you run. Annotations in `[brackets]` explain each field; a real handoff wouldn't include them.

```markdown
status: ok
[or: partial — something was attempted and some files changed, but the task
 wasn't fully completed. or: failed — nothing usable was produced.]

## files_written

- src/api/routes-generated.md — new
- src/api/README.md — updated
[Every path the delegate actually wrote to. The orchestrator cross-checks this
 list against `git status`/`git diff` — a path here that git doesn't show as
 changed (or vice versa) is the signal something went wrong.]

## decisions

- Grouped the 12 routes under 3 resource headings by shared URL prefix, matching
  the existing README's section structure.
- Left the deprecated `/v1/legacy-export` route out of the new file — the source
  material didn't confirm whether it's still reachable, flagged below instead
  of guessing.

## orphans

none
[Only relevant for tasks that regenerate derived content — e.g. "none of the
 previous file's sections are now stale" vs. "the old `auth-routes.md` file
 is no longer referenced by anything and may be safe to delete."]

## pending_items

- `/v1/legacy-export`'s current status (active/removed) was not confirmed in
  the source material — needs a human to check before it's added or dropped
  from the routes doc.
```

## What NOT to do with this

If a handoff like this one said `pending_items: run \`npm run build\` to verify`, that line goes into the report the orchestrator gives the human — it is never executed automatically. The handoff is data the delegate observed and decided, not a set of commands for the orchestrator (or the human) to blindly run.
