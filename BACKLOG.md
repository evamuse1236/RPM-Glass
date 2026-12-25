# Backlog

## 2026-12-25 The notch would crash on Android 12 and older
- What: `ValueAnimator.getDurationScale()` (IslandBand.java:137, IslandView.java:229, NotchHabitViews.java:123) exists only from Android 13. Guard it with `Build.VERSION.SDK_INT >= 33 ? ... : 1f`. Also use `LineBreaker.BREAK_STRATEGY_SIMPLE` in NotchParts.java:129.
- Why: `scripts/build-debug.sh` stops on these 4 lint errors, and the app allows Android 8. The S24 FE is not affected. Found by a cloud test; the fix built cleanly on a copy.
- Open questions: needs one look at the notch on an emulator. Should the GitHub test workflow run lint too?

## 2026-12-23 Hide the clock while the notch is open
- What: when the notch opens, hide the clock, Wi-Fi, signal and sound icons through Android's `icon_blacklist` setting, and put the old value back when it closes.
- Why: the overlay notch sits under the status bar, so the clock shows on top of it. Tried by hand on the S24 FE on 2026-12-23: those icons go and come back. The battery and notification icons stay. Evidence: `lab/2026-12-notch-lab/README.md`.
- Open questions: needs `WRITE_SECURE_SETTINGS` granted once over adb. If RPM is killed while open, the clock must still come back. Is hiding fast enough to match the opening motion? Does Paytm still pass?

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
- 2026-12-23: tested on the S24 FE, one try each, up to the PIN page. A `TYPE_APPLICATION_OVERLAY` notch (no Accessibility) passed GPay and Paytm; the same pill from an Accessibility service blocked Paytm. It draws round the camera on One UI; status icons draw over it, and taps landed at y=100 but not at y=60 or 85. So move the notch window to the overlay type, start touches below the status bar, and drop the payment step-aside. Evidence: `lab/2026-12-notch-lab/README.md`.
- Open questions: does a Play install clear the block for Guard, which cannot drop Accessibility? Why did GPay pass the Accessibility notch on 2026-12-23 after blocking it in November?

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

## Done

### 2026-10-28 · Voice: Blocks in Areas, Block order (done 2026-10-28, branch `feat/voice-backlog`)
Decided: voice reaches an Area through Goals (no direct link); Blocks keep their deadline order, and voice explains it instead of reordering. Built `save_goal`, `delete_goal` and `save_project goalId`. Live eval: 4 of 4 right.

### 2026-10-28 · Voice: words while talking, Undo after reopening (done 2026-10-28, branch `feat/voice-backlog`)
Measured: Gemini sends words only after Stop. Decided: live words on the website only (browser recognizer, display only); the phone shows none. History keeps Discard for the newest ramble after Capture reopens.
