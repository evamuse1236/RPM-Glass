import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {bundleOptions} from '../build-companion-assets.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const java = name => read(`app/src/main/java/com/rpm/prototype/${name}.java`);

test('the page may open a socket only to Gemini Live', () => {
  const csp = java('CompanionSurface').match(/Content-Security-Policy",\s*"([^"]+)"/)?.[1]
    ?? java('CompanionSurface').match(/"(default-src[^"]+)"/)?.[1];
  assert.equal(csp, "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src wss://generativelanguage.googleapis.com; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
});

test('the Gemini key lives apart from the OpenRouter key and is redacted', () => {
  for (const name of ['CompanionKey', 'ModelGateway', 'ModelLimits']) assert.doesNotMatch(java(name), /Gemini|GeminiKey/, `${name} must not touch the Gemini key`);
  const key = java('GeminiKey');
  assert.doesNotMatch(key.replace(/\/\*[\s\S]*?\*\//g, ''), /CompanionKey/, 'GeminiKey keeps its own store');
  assert.match(key, /"rpm-gemini-voice"/);
  assert.match(java('Diagnostics'), /GeminiKey\.get\(/, 'diagnostics redacts the stored Gemini key');
  assert.match(java('DiagnosticRedaction'), /AIza/);
  assert.match(java('DiagnosticRedaction'), /AQ\\\\\./, 'diagnostics redacts keys in the newer AQ. format');
  assert.doesNotMatch(read('android-companion/settings.mjs'), /GeminiKey\.get|geminiKey\b(?!\w)/, 'the page sees only hasGeminiKey');
});

test('the phone opens Gemini Live only in Java, with the setup checked before the key is read', () => {
  const live = java('NativeLive');
  assert.match(live, /header\("x-goog-api-key",key\)/);
  assert.doesNotMatch(live, /\?key=|Log\./, 'the key goes in a header and nothing is logged');
  const open = live.slice(live.indexOf('JSONObject open('));
  assert.ok(open.indexOf('VoiceToken.check(rawSetup)') < open.indexOf('keys.call()'), 'the setup is checked before the key is read');
  assert.ok(open.indexOf('VoiceToken.claim(now)') > 0, 'at most one session every GAP_MS');
  assert.match(live, /SENDABLE=Set\.of\("realtimeInput","toolResponse"\)/, 'the page cannot send a setup of its own');
  assert.doesNotMatch(java('VoiceToken'), /auth_tokens|static JSONObject mint\(/, 'no ephemeral token on the phone');
  assert.doesNotMatch(java('CompanionVoice'), /voiceToken/);
  assert.match(java('CompanionActivity'), /case "liveOpen":case "micAccess":voiceWork\.execute\(\(\)->\{BridgeCallRecord log=new BridgeCallRecord\(action,p\);try\{Object result="liveOpen"\.equals\(action\)\?live\.open\(p\.optString\("id",null\),p\.opt\("setup"\),\(\)->GeminiKey\.get\(/);
  assert.match(java('CompanionActivity'), /case "micSettings":case "telegram":result=voice\.invoke\(action,p\)/);
  assert.match(java('CompanionVoice'), /case "telegram":return TelegramBridge\.call\(p,BuildConfig\.TELEGRAM_BRIDGE\);/);
  const page = read('android-companion/capture-voice.mjs');
  assert.match(page, /openLive\?\?=nativeLive\(/, 'phone voice uses the native socket');
  assert.doesNotMatch(page, /voiceToken/);
});

test('the WebView mic is granted only through MicGrant', () => {
  const voice = java('CompanionVoice');
  assert.match(read('app/src/main/AndroidManifest.xml'), /android\.permission\.RECORD_AUDIO/);
  assert.match(read('app/src/main/AndroidManifest.xml'), /android\.permission\.MODIFY_AUDIO_SETTINGS/,
    'the WebView opens no audio source without it: getUserMedia fails with NotReadableError');
  const grants = voice.match(/\.grant\(/g) ?? [];
  assert.equal(grants.length, 2, 'one grant after the check, one after Android says yes');
  assert.match(java('CompanionActivity'), /onPermissionRequest\(PermissionRequest request\)\{voice\.micRequest\(request\);\}/);
  assert.match(voice, /if\(!MicGrant\.allowed\(String\.valueOf\(request\.getOrigin\(\)\),request\.getResources\(\)\)\)\{request\.deny\(\);return;\}/);
  for (const name of fs.readdirSync(path.join(root, 'app/src/main/java/com/rpm/prototype'))) {
    if (name === 'CompanionVoice.java') continue;
    assert.doesNotMatch(java(name.replace(/\.java$/, '')), /PermissionRequest[\s\S]*\.grant\(/, `${name} must not grant WebView permissions`);
  }
});

test('the mic worklet ships as its own allowlisted asset', () => {
  assert.match(java('CompanionSurface'), /"voice-mic-worklet\.js"/);
  assert.match(read('scripts/build-companion-assets.mjs'), /voice-mic-worklet\.js/);
});

test('no shipped companion asset carries a Google API key', async () => {
  const bundle = await build({...bundleOptions, write: false, logLevel: 'silent'});
  const texts = bundle.outputFiles.map(file => [file.path, file.text]);
  const shipped = path.join(root, 'android-companion');
  for (const name of fs.readdirSync(shipped)) if (/\.(html|css|js)$/.test(name)) texts.push([name, fs.readFileSync(path.join(shipped, name), 'utf8')]);
  const built = path.join(root, 'app/src/main/assets/companion');
  if (fs.existsSync(built)) for (const name of fs.readdirSync(built, {recursive: true})) {
    const file = path.join(built, name);
    if (fs.statSync(file).isFile()) texts.push([file, fs.readFileSync(file, 'latin1')]);
  }
  for (const [name, text] of texts) assert.doesNotMatch(text, /AIza[0-9A-Za-z_-]{20,}|\bAQ\.[0-9A-Za-z_-]{20,}/, `${name} contains a Google API key`);
});

test('the mic permission prompt does not stop the ramble that asked for it', () => {
  const pause = java('CompanionActivity').match(/protected void onPause\(\)\{([^\n]*)/)?.[1] ?? '';
  assert.match(pause, /!voice\.asking\(\)[^;]*rpmVoiceBackground/, 'onPause skips the background stop while Android asks for the mic');
  assert.match(java('CompanionVoice'), /boolean asking\(\)\{return pendingMic!=null;\}/);
});

test('voice starts cold without polling, decrypting or waiting on the shared pool', () => {
  const keyHas = java('GeminiKey').match(/static boolean has\(Context c\)\{([^\n]*)\}/)?.[1] ?? '';
  assert.match(keyHas, /\.contains\(PREF\)/, 'GeminiKey.has checks the preference');
  assert.doesNotMatch(keyHas, /get\(|Cipher/, 'GeminiKey.has never decrypts');
  const activity = java('CompanionActivity');
  assert.match(activity, /voiceWork=Executors\.newSingleThreadExecutor\(\)/, 'voice has its own thread');
  assert.match(activity, /case "liveOpen":case "micAccess":voiceWork\.execute/, 'the session opens off the shared pool');
  assert.match(activity, /voiceWork\.execute\(VoiceToken::warm\)/, 'the Gemini warm-up runs on the voice thread');
  assert.match(activity, /voiceWork\.shutdown\(\)/);
  const capture = read('android-companion/capture-app.mjs');
  assert.doesNotMatch(capture, /rpmStartVoice\(tries/, 'no 200 ms poll');
  assert.match(capture, /startVoiceWhenReady\(\)/, 'a waiting voice tap starts when Capture is ready');
});

test('a widget voice tap that waits expires after 5 s and when Capture is hidden', () => {
  const capture = read('android-companion/capture-app.mjs');
  assert.match(capture, /VOICE_WAIT_MS=5000/);
  assert.match(capture, /Date\.now\(\)-voiceWaiting>VOICE_WAIT_MS/);
  assert.match(capture, /visibilityState==='hidden'\)voiceWaiting=0/);
});

test('Capture listens on open from the launcher or planner with a Gemini key, never from the typing bar', () => {
  const activity = java('CompanionActivity');
  assert.match(activity, /static String arrival\(String action\)\{return "com\.rpm\.widget\.capture"\.equals\(action\)\?"type":"open";\}/);
  assert.match(activity, /window\.rpmCaptureArrived/);
  const capture = read('android-companion/capture-app.mjs');
  assert.match(capture, /if\(arrival==='type'\)\{arrival=null;composer\.mode\('type'\);return;\}/);
  assert.match(capture, /if\(!platform\.hasGeminiKey\?\.\(\)\)\{composer\.mode\('type'\);return;\}/);
  assert.match(capture, /arrival=null;composer\.mode\('voice'\);voiceWaiting=Date\.now\(\);startVoiceWhenReady\(\);/);
  assert.match(activity, /static boolean opensListening\(String kind,boolean hasKey\)\{return "open"\.equals\(kind\)&&hasKey;\}/);
  assert.match(activity, /if\(!opensListening\(kind,GeminiKey\.has\(this\)\)\)openKeyboard\(\);/, 'a listening open shows no keyboard');
  assert.match(capture, /voiceMode\.captureOpened\(\)/);
});
