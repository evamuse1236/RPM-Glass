# Voice mode (Gemini Live)

The user talks; Gemini Live changes the plan through tools. Three places: the phone's Capture sheet (opened by the home widget's mic and by a tap on the round button beside the planner's tab bar), and the website's Capture. Approved after the `npm run ramble` prototype (2026-10-27).

## Changed 2026-10-31: the phone keeps the line open

The contract is `docs/voice-always-on.md`. On the phone (`startVoice({continuous: true})`), this page's one-press ramble no longer applies:

- One Live session stays open from the mic tap until the user hangs up, Capture is hidden, or 20 s of quiet. Gemini ends each request itself (`automaticActivityDetection` on, `END_SENSITIVITY_HIGH`, `silenceDurationMs: 500`); there is no Stop, no `activityStart`/`activityEnd` and no 2 min talk limit. `VoiceToken.check` accepts that one detection setting or manual turns, nothing else.
- Each request is its own ramble with its own capture, batch and Undo, saved with its words in one save on its final idle `turnComplete` (`serverContent.interactionStatus` not `IN_PROGRESS`). The next request's working copy is cloned from the store after that save; its tool calls wait for it. A `toolCallCancellation` drops the named calls' ops. The early save at the first spoken audio is gone.
- The orb is "Hang up". A tap while RPM speaks only cuts the speech; the next tap hangs up. Hang-up, Capture hidden and quiet save the request in progress first.
- Uplink audio is dropped while RPM's voice plays (echo); `interrupted` clears the speaker queue.
- Each saved request plays a short Web Audio tone and gets its own receipt above the live card. Discard shows only while that ramble is the newest change (`voice.canUndo`).
- `goAway` or a dropped socket saves the request in progress, waits 3 s, and opens a new session from the current store. Old audio is never sent again.
- Speech with no tool call and no answer before quiet ends shows "Didn’t catch that. Try again."

The website keeps the one-press ramble below, unchanged. Tests: `android-companion/voice-open-line.test.mjs`. Timing: `rpmctl voice-time --session two`.

## Changed 2026-12-02: Capture listens on open (Scribble, approved by Vishwajit)

Opened from the launcher or the planner with a Gemini key, Capture now starts the call at once in voice mode (no keyboard): `preopenVoice()` in `capture-app.mjs` starts the call instead of only pre-opening it, and `CompanionActivity.opensListening` skips the keyboard. The widget's typing bar, no key, or an unsent draft in the field opens for typing with no session. The keyboard switch hangs up. The pre-open below still exists (`voiceMode.preopen()`) but the open path no longer uses it.

## Changed 2026-12-01: Capture pre-opens the session (approved by Vishwajit)

When Capture opens from the launcher or the planner and a Gemini key exists, the page asks Java to open the Live
session and send the setup right away (`voiceMode.preopen()`); nothing goes up (no audio, no `realtimeInput`) until the
voice tap, which adopts the session already ready. Java tells the page how Capture opened (`window.rpmCaptureArrived`):
the widget's Capture bar (`com.rpm.widget.capture`) is for typing and never pre-opens; the widget mic starts the call at
once. A pre-opened session with no tap closes after 20 s (`MAX_PREOPEN_MS`) and when Capture is hidden, and Capture does
not pre-open again until it opens again. If the plan, voice, persona or Telegram link changed before the tap, the tap
closes it and opens a fresh one. Measured on the emulator (`rpmctl voice-time --preopen`, `docs/voice-latency-loop.md`):
Gemini ready 2.1-2.5 s before the tap; Listening 0.05-0.08 s after it.

### What a pre-open can cost

Prices from https://aistudio.google.com/docs/pricing (redirected from https://ai.google.dev/gemini-api/docs/pricing),
read 2026-12-01, row "Gemini 3.8 Live, Gemini 3.8 Live Extended Thinking, and Gemini 3.1 Flash Live Preview": input
$0.75 per 1M text tokens, $3.00 per 1M audio tokens (or $0.005/min); output $4.50 text, $12.00 audio (or $0.018/min).
The page does not say whether a session's setup is billed when no turn happens, and states no per-session or per-minute
session fee; neither do the Live API session-management pages.

- No audio goes up and Gemini says nothing before the tap, so a pre-open adds no audio tokens (inferred from the code:
  nothing is sent after the setup).
- Worst case, if the setup is billed as input text on open: the measured setup is 18,119 bytes (11,181 characters of
  prompt on the gauntlet seed), about 4,500 text tokens at ~4 characters a token (inferred), so about $0.0034 per
  pre-open, or about $1 a month at 10 Capture opens a day (inferred). Pre-opens that turn into a call cost nothing
  extra: the call needed that setup anyway.
- Measured on the emulator: an untapped pre-open's connection is gone 25 s after Capture opens (the warm-up connection
  of a typing-bar open is still there at 25 s).

## Facts this design rests on (measured 2026-10-27)

