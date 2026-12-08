const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { ESLint } = require('eslint');

const cwd = path.resolve(__dirname, '..');
const eslint = new ESLint({ cwd });
const localeFile = 'src/lang/locale/uk.ts';
const declarationFile = 'src/components/Editor/flatpickr/typings.d.ts';

test('lints TypeScript sources outside the build project', async () => {
  const results = await eslint.lintFiles([localeFile, declarationFile]);

  assert.equal(results.length, 2);
  for (const { filePath, messages } of results) {
    assert.deepEqual(messages, [], path.relative(cwd, filePath));
  }
});

test('reports CRLF and awaiting a non-thenable value', async () => {
  const source = ['export async function example() {', '  return await 1;', '}', ''].join('\r\n');
  const [result] = await eslint.lintText(source, { filePath: localeFile });
  const ruleIds = result.messages.map(({ ruleId }) => ruleId);

  assert.ok(ruleIds.includes('linebreak-style'), JSON.stringify(result.messages));
  assert.ok(ruleIds.includes('@typescript-eslint/await-thenable'), JSON.stringify(result.messages));
});
