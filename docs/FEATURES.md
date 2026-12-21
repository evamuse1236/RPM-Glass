# RPM Glass feature map

Repo-wide map of user-facing features, runtime surfaces, backend/CLI tools, verification skills, and npm commands. `scripts/parts.mjs` and `scripts/parts.test.mjs` verify that every verify feature recipe, every `package.json` script, and every referenced file path exists.

For detailed website controls, wide-desktop layout, sync behavior, and owner-approved exclusions, see `docs/web-site-feature-map.md`.

## Android app & companion surfaces (`app/`, `android-companion/`)

| Feature | Code | Verify recipe / check |
|---|---|---|
| Today timeline, meals, water & routines | `android-companion/planner.html`, `android-companion/spine-model.mjs` | `.claude/skills/verify-rpm-glass/features/today.md`, `android-companion/spine-view.test.mjs` |
| Blocks list & Block detail | `android-companion/planner.html`, `android-companion/block-add.test.mjs` | `.claude/skills/verify-rpm-glass/features/blocks.md`, `android-companion/block-add.test.mjs` |
| Projects & Life (Wheel of Life, Areas, Goals) | `android-companion/planner.html`, `android-companion/life-wheel.test.mjs` | `.claude/skills/verify-rpm-glass/features/projects-life.md`, `android-companion/rings.test.mjs` |
| Task sheet & quick add (When, Alert, Repeat, Block) | `android-companion/task-tabs.test.mjs`, `android-companion/start-now.test.mjs` | `.claude/skills/verify-rpm-glass/features/task-sheet.md`, `android-companion/task-tabs.test.mjs` |
| Quick Capture (typed, voice, forming cards, receipts) | `android-companion/capture-app.mjs`, `intent-v2/src/capabilities.mjs` | `.claude/skills/verify-rpm-glass/features/capture.md`, `android-companion/capture-agent.test.mjs` |
| Weekly review (4-step guided flow) | `android-companion/review-deck.test.mjs` | `.claude/skills/verify-rpm-glass/features/weekly-review.md`, `android-companion/review-deck.test.mjs` |
| Habits (water, meals, routines, history) | `android-companion/body-state.mjs`, `android-companion/body-store.mjs` | `.claude/skills/verify-rpm-glass/features/habits.md`, `android-companion/habit-rules.test.mjs` |
| Inbox, Archive & Trash | `android-companion/planner-data-ops.test.mjs` | `.claude/skills/verify-rpm-glass/features/inbox-trash.md` |
| Search | `android-companion/planner.html` | `.claude/skills/verify-rpm-glass/features/search.md` |
| Settings, theme, glass transparency & voice setup | `android-companion/planner-clarity.test.mjs`, `android-companion/voice-persona.test.mjs` | `.claude/skills/verify-rpm-glass/features/settings.md` |
| Alerts, reminders & ringing alarms | `app/src/main/java/com/rpm/prototype/CompanionSurface.java` | `.claude/skills/verify-rpm-glass/features/alerts.md` |
| Notch pill, islands, gestures & notch modules | `app/src/main/java/com/rpm/prototype/IslandView.java`, `playground/notch-scene.mjs` | `.claude/skills/verify-rpm-glass/features/notch.md`, `playground/notch-scene.test.mjs` |
| Home-screen Next up widget | `playground/widget-view.mjs` | `.claude/skills/verify-rpm-glass/features/home-widget.md` |
| Floating butterfly overlay | `app/src/main/res/drawable-nodpi/butterfly.png` | `.claude/skills/verify-rpm-glass/features/floating-butterfly.md` |
| Earlier screens & legacy navigation | `app/build.gradle` | `.claude/skills/verify-rpm-glass/features/earlier-screens.md` |

## Website & web sync (`web/`, `scripts/web-site/`, `scripts/web-sync/`)

See `docs/web-site-feature-map.md` for the full screen-by-screen website map.

| Surface | Code | Check |
|---|---|---|
| Web planner app & wide desktop layout | `web/app/desktop.test.mjs`, `web/app/wide-pages.test.mjs` | `npm run test:js`, `web/build.test.mjs` |
| Sync contract & record merge/validation | `web/contract/records.mjs`, `web/contract/merge.mjs`, `web/contract/validate.mjs` | `web/contract/records.test.mjs` |
| Site worker & production build | `web/build.mjs`, `web/site-worker.mjs` | `web/build.test.mjs`, `web/site-worker.test.mjs` |
| Web sync stand-in, staging & deploy | `scripts/web-site/stage.mjs`, `scripts/web-sync/phone-standin.mjs` | `scripts/rules/site-publication.test.mjs` |

## Convex cloud backend (`convex/`, `cloud-tests/`)

| Surface | Code | Check |
|---|---|---|
| Schema, planner writes & phone sync | `convex/schema.ts`, `convex/plannerWrite.ts`, `convex/phoneSync.ts` | `npm run test:cloud`, `cloud-tests/planner.test.ts` |
| Server-side Capture worker & voice tokens | `convex/captures.ts`, `convex/captureWorker.ts`, `convex/plannerHttp.ts` | `cloud-tests/capture.test.ts`, `cloud-tests/voice.test.ts` |
| Auth, security & diagnostic redaction | `convex/plannerAuth.ts`, `convex/security.ts`, `convex/diagnosticRedaction.ts` | `cloud-tests/diagnostics.test.ts`, `npm run typecheck:cloud` |

## CLI, chat prototype & playground (`cli/`, `chat-prototype/`, `playground/`)