- `gemini-3.8-live` over `BidiGenerateContent`: audio out only (`TEXT` closes with 1007), manual activity detection, tools as `functionDeclarations` with `parametersJsonSchema`. 5 of 5 changes right on a 21 s ramble; first change 2.3 to 2.8 s after stop.
- Short-lived tokens work: `POST v1alpha/auth_tokens` with `bidiGenerateContentSetup` locks the model and setup; the socket opens on `BidiGenerateContentConstrained?access_token=` with no key (probe in `scripts/ramble/probe.mjs`).
- The prototype's silent reply was ours, not Gemini's: the take ended at the turn that answered `finish`, and the spoken sentence (about 290 KB of audio) arrived 1 s later. Without `finish` the reply arrives in the next turn, which has no tool call.

## Key handling

Every surface uses the same browser client (`voice-client.mjs`) with a one-use token that locks model, prompt and tools. Only the token's source differs.

| Surface | Who holds the key | Token source |
|---|---|---|
| Phone (Capture, widget, planner) | Java, in its own encrypted preference (`GeminiKey`), pasted in Settings. It is not a `CompanionKey.Service`, so the model gateway can never send it to another service. | No token (changed 2026-12-01). Bridge action `liveOpen` sends the setup; Java (`NativeLive`) runs `VoiceToken.check`, forces the model name, opens `v1beta ... BidiGenerateContent` with OkHttp and the key in the `x-goog-api-key` header, and sends the setup itself. Server messages reach the page through `window.rpmLive`; the page sends audio and tool answers with `RpmNative.liveSend`, and Java refuses any other message (a second `setup` included). At most one session every `VoiceToken.GAP_MS`. The WebView grants only audio capture, only to `https://rpm.local`, only after Android's `RECORD_AUDIO` permission. |
| Website | Convex env `GEMINI_API_KEY` | `POST /v1/web/voice-token` (browser auth like the other `/v1/web` routes, its own quota of 30 an hour). The server builds the setup itself from the request's time zone. |

The key never reaches page code. `npm test` greps built assets for the key prefix `AIza`. On the website a token opens one session within a minute and lasts ten.

Why the phone moved off tokens (2026-12-01, approved by Vishwajit): the mint was a REST round trip before every session (0.4-0.5 s on the emulator, `docs/voice-latency-loop.md`). OkHttp is 5.x. Voice has its own client (`LiveHttp`, `fastFallback(true)`, HTTP/1.1), apart from Capture's `ModelHttpClient`, so Capture AI's calls are unchanged; `VoiceToken.warm()` opens TLS to the Live host on that pool, so the socket upgrade can reuse it. The mic stays in the page (`getUserMedia` and the AudioWorklet): connect start to first mic frame measured 0.09-0.23 s, so native `AudioRecord` could save at most about that, inside run-to-run noise, and the fake-mic timing harness would be lost.

## Shared core (`android-companion/voice/`)

Pure modules, used by the phone page, the website and the ramble prototype:

- `voice-tools.mjs`: the tool list, the system prompt, `planView(data)` and `toolOps(data, name, args)`, which turns one call into planner ops. Every op is an existing `editPlan` op.
- `voice-client.mjs`: mic (`getUserMedia`, a 16 kHz AudioWorklet), socket and the 24 kHz reply. Limits: 10 s to connect, 2 min of talk, 30 s to answer after stop.
- `voice-turn.mjs`: one ramble. It takes server messages and returns client messages, applies each tool call to a working copy at once (so the answer carries real ids), and ends on the first finished turn with no tool call. It returns `{heard, said, ops, uuids, changes, failed}`.

### Tools

| Tool | Op |
|---|---|
| `get_plan` | none; tasks, Blocks, Projects (with `goalId`), Goals (with `areaId`, year), Areas with ids, priorities and purposes |
| `save_task` (add or change; `done` completes, `done:false` reopens; a time replaces the day and a day replaces the time) | `saveTask`, `reopenTask` |
| `delete_task` | `archiveTask` (Trash, restorable) |
| `move_task` (to a Block or the Inbox, optional before) | `moveTask` |
| `order_block` (task ids in priority order) | `saveTask` with `priority` per task, so a replay never needs the whole Block |
| `save_block` (title = result, purpose, Project) | `saveEntity` blocks |
| `delete_block` (its tasks go to the Inbox) | `removeEntity` blocks |
| `save_project` (title, purpose, `goalId`) | `saveEntity` projects |
| `save_goal` (title, purpose, `areaId`, year; a new Goal is yearly, this year) | `saveEntity` goals |
| `save_area` (title, purpose, rating) | `saveEntity` areas |
| `delete_project`, `delete_goal`, `delete_area` | `removeEntity` (Blocks, Projects or Goals stay, unlinked) |

"Add a Block to a Project" is `save_block` with `projectId`; "remove it" sets `projectId: null`. A Block reaches an Area through Project, then Goal, then Area (decided 2026-10-28: no direct link). "Put X in Health" links its Project to a Goal of Health with `save_project goalId`, and adds a yearly Goal first when Health has none this year; a Block with no Project goes into a fitting Project or a new one. The model says what it chose. Blocks have no saved order (decided 2026-10-28): the planner lists them by deadline, so "prioritize a Block" means the order of its tasks (`order_block`) or its Musts, and a request to move a Block itself changes nothing and gets that explanation out loud. Removing a task is always Trash, never a hard delete.

