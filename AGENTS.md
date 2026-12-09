# RPM

For planning behavior, read `GLOSSARY.md` and the relevant part of `PRODUCT.md`. Capture, task, result, purpose, must, priority, and calendar commitment have distinct meanings. Preserve the user's original words and recovery/Undo. Completing actions does not by itself establish that a result was achieved.

For UI work, use `DESIGN.md` and the relevant surface contract under `docs/`; validate the named widget or screen on the S24 FE at phone size with normal text (`rpmctl display phone`). Check larger text only when a change touches text sizing and the user asks for it. A build or web preview alone does not verify a native widget. To judge feel on the real phone, use [glasscheck](.claude/skills/glasscheck/SKILL.md) (`npm run phone:ux`) after `device_open`; it is not `verify-rpm-glass` proof.

`~/Repos/rpm/rpm-agent` is the separate Arden coaching project. Its course study and `docs/rpm-widget-recommendations.md` can inform requested product decisions; recommendations are not already-implemented app features. Keep Arden's persona and memory local to that project.

For a Google Tasks batch, read the installed `tasks` skill and preserve its batch/item ledger. A mock-only integration remains unfinished unless accepted as the requested scope. `docs/rpm-deferred-features.md` is a backlog, not authorization to activate features.

For an authorized phone release, compare the working tree, branch, and installed build so the release preserves newer features and unrelated work. Follow `docs/testing.md` and relevant phone setup guidance. Verify package/version, compatible signing, preserved app data, and actual launch. Report commit/push, APK build, device installation, and external integration activation separately. Each install report also lists the open bugs in the shipped feature that can change or lose the user's data.

When Vishwajit asks for a finished APK, follow the global `juno` skill: build the branch that holds the phone's installed build plus the new work, send it with `~/.claude/skills/juno/send-rpm-apk.sh`, and call the install UNVERIFIED until the phone's `dumpsys package` shows the new version.

## Before you say done

1. Run the checks: `bash scripts/verify.sh` (boundaries in `parts.json`, custom static lint, foundation tests, JS, rules, Convex, typecheck, and patch hygiene; pass `--full` or run `npm test` to also run Java/JUnit tests in `app/src/test` through Gradle). Both the foundation check and `npm test` run in CI.
2. If app code changed (`app/src/main`, `android-companion`, `chat-prototype`, `intent-v2`, `cli`), prove it on the real app with the `verify-rpm-glass` skill (`node .claude/skills/verify-rpm-glass/rpmctl.mjs`, `rpmctl` below), matched to the change:
   - **Web only** (`android-companion`, `chat-prototype`, `intent-v2`): a browser screenshot of the changed screen, then `rpmctl sync` on the shared emulator and `rpmctl shot`. No APK build.
   - **Native** (Java, the notch, the manifest, `cli`): `rpmctl launch --build`, then drive the changed feature with the recipe in its `features/` file.
   - **Cloud session** (`CLAUDE_CODE_REMOTE_SESSION_ID` is set; there is no emulator): prove a web-only change with `node scripts/agent/browser-shot.mjs <label> [planner.html|index.html]`. Report a native change as UNVERIFIED: needs a PC emulator run.
   - Or push the branch and run `npm run ci:emulator`, which runs the scenarios on GitHub Actions.
   - Check at `display phone` (normal text), read back what was saved with `state`, and run `logs --errors`.
3. Run the full `rpmctl scenario --all` (or `npm run ci:emulator`) once before merging app changes to main, not after each change. Every scenario must pass or be a recorded known bug.
4. Put the evidence paths (`.verify/evidence/<run-id>/NN-*.png`) in the reply. Mark anything you could not drive (model-backed paths, Samsung-only behavior, the real home-screen widget) **UNVERIFIED**.
5. `npm run check:evidence` must pass. In Claude Code the Stop hook runs it for you.
6. Run `rpmctl cleanup` when you finish. It keeps the shared emulator warm for the next run (it stops itself after 20 min idle); `cleanup --stop` stops it now. Evidence stays.

## Rules and what enforces them

The repo-wide rules index is `docs/RULES.md`, and the repo-wide feature map is `docs/FEATURES.md`. Part boundaries live in `parts.json` (`npm run part`). Before changing Capture, read `docs/rules/capture.md`. Before changing the notch, read `docs/rules/notch.md`. Before changing the website (`web/`), read `docs/rules/website.md`. Each holds that area's rules and checks; the rest live in [docs/rules/general.md](docs/rules/general.md).

## Work queue

The RPM Glass page in Notion (HQ) holds this project's work cards. Read [docs/work-queue.md](docs/work-queue.md) at session start.