| Surface | Code | Check |
|---|---|---|
| RPM CLI & Capture session | `cli/rpm.mjs`, `cli/capture.mjs`, `cli/capture-session.mjs` | `cli/capture.test.mjs`, `cli/workflow.test.mjs` |
| Chat companion prototype | `chat-prototype/companion-server.mjs`, `chat-prototype/companion-agent.mjs` | `chat-prototype/companion.test.mjs` |
| Notch & widget browser playground | `playground/server.mjs`, `playground/notch-scene.mjs` | `playground/notch-scene.test.mjs`, `playground/notch-roll.test.mjs` |

## Verification skills & repo engineering foundation

| Tool / skill | Code | Purpose |
|---|---|---|
| `verify-rpm-glass` (`rpmctl`) | `.claude/skills/verify-rpm-glass/SKILL.md`, `.claude/skills/verify-rpm-glass/rpmctl.mjs` | Emulator & phone driver, screenshots, state readback, scenarios |
| `glasscheck` & `phone-ux-audit` | `.claude/skills/glasscheck/SKILL.md`, `.claude/skills/phone-ux-audit/phone-ux.mjs` | Real-phone UX tour and visual gallery |
| Boundaries, rules & custom lint | `parts.json`, `scripts/parts.mjs`, `scripts/lint-custom.mjs`, `scripts/rules/check-rules.mjs` | Architecture boundaries, docs alignment, custom static lint |
| Formal capture lifecycle model | `docs/formal/capture-lifecycle.tla`, `docs/formal/README.md`, `scripts/formal-check.mjs`, `scripts/formal-check.test.mjs` | Exhaustive BFS state-space model checker and code-alignment check for `convex/captures.ts` & `convex/captureState.ts` |
| Unified verification entrypoint | `scripts/verify.sh` | Runs boundaries, custom lint, formal model check, foundation tests, fast suite and patch hygiene |

## Package scripts (`package.json`)

| Command | Script | Purpose |
|---|---|---|
| `npm test` | `package.json` | Full CI suite: JS, rules, Convex, typecheck, Java/JUnit |
| `npm run verify` | `scripts/verify.sh` | Unified foundation + fast verification check |
| `npm run part` | `scripts/parts.mjs` | Boundary scan (`--all` or `<part>` to run part checks) |
| `npm run lint:custom` | `scripts/lint-custom.mjs` | Custom static AST lint over JS/TS parts |
| `npm run test:js` | `scripts/test-tz.mjs` | Node test runner across JS/MJS suites |
| `npm run test:java` | `scripts/test-parser.sh`, `scripts/test-unit.mjs` | Java parser tests and Gradle JUnit tests |
| `npm run test:bridge` | `tools/telegram-bridge/test_logic.py` | Telegram voice bridge logic tests |
| `npm run test:cloud` | `vitest.config.ts` | Convex Vitest suite (`cloud-tests/`) |
| `npm run typecheck:cloud` | `tsconfig.json` | TypeScript strict check for `convex/` and `cloud-tests/` |
| `npm run check:rules` | `scripts/rules/check-rules.mjs` | Source-level rules from past corrections + rule tests |
| `npm run check:evidence` | `scripts/agent/require-evidence.mjs` | Verifies visual/runtime proof before stopping |
| `npm run check:merge` | `scripts/agent/require-evidence.mjs` | Merge gate requiring full scenario pass |
| `npm run hooks:install` | `scripts/agent/install-hooks.mjs` | Installs local git pre-commit / pre-merge hooks |
| `npm run ci:emulator` | `scripts/ci/emulator.mjs` | Triggers and tracks GitHub Actions emulator scenarios |
| `npm run phone:ux`, `npm run phone:ux:fast`, `npm run phone:ux:full` | `.claude/skills/phone-ux-audit/phone-ux.mjs` | Real-phone UX audit profiles |
| `npm run stress:capture`, `npm run capture:models` | `scripts/capture-stress/run.mjs`, `scripts/capture-stress/models.mjs` | Capture live/stress evaluation corpus |
| `npm run dev:cloud`, `npm run deploy:cloud` | `scripts/web-sync/convex-cli.mjs` | Convex local dev and cloud deployment |
| `npm run cli`, `npm run capture` | `cli/rpm.mjs`, `cli/capture.mjs` | Interactive RPM CLI and Capture CLI |
| `npm run chat`, `npm run playground` | `chat-prototype/companion-server.mjs`, `playground/server.mjs` | Local companion chat and notch/widget playground servers |
| `npm run build:android-assets` | `scripts/build-companion-assets.mjs` | Builds companion web assets for Android |
| `npm run web:stage`, `npm run web:published`, `npm run web:build`, `npm run web:serve` | `scripts/web-site/stage.mjs`, `scripts/web-site/published.mjs`, `web/build.mjs`, `web/serve.mjs` | Website staging, build, serve and publication checks |
| `npm run web:phone`, `npm run web:drive`, `npm run web:deploy-prod`, `npm run web:local`, `npm run web:drive-offline` | `scripts/web-sync/phone-standin.mjs`, `scripts/web-sync/drive.mjs`, `scripts/web-sync/deploy-prod.mjs`, `scripts/web-sync/local.mjs`, `scripts/web-sync/drive-offline.mjs` | Web sync stand-in, local/offline drives and prod deploy |
| `npm run ramble`, `npm run ramble:probe` | `scripts/ramble/ramble.sh` | Voice ramble live driver and probe |
