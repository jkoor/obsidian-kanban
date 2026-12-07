const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const path = require('node:path');
const { after, test } = require('node:test');
const { compileFunction } = require('node:vm');
const { buildSync } = require('esbuild');
// Resolve the host substitutes through their dependencies without relying on hoisting.
const yaml = createRequire(require.resolve('eslint/package.json'))('js-yaml');
const moment = createRequire(require.resolve('obsidian/package.json'))('moment');

Object.defineProperties(Array.prototype, {
  first: {
    configurable: true,
    value() {
      return this[0];
    },
  },
  last: {
    configurable: true,
    value() {
      return this[this.length - 1];
    },
  },
});
after(() => {
  delete Array.prototype.first;
  delete Array.prototype.last;
});

class WorkspaceLeaf {
  detach() {}

  async setViewState(state, ...args) {
    return { state, args };
  }
}

const obsidian = {
  Component: class {},
  EditorSuggest: class {},
  Modal: class {},
  Plugin: class {},
  PluginSettingTab: class {},
  TextFileView: class {},
  WorkspaceLeaf,
  moment,
  parseYaml: yaml.load,
  stringifyYaml: yaml.dump,
};

const { outputFiles } = buildSync({
  absWorkingDir: path.resolve(__dirname, '..'),
  stdin: {
    contents: `
      export { default as KanbanPlugin } from './src/main';
      export { KanbanView, kanbanViewType } from './src/KanbanView';
      export { StateManager } from './src/StateManager';
      export { getTaskStatusDone, getTaskStatusPreDone } from './src/parsers/helpers/inlineMetadata';
    `,
    resolveDir: path.resolve(__dirname, '..'),
  },
  bundle: true,
  external: ['obsidian', 'choices.js'],
  format: 'cjs',
  platform: 'node',
  write: false,
});

const bundle = { exports: {} };
const load = compileFunction(outputFiles[0].text, ['require', 'module', 'window', 'activeWindow']);
load(
  (name) => {
    if (name === 'obsidian') return obsidian;
    if (name === 'choices.js') return class {};
    return require(name);
  },
  bundle,
  { localStorage: { getItem: () => null }, navigator: { userAgent: '' } },
  { setTimeout }
);
const { KanbanPlugin, KanbanView, kanbanViewType, StateManager, getTaskStatusDone, getTaskStatusPreDone } =
  bundle.exports;

test('uses the square Kanban icon for the board view', () => {
  assert.equal(KanbanView.prototype.getIcon(), 'lucide-square-kanban');
});

test('restores a workspace leaf as Kanban only for a valid board path', async (t) => {
  const lookups = [];
  const plugin = Object.assign(new KanbanPlugin(), {
    _loaded: true,
    app: {
      workspace: { onLayoutReady() {}, setActiveLeaf() {} },
      metadataCache: {
        getCache(file) {
          lookups.push(file);
          return file === 'Board.md' ? { frontmatter: { 'kanban-plugin': 'board' } } : null;
        },
      },
    },
    register: (unpatch) => t.after(unpatch),
  });
  plugin.registerMonkeyPatches();
  const leaf = new WorkspaceLeaf();

  const board = { type: 'markdown', state: { file: 'Board.md' } };
  assert.deepEqual(await leaf.setViewState(board, true), {
    state: { ...board, type: kanbanViewType },
    args: [true],
  });
  assert.equal(board.type, 'markdown');

  for (const viewState of [undefined, {}, { file: '' }, { file: 13 }, { file: 'Plain.md' }]) {
    const state = { type: 'markdown', state: viewState };
    assert.equal((await leaf.setViewState(state, false)).state, state);
  }
  assert.deepEqual(lookups, ['Board.md', 'Plain.md']);
  assert.deepEqual(plugin.kanbanFileModes, { 'Board.md': kanbanViewType });

  plugin.kanbanFileModes['Board.md'] = 'markdown';
  assert.equal((await leaf.setViewState(board)).state, board);
  assert.deepEqual(lookups, ['Board.md', 'Plain.md']);
});

async function openBoard(data, useTab) {
  const writes = [];
  const app = {
    internalPlugins: { plugins: {} },
    plugins: { enabledPlugins: new Set(), plugins: {} },
    vault: {
      getConfig(key) {
        assert.equal(key, 'useTab');
        return useTab;
      },
    },
    workspace: { editorSuggest: { suggests: [] } },
  };
  let onReady;
  const ready = new Promise((resolve) => {
    onReady = resolve;
  });
  const view = Object.assign(Object.create(KanbanView.prototype), {
    data,
    file: { path: 'Board.md' },
    initHeaderButtons() {},
    validatePreviewCache() {},
    prerender() {},
    populateViewState: onReady,
    requestSaveToDisk: (markdown) => writes.push(markdown),
  });
  const manager = new StateManager(app, view, data, () => {}, () => ({}));
  await ready;
  return { manager, view, writes };
}

for (const [useTab, indent] of [[false, '    '], [true, '\t']]) {
  test(`round-trips multiline lane and archive cards with ${useTab ? 'tabs' : 'spaces'}`, async () => {
    const source = `---\nkanban-plugin: board\n---\n\n## Todo\n\n- [ ] First\n${indent}line\n\n***\n\n## Archive\n\n- [x] Old\n${indent}detail\n`;
    const { manager, writes } = await openBoard(source, useTab);
    assert.equal(manager.hasError(), false);
    const { app, parser, state } = manager;
    assert.equal(getTaskStatusDone(app), 'x');
    assert.equal(getTaskStatusPreDone(app), ' ');
    const [lane] = state.children;
    assert.equal(lane.children[0].data.titleRaw, 'First\nline');
    const title = 'Added ⏳ 2026-12-07\n[owner:: Ada]';
    const item = parser.newItem(title, getTaskStatusDone(app));
    assert.equal(item.data.titleRaw, title);
    assert.equal(item.data.title, title);
    assert.equal(item.data.metadata.inlineMetadata, undefined);
    const edited = parser.updateItemContent(lane.children[0], 'Edited\nbody');
    manager.setState({ ...state, children: [{ ...lane, children: [edited, item] }] });

    assert.equal(writes.length, 1);
    assert.ok(writes[0].includes(`- [ ] Edited\n${indent}body`));
    assert.ok(writes[0].includes(`- [x] Added ⏳ 2026-12-07\n${indent}[owner:: Ada]`));
    assert.ok(writes[0].includes(`- [x] Old\n${indent}detail`));
    const { manager: reopened } = await openBoard(writes[0], useTab);
    assert.equal(reopened.hasError(), false);
    assert.deepEqual(
      reopened.state.children[0].children.map(({ data }) => [data.titleRaw, data.checked]),
      [['Edited\nbody', false], [title, true]]
    );
    assert.equal(reopened.state.data.archive[0].data.titleRaw, 'Old\ndetail');
    assert.equal(reopened.state.data.archive[0].data.checked, true);
  });
}

test('keeps the original note when the settings footer fails to parse', async (t) => {
  const source = '---\nkanban-plugin: board\n---\n\n## Todo\n\n%% kanban:settings\n```\ninvalid\n```\n%%';
  const log = t.mock.method(console, 'error', () => {});
  const { manager, view, writes } = await openBoard(source, false);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(manager.hasError(), true);
  manager.saveToDisk();
  assert.deepEqual(writes, []);
  assert.equal(view.getViewData(), source);
});
