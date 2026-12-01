# Voice latency loop (2026-10-31)

Done when, on the S24 FE, the median of 5 runs is under 0.8 s from widget tap to Gemini listening
and under 1.5 s from Stop to the saved receipt. Stop early after 2 flat rounds or $3 of Gemini spend.

Command (emulator, fake mic): `node .claude/skills/verify-rpm-glass/rpmctl.mjs voice-time --fixture time --runs 5 [--warm]`

Command (phone, a person talks two requests, then taps Hang up or stays quiet 20 s):
`node .claude/skills/verify-rpm-glass/rpmctl.mjs voice-time --serial <phone> --human --session two`. On a phone voice-time
refuses `--store` and the fake mic and never resets the plan.

## Log

| Round | Device | Start | Mic on | Listening | Words trail | Stop to tool | Stop to receipt | Sessions |
|---|---|---|---|---|---|---|---|---|
| 0 baseline | emulator | cold | 0.58 s | 4.74 s | 2.66 s | 2.63 s | 7.99 s | 3 |
| 1 save at first spoken audio | emulator, seeded plan | cold | 0.72 s | 5.59 s | 3.13 s | 2.78 s (save 3.9 s) | 4.87 s (receipt swapped early) | 3 |
| 1 | emulator, seeded plan | warm | 0.19 s | 3.45 s | 1.86 s | 1.50 s | 2.43 s | 2 |
| 2 plan in the prompt, no get_plan round trip; live card kept, receipt at turn end | emulator, seeded plan | cold | 0.99 s | 5.48 s | 3.17 s | 2.70 s (= save; change on screen 2.71 s) | 6.78 s | 3 |

Always-on voice (`docs/voice-always-on.md`), `voice-time --session two`, emulator, seeded plan, medians of 3, from the end of each clip:

| Start | Listening | R1 tool | R1 change on screen | R1 receipt | R1 spoken | R2 tool | R2 change on screen | R2 receipt | R2 spoken | Sessions |
|---|---|---|---|---|---|---|---|---|---|---|
| cold | 5.86 s | 2.34 s | 2.35 s | 6.28 s | 3.05 s | 0.32 s | 0.33 s | 6.46 s | 1.17 s | 3 |
| warm | 4.32 s | 3.00 s | 3.01 s | 7.00 s | 3.79 s | 0.19 s | 0.20 s | 6.17 s | 1.01 s | 3 |

### Faster start (2026-12-01, branch `perf/voice-start-latency`)

`voice-time --session two` on the shared emulator, fake mic, gauntlet seed; each cell is one run (measured). "Listening
shown" is the new `Tlisten` mark (the first mic frame); before this change the orb said Listening only at T4. "Token"
is the mint round trip (`Ttoken0` to `Ttoken1`), "Open" is tap to socket open.

| Build | Start | Listening shown | Token | Open | T4 (Gemini ready) |
|---|---|---|---|---|---|
| before (main 8c1aec3) | cold | 3.55 s, 3.92 s | 0.45 s, 0.49 s | 1.80 s, 2.31 s | 3.55 s, 3.92 s |
| before (main 8c1aec3) | warm | 2.56 s, 2.97 s, 3.05 s | 0.41 s, 0.41 s, 1.00 s | 1.17 s, 1.20 s, 1.21 s | 2.56 s, 2.97 s, 3.05 s |
| after (fixes 1-3, 9d57fb5) | cold | 0.81 s, 0.82 s | 0.47 s, 0.50 s | 1.79 s, 1.82 s | 3.20 s, 3.50 s |
| after (9d57fb5) | warm | 0.42 s | 0.01 s (cached) | 0.67 s | 2.50 s |
| after (with review fixes, bae3677) | warm | 0.23 s, 0.44 s, 0.46 s, 0.52 s | 0.01 s, 0.01 s, 0.01 s, 0.02 s | 0.77 s, 0.88 s, 1.03 s, 1.66 s | 2.34 s, 2.59 s, 3.25 s, 3.64 s |
| fix 5: native Live socket (a571151) | warm | 0.23 s, 0.28 s, 0.54 s | none (no token) | 0.39 s, 0.44 s, 0.44 s | 1.03 s, 1.22 s, 1.37 s |
| fix 5 (a571151) | cold | 0.87 s, 1.04 s | none | 1.15 s, 1.29 s | 1.75 s, 1.91 s |
| fix 6: pre-open, Capture open 3 s first (`--preopen`) | open | 0.05 s, 0.06 s, 0.06 s, 0.06 s, 0.07 s, 0.07 s, 0.08 s, 0.08 s | none | before the tap | 0.01-0.03 s after the tap (replayed); really ready 1.34 s, 1.52 s, 2.12 s, 2.17 s, 2.18 s, 2.51 s before it (`Tpreready`) |
| final (cf7dfcf + LiveHttp) | warm | 0.21 s, 0.24 s | none | 0.24 s, 0.27 s | 0.84 s, 0.89 s |
| final | cold | 1.04 s | none | 1.08 s | 1.68 s |
| review fixes (6f6e054), `--preopen` | open | 0.06 s, 0.10 s | none | before the tap | 0.02-0.03 s after the tap; really ready 2.09 s, 2.13 s before it |
| review fixes (6f6e054) | warm | 0.20 s | none | 0.25 s | 0.85 s |

