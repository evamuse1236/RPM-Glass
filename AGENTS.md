# RPM

For planning behavior, read `GLOSSARY.md` and the relevant part of `PRODUCT.md`. Capture, task, result, purpose, must, priority, and calendar commitment have distinct meanings. Preserve the user's original words and recovery/Undo. Completing actions does not by itself establish that a result was achieved.

For UI work, use `DESIGN.md` and the relevant surface contract under `docs/`. Target the S24 FE at phone size with normal text (`rpmctl display phone`, 384dp, 100% text); check larger text only when a change touches text sizing and the user asks for it. A build or web preview alone does not verify a native widget. To judge feel on the real phone, use [glasscheck](.claude/skills/glasscheck/SKILL.md) (`npm run phone:ux`), which is not `verify-rpm-glass` proof.

Before claiming a feature is missing or unshipped, check `git worktree list` and `origin/main`, not just the current branch.

For an authorized phone release, compare the working tree, branch, and installed build so the release preserves newer features and unrelated work. Follow `docs/testing.md`. Verify package/version, compatible signing, preserved app data, and actual launch. Report commit/push, APK/AAB build, device installation, and external integration activation separately, plus any open bugs in the shipped feature that can change or lose the user's data.

## Before you say done

1. Run `npm test` (JS, rules, Convex, typecheck, Java, and JUnit tests) and `bash scripts/verify.sh --foundation` (part boundaries, custom lint, capture lifecycle model). Failing lints and tests name the exact enforced rule and fix.
2. If app code changed (`app/src/main`, `android-companion`, `chat-prototype`, `intent-v2`, `cli`), prove it on the real app with [verify-rpm-glass](.claude/skills/verify-rpm-glass/SKILL.md) (`rpmctl`), matched to the change:
   - **Web only** (`android-companion`, `chat-prototype`, `intent-v2`): browser screenshot, then `rpmctl sync` on the shared emulator and `rpmctl shot` (no APK build).
   - **Native** (Java, the notch, the manifest, `cli`): `rpmctl launch --build`, then drive the feature with its `features/` recipe.
   - **Cloud session** (`CLAUDE_CODE_REMOTE_SESSION_ID` set): `node scripts/agent/browser-shot.mjs <label> [planner.html|index.html]` for web-only; report native changes as **UNVERIFIED**.
   - Check at `display phone` (normal text), read back saved data with `state`, and run `logs --errors`.
3. Run `rpmctl scenario --all` (or `npm run ci:emulator`) once before merging app changes to `main`.
4. Include evidence paths (`.verify/evidence/<run-id>/NN-*.png`) in the reply and mark undriven paths (keyless model paths, Samsung-only behavior, real home-screen widget) **UNVERIFIED**.
5. Pass `npm run check:evidence` and run `rpmctl cleanup`.

## Area rules

All repo rules are listed in [docs/RULES.md](docs/RULES.md), features in [docs/FEATURES.md](docs/FEATURES.md), and part boundaries in `parts.json` (`npm run part`). Read the matching file before changing that area:
- Capture: [docs/rules/capture.md](docs/rules/capture.md)
- Notch: [docs/rules/notch.md](docs/rules/notch.md)
- Website: [docs/rules/website.md](docs/rules/website.md)
- Web sync: [docs/rules/web-sync.md](docs/rules/web-sync.md)
- Emulator lifecycle: [docs/rules/emulator-lifecycle.md](docs/rules/emulator-lifecycle.md)

## Work queue

Read [docs/work-queue.md](docs/work-queue.md) at session start.
