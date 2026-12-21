// The parts of RPM-Glass and the boundaries between them. parts.json is the single
// source of truth; this file reads it, scans code references across parts, and verifies
// docs/RULES.md and docs/FEATURES.md stay aligned with the real repository.
//
//   node scripts/parts.mjs              boundary + docs scan only
//   node scripts/parts.mjs <part>       scan, core checks, then that part's checks
//   node scripts/parts.mjs --all        scan, then every part's checks, each command once
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const codeFile = /\.(?:ts|tsx|mts|mjs|js|cjs|py|sh|java)$/;
const jsFile = /\.(?:ts|tsx|mts|mjs|js|cjs)$/;
const ignoredPrefixes = ['.claude/worktrees/', 'convex/_generated/', 'web/dist/', 'web/dist-site/'];

/** @typedef {{ name: string, title: string, roots: string[], published: string[], check: string[], rules?: string }} Part */
/** @typedef {{ roots: string[], check: string[] }} Glue */
/** @typedef {{ parts: Part[], glue: Glue }} Registry */
/** @typedef {{ line: number, kind: 'import' | 'url' | 'path', to: string }} Reference */
/** @typedef {{ from: string, line: number, kind: Reference['kind'] | 'unowned', to: string, owner?: string, message: string }} Violation */

const partFields = new Set(['name', 'title', 'roots', 'published', 'check', 'rules']);

const within = (file, root) => (root.endsWith('/') ? file.startsWith(root) || file === root.slice(0, -1) : file === root);

/** Reads parts.json and rejects a registry the scan could not trust. */
export function parseRegistry(source, exists = () => true) {
  const raw = JSON.parse(source);
  const problems = [];
  const glue = { roots: raw.glue?.roots ?? [], check: raw.glue?.check ?? [] };
  const parts = (raw.parts ?? []).map((part) => ({ roots: [], published: [], check: [], ...part }));
  const names = new Set();
  for (const part of parts) {
    if (!/^[a-z]+$/.test(part.name ?? '')) problems.push(`a part needs a lowercase name (${JSON.stringify(part.name)})`);
    if (names.has(part.name)) problems.push(`part "${part.name}" is listed twice`);
    names.add(part.name);
    for (const field of Object.keys(part)) {
      if (!partFields.has(field)) {
        problems.push(`part "${part.name}": unknown field "${field}"; fix crossings by moving shared code into core or publishing an entrypoint`);
      }
    }
    for (const field of ['roots', 'published', 'check']) {
      if (!Array.isArray(part[field])) problems.push(`part "${part.name}": ${field} must be a list`);
    }
    if (!part.roots.length) problems.push(`part "${part.name}" owns no roots`);
    for (const published of part.published) {
      if (!part.roots.some((root) => within(published, root))) problems.push(`part "${part.name}" publishes ${published}, which it does not own`);
      if (!exists(published)) problems.push(`part "${part.name}" publishes ${published}, which does not exist`);
    }
  }
  if (!names.has('core')) problems.push('there must be a part named "core"');
  const owners = [
    ...parts.flatMap((part) => part.roots.map((root) => [root, part.name])),
    ...glue.roots.map((root) => [root, 'glue']),
  ];
  owners.forEach(([a, ownerA], i) => {
    owners.forEach(([b, ownerB], j) => {
      const same = a.replace(/\/$/, '') === b.replace(/\/$/, '');
      if ((same && i < j) || (!same && a.endsWith('/') && b.startsWith(a))) {
        problems.push(`${b} (${ownerB}) sits inside ${a} (${ownerA}); roots must not overlap`);
      }
    });
  });
  if (problems.length) throw new Error(`parts.json is not valid:\n  ${problems.join('\n  ')}`);
  return { parts, glue };
}

/** The part that owns a repo-relative file, "glue", or null. */
export function ownerOf(registry, file) {
  if (registry.glue.roots.some((root) => within(file, root))) return 'glue';
  return registry.parts.find((part) => part.roots.some((root) => within(file, root)))?.name ?? null;
}

const pathToken = /(?:\.{1,2}\/)*[\w@.*-]+(?:\/[\w@.*-]*)+/g;

