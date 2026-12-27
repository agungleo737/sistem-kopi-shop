// Static checks for the media rules and track sizes in the source and production bundle.
// Run from the workspace with node tests/screen.cjs after building the app.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const base = resolve(__dirname, '..');

const postcss = require('postcss');
const { transform } = require('lightningcss');
const read = (path) => readFileSync(resolve(base, path), 'utf8').replaceAll('\r\n', '\n');
const html = read('dist/index.html');
const cssPath = 'dist' + html.match(/href="(\/assets\/[^" ]+\.css)"/)[1];
for (const doc of [read('index.html'), html]) {
  assert.match(doc, /name="viewport"[^>]+width=device-width[^>]+interactive-widget=resizes-content/);
  assert.doesNotMatch(doc, /user-scalable=no|maximum-scale=1/);
}
const sizes = [
  [320, 568],
  [360, 800],
  [390, 844],
  [400, 800],
  [401, 800],
  [412, 915],
  [480, 800],
  [481, 800],
  [568, 320],
  [640, 360],
  [667, 375],
  [720, 900],
  [721, 900],
  [768, 1024],
  [820, 1180],
  [844, 390],
  [900, 720],
  [901, 720],
  [1024, 768],
  [1060, 800],
  [1061, 800],
  [1180, 820],
  [1181, 800],
  [1280, 640],
  [1280, 641],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
const compact = (value) => value.replace(/\s+/g, '');
function applies(condition, w, h) {
  return condition.split(',').some((item) => {
    const condition = compact(item).replace('max-width:', 'width<=').replace('max-height:', 'height<=');
    if (condition === 'screen') return true;
    if (condition === 'print' || condition.includes('pointer:coarse')) return false;
    const match = condition.match(/^screenand\((width|height)<=(\d+)px\)$/);
    assert.ok(match, condition);
    return (match[1] === 'width' ? w : h) <= +match[2];
  });
}
function declarations(ast, w, h) {
  const result = {};
  const append = (rule) => {
    if (rule.type !== 'rule') return;
    for (const selector of rule.selectors) {
      const props = (result[compact(selector)] ??= {});
      for (const d of rule.nodes.filter((d) => d.type === 'decl')) {
        props[d.prop] = compact(d.value);
        if (d.prop === 'padding') props.horizontal = parseFloat(d.value.split(/\s+/)[1] || d.value);
        if (d.prop === 'padding-inline') props.horizontal = parseFloat(d.value);
        if (d.prop === 'overflow') props['overflow-y'] = d.value;
      }
    }
  };
  for (const entry of ast.nodes) {
    if (entry.name === 'media' && applies(entry.params, w, h)) entry.nodes.forEach(append);
    else append(entry);
  }
  return result;
}
function tracks(grid, space) {
  const { gap, 'grid-template-columns': template } = grid;
  const min = +template.match(/^repeat\(auto-(?:fill|fit),minmax\(min\(100%,(\d+)px\),1fr\)\)$/)[1];
  const n = Math.max(1, Math.floor((space + parseFloat(gap)) / (min + parseFloat(gap))));
  assert.ok(space >= Math.min(min, space) * n + (n - 1) * parseFloat(gap));
  return n;
}
const matrix = [];
const source = [...read('src/index.css').matchAll(/@import "[.]\/(styles\/[^" ]+)"/g)]
  .map(([, path]) => read('src/' + path))
  .join('\n');
for (const [path, text] of [
  ['src/index.css', source],
  [cssPath, read(cssPath)],
]) {
  const { warnings } = transform({ filename: path, code: Buffer.from(text), errorRecovery: false });
  assert.deepEqual(warnings, []);
  const ast = postcss.parse(text);
  const rows = [];
  for (const [w, h] of sizes) {
    const d = declarations(ast, w, h);
    const prop = (selector, key, expected) =>
      assert.equal(d[selector]?.[key], expected, [path, w, h, selector, key].join(' '));
    const small = w <= 900,
      narrow = w <= 1060,
      short = h <= 640;
    prop('.sidebar', 'position', small ? 'fixed' : 'sticky');
    prop('.hamburger', 'display', small ? 'flex' : 'none');
    prop('.cart-panel', 'position', narrow ? 'fixed' : 'sticky');
    prop('.cart-panel', 'overflow-y', 'auto');
    prop('.cart-items', 'overflow-y', short ? 'visible' : 'auto');
    prop('.cart-close-mobile', 'display', narrow ? 'grid' : 'none');
    prop('.floating-cart', 'display', narrow ? 'inline-flex' : 'none');
    prop('.floating-cart', 'position', 'fixed');
    prop('.login-brand-panel', 'display', narrow ? 'none' : 'flex');
    prop('.login-error.show', 'max-height', 'none');
    prop('.modal-sheet', 'overflow-y', 'auto');
    prop('.modal-sheet', 'max-height', short ? '100dvh' : w <= 720 ? '92dvh' : 'calc(100dvh-48px)');
    prop('.modal-body', 'overflow-y', short ? 'visible' : 'auto');
    prop('.modal-sheet>form', 'display', 'flex');
    prop('.modal-actions', 'flex-wrap', 'wrap');
    prop('.recipe-ing-table-wrap', 'overflow-x', 'auto');
    prop('.form-grid', 'grid-template-columns', w <= 720 ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))');
    prop(
      '.bundle-editor-row',
      'grid-template-columns',
      w <= 480 ? 'minmax(0,1fr)44px' : 'minmax(0,1fr)90px44px',
    );
    if (w <= 480) {
      prop('.reset-actions', 'grid-template-columns', 'minmax(0,1fr)');
      prop('.report-dates .input'.replace(' ', ''), 'width', '100%');
      prop('.pos-cat-strip', 'overflow-x', 'auto');
    }
    if (narrow) {
      prop('.cart-panel', 'visibility', 'hidden');
      prop('.cart-panel.open', 'visibility', 'visible');
      prop('.cart-scrim.open', 'pointer-events', 'auto');
      prop('.cart-panel', 'max-height', '100dvh');
      prop('.cashier-layout', 'grid-template-columns', 'minmax(0,1fr)');
    }
    if (small) {
      prop('.sidebar', 'visibility', 'hidden');
      prop('.sidebar.open', 'visibility', 'visible');
      prop('.sidebar-scrim.show', 'display', 'block');
    }
    assert.match(d['.view'].animation, /fadeIn/);
    assert.ok(!d['.view'].transform);
    assert.ok(!d.body?.['overflow-x']);
    const content = Math.min(
      parseFloat(d['.view>*']['max-width']),
      w - (small ? 0 : parseFloat(d['.sidebar'].width)) - 2 * d['.view'].horizontal,
    );
    const cart = narrow
      ? 0
      : Number(d['.cashier-layout']['grid-template-columns'].match(/(\d+)px$/)[1]) +
        parseFloat(d['.cashier-layout'].gap);
    const pos = tracks(d['.pos-menu-grid'], content - cart);
    const admin = tracks(d['.admin-menu-grid'], content);
    for (const scrollbar of [0, 9, 15]) {
      const count = tracks(d['.pos-menu-grid'], content - cart - scrollbar);
      if (w <= 412) assert.equal(count, 1);
      if (w >= 768) assert.ok(count >= 2, w + 'px cart layout');
      if (w >= 1440) assert.ok(count >= 3);
    }
    rows.push([w, h, pos, admin]);
  }
  matrix.push(rows);
  console.log(path, sizes.length, 'media profiles');
}
assert.deepEqual(matrix[0], matrix[1]);
