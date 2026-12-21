# RPM Glass rules and what enforces them

Repo-wide rules index. Every owner correction ends as a rule row naming the check or test that fails on the past mistake (`AGENTS.md`, "Before you say done"). `scripts/parts.mjs` verifies that `AGENTS.md` points here, that every file under `docs/rules/` is indexed below, and that every file path named in a rules table exists.

## Core repo rules (from `AGENTS.md`)

| Rule | Enforced by |
|---|---|
| Full check suite (`npm test`: JS, rules, Convex, typecheck, Java/JUnit) passes before saying done. | `package.json`, `.github/workflows/test.yml`, `scripts/verify.sh` |
| Every part respects `parts.json` boundaries (no unowned code files, no internal cross-part imports, no importing glue). | `scripts/parts.mjs`, `scripts/parts.test.mjs` |
| Static JS/TS custom lint holds with zero debug leftovers or comment rot (`debugger`, `console.debug`/`trace`, `eval`, `.only` tests, browser `alert`/`confirm`/`prompt`, hardcoded Google API keys, workaround/hack comments, commented-out code blocks). | `scripts/lint-custom.mjs`, `scripts/lint-custom.test.mjs`, `.oxlintrc.json` |
| Server-side Capture lifecycle invariants (per-account exclusive lease, bounded 3 attempts, optimistic cursor OCC, stale-attempt fencing, idempotent command receipts) hold across every reachable state and match `convex/captures.ts` + `convex/captureState.ts`. | `docs/formal/capture-lifecycle.tla`, `docs/formal/README.md`, `scripts/formal-check.mjs`, `scripts/formal-check.test.mjs` |
| Repo source rules from past corrections hold (`task-id-counter`, `raw-error-text`, `inline-style-attribute`). | `scripts/rules/check-rules.mjs`, `scripts/rules/check-rules.test.mjs` |
| Every app change is proven on the real app at S24 FE phone size (`display phone`, normal 100% text), with evidence paths verified before stopping. | `scripts/agent/require-evidence.mjs`, `scripts/rules/require-evidence.test.mjs`, `.claude/skills/verify-rpm-glass/display-target.test.mjs` |
| App changes merge into `main` only after a passing `rpmctl scenario --all` on the merged commit with no uncommitted app edits. | `scripts/agent/require-evidence.mjs`, `scripts/rules/merge-scenarios.test.mjs` |
| Merged website changes are published to the Site; unchanged Site inputs do not require redeploy. | `scripts/rules/site-publication.test.mjs` |
| `docs/FEATURES.md` stays aligned with verify feature recipes, `docs/web-site-feature-map.md`, and `package.json` scripts. | `scripts/parts.mjs`, `scripts/parts.test.mjs` |

## Area rules files

| Area | File | Holds |
|---|---|---|
| General | `docs/rules/general.md` | Capture evals, evidence tiers, UI layout, gestures, habits, voice, widgets, store safety |
| Capture | `docs/rules/capture.md` | Composer, forming cards, interpreter (`intent-v2`), model policy, receipts, voice cards |
| Capture streaming | `docs/rules/capture-streaming.md` | Streaming previews, HTTP pool, calendar snapshot consistency |
| Capture time | `docs/rules/capture-time.md` | Clocks, ranges, "now", reminders and time-reading rules |
| Capture voice | `docs/rules/capture-voice.md` | Voice agent traces, titles and noise rules |
| Emulator lifecycle | `docs/rules/emulator-lifecycle.md` | Shared emulator leases, recovery, build order, host setup and cloud sessions |
| Notch | `docs/rules/notch.md` | Pill, island geometry, gestures, spring motion, alerts, receipts and notch modules |
| Website | `docs/rules/website.md` | Wide desktop layout, Project rings, Today side panel, no browser API keys |
| Web sync | `docs/rules/web-sync.md` | Hub-and-spoke sync, outbox retry, conflict notes, snapshots and auth |