One `--preopen` run of 9 (the first after an APK install) had no session ready at the tap: the socket opened 2.15 s
after it and T4 came at 2.75 s; its cause was not found (guess: the first page load after an install is slow). The
`Tpreopen` mark added after it shows later runs start the pre-open 3.0 s before the tap, as soon as Capture is drawn.
About 1 run in 4 on every build, before and after, ended its session after request 1 ("The fake mic is not open, so the
second clip cannot play"); those runs are left out of the table.

Medians after all six fixes: Listening shown 2.97 s to 0.28 s warm, 3.74 s to 0.96 s cold (widget mic, no pre-open),
and 0.06 s when Capture was open first; Gemini ready (T4) 2.97 s to 1.22 s warm, 3.74 s to 1.83 s cold, and before the
tap with pre-open. Fix 5's native socket also cut socket open to setupComplete from 1.5-2 s to 0.6-0.9 s (direct
v1beta `BidiGenerateContent` with the key, against the old `BidiGenerateContentConstrained` with a token; why is a
guess). Earlier medians, fixes 1-4 only: warm Listening shown 2.97 s to 0.45 s; cold 3.74 s to 0.82 s. T4 warm 2.97 s to 2.92 s, cold 3.74 s to
3.35 s: the cached token and the parallel connect take about 0.4-0.5 s off socket open, but Gemini then needs 1.5-2 s
from socket open to `setupComplete` (the ~18 KB setup), which this branch does not change. Cold "Token" stays 0.5 s:
the tap arrives before Capture's own background mint can finish (inferred).

Not latency: every run on both builds counted 2 benign log lines (Chromium seed signature, IME callback) and a
`receiptRight` false on the gauntlet seed (the receipt words check), so `voice-time` exits 1 on both builds. The
emulator's GPU host crashed (`gfxstream ... null ctx` in emulator.log) after 2 to 3 sessions in a row, 3 times;
each relaunch needed the Gemini key typed again. The vault entry `gemini` has a stray leading `i` (54 chars,
starts `iAQ`); `gemini-api` is the working key.

The receipt waits for the idle `turnComplete`, which arrives about 5 s after the first spoken audio.

Round 1's early receipt swap broke the rule that RPM's sentence streams into the live card; round 2 keeps the
live card and saves the batch at the first spoken audio instead, so the change is on screen and durable early.

Found on the way (not latency): Gemini heard "Alma" for "Amma" in 2 of 13 runs; once it rewrote the seeded
"Buy a birthday card for Amma" into "Call Amma" instead of adding a task.

Sessions used this loop: 16 (plus 15 from the earlier Grok run).

## State (2026-10-31, after round 2)

Changed, uncommitted, in this worktree:
- `voice-time` CLI: plain table, words trail (`voice:words` marks), `--warm`, `--store` (default: gauntlet seed,
  restored before every run without wiping prefs, so the Gemini key stays), receipt check that catches extra changes,
  "Stop to change on screen" (`voice:Trow`). Sub-marks `Ttoken0`, `Ttoken1`, `Topen`, `Tsave`.
- `voice-tools.mjs`: `liveSetup(now, tz, {data})` puts the plan in the prompt (<= 40 KB) and drops "Call get_plan first".
- `capture-voice.mjs`: saves the batch at the first spoken audio after a change (durable, one Undo); a later tool call
  replaces the batch; the receipt still swaps in at turn end.
- Java (Grok): `VoiceToken.warm()` HEAD to the Gemini host on Capture open. Not yet built into an APK; gain UNVERIFIED.

Keys: the vault entry `gemini` is refused from the PC ("API key not valid"); `gemini-api` works. The emulator holds
`gemini` and mints fine (maybe an Android-restricted key; guess).

Proposed 10x direction (waiting for the user's yes): phone-native recording from the widget tap, on-device live words,
a fast text model (or the existing text Capture pipeline) on the finished words, instant receipt, Gemini Live optional.
Prototypes running: Terra live-words probe (Gemini streaming transcription, live-transcribe model); Grok text-brain bench
(~/.cache/text-brain/bench.mjs). Not yet: on-device SpeechRecognizer on the real S24 FE.

## Direction (user, 2026-10-31)

Rejected: the local/text-brain design. Kept: Gemini Live as voice and brain; it talks back; the session stays open
without Stop so the user can keep adding things (automatic turn detection; Stop becomes hang-up).
Research running: labs' latency techniques (Grok, ~/.cache/voice-research/labs.md), framework source (LiveKit, Pipecat,
Google samples; Grok, frameworks.md), Gemini Live features with probes (Terra, gemini-live.md).
