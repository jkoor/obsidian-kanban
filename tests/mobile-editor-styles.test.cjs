const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { build } = require('esbuild');
const { lessLoader } = require('esbuild-plugin-less');

const compiledStyles = build({
  absWorkingDir: path.resolve(__dirname, '..'),
  entryPoints: ['src/styles.less'],
  bundle: true,
  plugins: [lessLoader()],
  write: false,
}).then(({ outputFiles }) => outputFiles[0].text);

test('removes the phone note inset only from Kanban editor scrollers', async () => {
  const css = await compiledStyles;
  const spacingRules = [...css.matchAll(/([^{}]+)\{\s*--view-top-spacing-markdown:\s*0px;\s*\}/g)];
  const selectors = spacingRules.flatMap(([, group]) => group.split(',').map((s) => s.trim()));

  assert.deepEqual(
    selectors.sort(),
    ['item', 'lane'].map(
      (kind) =>
        `.is-phone .kanban-plugin .kanban-plugin__${kind}-input > .markdown-source-view.mod-cm6 > .cm-editor > .cm-scroller`
    )
  );
});

test('keeps the configurable column width in the wrapping grid after compiling Less', async () => {
  const css = await compiledStyles;
  assert.match(
    css,
    /\.kanban-plugin__wrap-lanes\s*>\s*\.kanban-plugin__board\s*>\s*div\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*var\(--lane-width\)\),\s*1fr\)\)/
  );
});