function namedPaths(file, text) {
  return [...text.replace(/\\+/g, '/').matchAll(pathToken)].map(([token]) =>
    token.startsWith('../') ? path.posix.join(path.posix.dirname(file), token) : path.posix.normalize(token),
  );
}

function scanJs(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const refs = [];
  const done = new Set();
  const lineOf = (node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const literal = (node) => node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node));
  const relative = (node, kind) => {
    done.add(node);
    if (node.text.startsWith('.')) refs.push({ line: lineOf(node), kind, to: path.posix.join(path.posix.dirname(file), node.text) });
    else if (node.text.startsWith('@/')) refs.push({ line: lineOf(node), kind, to: path.posix.normalize(node.text.slice(2)) });
  };
  const isUrl = (node) =>
    node &&
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'URL' &&
    literal(node.arguments?.[0]) &&
    node.arguments[1]?.getText(source) === 'import.meta.url';
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && literal(node.moduleSpecifier)) {
      relative(node.moduleSpecifier, 'import');
    } else if (ts.isExternalModuleReference(node) && literal(node.expression)) {
      relative(node.expression, 'import');
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && literal(node.argument.literal)) {
      relative(node.argument.literal, 'import');
    } else if (ts.isCallExpression(node)) {
      const [first] = node.arguments;
      const callee = node.expression;
      const importing = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require');
      if (importing && literal(first)) relative(first, 'import');
      else if (importing && isUrl(first)) relative(first.arguments[0], 'import');
      else if (ts.isPropertyAccessExpression(callee) && ['join', 'resolve'].includes(callee.name.text)) {
        let run = [];
        const flush = () => {
          const joined = run.map((part) => part.text).join('/');
          if (run.length > 1) {
            refs.push({
              line: lineOf(run[0]),
              kind: 'path',
              to: joined.startsWith('.') ? path.posix.join(path.posix.dirname(file), joined) : path.posix.normalize(joined),
            });
            run.forEach((part) => done.add(part));
          }
          run = [];
        };
        for (const argument of node.arguments) {
          if (literal(argument)) run.push(argument);
          else flush();
        }
        flush();
      }
    } else if (isUrl(node) && !done.has(node.arguments[0])) {
      relative(node.arguments[0], 'url');
    }
    if (!done.has(node) && (literal(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))) {
      for (const to of namedPaths(file, node.text)) refs.push({ line: lineOf(node), kind: 'path', to });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return refs;
}

