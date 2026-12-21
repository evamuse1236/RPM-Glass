import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEATURES_FILE,
  RULES_FILE,
  featuresProblems,
  findViolations,
  loadRegistry,
  ownerOf,
  parseRegistry,
  readCode,
  readRepoFile,
  repoFiles,
  rulesProblems,
} from './parts.mjs';

const sampleRegistry = parseRegistry(JSON.stringify({
  glue: { roots: ['scripts/verify.sh', 'scripts/parts.mjs'] },
  parts: [
    { name: 'core', roots: ['android-companion/', 'intent-v2/'] },
    { name: 'web', roots: ['web/app/', 'web/build.mjs'], published: ['web/app/public-api.mjs'] },
    { name: 'convex', roots: ['convex/'], published: ['convex/schema.ts'] },
  ],
}));

const sampleTracked = [
  'android-companion/state.mjs',
  'intent-v2/src/cap.mjs',
  'web/app/public-api.mjs',
  'web/app/internal.mjs',
  'web/build.mjs',
  'convex/schema.ts',
  'convex/internal.ts',
  'scripts/verify.sh',
  'scripts/parts.mjs',
];

const found = (files, registry = sampleRegistry) =>
  findViolations(registry, files, [...sampleTracked, ...files.map(({ file }) => file)]).map(
    ({ kind, from, to }) => `${kind} ${from} -> ${to}`,
  );

test('an internal cross-part import is refused with an actionable fix message', () => {
  const files = [{ file: 'convex/handler.ts', text: "import { x } from '../web/app/internal.mjs';\n" }];
  assert.deepEqual(found(files), ['import convex/handler.ts -> web/app/internal.mjs']);
  const [violation] = findViolations(sampleRegistry, files, sampleTracked);
  assert.match(violation.message, /convex\/handler\.ts:1 imports web\/app\/internal\.mjs, which belongs to part "web"/);
  assert.match(violation.message, /Fix: move the shared code into core/);
});

test('imports of own part, core, and published entrypoints pass; importing glue fails', () => {
  assert.deepEqual(
    found([
      {
        file: 'convex/handler.ts',
        text: [
          "import { a } from './schema.ts';",
          "import { b } from '../android-companion/state.mjs';",
          "import { c } from '../web/app/public-api.mjs';",
        ].join('\n'),
      },
      {
        file: 'web/app/page.mjs',
        text: "import { loadRegistry } from '../../scripts/parts.mjs';\n",
      },
    ]),
    ['import web/app/page.mjs -> scripts/parts.mjs'],
  );
});

test('dynamic imports, require, and new URL are checked as cross-part references', () => {
  assert.deepEqual(
    found([
      {
        file: 'convex/dyn.ts',
        text: [
          "const a = await import('../web/app/internal.mjs');",
          "const b = new URL('../web/app/internal.mjs', import.meta.url);",
          "const c = new URL('../web/app/public-api.mjs', import.meta.url);",
        ].join('\n'),
      },
    ]),
    ['import convex/dyn.ts -> web/app/internal.mjs', 'url convex/dyn.ts -> web/app/internal.mjs'],
  );
});

test('a code file outside every part is refused; glue may reference any part', () => {
  assert.deepEqual(
    found([
      { file: 'scripts/orphan.mjs', text: 'export const x = 1;\n' },
      { file: 'scripts/verify.sh', text: 'node "web/app/internal.mjs"\n' },
    ]),
    ['unowned scripts/orphan.mjs -> scripts/orphan.mjs'],
  );
  assert.equal(ownerOf(sampleRegistry, 'scripts/verify.sh'), 'glue');
  assert.equal(ownerOf(sampleRegistry, 'scripts/orphan.mjs'), null);
});

test('parseRegistry rejects overlapping roots, unknown fields, and unowned published files', () => {
  assert.throws(
    () => parseRegistry(JSON.stringify({ parts: [{ name: 'core', roots: ['web/'] }, { name: 'web', roots: ['web/app/'] }] })),
    /sits inside/,
  );
  assert.throws(
    () => parseRegistry(JSON.stringify({ parts: [{ name: 'core', roots: ['core/'], allow: ['x'] }] })),
    /unknown field "allow"/,
  );
  assert.throws(
    () => parseRegistry(JSON.stringify({ parts: [{ name: 'core', roots: ['core/'], published: ['web/x.mjs'] }] })),
    /publishes web\/x\.mjs, which it does not own/,
  );
});

test('rulesProblems fails when docs/RULES.md is missing, unlinked, missing a rules file, or names a dead path', () => {
  const registry = parseRegistry(JSON.stringify({ parts: [{ name: 'core', roots: ['core/'] }] }));
  const files = {
    'AGENTS.md': 'See docs/RULES.md',
    'docs/RULES.md': '| Rule | `scripts/missing.mjs` |\n| General | `docs/rules/general.md` |',
    'docs/rules/general.md': '# General',
  };
  const read = (f) => files[f] ?? null;
  assert.deepEqual(rulesProblems(registry, read, ['docs/rules/general.md', 'docs/rules/notch.md']), [
    'docs/RULES.md names scripts/missing.mjs in its table, which does not exist',
    'docs/RULES.md does not index docs/rules/notch.md',
  ]);
  assert.deepEqual(rulesProblems(registry, (f) => ({ 'AGENTS.md': 'no link', 'docs/RULES.md': '' })[f] ?? null, []), [
    'AGENTS.md must point to docs/RULES.md',
  ]);
});

test('featuresProblems fails when web-site-feature-map, a verify recipe, an npm script, or a path is missing', () => {
  const files = {
    'docs/FEATURES.md': '# Map\nSee `scripts/missing.mjs`\n',
    'package.json': JSON.stringify({ scripts: { test: 'echo ok', verify: 'bash scripts/verify.sh' } }),
  };
  const read = (f) => files[f] ?? null;
  const problems = featuresProblems(read, ['.claude/skills/verify-rpm-glass/features/today.md']);
  assert.ok(problems.some((p) => p.includes('docs/web-site-feature-map.md')));
  assert.ok(problems.some((p) => p.includes('features/today.md')));
  assert.ok(problems.some((p) => p.includes('npm script "verify"')));
  assert.ok(problems.some((p) => p.includes('scripts/missing.mjs')));
});

test('the real RPM-Glass repo keeps every boundary, rules index, and feature map invariant', () => {
  const files = repoFiles();
  const registry = loadRegistry();
  assert.deepEqual(
    findViolations(registry, readCode(files), files).map(({ message }) => message),
    [],
  );
  assert.deepEqual(rulesProblems(registry, readRepoFile, files), []);
  assert.deepEqual(featuresProblems(readRepoFile, files), []);
  assert.ok(readRepoFile(RULES_FILE), `${RULES_FILE} must exist`);
  assert.ok(readRepoFile(FEATURES_FILE), `${FEATURES_FILE} must exist`);
});
