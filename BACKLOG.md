# Backlog

## 2026-12-02 · Scribble pieces not built in the first pass
The Scribble Capture build (feat/capture-scribble) left four parts of Fable's plan out: the question box's orange start-edge stroke, the sorting card's travelling loop-the-loop progress line, the "Which one?" right-swipe arrow that draws along the card and closes into a tick, and the typing field's ink underline that bumps at the caret. Why: each is a visual extra on top of the asks he named; the main asks (voice-first bar, More at the left, ink cards, fold-to-tick, elastic snap) shipped first. Open question: does he want them after he has used the bar on the phone?

## 2026-12-05 Refresh `verify-rpm-glass` & model payment/pairing statechart
- What: run `pstack:maintain-verification-skill` against `.claude/skills/verify-rpm-glass` to close ~1 month of drift (skill last touched 2026-11-06 vs repo HEAD 2026-12-04), and run a `pstack:statechart` (TLA+) pass over payment/pairing state transitions (`RPM-Glass-paysafe` / `sync:pair`).
- Why: stale verify maps miss new UI/flows or flag false positives, and pairing/billing bugs (like the 2026-12-01 reinstall account split) live in multi-step state transitions that unit tests rarely reach.
- Open questions: should the statechart cover `sync:pair` + `webSessions` first, or Paysafe subscription states first?

