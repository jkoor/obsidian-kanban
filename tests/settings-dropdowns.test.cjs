const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

test('opens Choices in the settings window and removes its listener on cleanup', async () => {
  const { choicesScript, patchChoicesWindow } = await import('../choices-window.mjs');
  const bundlePath = require.resolve('choices.js');
  assert.match(bundlePath, choicesScript);
  const bundle = patchChoicesWindow(readFileSync(bundlePath, 'utf8'));

  const mainDocument = {
    documentElement: Object.assign(new EventTarget(), { style: {} }),
    createElement: () => ({}),
  };
  const settingsDocument = { documentElement: new EventTarget() };
  const module = {};
  runInNewContext(bundle, { document: mainDocument, module, exports: {}, window: {} });

  const select = { ownerDocument: settingsDocument };
  const choices = Object.create(module.exports.prototype);
  const control = Object.assign(new EventTarget(), { contains: () => true });
  let opened = 0;
  Object.assign(choices, {
    passedElement: { element: select },
    containerOuter: { element: control, focus() {} },
    dropdown: { element: new EventTarget(), isActive: false },
    input: { element: new EventTarget(), addEventListeners() {}, removeEventListeners() {} },
    showDropdown: () => opened++,
  });
  choices._onClick = choices._onClick.bind(choices);
  choices._addEventListeners();

  settingsDocument.documentElement.dispatchEvent(new Event('click'));
  assert.equal(opened, 1);
  mainDocument.documentElement.dispatchEvent(new Event('click'));
  assert.equal(opened, 1);

  select.ownerDocument = mainDocument;
  choices._removeEventListeners();
  settingsDocument.documentElement.dispatchEvent(new Event('click'));
  assert.equal(opened, 1);
});