`finish` and `keep_note` are dropped. The phone's mic stops and the ramble is saved when Capture goes to the background. the reply is the spoken sentence, and an idea that is not a task becomes a task only if asked; otherwise the model says so out loud.

### One ramble, one batch, one Undo

A ramble is one press of the mic: start, talk, stop, and the model's answer.

1. Each tool call runs on a working copy inside `withIds`, so new Block, Project and Area ids are recorded, and the answer carries real ids. A new session opens for every press, so no old id carries over.
2. As soon as the model starts answering (the transcript is complete), the words are saved in `intentV2.captures[id]` with `source: 'voice'` and `status: 'captured'`.
3. When the turn ends, one save holds the words' final status and one `batch` op with every change. The capture keeps `voice.undoEvent`, the batch's last planner event. It also keeps `voice.calls`, the last 20 tool calls with their args and result or refusal error, and `reply` holds what the model said, so a wrong turn shows why. Key-like fields are dropped, text is cut to 200 characters and passed through `redactText`. Nothing on screen reads `calls`.
4. The ramble's Undo (Discard on the phone) works only while that event is the newest planner change; otherwise it says to undo in the planner. Undo never touches the words. After Capture closes and opens again, History lists the ramble with its changes and offers Discard while it is still the newest change (`rambleUndoable`, decided 2026-10-28).
5. If the batch fails, the socket drops, or a replay on newer data would give a new task a different id than the model was told, no change is saved and the words stay with `lastError` (with the turn's `calls` and `reply` when it made any), so Capture's Retry reads them as text.
6. A save that meets a newer version reloads and replays the batch with the same ids (`retryOnChange`).

The website does the same through one `plan` command holding the batch (its Undo is that command's server inverse). It saves the words with a `capture` command whose `args.source` is `voice`; the contract allows it and the server saves it without scheduling the text model (cloud test). The mic stays off while an earlier change is still unsent (`pendingIds`), so a ramble never meets the WAITING refusal.

## UI states (Capture on phone and website)

| State | Shows |
|---|---|
| `connecting` | mic button busy |
| `listening` | pulsing mic, "Listening", the words heard so far; tap the mic or Done to stop. Gemini sends its transcript only after Stop (measured 2026-10-28, `scripts/ramble/transcript-timing.mjs`), so the website shows the browser's own interim words (`web/app/live-words.mjs`) until Gemini's words replace them; only Gemini's are saved. The phone shows no live words (decided 2026-10-28). |
| `working` | "Saving your changes"; each change appears as a row as its tool call lands |
| `done` | receipt card: one row per change with its icon, the spoken sentence, and Undo |
| `failed` | "Your words are saved." with Retry (text Capture) |
| `no-mic` | "Allow the microphone to talk to RPM." with a Settings button; typing still works |
| `no-key` | Phone: falls back to the system dictation as today. Website: the mic is hidden. |

The home widget's mic opens Capture already listening (`com.rpm.widget.voice` already calls `rpmStartVoice`). A tap on the round button beside the planner's tab bar opens the same Capture; its mic is the same button.

## Added 2026-11-01: voice and persona (phone only)

Settings → Account & backup has two rows under the Gemini key:

- **Voice**: Gemini default, or one of 8 prebuilt Live voices, each with Google's one-word feel (`VOICES` in `voice-tools.mjs`). `liveSetup` adds `generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName` only for a name on that list.
- **Persona**: free text, collapsed to one line and cut at 300 characters (`personaText`). It goes at the end of the system prompt as `Persona: speak as …`, then a line that says the rules above always win. It changes tone and wording only.

Both live in the phone's WebView storage (`rpm-voice:name`, `rpm-voice:persona`, `voice-choice.mjs`); Capture reads them each time voice mode starts. Settings do not sync, so the website keeps Gemini's default voice and no persona.

`VoiceToken.check` allows in `generationConfig` only `responseModalities` and that one voice-name path. Gemini Live has no cloned or custom voice of the user, so the app does not offer one.

## Out of scope

Calendar events, habits (water, meals), review steps. A saved order of Blocks (they sort by deadline). Hands-free activity detection. A spoken answer to a question without a new press.

## Verification

- Core: unit tests for `toolOps`, folding, one-batch Undo, words kept on failure, replay with the same ids.
- Live eval: `node scripts/ramble/probe.mjs <wav>` runs a recording through Live with the shared core and prints the changes; recordings for each tool family.
- Phone: `verify-rpm-glass` drive with a recorded ramble fed to the emulator mic, at `display phone`; read back with `rpmctl state`. The real widget and Samsung behavior are UNVERIFIED.
- Website: a browser drive with a fake mic stream from a recording; the planner shows the changes; one Undo reverts them.
