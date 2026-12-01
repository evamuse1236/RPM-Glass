import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const block = (css, selector) => css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`))?.[1] ?? '';

test('the Capture field is body-large (16/24) on one row with the round button, at every text size', () => {
  const css = read('capture.css');
  const field = block(css, '#message');
  assert.match(field, /font:var\(--body-large\)/);
  assert.match(field, /padding:12px 0/);
  assert.match(field, /min-block-size:48px/);
  assert.match(block(css, '.composer'), /display:flex;align-items:flex-end/);
  assert.doesNotMatch(css, /#message\{font:var\(--title-large\)\}/);
  assert.match(read('theme.css'), /--body-large:400 16px\/24px/);
});

test('Scribble: Capture follows the phone theme, light paper in light and dark paper in dark (user, 2026-12-02)', () => {
  const theme = read('theme.css');
  assert.equal(theme.match(/--bar:#/g).length, 3, 'paper is set for light and for both dark routes');
  assert.match(theme, /--bar:#ffffff;/);
  assert.match(theme, /--bar:#1e1f20;/);
  assert.match(theme, /--bar-primary:#0b57d0;--bar-on-primary:#ffffff;/);
  assert.match(theme, /--bar-primary:#a8c7fa;--bar-on-primary:#062e6f;/);
  assert.match(theme, /--bar-shadow:0 4px 0 var\(--ink\)/, 'a hard ink shadow with no blur');
  const css = read('capture.css');
  assert.match(block(css, '.send::before'), /background:var\(--bar-primary\)/);
  assert.match(block(css, '.go>.send'), /color:var\(--bar-on-primary\)/, 'Send keeps its on-primary icon over the ink colour of the other slots');
});

test('RPM orange is a stroke of 2px or more, never text', () => {
  for (const file of ['capture.css', 'capture-cards.css', 'capture-chips.css']) {
    for (const [, selector, body] of read(file).matchAll(/([^{}]+)\{([^{}]*var\(--ink-rpm\)[^{}]*)\}/g)) {
      assert.match(selector.trim(), /^\.ink-line\[data-mode=speaking\]$/, `${file}: only the speaking string is orange (${selector.trim()})`);
      assert.match(body, /^color:var\(--ink-rpm\)$/);
    }
  }
  assert.match(read('capture.css'), /\.ink-line\[data-mode=speaking\] \.ink-string\{stroke-width:4\}/);
});

test('response cards are paper slips: a 2px ink edge, a hard shadow and 20dp corners; choice chips have 8dp corners', () => {
  const css = read('capture-cards.css');
  const card = block(css, '.card');
  assert.match(card, /border:2px solid var\(--ink\)/);
  assert.match(card, /border-radius:var\(--r-group\)/);
  assert.match(card, /box-shadow:var\(--bar-shadow\)/);
  assert.doesNotMatch(css, /\.card\{outline:/);
  assert.match(block(css, '.chip'), /border-radius:var\(--shape-sm\)/);
  assert.match(read('theme.css'), /--shape-sm:8px/);
  assert.match(block(read('capture.css'), '.stack'), /gap:8px/);
});

test('Capture never darkens what is behind it: no window dim and a clear More scrim (user, 2026-10-21)', () => {
  const styles = read('../app/src/main/res/values/styles.xml');
  assert.match(styles, /backgroundDimEnabled">false</);
  assert.doesNotMatch(styles, /backgroundDimEnabled">true</);
  const host = read('../app/src/main/java/com/rpm/prototype/CompanionActivity.java');
  assert.doesNotMatch(host, /setDimAmount|addFlags\(WindowManager\.LayoutParams\.FLAG_DIM_BEHIND/);
  assert.match(block(read('capture.css'), '.scrim'), /background:transparent/);
});

test('every hop to the UI thread that touches the WebView skips it once the activity is closing', () => {
  const host = read('../app/src/main/java/com/rpm/prototype/CompanionActivity.java');
  const hops = [];
  for (let at = host.indexOf('runOnUiThread('); at >= 0; at = host.indexOf('runOnUiThread(', at + 1)) {
    let depth = 0, end = at + 'runOnUiThread'.length;
    for (; end < host.length; end++) {
      if (host[end] === '(') depth++;
      else if (host[end] === ')' && --depth === 0) break;
    }
    hops.push(host.slice(at, end + 1));
  }
  const usesWeb = hops.filter(hop => /\bweb\./.test(hop));
  assert.ok(usesWeb.some(hop => hop.includes('performHapticFeedback')), 'the haptic hop is found');
  assert.ok(usesWeb.some(hop => hop.includes('showSoftInput')), 'the keyboard hop is found');
  for (const hop of usesWeb) {
    assert.match(hop, /^runOnUiThread\(\(\)->\{if\((?:closing\|\|web==null\)return;|!closing&&web!=null\))/, `unguarded UI hop: ${hop.slice(0, 120)}`);
  }
});
