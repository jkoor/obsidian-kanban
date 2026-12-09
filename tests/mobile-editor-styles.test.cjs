const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { build } = require('esbuild');
const { lessLoader } = require('esbuild-plugin-less');

test('removes the phone note inset only from Kanban editor scrollers', async () => {
  const { outputFiles } = await build({
    absWorkingDir: path.resolve(__dirname, '..'),
    entryPoints: ['src/styles.less'],
    bundle: true,
    plugins: [lessLoader()],
    write: false,
  });
  const css = outputFiles[0].text;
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
