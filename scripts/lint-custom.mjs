// Custom static AST linter for RPM-Glass JS/TS parts with actionable fix-it diagnostics.
// Uses the installed TypeScript parser (zero extra dependencies).
//
//   node scripts/lint-custom.mjs
//   node scripts/lint-custom.mjs --root <dir>
//
// Escape hatch on a specific line: `// lint-allow <rule-id>: <reason>`
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jsFile = /\.(?:ts|tsx|mts|mjs|js|cjs)$/;
const ignoredPrefixes = ['.claude/worktrees/', 'convex/_generated/', 'web/dist/', 'web/dist-site/', 'docs/', 'node_modules/'];
const uiPrefixes = ['android-companion/', 'web/app/', 'chat-prototype/', 'playground/'];

const GOOGLE_API_KEY_RE = /AIza[0-9A-Za-z_-]{20,}/;
const WORKAROUND_COMMENT_RE = /(?:^|[\s/*])(?:hack\s*:|workaround\b|temp(?:orary)?\s+fix\b|kludge\b)/i;
const COMMENTED_CODE_LINE_RE =
  /^(?:(?:export\s+)?(?:async\s+)?(?:const|let|var|function|class|import|return|throw|await)\b|(?:if|else\s+if|for|while|switch|catch)\s*\(|}\s*(?:else|catch|finally)\b|[A-Za-z_$][\w$.]*\s*\([^)]*\)\s*;)/;

/**
 * Inspects a single JS/TS source string and returns actionable violation messages.
 * @param {string} file Repo-relative path
 * @param {string} text File contents
 * @returns {Array<{ rule: string, file: string, line: number, message: string }>}
 */
export function lintSource(file, text) {
  const lines = text.split(/\r?\n/);
  const violations = [];
  const allowed = (rule, line) => (lines[line - 1] ?? '').includes(`lint-allow ${rule}:`);
  const push = (rule, line, reason, fix) => {
    if (allowed(rule, line)) return;
    violations.push({
      rule,
      file,
      line,
      message: `lint ${rule}: ${file}:${line}: ${reason}\n  Fix: ${fix}`,
    });
  };

  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const inUi = uiPrefixes.some((prefix) => file.startsWith(prefix));
  const isTest = /\.test\.[^/]+$/.test(file);

  const visit = (node) => {
    if (node.kind === ts.SyntaxKind.DebuggerStatement) {
      push('no-debugger', lineOf(node), 'stray debugger statement left in source.', 'Remove the debugger statement before committing.');
    } else if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if (ts.isIdentifier(expr) && expr.text === 'eval') {
        push('no-eval', lineOf(node), 'eval() is forbidden (CompanionSurface.CSP blocks unsafe-eval).', 'Replace eval() with explicit parsing or structured dispatch.');
      } else if (inUi && !isTest && ts.isIdentifier(expr) && ['alert', 'confirm', 'prompt'].includes(expr.text)) {
        push(
          'no-browser-dialog',
          lineOf(node),
          `blocking browser dialog ${expr.text}() breaks mobile/WebView UX.`,
          'Use an in-app sheet, snackbar, or modal instead.',
        );
      } else if (ts.isPropertyAccessExpression(expr)) {
        if (ts.isIdentifier(expr.expression) && expr.expression.text === 'console' && ['debug', 'trace'].includes(expr.name.text)) {
          push(
            'no-console-debug',
            lineOf(node),
            `stray console.${expr.name.text}() call left in source.`,
            'Remove the debug log or route it through structured diagnostics.',
          );
        } else if (expr.name.text === 'only' && ts.isIdentifier(expr.expression) && ['test', 'it', 'describe'].includes(expr.expression.text)) {
          push(
            'no-only-tests',
            lineOf(node),
            `${expr.expression.text}.only() silently skips the rest of the test suite.`,
            'Remove .only so every test runs in CI.',
          );
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  if (!isTest) {
    lines.forEach((line, index) => {
      if (GOOGLE_API_KEY_RE.test(line)) {
        push(
          'no-hardcoded-google-key',
          index + 1,
          'hardcoded Google API key pattern (AIza...) detected in non-test source.',
          'Keep API keys out of source files; use the Java key store or server-minted voice tokens.',
        );
      }
    });
  }

  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text);
  let deadCodeStartLine = 0;
  let deadCodePrevLine = 0;
  let deadCodeRun = 0;
  let deadCodeReported = false;
  const resetDeadCodeRun = () => {
    deadCodeStartLine = 0;
    deadCodePrevLine = 0;
    deadCodeRun = 0;
    deadCodeReported = false;
  };

  for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia) {
      const startPos = scanner.getTokenPos();
      const line = sf.getLineAndCharacterOfPosition(startPos).line + 1;
      const body = scanner.getTokenText().slice(2).trim();
      if (WORKAROUND_COMMENT_RE.test(body)) {
        push(
          'no-workaround-or-dead-comment',
          line,
          'workaround/hack comment indicates unaddressed technical debt.',
          'Fix the root cause instead of leaving a workaround/hack comment, or encode the constraint as a type, assertion, or test.',
        );
      }
      if (COMMENTED_CODE_LINE_RE.test(body)) {
        if (deadCodeRun > 0 && line === deadCodePrevLine + 1) {
          deadCodeRun += 1;
          deadCodePrevLine = line;
          if (deadCodeRun === 2 && !deadCodeReported) {
            deadCodeReported = true;
            push(
              'no-workaround-or-dead-comment',
              deadCodeStartLine,
              'commented-out code block left in source.',
              'Delete commented-out code; git history preserves prior implementations.',
            );
          }
        } else {
          deadCodeStartLine = line;
          deadCodePrevLine = line;
          deadCodeRun = 1;
          deadCodeReported = false;
        }
      } else {
        resetDeadCodeRun();
      }
    } else if (token === ts.SyntaxKind.MultiLineCommentTrivia) {
      resetDeadCodeRun();
      const startPos = scanner.getTokenPos();
      const startLine = sf.getLineAndCharacterOfPosition(startPos).line + 1;
      const rawLines = scanner.getTokenText().slice(2, -2).split(/\r?\n/);
      let blockCodeRun = 0;
      let blockCodeReported = false;
      rawLines.forEach((rawLine, idx) => {
        const line = startLine + idx;
        const body = rawLine.replace(/^\s*\*?\s*/, '').trim();
        if (WORKAROUND_COMMENT_RE.test(body)) {
          push(
            'no-workaround-or-dead-comment',
            line,
            'workaround/hack comment indicates unaddressed technical debt.',
            'Fix the root cause instead of leaving a workaround/hack comment, or encode the constraint as a type, assertion, or test.',
          );
        }
        if (COMMENTED_CODE_LINE_RE.test(body)) {
          blockCodeRun += 1;
          if (blockCodeRun === 2 && !blockCodeReported) {
            blockCodeReported = true;
            push(
              'no-workaround-or-dead-comment',
              line - 1,
              'commented-out code block left in source.',
              'Delete commented-out code; git history preserves prior implementations.',
            );
          }
        } else {
          blockCodeRun = 0;
        }
      });
    } else if (token !== ts.SyntaxKind.WhitespaceTrivia && token !== ts.SyntaxKind.NewLineTrivia) {
      resetDeadCodeRun();
    }
  }

  return violations;
}

function listJsFiles(root) {
  if (existsSync(path.join(root, '.git'))) {
    return execFileSync('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter((file) => {
        if (!file || !jsFile.test(file) || ignoredPrefixes.some((prefix) => file.startsWith(prefix))) return false;
        const full = path.join(root, file);
        return existsSync(full) && statSync(full).isFile();
      });
  }
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        if (!ignoredPrefixes.some((prefix) => `${rel}/`.startsWith(prefix))) walk(full);
      } else if (jsFile.test(rel)) {
        found.push(rel);
      }
    }
  };
  walk(root);
  return found;
}

export function lintRepo(root = repoRoot) {
  const files = listJsFiles(root);
  const violations = [];
  for (const file of files) {
    const text = readFileSync(path.join(root, file), 'utf8');
    violations.push(...lintSource(file, text));
  }
  return { filesCount: files.length, violations };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootArg = process.argv.indexOf('--root');
  const root = path.resolve(rootArg > 0 ? process.argv[rootArg + 1] : repoRoot);
  const { filesCount, violations } = lintRepo(root);
  if (violations.length) {
    console.error(`lint-custom: FAILED (${violations.length} violation(s) across ${filesCount} files)\n`);
    for (const v of violations) console.error(`${v.message}\n`);
    process.exit(1);
  }
  console.log(`lint-custom: ok (${filesCount} JS/TS files checked, 0 violations)`);
}