const commentLine = { py: /^\s*#/, sh: /^\s*#/, java: /^\s*\/\// };
const quoted = /(["'])((?:\\.|(?!\1).)*)\1/g;

function scanScript(file, text) {
  const ext = file.split('.').pop();
  const comment = commentLine[ext] ?? /$^/;
  let code = text;
  if (file.endsWith('.py')) code = text.replace(/("""|''')[\s\S]*?\1/g, (doc) => doc.replace(/[^\n]/g, ' '));
  else if (file.endsWith('.java')) code = text.replace(/\/\*[\s\S]*?\*\//g, (doc) => doc.replace(/[^\n]/g, ' '));
  return code.split(/\r?\n/).flatMap((line, index) => {
    if (comment.test(line)) return [];
    const strings = [...line.matchAll(quoted)];
    return strings.flatMap((match) => namedPaths(file, match[2]).map((to) => ({ line: index + 1, kind: 'path', to })));
  });
}

/** Every reference a code file makes to a repo path: imports, new URL(..., import.meta.url), and quoted paths. */
export function scanSource(file, text) {
  return jsFile.test(file) ? scanJs(file, text) : scanScript(file, text);
}

const isPublished = (part, file) => part.published.some((entry) => within(file, entry));

/**
 * Every boundary the given files break.
 * - Every code file must belong to a part or glue.
 * - A part may import/reference its own files, core, or another part's explicitly published files.
 * - A part may never import glue.
 */
export function findViolations(registry, files, tracked = files.map(({ file }) => file)) {
  const parts = new Map(registry.parts.map((part) => [part.name, part]));
  const inRepo = new Set(tracked.flatMap((file) => file.split('/').map((_, index, segments) => segments.slice(0, index + 1).join('/'))));
  const found = [];
  for (const { file, text } of files) {
    const from = ownerOf(registry, file);
    if (!from) {
      found.push({ from: file, line: 0, kind: 'unowned', to: file, message: `${file} belongs to no part. Add it to a part's roots or glue in parts.json.` });
      continue;
    }
    if (from === 'glue') continue;
    const seen = new Set();
    const isTestFile = /\.test\.[^/]+$/.test(file);
    for (const ref of scanSource(file, text)) {
      if (isTestFile && (ref.kind === 'path' || ref.kind === 'url')) continue;
      const to = ownerOf(registry, ref.to);
      if (!to || to === from || to === 'core' || seen.has(`${ref.kind} ${ref.to}`) || (ref.kind === 'path' && !inRepo.has(ref.to.replace(/\/$/, '')))) {
        continue;
      }
      seen.add(`${ref.kind} ${ref.to}`);
      const where = `${file}:${ref.line}`;
      if (to === 'glue') {
        if (ref.kind === 'import') {
          found.push({ from: file, ...ref, owner: to, message: `${where} imports ${ref.to}, which is repo glue. A part never imports glue.` });
        }
      } else if (!isPublished(parts.get(to), ref.to)) {
        const action = ref.kind === 'import' ? 'imports' : 'names';
        found.push({
          from: file,
          ...ref,
          owner: to,
          message: `${where} ${action} ${ref.to}, which belongs to part "${to}" and is not in its published list.\n  Fix: move the shared code into core, or add ${ref.to} to "${to}"'s "published" list in parts.json if it is an intentional cross-part contract.`,
        });
      }
    }
  }
  return found;
}

export const RULES_FILE = 'docs/RULES.md';
export const FEATURES_FILE = 'docs/FEATURES.md';

const repoFileToken = /`((?:[\w.-]+\/)+[\w.-]+\.(?:ts|tsx|mts|mjs|js|cjs|py|sh|json|md|java|yml|yaml|html|css))`/g;

function missingPathsInTables(file, text, read) {
  const problems = new Set();
  for (const row of text.split('\n').filter((line) => line.startsWith('| '))) {
    for (const match of row.matchAll(repoFileToken)) {
      if (match[1].startsWith('~') || match[1].startsWith('/')) continue;
      if (read(match[1]) === null) {
        problems.add(`${file} names ${match[1]} in its table, which does not exist`);
      }
    }
  }
  return [...problems];
}

/** Verifies AGENTS.md, docs/RULES.md, and docs/rules/*.md indexing and references. */
export function rulesProblems(registry, read, files = []) {
  const root = read('AGENTS.md') ?? '';
  const rulesIndex = read(RULES_FILE);
  const problems = [
    ...missingPathsInTables('AGENTS.md', root, read),
    ...(rulesIndex === null ? [`${RULES_FILE}, the repo rules index, does not exist`] : missingPathsInTables(RULES_FILE, rulesIndex, read)),
    ...(root.includes(RULES_FILE) ? [] : [`AGENTS.md must point to ${RULES_FILE}`]),
  ];
  if (rulesIndex !== null) {
    for (const file of files) {
      if (file.startsWith('docs/rules/') && file.endsWith('.md') && !rulesIndex.includes(file)) {
        problems.push(`${RULES_FILE} does not index ${file}`);
      }
    }
  }
  for (const part of registry.parts) {
    if (!part.rules) continue;
    const text = read(part.rules);
    if (text === null) problems.push(`part "${part.name}" names rules file ${part.rules}, which does not exist`);
    else problems.push(...missingPathsInTables(part.rules, text, read));
  }
  return problems;
}

/** Verifies docs/FEATURES.md exists, links web-site-feature-map, covers verify feature recipes and npm scripts, and names only existing paths. */
export function featuresProblems(read, files = []) {
  const doc = read(FEATURES_FILE);
  if (doc === null) return [`${FEATURES_FILE}, the repo feature map, does not exist`];
  const problems = [];
  const fileSet = new Set(files);

  if (!doc.includes('docs/web-site-feature-map.md')) {
    problems.push(`${FEATURES_FILE} must link docs/web-site-feature-map.md`);
  }

  for (const file of files) {
    const recipe = /^\.claude\/skills\/verify-rpm-glass\/features\/(?!README)([^/]+)\.md$/.exec(file);
    if (recipe && !doc.includes(file) && !doc.includes(`features/${recipe[1]}.md`)) {
      problems.push(`${FEATURES_FILE} does not list verify feature recipe ${file}`);
    }
  }

  const pkgText = read('package.json');
  if (pkgText) {
    const scripts = JSON.parse(pkgText).scripts ?? {};
    for (const name of Object.keys(scripts)) {
      if (/^(pre|post)/.test(name)) continue;
      if (!doc.includes(`npm run ${name}`) && !(name === 'test' && doc.includes('`npm test`'))) {
        problems.push(`${FEATURES_FILE} does not list npm script "${name}"`);
      }
    }
  }

  for (const [, token] of doc.matchAll(/`([^`\s]+)`/g)) {
    if (!token.includes('/') || /[*<]|^\/|^#\/|^http|^~/.test(token)) continue;
    if (token.startsWith('features/') && fileSet.has(`.claude/skills/verify-rpm-glass/${token}`)) continue;
    const clean = token.replace(/\/$/, '');
    const existsAsFile = read(token) !== null || fileSet.has(token);
    const existsAsDir = files.some((f) => f.startsWith(`${clean}/`));
    if (!existsAsFile && !existsAsDir) {
      problems.push(`${FEATURES_FILE} names path ${token}, which does not exist`);
    }
  }

  return problems;
}

const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

export function loadRegistry(root = repoRoot) {
  return parseRegistry(readFileSync(path.join(root, 'parts.json'), 'utf8'), (file) => existsSync(path.join(root, file)));
}

/** Tracked and non-ignored untracked regular files (skips gitlinks/directories such as worktrees). */
export function repoFiles() {
  return git('ls-files', '--cached', '--others', '--exclude-standard', '-z')
    .split('\0')
    .filter((file) => {
      if (!file || ignoredPrefixes.some((prefix) => file.startsWith(prefix))) return false;
      const full = path.join(repoRoot, file);
      return existsSync(full) && statSync(full).isFile();
    });
}

export const readRepoFile = (file) => {
  const full = path.join(repoRoot, file);
  return existsSync(full) && statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
};

export const readCode = (files) =>
  files
    .filter((file) => !file.startsWith('docs/') && codeFile.test(file))
    .map((file) => ({ file, text: readFileSync(path.join(repoRoot, file), 'utf8') }));

function run(label, command) {
  console.log(`\n[${label}] ${command}`);
  const bin = path.join(repoRoot, 'node_modules', '.bin');
  const started = Date.now();
  const result = spawnSync(command, {
    cwd: repoRoot,
    shell: true,
    stdio: 'inherit',
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
  });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (result.status !== 0) {
    console.error(`\n[${label}] failed after ${seconds} s: ${command}`);
    process.exit(result.status ?? 1);
  }
  console.log(`[${label}] ok in ${seconds} s`);
}

function runChecks(sections) {
  const ran = new Set();
  for (const { label, check } of sections) {
    for (const command of check) {
      if (ran.has(command)) continue;
      ran.add(command);
      run(label, command);
    }
  }
}

function main(args) {
  const registry = loadRegistry();
  const tracked = repoFiles();
  const code = readCode(tracked);
  const problems = [
    ...findViolations(registry, code, tracked).map(({ message }) => message),
    ...rulesProblems(registry, readRepoFile, tracked),
    ...featuresProblems(readRepoFile, tracked),
  ];
  if (problems.length) {
    console.error(`parts: BOUNDARY BROKEN (${problems.length})\n`);
    for (const problem of problems) console.error(`${problem}\n`);
    process.exit(1);
  }
  console.log(`parts: boundaries hold (${registry.parts.length} parts, docs/RULES.md & docs/FEATURES.md verified)`);
  const section = (part) => ({ label: part.name, check: part.check });
  if (args[0] === '--all') {
    runChecks([...registry.parts.map(section), { label: 'glue', ...registry.glue }]);
  } else if (args[0]) {
    const part = registry.parts.find((candidate) => candidate.name === args[0]);
    if (!part) {
      console.error(`parts: no part named "${args[0]}" (parts: ${registry.parts.map((candidate) => candidate.name).join(', ')})`);
      process.exit(2);
    }
    const core = registry.parts.find((candidate) => candidate.name === 'core');
    runChecks(part === core ? [section(core)] : [section(core), section(part)]);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
