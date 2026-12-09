import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { lintRepo, lintSource, repoRoot } from './lint-custom.mjs';

test('catches stray debugger, console.debug/trace, eval, and .only tests with actionable fixes', () => {
  const src = [
    'debugger;',
    'console.debug("noise");',
    'console.trace("stack");',
    'eval("1 + 1");',
    'test.only("focused", () => {});',
  ].join('\n');
  const found = lintSource('android-companion/sample.test.mjs', src);
  assert.deepEqual(
    found.map((v) => v.rule),
    ['no-debugger', 'no-console-debug', 'no-console-debug', 'no-eval', 'no-only-tests'],
  );
  for (const v of found) assert.match(v.message, /Fix:/);
});

test('bans blocking browser dialogs in UI files only, and hardcoded Google keys in non-test files only', () => {
  const uiFound = lintSource('web/app/panel.mjs', 'alert("hi");\nconst k = "AIzaSyD1234567890abcdefghijk";\n');
  assert.deepEqual(
    uiFound.map((v) => v.rule),
    ['no-browser-dialog', 'no-hardcoded-google-key'],
  );

  // CLI helper prompt() and test redaction fixtures are allowed.
  assert.deepEqual(lintSource('cli/rpm.mjs', 'prompt("Enter: ");\n'), []);
  assert.deepEqual(lintSource('web/build.test.mjs', 'const fake = "AIzaSyD1234567890abcdefghijk";\n'), []);
});

test('honors line-scoped lint-allow comments', () => {
  const src = 'console.debug("intentional"); // lint-allow no-console-debug: diagnostic test\n';
  assert.deepEqual(lintSource('scripts/example.mjs', src), []);
});

test('catches workaround/hack comments and commented-out code blocks with actionable fixes', () => {
  const src = [
    '// hack: retry once because state was stale',
    '// workaround for missing lock',
    '// temporary fix until next release',
    '// const oldValue = computeLegacy(input);',
    '// return oldValue + 1;',
    'const ok = "// hack: inside string literal is ignored";',
  ].join('\n');
  const found = lintSource('scripts/sample.mjs', src);
  assert.deepEqual(
    found.map((v) => [v.rule, v.line]),
    [
      ['no-workaround-or-dead-comment', 1],
      ['no-workaround-or-dead-comment', 2],
      ['no-workaround-or-dead-comment', 3],
      ['no-workaround-or-dead-comment', 4],
    ],
  );
  for (const v of found) assert.match(v.message, /Fix:/);
});

test('CLI exits non-zero when a temp directory contains a lint violation', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'rpm-lint-test-'));
  try {
    writeFileSync(path.join(dir, 'bad.mjs'), 'debugger;\n', 'utf8');
    let failed = false;
    try {
      execFileSync(process.execPath, [path.join(repoRoot, 'scripts/lint-custom.mjs'), '--root', dir], {
        stdio: 'pipe',
        encoding: 'utf8',
      });
    } catch (err) {
      failed = err.status === 1 && /lint no-debugger: bad\.mjs:1/.test(err.stderr);
    }
    assert.ok(failed, 'lint-custom.mjs CLI must exit 1 and report the violation');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the entire RPM-Glass repository passes custom static lint with zero violations', () => {
  const { filesCount, violations } = lintRepo(repoRoot);
  assert.ok(filesCount > 100, `expected >100 JS/TS files, saw ${filesCount}`);
  assert.deepEqual(violations, []);
});