## 2026-12-01 Pair a new install onto the existing plan
- What: a pairing code that names the account it joins ("replace this phone"), so a reinstall or a new package (Play copy `rpm.vishwa`) takes over the plan, its website session and its sync state in one server transaction.
- Why: measured 2026-12-01. `sync:pair` finds the account only by `installationId`; the Play copy has a new one, so pairing made a second, empty account and the planner showed nothing. Fixed by hand: backup, then `convex import --replace` of `devices`, `accounts` and `webSessions` with 3 fields moved (`webAuth` needs `account.device` to match the session's device, or the website logs out).
- Open questions: should the code carry the account id, or should the phone choose from a list? Revoke the old device at once, or keep it for a grace period? The empty account `kn79p4q5…` and its 5 seed records still sit on prod.

## 2026-11-13 Notch blocks GPay and Paytm
- What: keep the notch without tripping India's payment-app fraud block. Options: install RPM through a Play Console internal-testing track (trusted installer), or a notch mode on `TYPE_APPLICATION_OVERLAY` that needs no Accessibility service.
- Why: GPay showed "Payments blocked. Some apps have permission to make payments" and Paytm failed too. Cause (inferred): RPM is a sideloaded APK with an enabled Accessibility service (`NotchAccessibilityService`, which owns the `TYPE_ACCESSIBILITY_OVERLAY` notch window).
- 2026-12-01: developer account now verified. Notch already steps aside for GPay/Paytm (PR #26, merged 2026-11-20). A Play install changes the signing key (Play refuses debug-signed uploads), so the phone needs one uninstall and a data backup first. Guard is also a sideloaded Accessibility app and needs the same move.
- Open questions: does a Play internal-testing install clear the block? Can an app overlay sit over the camera cutout on One UI, or does it go under the status bar?

## 2026-11-07 Claim a release version before building it
- What: a release step that claims the next version number (for example a `release-claim` file on origin, or a tag pushed first) before any thread builds an APK.
- Why: on 2026-11-06 two threads released in parallel. One built 0.34 while another shipped 0.35, so 0.34 was obsolete before install, and the phone install stayed UNVERIFIED (thread review 2026-11-07, `~/.claude/docs/thread-review-2026-11-07.md`).
- Open questions: a tag push as the lock, or a check in `check:evidence`? What happens to a claimed version that never ships?

## 2026-11-04 Run emulator checks on pune, 6 at once
- What: let `rpmctl` launch on the home PC `pune` (`ssh pune`) with `-gpu host -cores 2`, one emulator per worktree, instead of one shared emulator on the laptop.
- Why: measured 2026-11-04, pune runs 6 S24 FE API 36 emulators at once with the RPM app ready in 16-22 s each and no "System UI isn't responding". The laptop fits one, and software rendering froze 4 at once even on pune.
- Open questions: run rpmctl over SSH on pune, or point the laptop's adb at pune's emulators? Lease folder per machine. CI keeps swiftshader.

## 2026-10-31 · Calendar warning: name the cause and offer the fix
What: when calendar permission is off but a calendar was picked before, say "Calendar access is off" with a "Turn on" button. Today every timed capture shows the vague yellow "Calendar could not be fully checked…".
Why: Vishwajit kept seeing the warning and asked why. On the phone, READ_CALENDAR was off (`granted=false`, no user-set flag) while calendar 6 stayed selected. `calendarRisk` in `android-companion/planner-calendar.mjs` warns for `permission_needed` when `configured` is true.
Open questions: what turned the permission off (no USER_SET flag, so maybe an install or Android's unused-app reset)? Should the app ask again on next Capture, or once in Settings?

## 2026-10-28 · Voice: say when the spoken answer is muted
What: when a ramble starts and the phone's media volume is 0, show "Turn up media volume to hear RPM" on the Listening card.
Why: Vishwajit asked why voice never talked back. The app did play its answer, but media volume on the speaker was 0, so it was silent.
Open questions: also offer a one-tap volume raise, or only the hint? Should a later back-and-forth mode (talk, answer, talk again) exist, given that pause detection cut rambles short in the 2026-10-27 probe?

## 2026-10-28 · Voice: a silent ramble invents words and answers in Spanish
What: on the phone, I tapped the mic, stayed silent and tapped Stop. Gemini heard "¿Qué tal?" and replied "¡Hola! ¿Cómo estás?…" in Spanish. Nothing was saved to the plan.
Why: a ramble with no speech should say "I heard nothing" in English, not invent words.
Open questions: pin the reply language in the system prompt, or drop a turn whose audio has no speech before it goes to Gemini?

## 2026-10-27 · Narrow Capture: new things by words, edits by pencil, @ to point
What: Capture's AI reads new things (tasks, reminders, Blocks, questions). A pencil on each saved row opens the existing task sheet for edits. Typing @ in the field picks a saved task, Block or Project, so code knows the target without the model.
Why: in the 88-case run, 10 of the 13 captures that needed Sonnet or a second try were about existing items (moves, retimes, "Done", draft edits); new items failed mainly on misheard dictation. Edits by language carry the snapshot and much of the 30.7 KB prompt.
Open questions: what share of real phone captures are edits (test sets lean toward edits)? Does this revise the 2026-10-18 "acts then confirms" decision for edits? Keep "move gym to 8" by words as a slower fallback, or drop it?

## 2026-10-27 · Jev check before a Sonnet redo in Capture
What: when Haiku's draft fails a local check, ask Jev (about 0.8 s) whether the draft still matches the words, and save it with a review flag in place of a 6–17 s Sonnet redo.
Why: the redo was the whole of the old 10–22 s waits. Jev is a typed decision model, so it fits a yes/no check, not writing.
Open questions: is it worth it while the redo rate stays at 0 (0.34 onward)? It needs about 50 labelled drafts to set the threshold. Details: `docs/prior-art.md`, prototype in `scripts/capture-stress/models.mjs` runs.

## 2026-10-27 · Capture eval: baseline, held-out phrases, frozen checker
The live-eval guard only checks that a real-phrase run exists; it reports the score but does not judge it. In the 2026-10-27 rounds a builder saw the exact failing phrases in its brief, changed the checker (`checks.mjs`) in the same round, and its score was compared with a prototype scored by the old checker.

Mechanism: store a baseline result and fail when real-corpus passes drop below it; split the corpus by case id into a held-out set that no brief may name; record the checker's hash in `results.json` and refuse a comparison across different checker hashes.

Open questions: how many held-out phrases are enough to trust (guess: 20+)? Who adds new real phrases as they come in?

## 2026-10-27 · One owner for each Capture decision (from the redesign prototype)
The redesign prototype scored 56/66 on real phrases with two ideas: code, not the model, owns the time; and the reply is built from what was actually saved. The patch rounds won on score (62/66) but kept two owners for the time, and fixed "6:00 p.m." with another special case. Port the two ideas and compare on the same live eval, with the same checker.

## 2026-10-27 · Capture screen fixtures recorded from the real pipeline
The forming-cards screen passed its tests with a hand-typed receipt, then crashed on every real save (`items.find is not a function`). A test should check each screen fixture against a receipt and partials the real pipeline produced, and builders on both sides of that hand-off should start from one shared recorded fixture.

## 2026-10-27 · Snapshots never show a secret
A device-helper snapshot showed a truncated model-key prefix after the key went into the emulator's AI settings. `rpmctl ui` and `rpmctl shot` output should redact password and API-key fields, with a test that uses a fake sentinel key. Related global idea: a hook that refuses `adb shell input text` carrying a vault value outside `secret run`.

## 2026-10-27 · Web-only builders without an emulator lease (needs your call)
Builders on web-only changes waited on the shared emulator lease again and again; the website builder ran about 74 minutes. Today a web-only change needs `rpmctl sync` plus a screenshot on the emulator. Option: accept a local `browser-shot.mjs` screenshot for web-only changes. This loosens a proof rule, so it is your decision.

## 2026-10-22 · Read each sentence while the person is still talking
Today the model read waits for a 0.9 s pause, reads the whole draft (about 2.5 s), and stops after 4 reads. During voice typing there is often no pause, so model chips come only at the end. The idea: send each finished sentence to Haiku as soon as it ends, and stream the answer so chips appear one by one. By the time the person presses Enter, every sentence is already read, so the save feels instant.

Why: Vishwajit wants Capture to "think in real time" as they type or dictate, not after Send.

Open questions:
- What ends a sentence in dictation: a full stop, "and", or a short pause?
- When a later sentence changes an earlier one ("actually make that 7"), which read wins?
- Cost cap per draft instead of 4 reads? (About $0.0006 per cached Haiku read.)
- Each read could resend the earlier sentences as a cached prefix, so the model only processes the new sentence (inferred from how prompt caching works).
- For the mic button: a live voice model (Gemini Flash Live, OpenAI Realtime) hears speech as it streams and adds tasks mid-sentence, the way Todoist Ramble does. This is bigger: audio streaming, another provider, and a new cost.
- Later: an on-device model (Gemini Nano) for guesses with no network. Does the S24 FE support it?
- Later: guess chips from history ("call mom" is usually 8 PM) before the words say it.

## 2026-10-20 · One-step phone install (`rpmctl phone-install`)
Phone installs ran as hand-typed adb chains. A data backup silently came out empty and the install went ahead, and wireless adb hung while it still listed the phone. The command would wrap each adb call in a timeout, refuse when the backup is empty, refuse a lower version or another signing key, and check version and data counts after. Open question: should it also send the APK through Juno?

## 2026-10-20 · Send the APK automatically when a build finishes
Vishwajit asked to be "sent completed RPM Glass APKs". Today it is a manual command (`send-rpm-apk.sh`). A post-build hook could send each finished build. Open question: every build, or only builds from a named release branch?

## 2026-10-20 · Find what emptied the app's data on 20 Oct
Between 21:28 and 21:34 the phone app's whole data folder was emptied with no reinstall. `adb install -r` was retested and keeps data. Open question: did Vishwajit clear storage, or does the app wipe itself?

## 2026-10-20: One habit circle above the + button, in priority order

A small round button sits above the + on Today. It shows only the most important habit that is due now. Water comes first. When no glass is due, it shows the next meal that is not logged. When nothing is due, the circle goes away. Every habit gets a place in this order, so new habits slot in without adding more buttons.

Why: logging water or a meal should take one tap from Today, without a row of habit chips.

Open questions:
- Where does the person set the order? (Habits settings, by drag?)
- Does a skipped meal count as done for the circle?
- Should the notch use the same order, so the phone and the planner agree?

## 2026-10-20: Capture chips that appear while typing

As the person types in Capture, chips appear for what the words mean: day, time, alert, repeat, Must, length. A long sentence becomes several task cards before Enter. The phone reads dates and times on its own, instantly. When the person pauses or presses Enter, a quick model read (Haiku, the way Jev sorts the Inbox) names the task, picks its icon and Block, and splits the sentence.

Why: seeing the chips form shows what Capture understood before anything is saved, and it feels fast.

Open questions:
- How long a pause before the model read? (Prototype: 0.9 s.)
- Does the model read cost too much if it runs on every pause? Maybe only on Enter for short text.
- Should a wrong chip be removable with one tap before saving?

## 2026-10-27 · Website tests that check the page, not the CSS text (from the gauntlet retro)

About a third of the website tests added in the 2026-10-27 design gauntlet match exact lines of CSS text. They pass `npm test` without proving the layout, and they break on any harmless rewrite.

Idea: a `check:rules` lint that refuses `assert.match` on a stylesheet's source, so tests read computed styles or the rendered page instead.

Open questions:
- Rewrite the existing CSS-text tests first, or let the lint cover only new ones?
- Which runner reads computed layout fast enough for `npm test` (jsdom has no layout)?

## 2026-10-27 · Check the published Site's served files (from the gauntlet retro)

The Site is private, so a plain fetch of `/web.css` gets 403 and the Chrome extension did not connect. The published look stays UNVERIFIED after each deploy.

Idea: `npm run web:published` fetches the served bundle with the account token and compares its hash with the staged build before it records the publish.

Open questions:
- Which token can read a private Site without a browser sign-in?

## 2026-11-06 · Fix the notch-island swipe from the inert margin
The `notch-island` emulator scenario fails on main since 2026-11-01 (b943f9b, run 41322515914): a swipe up from the open island's inert left margin never logs `notch.gesture up`, so the island may not close. It is marked a known bug until 2026-11-20 so PR 17 could ship. Open question: did a notch change after 2026-10-28 move the inert margin, or did the emulator cutout change?

## 2026-11-07 · Voice refuses "Read me the messages from Ima Test"
Gemini Live answers "I'm just a language model and can't help with that" to "Read me the messages from Ima Test" every time (6 of 6, text mode), while "What did Ima Test say?" and "Read me the messages from Pantry" work. The word "Test" in a chat name seems to trip a canned refusal. Open questions: does renaming the test bot fix it, or a tool description that names Ima Test? Does it also happen on the phone's mic?

## 2026-11-07 · UI gauntlet leftovers (website and phone)
The UI gauntlet (branch `gauntlet/ui-components`) ended with these open items. Today, nav and the task sheet stopped at 7/7–7/8, below the target of 8.
- Website Capture: is it a dark bar in both themes, or does it follow the page theme? Blind judges preferred a light bar twice, but a light bar was lost on the scrim. The bar is also centred on the window, not on the timeline column, so it crosses the side panel.
  Done 2026-11-08 (PR #23): the bar follows the page theme, and on wide it sits over the main column.
- Task pane: the time shows 3 times, and 2 controls set the length. Could the ruler's green bar drag to set the length, so the chips go?
- Today date format: decided 2026-11-07, "7 November 2026" everywhere (gauntlet round 2, thread A).
- Life: unrated Area tracks have tick marks but no thumb, so they do not look draggable.
  Done 2026-11-08 (PR #23): an unrated Area shows a hollow thumb on a faint groove, on the wheel and the slider.
- Detail top bar: a long Block title now wraps to 2 lines in the collapsed bar (no ellipsis, per default-text-fit). The bar keeps that height while the title is hidden at rest, so about 16dp of empty bar shows above the page title.
Open question: run another gauntlet on today, nav and task-sheet with a new direction, not more patches?

## 2026-11-07 · Phone signing key does not match CI or pune
The S24 FE app is signed with the laptop debug key (`02620d8a…`, `dara-laptop:~/.config/.android/debug.keystore`, backup `~/Backups/keys/android-debug-2026-10-20.keystore`). The CI key (`PHONE_SIGNER` `525fee39…` in `scripts/ci/check-signer.mjs`, repo secret `RPM_DEBUG_KEYSTORE`) and pune's `~/.android/debug.keystore` (`8df2ca61…`) both fail `adb install -r` with INSTALL_FAILED_UPDATE_INCOMPATIBLE. Release 0.46 was the CI APK re-signed with the laptop key.
Done 2026-11-07: the laptop key is canonical. CI signs with secret `RPM_PHONE_KEYSTORE`, `PHONE_SIGNER` is `02620d8a…`, and pune builds with `~/.android/rpm-phone.keystore`.

## 2026-11-08 · Website drive failures (pre-existing)
`node scripts/web-sync/drive.mjs --only habits-settings` fails the same way on `origin/main` as on the gauntlet branch (main: 26 of 40 checks pass).
- Every step reports "waiting for the phone", but the phone saves.
- The `capture` save step fails.
- `capture-history` fails because the top-bar Capture button is hidden at 412px.
Logs: `~/.cache/gauntlet2-c/drive-main.log` and `drive-branch.log`.
Open question: is the drive harness out of date, or is web sync slow?

## 2026-11-16 · Gauntlet leftovers: decisions only you can make
The 2026-11-16 bug and architecture gauntlet (PR #25, log in `docs/gauntlet/2026-11-16/PROGRESS.md`) proved each of these and left it unfixed, because the fix is a product decision or changes what a screen shows.

- **Water reminders off: the circle and the notch disagree.** With water reminders off, Today's habit circle still offers a glass, and the notch shows no water habit. Each side has a test that pins its own answer (`fixtures/habit-cases.json` "reminders-off…", `NotchSceneTest.remindersOffKeepTheWaterCountWithoutANudge`). Open question: does "reminders off" mean no circle on Today, or should the notch offer the glass too?
- **Weekly review Inbox rows swipe left to Delete.** Step 2's rows swipe right to Schedule and left to Delete (commit `a961da0`, and `docs/design/weekly-review.md` says so), while the rules table says Delete is never a swipe. Open question: which one wins?
- **A Result's week verdict and its Block's Achieved can disagree.** Mark a Result Achieved in the review, then "Mark not achieved" on its Block: the review still shows the win. The reverse also happens. Open question: in review step 1, does the week's recorded verdict win, or the Block's current status?
- **The notch hides a calendar meeting you are in while a task runs.** With a 3 to 6 PM meeting and a task running at 3:50 PM, the island shows the task and the next task, and never the meeting. `docs/notch/modules-design.md` lists showing it as a planned change. Open question: add the meeting as a row now, or with the modules redesign?
- **Native screens show dates in the phone's language.** The ringing-alarm line, the web-link dialog and the old Main screen format dates with the device locale ("Sa., 7 Nov." on a German phone), against the day-first, no-dot rule. On an English phone only the comma and AM/PM case differ. Open question: should every native date read "Sat 7 Nov · 2:30 pm"?
- **Website voice receipts use their own words.** Deleting a Block by voice reads "Moved to Trash Block" on the website and "Trash" on the phone; a new Block reads "Added Block" against "New Block". Idea: one verb table for both (`verbOf` in `capture-voice-rows.mjs`).
- **A big sync while you type drops the keyboard.** When a re-render changes more than 14 rows, the focused field moves into the fading layer and focus is lost. The words are kept. It needs a browser or emulator scenario to pin, which this cloud run could not add.
- **"Skip today" on another day's Routine skips that day.** Open Tuesday on Today, open a Routine and choose Skip today: Tuesday's run is skipped and the snackbar says "skipped for today". Open question: should the words name the day ("Skip Tue 17 Nov"), or should the sheet always act on today?
- **A Result whose Must repeats reads "No tasks yet" in review step 4.** A daily Must gives the Result a total of 0 there and no Must time on the day strip, while the week card counts its minutes once. A passing test pins the current count, so the fix needs a decision on how a repeating Must counts in a week.
- **A 24-hour phone shows a bare hour.** With the phone on a 24-hour locale the planner writes "16" and "10 – 16" where the notch writes "4:00 PM". Open question: does the planner follow the phone's clock setting (then "16:00"), or always show 12-hour times?
- **A refused Undo says "another device" on one phone.** Undo now refuses when a later change replaced it, with "This changed on another device." That is also what you see after your own later change on the same phone (a glass from the notch, a water snooze). Open question: what should it say? For example "You changed something after this. Undo that first."
- **An alert that already sounded can read "Time passed · not scheduled".** After a one-time reminder has posted, changing its lead, or undoing a move of a task whose alarm was dismissed, leaves the alert marked missed with that label while the task is still ahead. Nothing is lost (the alert did sound); the words are wrong. Idea: "Reminder posted" or "Alarm dismissed".
- **The playground notch still draws the old water-first island.** `playground/notch-scene.mjs` and its tests pin a different answer from `NotchScene.java` on the shared fixture. It is a developer tool only; the port is about 300 lines.

## 2026-11-16 · Gauntlet leftovers: holes in the gates
- **The merge gate does not run on a fast-forward or squash merge.** `git merge feat/x` as a fast-forward, or `git merge --squash` then `git commit`, puts app changes on main with no `scenario --all`. Idea: a reference-transaction hook on `refs/heads/main`. Open question: should a plain `git pull --ff-only` of an already tested origin main then be refused too?
- **The size-scale check does not look inside custom properties.** `--pad-odd: 6px` declared outside `theme.css` and used through `var()` passes. Existing files already hold px tokens outside `theme.css` (`planner.css` keylines, `planner-pages.css` `--fill`). Open question: which of those are allowed?
- **The Capture live-eval gate never asks for the run of main.** The rules table says a Capture AI change is judged against a run of main the same day; `captureEvalEvidence` accepts one branch run of any age. Open question: make the gate ask for the second (paid) run, or reword the rule?
- **Three timing tests fail under load.** `capture-voice-card.test.mjs` ("heard words arrive in a burst…"), `voice-open-line.test.mjs` ("goAway saves the request in progress…") and two Convex tests with a 5 s limit each failed once while eight agents shared a 4-core machine, and passed alone every time. They passed in every GitHub run. Idea: drive them with a fake clock.

## 2026-11-16 · After the gauntlet merge: three things a cloud session could not do
- **Deploy Convex first.** The server changes (redaction at ingestion, diagnostics errors, the user's zone and the time of the tap for website commands, snapshot limits, merge trimming, a new optional `webCommands.fromRevision` field) take effect only after `npm run web:deploy-prod`.
- **Then republish the website.** `npm run web:stage`, deploy through the Sites plugin, then `npm run web:published`. Order matters: the new website sends a `timezone` on plan and Undo commands, and the old server refuses it. From a browser in India the zone is left out, so either order works there; from any other zone the old server would refuse every website edit until Convex is deployed.
- **Check the native fixes on the phone.** The emulator scenarios passed on GitHub, but no scenario drives alarms, the alert ledger, the Next up widget or a restore. A real alarm with a 30 minute lead, snoozed and then dismissed, and one "Check alerts" in Settings, would cover the riskiest changes.

## Done

### 2026-10-28 · Voice: Blocks in Areas, Block order (done 2026-10-28, branch `feat/voice-backlog`)
Decided: voice reaches an Area through Goals (no direct link); Blocks keep their deadline order, and voice explains it instead of reordering. Built `save_goal`, `delete_goal` and `save_project goalId`. Live eval: 4 of 4 right.

### 2026-10-28 · Voice: words while talking, Undo after reopening (done 2026-10-28, branch `feat/voice-backlog`)
Measured: Gemini sends words only after Stop. Decided: live words on the website only (browser recognizer, display only); the phone shows none. History keeps Discard for the newest ramble after Capture reopens.
