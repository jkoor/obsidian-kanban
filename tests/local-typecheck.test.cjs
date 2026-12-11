const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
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
  MarkdownView: class {},
  Plugin: class {},
  PluginSettingTab: class {},
  Setting: class {
    constructor(content) {
      this.rows = content.rows;
    }

    setName(name) {
      this.row = this.rows.get(name);
      return this;
    }

    setDesc() {
      return this;
    }

    then(build) {
      if (this.row) build(this);
      return this;
    }

    addToggle(build) {
      if (this.row) {
        this.row.toggle = {
          setValue(value) {
            this.value = value;
            return this;
          },
          onChange() {},
        };
        build(this.row.toggle);
      }
      return this;
    }

    addExtraButton(build) {
      if (this.row) {
        this.row.reset = {
          setIcon(icon) {
            this.icon = icon;
            return this;
          },
          setTooltip(tooltip) {
            this.tooltip = tooltip;
            return this;
          },
          onClick(click) {
            this.click = click;
          },
        };
        build(this.row.reset);
      }
      return this;
    }

    addDropdown() {}
    addText() {}
  },
  TextFileView: class {},
  Vault: { recurseChildren() {} },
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
      export { SettingsManager } from './src/Settings';
      export { StateManager } from './src/StateManager';
      export { getBoardVisibility } from './src/components/boardVisibility';
      export { getDefaultLocale } from './src/components/Editor/datePickerLocale';
      export { bindEditorClickOutside } from './src/components/Editor/useEditorClickOutside';
      export { maybeCompleteForMove } from './src/components/helpers';
      export { findMasonryInsertion, getMasonryDropIndex, getMasonryInsertionSlots, getMasonryPreviewOrder, positionMasonryLanes } from './src/components/Lane/masonryLayout';
      export { DragManager } from './src/dnd/managers/DragManager';
      export { ScrollManager } from './src/dnd/managers/ScrollManager';
      export { SortManager } from './src/dnd/managers/SortManager';
      export { getLaneInsertion } from './src/dnd/util/hitbox';
      export { moveEntity } from './src/dnd/util/data';
      export { getBoardModifiers } from './src/helpers/boardModifiers';
      export { constructMenuDatePickerOnChange } from './src/components/Item/helpers';
      export { t } from './src/lang/helpers';
      export { default as en } from './src/lang/locale/en';
      export { default as zhCN } from './src/lang/locale/zh-cn';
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

const load = compileFunction(outputFiles[0].text, ['require', 'module', 'window', 'activeWindow']);

function loadKanban(language = null, appLanguage) {
  const bundle = { exports: {} };
  const host = appLanguage === undefined ? obsidian : { ...obsidian, getLanguage: () => appLanguage };
  load(
    (name) => {
      if (name === 'obsidian') return host;
      if (name === 'choices.js') return class {};
      return require(name);
    },
    bundle,
    {
      localStorage: { getItem: (key) => (key === 'language' ? language : null) },
      navigator: { userAgent: '' },
    },
    { setTimeout }
  );
  return bundle.exports;
}

const defaultKanban = loadKanban();
const { KanbanPlugin, KanbanView, kanbanViewType, getTaskStatusDone, getTaskStatusPreDone } =
  defaultKanban;

test('submits outside clicks in the editor document and ignores editor controls', (t) => {
  const ownerDocument = { addEventListener: t.mock.fn(), removeEventListener: t.mock.fn() };
  const input = {};
  const editor = { ownerDocument, contains: (target) => target === input };
  const onSubmit = t.mock.fn();
  const dispose = defaultKanban.bindEditorClickOutside(editor, onSubmit);

  assert.equal(ownerDocument.addEventListener.mock.callCount(), 1);
  const [type, listener, capture] = ownerDocument.addEventListener.mock.calls[0].arguments;
  assert.equal(type, 'click');
  assert.equal(capture, true);

  listener({ target: input });
  for (const className of [
    'kanban-plugin__ignore-click-outside',
    'suggestion-container',
    'mobile-toolbar',
  ]) {
    listener({ target: { closest: (selector) => selector.split(', ').includes(`.${className}`) } });
  }
  assert.equal(onSubmit.mock.callCount(), 0);

  listener({ target: { closest: () => null } });
  assert.equal(onSubmit.mock.callCount(), 1);

  dispose();
  assert.deepEqual(ownerDocument.removeEventListener.mock.calls[0].arguments, [
    type,
    listener,
    capture,
  ]);
});

test('uses the square Kanban icon for the board view', () => {
  assert.equal(KanbanView.prototype.getIcon(), 'lucide-square-kanban');
});

test('resets the waterfall and completion date toggles in both settings pages', () => {
  const { en, SettingsManager } = defaultKanban;
  const labels = {
    'record-card-completion-date': en['Record card completion date'],
    'wrap-lanes': en['Wrap lists'],
  };
  const rows = new Map();
  const plugin = {
    app: {
      internalPlugins: { plugins: { templates: {} } },
      plugins: { plugins: {}, enabledPlugins: new Set() },
      vault: { getRoot() {} },
    },
    settings: { 'record-card-completion-date': true, 'wrap-lanes': true },
  };
  const content = {
    rows,
    createEl() {},
    win: { clearTimeout() {}, setTimeout() {} },
  };

  function render(settings, local) {
    let saved = settings;
    const manager = new SettingsManager(
      plugin,
      { onSettingsChange: (apply) => (saved = apply(saved)) },
      settings
    );
    for (const label of Object.values(labels)) rows.set(label, {});
    manager.constructUI(content, '', local);
    return () => {
      manager.flushSettingsUpdates();
      return saved;
    };
  }

  for (const [key, label] of Object.entries(labels)) {
    const saveGlobal = render({ [key]: true, 'lane-width': 220 }, false);
    const globalRow = rows.get(label);
    assert.equal(globalRow.toggle.value, true);
    assert.equal(globalRow.reset?.icon, 'lucide-rotate-ccw', `Global reset for ${label}`);
    assert.equal(globalRow.reset.tooltip, 'Reset to default');
    globalRow.reset.click();
    assert.equal(globalRow.toggle.value, false);
    assert.deepEqual(saveGlobal(), { 'lane-width': 220 });

    const saveLocal = render({ [key]: false }, true);
    const localRow = rows.get(label);
    assert.equal(localRow.toggle.value, false);
    localRow.reset.click();
    assert.equal(localRow.toggle.value, true);
    assert.deepEqual(saveLocal(), {});
    assert.equal(plugin.settings[key], true);

    render({}, true);
    assert.equal(rows.get(label).toggle.value, true);
  }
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

async function openBoard(data, useTab, kanban = defaultKanban, globalSettings = {}) {
  const { KanbanView, StateManager } = kanban;
  const writes = [];
  const app = {
    internalPlugins: { plugins: {} },
    metadataCache: { getFirstLinkpathDest: () => null },
    plugins: { enabledPlugins: new Set(), plugins: {} },
    vault: {
      getConfig(key) {
        assert.equal(key, 'useTab');
        return useTab;
      },
    },
    workspace: { editorSuggest: { suggests: [] }, getLeavesOfType: () => [] },
  };
  let onReady;
  const ready = new Promise((resolve) => {
    onReady = resolve;
  });
  const view = Object.assign(Object.create(KanbanView.prototype), {
    data,
    file: { path: 'Board.md' },
    viewSettings: {},
    initHeaderButtons() {},
    validatePreviewCache() {},
    prerender() {},
    populateViewState: onReady,
    setViewState(key, value, updateAll) {
      this.viewSettings[key] = updateAll ? updateAll() : value;
    },
    getViewState(key) {
      return this.viewSettings[key] ?? 'board';
    },
    requestSaveToDisk: (markdown) => writes.push(markdown),
  });
  const manager = new StateManager(
    app,
    view,
    data,
    () => {},
    () => globalSettings
  );
  await ready;
  return { manager, view, writes };
}

const historySource = [
  '---',
  'kanban-plugin: board',
  '---',
  '',
  '## Todo',
  '',
  '- [ ] First',
  '- [x] Restore me @{2026-12-09} ^restore',
  '    - [ ] Subtask',
  '- [x] Another',
  '',
  '## Later',
  '',
  '- [ ] Last',
  '',
  '***',
  '',
  '## Archive',
  '',
  '- [x] Already archived',
  '',
].join('\n');

test('filters completed cards and empty lanes independently using the archive completion rule', async () => {
  const { getBoardVisibility, getBoardModifiers } = defaultKanban;
  const { manager, view } = await openBoard(
    [
      '---',
      'kanban-plugin: board',
      '---',
      '',
      '## Empty',
      '',
      '## Done',
      '- [!] Completed',
      '',
      '## Complete lane',
      '**Complete**',
      '- [ ] Marked complete by lane',
      '',
      '## Mixed',
      '- [!] Hidden between active cards',
      '- [ ] Open',
      '    - [!] Subtask',
      '- [x] Other nonempty status',
      '',
    ].join('\n'),
    false
  );
  manager.app.workspace.editorSuggest.suggests.push({
    settings: {
      taskFormat: 'tasksPluginEmoji',
      statusSettings: { coreStatuses: [{ type: 'DONE', symbol: '!' }] },
    },
  });
  const done = getTaskStatusDone(manager.app);
  const visibility = () => getBoardVisibility(manager.state, done);
  assert.equal(done, '!');
  assert.equal(visibility(), undefined);

  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
  assert.equal(visibility().hiddenCards, undefined);
  assert.deepEqual([...visibility().hiddenLanes].map((lane) => lane.data.title), ['Empty']);

  assert.equal(manager.toggleVisibilitySetting('hide-completed-cards'), true);
  const visible = visibility();
  assert.deepEqual([...visible.hiddenLanes].map((lane) => lane.data.title), [
    'Empty',
    'Done',
    'Complete lane',
  ]);
  assert.deepEqual(
    [...visible.hiddenCards].map((item) => item.data.titleRaw),
    ['Completed', 'Marked complete by lane', 'Hidden between active cards']
  );
  const mixedPath = [3, 1];
  const openCard = manager.state.children[3].children[1];
  assert.match(openCard.data.titleRaw, /Open/);
  const modifiers = getBoardModifiers(view, manager);
  modifiers.deleteEntity([3, 2]);
  modifiers.toggleItemCompletion(mixedPath, openCard.id);
  assert.equal(visibility().hiddenLanes.size, 4);

  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
  assert.equal(visibility().hiddenLanes, undefined);
  assert.equal(visibility().hiddenCards.size, 4);
  const hiddenTitles = [...visibility().hiddenCards].map((item) => item.data.titleRaw);
  manager.archiveCompletedCards();
  assert.deepEqual(manager.state.data.archive.map((item) => item.data.titleRaw), hiddenTitles);
  assert.deepEqual(manager.state.children.map((lane) => lane.data.title), [
    'Empty',
    'Done',
    'Complete lane',
    'Mixed',
  ]);
});

test('writes only the visibility setting, shares it across panes, and supports reopen and undo', async () => {
  const body = historySource.replace('## Todo', '<!-- hand-edited -->\n\n## Todo');
  const footerStart = '\n%% kanban:settings\n```\n';
  const footerEnd = '\n```\n%%\n\n';
  const existingSettings = '{"wrap-lanes":true,"custom":{"size":2}}';
  const source = (body + footerStart + existingSettings + footerEnd).replace(/\n/g, '\r\n');
  const { manager, view, writes } = await openBoard(source, false, defaultKanban, {
    'hide-completed-cards': true,
    'hide-empty-lanes': true,
  });
  const otherView = { ...view, viewSettings: {}, populateViewState() {} };
  await manager.registerView(otherView, source, false);
  const otherFile = await openBoard(historySource, false);
  const children = manager.state.children;
  assert.equal(manager.isVisibilitySettingEnabled('hide-completed-cards'), false);
  assert.equal(manager.isVisibilitySettingEnabled('hide-empty-lanes'), false);
  assert.equal(manager.toggleVisibilitySetting('hide-completed-cards'), true);
  assert.equal(manager.state.children, children);

  const enabled = source.replace(
    existingSettings,
    '{"wrap-lanes":true,"custom":{"size":2},"hide-completed-cards":true}'
  );
  assert.equal(writes.at(-1), enabled);
  assert.equal(view.data, enabled);
  assert.equal(otherView.data, enabled);
  assert.equal(otherFile.manager.isVisibilitySettingEnabled('hide-completed-cards'), false);
  assert.equal(otherFile.writes.length, 0);
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(view.data, source);
  assert.equal(otherView.data, source);
  assert.equal(manager.isVisibilitySettingEnabled('hide-completed-cards'), false);
  assert.equal(manager.restoreHistory('redo'), true);
  assert.equal(view.data, enabled);
  const reopened = await openBoard(enabled, false);
  assert.equal(reopened.manager.isVisibilitySettingEnabled('hide-completed-cards'), true);
  assert.equal(reopened.manager.isVisibilitySettingEnabled('hide-empty-lanes'), false);
  assert.equal(reopened.manager.getSetting('wrap-lanes'), true);
});

test('appends the visibility footer after ordinary code and protects dirty or invalid notes', async (t) => {
  const source = historySource + '\n```\nnot settings\n```';
  const { manager, view, writes } = await openBoard(source, false);
  const draft = Object.assign(new obsidian.MarkdownView(), {
    file: manager.file,
    getViewData: () => source + '\nUnsaved change',
  });
  manager.app.workspace.getLeavesOfType = () => [{ view: draft }];
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), false);
  assert.equal(writes.length, 0);
  manager.app.workspace.getLeavesOfType = () => [];
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
  assert.equal(
    writes.at(-1),
    source + '\n\n%% kanban:settings\n```\n{"hide-empty-lanes":true}\n```\n%%'
  );
  const badFooter = view.data.replace('{"hide-empty-lanes":true}', 'invalid');
  const log = t.mock.method(console, 'error', () => {});
  await manager.registerView(view, badFooter, true);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(manager.hasError(), true);
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), false);
  assert.equal(view.data, badFooter);
  assert.equal(writes.length, 1);
  const emptyFooter = badFooter.replace('\ninvalid\n', '\n');
  await manager.registerView(view, emptyFooter, true);
  assert.equal(log.mock.callCount(), 2);
  assert.equal(manager.hasError(), true);
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), false);
  assert.equal(view.data, emptyFooter);
  assert.equal(writes.length, 1);
});

test('restores filters from spaced settings blocks and updates the last block in place', async () => {
  for (const eol of ['\n', '\r\n']) {
    const block = (json) => ['%% kanban:settings', '', '```', json, '```', '  ', '%%'].join(eol);
    const first = block('{"wrap-lanes":true,"hide-completed-cards":false}');
    const last = block('{"hide-completed-cards":true,"hide-empty-lanes":true}');
    const source = [historySource.replace(/\n/g, eol), first, last].join(eol + eol);
    const { manager, writes } = await openBoard(source, false);
    assert.equal(manager.isVisibilitySettingEnabled('hide-completed-cards'), true);
    assert.equal(manager.isVisibilitySettingEnabled('hide-empty-lanes'), true);
    assert.equal(manager.getSetting('wrap-lanes'), true);
    assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
    assert.deepEqual(writes, [source.replace('"hide-empty-lanes":true', '"hide-empty-lanes":false')]);
    const reopened = await openBoard(writes[0], false);
    assert.equal(reopened.manager.isVisibilitySettingEnabled('hide-empty-lanes'), false);
    assert.equal(reopened.manager.isVisibilitySettingEnabled('hide-completed-cards'), true);
    assert.equal(reopened.manager.getSetting('wrap-lanes'), true);
  }
});

test('updates a legacy settings footer without its closing comment and protects invalid JSON', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  for (const lineEnding of ['\n', '\r']) {
    const legacy = (historySource + '\n%% kanban:settings\n```\n{"wrap-lanes":true}\n```\n').replace(
      /\n/g,
      lineEnding
    );
    const { manager, view, writes } = await openBoard(legacy, false);
    assert.equal(manager.getSetting('wrap-lanes'), true);
    assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
    assert.equal(
      writes[0],
      legacy.replace('{"wrap-lanes":true}', '{"wrap-lanes":true,"hide-empty-lanes":true}')
    );

    const malformed = legacy.replace('{"wrap-lanes":true}', 'invalid');
    await manager.registerView(view, malformed, true);
    assert.equal(manager.hasError(), true);
    assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), false);
    assert.equal(view.data, malformed);
    assert.equal(writes.length, 1);
  }
  assert.equal(log.mock.callCount(), 2);
});

test('finds indented board settings without using unrelated code fences as the boundary', async () => {
  const settings = '{"wrap-lanes":true}';
  const source = historySource + [
    '',
    ' %% kanban:settings',
    ' ```',
    settings,
    ' ```',
    ' %%',
    '',
    '```',
    '{}',
    '```',
    '',
  ].join('\n');
  const { manager, writes } = await openBoard(source, false);
  assert.equal(manager.getSetting('wrap-lanes'), true);
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
  assert.deepEqual(
    writes,
    [source.replace(settings, '{"wrap-lanes":true,"hide-empty-lanes":true}')]
  );
});

test('preserves settings examples and stores a toggle outside an unclosed code fence', async () => {
  const example = [
    '````md',
    '%% kanban:settings',
    '```',
    '{"wrap-lanes":true}',
    '```',
    '%%',
    '````',
  ];
  const frontmatter = '---\nkanban-plugin: board\n---  ';
  const body = [
    '',
    '',
    '## Todo',
    '- [ ] Card with a code example',
    ...example.map((line) => '  ' + line),
    '',
    ...example,
    '',
    '````md',
    'Unclosed code',
  ].join('\n');
  const { manager, writes } = await openBoard(frontmatter + body, false);
  assert.equal(manager.getSetting('wrap-lanes'), null);
  assert.equal(manager.toggleVisibilitySetting('hide-empty-lanes'), true);
  assert.deepEqual(writes, [
    frontmatter + '\n\n%% kanban:settings\n```\n{"hide-empty-lanes":true}\n```\n%%\n' + body,
  ]);
  const reopened = await openBoard(writes[0], false);
  assert.equal(reopened.manager.isVisibilitySettingEnabled('hide-empty-lanes'), true);
  assert.equal(reopened.manager.getSetting('wrap-lanes'), null);
  assert.equal(reopened.manager.state.children[0].children.length, 1);
});

test('undoes deletion and archive with exact Markdown and updates every board view', async () => {
  const { getBoardModifiers } = defaultKanban;
  const { manager, view, writes } = await openBoard(historySource, false);
  const modifiers = getBoardModifiers(view, manager);
  const otherView = {
    data: '',
    initHeaderButtons() {},
    validatePreviewCache() {},
    prerender() {},
    populateViewState() {},
  };
  await manager.registerView(otherView, historySource, false);
  assert.equal(manager.canRestoreHistory('undo'), false);

  modifiers.deleteEntity([0, 1]);
  const deleted = writes.at(-1);
  assert.doesNotMatch(deleted, /Restore me/);
  assert.equal(otherView.data, deleted);
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(writes.at(-1), historySource);
  assert.equal(otherView.data, historySource);
  const restored = manager.state.children[0].children[1];
  assert.equal(restored.data.blockId, 'restore');
  assert.equal(restored.data.checked, true);
  assert.match(restored.data.titleRaw, /Subtask/);
  assert.equal(manager.restoreHistory('redo'), true);
  assert.equal(writes.at(-1), deleted);

  assert.equal(manager.restoreHistory('undo'), true);
  modifiers.archiveItem([0, 1]);
  const archived = writes.at(-1);
  assert.equal(manager.state.data.archive.length, 2);
  assert.equal(manager.restoreHistory('redo'), false);
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(writes.at(-1), historySource);
  assert.equal(manager.state.data.archive.length, 1);
  assert.equal(manager.restoreHistory('redo'), true);
  assert.equal(writes.at(-1), archived);
});

test('records batch archive once and redoes it with the original dates', async (t) => {
  const { manager, writes } = await openBoard(historySource, false, defaultKanban, {
    'archive-with-date': true,
    'archive-date-format': 'YYYY-MM-DD',
  });
  let day = 9;
  t.mock.method(moment, 'now', () => new Date(2026, 11, day, 14, 10).getTime());

  manager.archiveCompletedCards();
  assert.equal(writes.length, 1);
  const archived = writes[0];
  assert.equal(manager.state.data.archive.length, 3);
  assert.match(archived, /2026-12-09 Another/);
  manager.archiveCompletedCards();
  assert.equal(writes.length, 1);
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(writes.at(-1), historySource);
  assert.equal(manager.restoreHistory('undo'), false);
  day = 10;
  assert.equal(manager.restoreHistory('redo'), true);
  assert.equal(writes.at(-1), archived);
});

test('limits history, discards it at cross-board and external edits, and keeps it on save echoes', async () => {
  const { manager, view, writes } = await openBoard(historySource, false);
  const add = (title, history) =>
    manager.setState(
      (board) => {
        const [lane, ...rest] = board.children;
        const item = manager.getNewItem(title, ' ');
        return { ...board, children: [{ ...lane, children: [...lane.children, item] }, ...rest] };
      },
      true,
      history
    );

  for (let index = 0; index < 52; index++) add(`Card ${index}`);
  await manager.registerView(view, writes.at(-1), true);
  manager.saveToDisk();
  assert.equal(writes.length, 52);
  for (let index = 0; index < 50; index++) {
    assert.equal(manager.restoreHistory('undo'), true);
  }
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(manager.state.children[0].children.at(-1).data.titleRaw, 'Card 1');
  assert.equal(manager.restoreHistory('redo'), true);

  add('Moved from another board', 'reset');
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(manager.restoreHistory('redo'), false);
  add('New board edit');
  assert.equal(manager.restoreHistory('undo'), true);
  const external = writes.at(-1).replace('Last', 'External change');
  await manager.registerView(view, external, true);
  assert.equal(manager.restoreHistory('redo'), false);
  assert.equal(view.data, external);
  assert.equal(manager.state.children[1].children[0].data.titleRaw, 'External change');
});

test('refuses to restore stale text, unsaved Markdown drafts, and boards with parse errors', async () => {
  const { getBoardModifiers } = defaultKanban;
  const { manager, view, writes } = await openBoard(historySource, false);
  getBoardModifiers(view, manager).deleteEntity([0, 1]);
  const deleted = writes.at(-1);
  view.data = 'Newer file data';
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(writes.length, 1);
  view.data = deleted;

  const draft = Object.assign(new obsidian.MarkdownView(), {
    file: manager.file,
    data: deleted,
    getViewData: () => deleted + 'Unsaved edit',
  });
  manager.app.workspace.getLeavesOfType = () => [{ view: draft }];
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(writes.length, 1);
  draft.data = draft.getViewData();
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(writes.length, 1);
  manager.app.workspace.getLeavesOfType = () => [];

  const draftInBoardView = {
    ...view,
    contentEl: { querySelector: () => ({}) },
    populateViewState() {},
  };
  await manager.registerView(draftInBoardView, deleted, false);
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(writes.length, 1);
  manager.unregisterView(draftInBoardView);

  manager.setError(new Error('Invalid board'));
  assert.equal(manager.restoreHistory('undo'), false);
  assert.equal(view.data, deleted);
  assert.equal(writes.length, 1);
});

test('restores removed settings before the next edit and retains history across view modes', async () => {
  const { getBoardModifiers } = defaultKanban;
  const { manager, view, writes } = await openBoard(historySource, false);
  const otherView = { ...view, viewSettings: { 'kanban-plugin': 'board' }, populateViewState() {} };
  await manager.registerView(otherView, historySource, false);
  manager.setState((board) => ({
    ...board,
    data: {
      ...board.data,
      settings: { ...board.data.settings, 'record-card-completion-date': true },
    },
  }));
  assert.equal(manager.getSetting('record-card-completion-date'), true);
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(manager.getSetting('record-card-completion-date'), null);

  getBoardModifiers(view, manager).deleteEntity([0, 1]);
  const deleted = writes.at(-1);
  assert.doesNotMatch(deleted, /record-card-completion-date/);
  manager.changeBoardViewMode(view, 'list');
  assert.equal(manager.getSetting('kanban-plugin'), 'list');
  assert.match(writes.at(-1), /^kanban-plugin: list$/m);
  assert.equal(
    writes.at(-1).slice(writes.at(-1).indexOf('## Todo')),
    deleted.slice(deleted.indexOf('## Todo'))
  );
  assert.equal(manager.restoreHistory('undo', otherView), true);
  assert.equal(writes.at(-1), deleted);
  assert.equal(view.viewSettings['kanban-plugin'], 'board');
  assert.equal(otherView.viewSettings['kanban-plugin'], 'board');
  assert.equal(manager.restoreHistory('undo'), true);
  assert.equal(writes.at(-1), historySource);
  assert.equal(manager.restoreHistory('redo'), true);
  assert.equal(manager.restoreHistory('redo', otherView), true);
  assert.equal(view.viewSettings['kanban-plugin'], 'list');
  assert.equal(otherView.viewSettings['kanban-plugin'], 'board');
  manager.changeBoardViewMode(otherView, 'table');
  assert.equal(manager.restoreHistory('undo', view), true);
  assert.equal(view.viewSettings['kanban-plugin'], 'list');
  assert.equal(otherView.viewSettings['kanban-plugin'], 'board');
  assert.equal(manager.restoreHistory('redo', view), true);
  assert.equal(otherView.viewSettings['kanban-plugin'], 'table');
});

test('restores each pane’s own collapse state', async () => {
  const { manager, view, writes } = await openBoard(historySource, false);
  const otherView = { ...view, viewSettings: {}, populateViewState() {} };
  await manager.registerView(otherView, historySource, false);
  const collapse = (pane, value) => {
    pane.setViewState('list-collapse', value);
    manager.setState((board) => ({
      ...board,
      data: { ...board.data, settings: { ...board.data.settings, 'list-collapse': value } },
    }));
  };

  collapse(view, [true, false]);
  const first = writes.at(-1);
  collapse(otherView, [false, true]);
  assert.equal(manager.restoreHistory('undo', view), true);
  assert.deepEqual(view.viewSettings['list-collapse'], [true, false]);
  assert.deepEqual(otherView.viewSettings['list-collapse'], []);
  assert.equal(writes.at(-1), first);
  assert.equal(manager.restoreHistory('redo', view), true);
  assert.deepEqual(view.viewSettings['list-collapse'], [true, false]);
  assert.deepEqual(otherView.viewSettings['list-collapse'], [false, true]);
});

for (const [useTab, indent] of [
  [false, '    '],
  [true, '\t'],
]) {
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
      [
        ['Edited\nbody', false],
        [title, true],
      ]
    );
    assert.equal(reopened.state.data.archive[0].data.titleRaw, 'Old\ndetail');
    assert.equal(reopened.state.data.archive[0].data.checked, true);
  });
}

test('saves multiple settings edits together without discarding newer board settings', () => {
  const { SettingsManager } = defaultKanban;
  let current = { 'lane-width': 272 };
  const timers = new Map();
  let timerId = 0;
  const manager = new SettingsManager(
    { app: {} },
    { onSettingsChange: (applyUpdate) => (current = applyUpdate(current)) },
    current
  );
  manager.win = {
    clearTimeout: (id) => timers.delete(id),
    setTimeout: (callback) => {
      timers.set(++timerId, callback);
      return timerId;
    },
  };

  manager.applySettingsUpdate({ 'wrap-lanes': { $set: true } });
  manager.applySettingsUpdate({ 'lane-width': { $set: 220 } });
  current = { ...current, 'list-collapse': [true] };
  assert.equal(timers.size, 1);
  manager.cleanUp();
  assert.equal(timers.size, 0);
  assert.deepEqual(current, { 'wrap-lanes': true, 'lane-width': 220, 'list-collapse': [true] });
});

test('chooses the insertion side within the targeted masonry lane', () => {
  const { getLaneInsertion } = defaultKanban;
  const target = { getHitbox: () => [240, 160, 470, 360] };
  assert.equal(getLaneInsertion(target, { x: 350, y: 180 }), 'before');
  assert.equal(getLaneInsertion(target, { x: 350, y: 350 }), 'after');
});

test('positions masonry previews using each lane height and matches saved insertion order', () => {
  const { getMasonryPreviewOrder, moveEntity, positionMasonryLanes } = defaultKanban;
  const tracks = { count: 2, width: 100, gap: 10, start: 16, top: 16, bottom: 16 };
  const heights = [60, 120, 80, 40];
  const base = positionMasonryLanes(heights, tracks);
  const previewOrder = getMasonryPreviewOrder(heights, 0, 4);
  const preview = positionMasonryLanes(previewOrder, tracks);

  assert.deepEqual(base, {
    positions: [{ x: 16, y: 16 }, { x: 126, y: 16 }, { x: 16, y: 86 }, { x: 126, y: 146 }],
    height: 202,
  });
  assert.deepEqual(preview, {
    positions: [{ x: 16, y: 16 }, { x: 126, y: 16 }, { x: 16, y: 146 }, { x: 126, y: 106 }],
    height: 202,
  });
  assert.deepEqual(positionMasonryLanes(previewOrder, { ...tracks, count: 1 }), {
    positions: [{ x: 16, y: 16 }, { x: 16, y: 146 }, { x: 16, y: 236 }, { x: 16, y: 286 }],
    height: 362,
  });
  assert.deepEqual(positionMasonryLanes([], tracks), { positions: [], height: 32 });

  const lanes = Array.from({ length: 30 }, (_, id) => ({ id }));
  for (let from = 0; from < lanes.length; from++) {
    for (let to = 0; to <= lanes.length; to++) {
      assert.deepEqual(
        getMasonryPreviewOrder(lanes, from, to),
        moveEntity({ children: lanes }, [from], [to]).children
      );
    }
  }
  assert.deepEqual(lanes.map(({ id }) => id), Array.from({ length: 30 }, (_, index) => index));
});

test('maps filtered masonry previews to the full saved lane order', () => {
  const { getMasonryDropIndex, getMasonryPreviewOrder, moveEntity } = defaultKanban;
  const lanes = Array.from({ length: 8 }, (_, id) => ({ id }));
  for (let mask = 1; mask < 2 ** lanes.length; mask++) {
    const visible = lanes.filter(({ id }) => mask & (1 << id));
    const hidden = lanes.filter(({ id }) => !(mask & (1 << id)));
    const originalIndices = visible.map(({ id }) => id);
    for (const [from, source] of visible.entries()) {
      for (let to = 0; to <= visible.length; to++) {
        const dropIndex = getMasonryDropIndex(originalIndices, from, to);
        const reordered = moveEntity({ children: lanes }, [source.id], [dropIndex]).children;
        assert.deepEqual(
          reordered.filter(({ id }) => mask & (1 << id)),
          getMasonryPreviewOrder(visible, from, to)
        );
        assert.deepEqual(reordered.filter(({ id }) => !(mask & (1 << id))), hidden);
        if (to === from || to === from + 1) assert.deepEqual(reordered, lanes);
      }
    }
  }
});

test('chooses the closest actual masonry slot in the pointed track even if the old target was elsewhere', () => {
  const { findMasonryInsertion, getMasonryInsertionSlots, getMasonryPreviewOrder, positionMasonryLanes } = defaultKanban;
  const tracks = { count: 2, width: 220, gap: 10, start: 16, top: 16, bottom: 16 };
  const heights = [600, 60, 600, 60, 60, 60];
  const slots = getMasonryInsertionSlots(heights, 0, tracks);
  assert.equal(findMasonryInsertion(slots, 1, 1100), 6);
  assert.equal(findMasonryInsertion(slots, 0, 127), 5);
  assert.equal(findMasonryInsertion(slots, 0, 52, 0), 0);
  assert.equal(findMasonryInsertion(slots, 0, 61, 0), 3);
  for (const [sourceIndex, height] of heights.entries()) {
    for (const slot of getMasonryInsertionSlots(heights, sourceIndex, tracks)) {
      const preview = positionMasonryLanes(getMasonryPreviewOrder(heights, sourceIndex, slot.index), tracks);
      const finalIndex = slot.index > sourceIndex ? slot.index - 1 : slot.index;
      assert.deepEqual(slot.position, preview.positions[finalIndex], `source ${height}, slot ${slot.index}`);
    }
  }
});

function startMasonryDrag(t) {
  const { DragManager, SortManager } = defaultKanban;
  const timers = new Map();
  let timerId = 0;
  const win = {
    setTimeout(callback, duration) {
      timers.set(++timerId, { callback, duration });
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
    queueMicrotask,
  };
  const emitter = new EventEmitter();
  const lane = (entityId, index, hitbox) => ({
    entityId,
    scopeId: 'pane',
    getPath: () => [index],
    getHitbox: () => hitbox,
    getData: () => ({ type: 'lane', masonryLane: true, acceptsSort: ['lane'], accepts: [], win }),
  });
  const source = lane('source', 0, [0, 0, 100, 100]);
  const target = lane('target', 1, [120, 0, 220, 200]);
  const entities = new Map([source, target].map((entity) => [entity.entityId, entity]));
  const dragManager = new DragManager(win, emitter, entities, new Map());
  const onDrop = t.mock.fn();
  const start = t.mock.fn();
  const preview = t.mock.fn((pointer) => {
    if (!pointer || pointer.x > 220) return;
    return { index: pointer.y < 100 ? 0 : 2, destination: { x: 16, y: 120 } };
  });
  const clear = t.mock.fn();
  const canCommitDrop = t.mock.fn(() => true);
  const sortManager = new SortManager({ dragManager, onDrop, win }, 'horizontal', undefined, {
    current: { start, preview, clear, canCommitDrop },
  });
  const sourceWrapper = {};
  for (const [entity, wrapper] of [[source, sourceWrapper], [target, {}]]) {
    const element = { style: { getPropertyValue() {}, setProperty() {} } };
    sortManager.registerSortable(entity.entityId, entity, element, wrapper);
  }

  dragManager.dragEntity = source;
  dragManager.dragOrigin = { x: 15, y: 20 };
  dragManager.dragPosition = dragManager.dragOrigin;
  dragManager.dragOriginHitbox = source.getHitbox();
  emitter.emit('dragStart', dragManager.getDragEventData());
  assert.deepEqual(start.mock.calls[0].arguments, [sourceWrapper]);
  const onEnd = t.mock.fn();
  emitter.on('dragEnd', onEnd);
  return {
    dragManager, onDrop, preview, clear, canCommitDrop, timers, source, sourceWrapper, onEnd, sortManager,
  };
}

test('masonry release uses the last pointer position and commits once after the overlay lands', async (t) => {
  const { dragManager, onDrop, preview, clear, timers, source, onEnd } = startMasonryDrag(t);
  dragManager.dragMove({ pageX: 150, pageY: 50 });
  assert.deepEqual(preview.mock.calls.at(-1).arguments, [{ x: 150, y: 50 }, 20, false]);
  dragManager.dragEnd({ type: 'pointerup', pageX: 150, pageY: 150 });
  assert.deepEqual(preview.mock.calls.at(-1).arguments, [{ x: 150, y: 150 }, 20, true]);
  const { destination, duration } = onEnd.mock.calls[0].arguments[0].dropAnimation;
  assert.deepEqual(destination, { x: 16, y: 120 });
  assert.equal(onDrop.mock.callCount(), 0);
  assert.equal(timers.size, 1);
  const [timer] = timers.values();
  assert.equal(timer.duration, duration);
  timer.callback();
  await Promise.resolve();
  assert.equal(onDrop.mock.callCount(), 1);
  assert.equal(onDrop.mock.calls[0].arguments[0], source);
  assert.deepEqual(onDrop.mock.calls[0].arguments[1].getPath(), [2]);
  assert.deepEqual(clear.mock.calls[0].arguments, [false]);
});

test('masonry cancellation and invalid release clear the preview without committing', (t) => {
  for (const type of ['pointercancel', 'pointerup']) {
    const { dragManager, onDrop, clear, timers, onEnd } = startMasonryDrag(t);
    dragManager.dragMove({ pageX: 150, pageY: 150 });
    dragManager.dragEnd({ type, pageX: 230, pageY: 150 });
    assert.equal(onEnd.mock.calls[0].arguments[0].dropAnimation, undefined);
    assert.deepEqual(clear.mock.calls[0].arguments, [true]);
    assert.equal(onDrop.mock.callCount(), 0);
    assert.equal(timers.size, 0);
  }
});

test('masonry release to the same position skips the write', async (t) => {
  const { dragManager, onDrop, clear, timers } = startMasonryDrag(t);
  dragManager.dragEnd({ type: 'pointerup', pageX: 150, pageY: 25 });
  const [timer] = timers.values();
  timer.callback();
  await Promise.resolve();
  assert.equal(onDrop.mock.callCount(), 0);
  assert.deepEqual(clear.mock.calls[0].arguments, [false]);
});

test('masonry does not commit a drop after the visible lane order changes', async (t) => {
  const { dragManager, onDrop, canCommitDrop, clear, timers } = startMasonryDrag(t);
  dragManager.dragEnd({ type: 'pointerup', pageX: 150, pageY: 150 });
  canCommitDrop.mock.mockImplementation(() => false);
  const [timer] = timers.values();
  timer.callback();
  await Promise.resolve();
  assert.equal(onDrop.mock.callCount(), 0);
  assert.deepEqual(clear.mock.calls[0].arguments, [false]);
});

test('masonry release keeps the preview when a longer layout makes its scroll edge eligible again', (t) => {
  const { dragManager, onEnd } = startMasonryDrag(t);
  const pointer = { pageX: 150, pageY: 175 };
  dragManager.dragMove(pointer);
  dragManager.scrollEntities.set('bottom', {
    entityId: 'bottom',
    getData: () => ({ accepts: ['lane'], side: 'bottom', win: dragManager.win }),
    getHitbox: () => [0, 165, 250, 200],
  });
  const onScroll = t.mock.fn();
  dragManager.emitter.on('beginDragScroll', onScroll);
  dragManager.dragEnd({ ...pointer, type: 'pointerup' });
  assert.equal(onScroll.mock.callCount(), 0);
  assert.equal(onEnd.mock.calls[0].arguments[0].masonryInsertionIndex, 2);
});

test('only the active scroll container refreshes the stationary masonry preview at its edge', (t) => {
  const { ScrollManager } = defaultKanban;
  const emitter = new EventEmitter();
  const refreshMasonryDrag = t.mock.fn();
  const dnd = { dragManager: { emitter, refreshMasonryDrag } };
  const origin = new ScrollManager(dnd, 'origin', ['lane'], null);
  const other = new ScrollManager(dnd, 'other', ['lane'], null);
  const requestAnimationFrame = t.mock.fn(() => 1);
  const win = { requestAnimationFrame };
  for (const manager of [origin, other]) {
    manager.scrollState = { x: 0, y: 95, maxX: 0, maxY: 100 };
    manager.scrollEl = {
      win,
      scrollLeft: 0,
      scrollTop: 95,
      scrollWidth: 300,
      scrollHeight: 500,
      offsetWidth: 300,
      offsetHeight: 400,
      scrollBy() { this.scrollTop = 99.5; },
    };
    manager.handleEntityRegistration = () => {};
    manager.bindScrollHandlers();
  }
  const scrollEvent = {
    scrollEntityId: origin.getId('bottom'),
    scrollEntitySide: 'bottom',
    scrollStrength: 10,
  };
  emitter.emit('beginDragScroll', scrollEvent);
  emitter.emit('beginDragScroll', scrollEvent);
  assert.equal(other.activeScroll.size, 0);
  assert.equal(requestAnimationFrame.mock.callCount(), 1);
  requestAnimationFrame.mock.calls[0].arguments[0]();
  assert.equal(origin.activeScroll.size, 0);
  assert.equal(refreshMasonryDrag.mock.callCount(), 1);
  assert.equal(requestAnimationFrame.mock.callCount(), 1);
});

test('discards a hovered drop target when drag scrolling starts', () => {
  const { DragManager } = defaultKanban;
  const target = { entityId: 'previous-row' };
  const events = [];
  const win = {};
  const manager = new DragManager(win, { emit: (...args) => events.push(args) }, new Map(), new Map());
  const edge = { getData: () => ({ accepts: ['item'], win }), getHitbox: () => [0, 0, 100, 35] };
  manager.scrollEntities.set('top', edge);
  manager.dragEntity = { getData: () => ({ type: 'item', win }) };
  manager.dragOrigin = { x: 10, y: 100 };
  manager.dragPosition = { x: 10, y: 20 };
  manager.dragOriginHitbox = [0, 90, 60, 120];
  manager.primaryIntersection = target;
  manager.handleScrollIntersect = () => true;

  manager.calculateDragIntersect();
  manager.dragEnd();

  assert.equal(events[0][0], 'dragLeave');
  assert.equal(events[0][1].primaryIntersection, target);
  assert.equal(events[1][0], 'dragEnd');
  assert.equal(events[1][1].primaryIntersection, undefined);
});

test('round-trips opt-in wrapping and card moves across date columns', async () => {
  const { moveEntity } = defaultKanban;
  const source = [
    '---',
    'kanban-plugin: board',
    '---',
    '',
    ...Array.from({ length: 30 }, (_, i) => `## Day ${i + 1}\n\n${i === 1 ? '- [ ] Move me\n' : ''}`),
  ].join('\n');
  const { manager, writes } = await openBoard(source, false);
  assert.equal(manager.getSetting('wrap-lanes'), null);
  manager.setState((board) => {
    const moved = moveEntity(board, [1, 0], [6, 0]);
    return { ...moved, data: { ...moved.data, settings: { ...moved.data.settings, 'wrap-lanes': true } } };
  });

  const { manager: reopened } = await openBoard(writes[0], false);
  assert.equal(reopened.getSetting('wrap-lanes'), true);
  assert.deepEqual(
    reopened.state.children.map((lane) => lane.data.title),
    Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`)
  );
  assert.equal(reopened.state.children[1].children.length, 0);
  assert.equal(reopened.state.children[6].children[0].data.titleRaw, 'Move me');
});

test('keeps the original note when the settings footer fails to parse', async (t) => {
  const source =
    '---\nkanban-plugin: board\n---\n\n## Todo\n\n%% kanban:settings\n```\ninvalid\n```\n%%';
  const log = t.mock.method(console, 'error', () => {});
  const { manager, view, writes } = await openBoard(source, false);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(manager.hasError(), true);
  defaultKanban.getBoardModifiers(view, manager).toggleItemCompletion([0, 0], 'unavailable');
  manager.saveToDisk();
  assert.deepEqual(writes, []);
  assert.equal(view.getViewData(), source);
});

test('uses the same date field and Markdown for menu actions and completion shortcuts', async (t) => {
  const { constructMenuDatePickerOnChange, getBoardModifiers } = defaultKanban;
  const setting = 'record-card-completion-date';
  const source = '---\nkanban-plugin: board\n---\n\n## Todo\n\n' +
    '- [ ] Draft @{2026-12-12} @@{16:00} ^draft\n    More [[Other]]\n' +
    '- [x] Draft @{2026-12-12} @@{16:00} ^second\n    More [[Other]]\n';
  const { manager, view, writes } = await openBoard(source, false, defaultKanban, { [setting]: true });
  const modifiers = getBoardModifiers(view, manager);
  const items = () => manager.state.children[0].children;
  const ids = items().map(({ id }) => id);
  let day = 9;
  t.mock.method(moment, 'now', () => new Date(2026, 11, day, 14, 10).getTime());

  modifiers.toggleItemCompletion([0, 0], ids[0]);
  assert.equal(writes.length, 1);
  constructMenuDatePickerOnChange({ boardModifiers: modifiers, item: items()[1], path: [0, 1] })([
    new Date(2026, 11, 9),
  ]);
  assert.equal(items()[0].data.titleRaw, items()[1].data.titleRaw);
  assert.equal(items()[0].data.title.replace(' ^draft', ''), items()[1].data.title.replace(' ^second', ''));
  assert.equal(items()[0].data.metadata.dateStr, '2026-12-09');
  assert.equal(items()[0].data.metadata.timeStr, '16:00');

  constructMenuDatePickerOnChange({ boardModifiers: modifiers, item: items()[0], path: [0, 0] })([
    new Date(2026, 11, 13),
  ]);
  assert.equal(items()[0].data.metadata.dateStr, '2026-12-13');
  modifiers.toggleItemCompletion([0, 0], ids[0]);
  modifiers.updateItemDate([0, 1], ids[1]);
  assert.equal(items()[0].data.titleRaw, items()[1].data.titleRaw);
  assert.equal(items()[0].data.metadata.dateStr, undefined);
  assert.equal(items()[0].data.metadata.timeStr, '16:00');

  day = 10;
  modifiers.toggleItemCompletion([0, 0], ids[0]);
  assert.equal(items()[0].data.metadata.dateStr, '2026-12-10');
  assert.equal(items()[0].data.titleRaw.match(/(?<!@)@\{/g).length, 1);
  const { manager: reopened } = await openBoard(writes.at(-1), false);
  const saved = reopened.state.children[0].children[0];
  assert.equal(saved.data.blockId, 'draft');
  assert.equal(saved.data.titleRaw, items()[0].data.titleRaw);
  assert.equal(saved.data.metadata.dateStr, '2026-12-10');

  manager.setState((board) => ({
    ...board,
    data: { ...board.data, settings: { ...board.data.settings, [setting]: false } },
  }));
  modifiers.toggleItemCompletion([0, 0], ids[0]);
  assert.equal(items()[0].data.metadata.dateStr, '2026-12-10');
  const { manager: override } = await openBoard(writes.at(-1), false, defaultKanban, { [setting]: true });
  assert.equal(override.getSetting(setting), false);
});

test('sets and clears dates without altering date-like text in code or normal links', async () => {
  const { getBoardModifiers } = defaultKanban;
  const source = '---\nkanban-plugin: board\n---\n\n## Todo\n\n' +
    '- [ ] Draft `@{2026-12-08}` [[Manual]] @[[2026-12-12]]\n    Details\n' +
    '- [ ] Date in Markdown @[2026-12-12](Journal/2026-12-12.md) [[Manual]]\n' +
    '- [ ] Draft \\@[2026-12-12](Journal/2026-12-12.md) &#64;[2026-12-12](Journal/2026-12-12.md)\n' +
    '- [ ] Read @[2026-12-12](https://example.org/history/2026-12-12.md)\n' +
    '- [x] @{2026-12-12}\n';
  const { manager, view, writes } = await openBoard(source, false);
  const modifiers = getBoardModifiers(view, manager);
  const [first, second, escaped, external, dateOnly] = manager.state.children[0].children;
  assert.equal(second.data.metadata.dateStr, '2026-12-12');
  assert.equal(second.data.metadata.datePath, 'Journal/2026-12-12.md');
  assert.match(second.data.title, /data-href="Journal\/2026-12-12\.md"/);
  assert.equal(escaped.data.metadata.dateStr, undefined);
  assert.equal(external.data.metadata.dateStr, undefined);
  modifiers.updateItemDate([0, 0], first.id, moment([2026, 11, 9]));
  modifiers.updateItemDate([0, 1], second.id);
  modifiers.updateItemDate([0, 2], escaped.id);
  modifiers.updateItemDate([0, 3], external.id);
  modifiers.updateItemDate([0, 4], dateOnly.id);
  const [updated, removed, , , clearedDateOnly] = manager.state.children[0].children;
  assert.equal(updated.data.titleRaw, 'Draft `@{2026-12-08}` [[Manual]] @{2026-12-09}\nDetails');
  assert.equal(removed.data.titleRaw, 'Date in Markdown [[Manual]]');
  assert.equal(removed.data.metadata.dateStr, undefined);
  assert.equal(clearedDateOnly.data.titleRaw, '');
  assert.equal(clearedDateOnly.data.title, '');
  assert.equal(clearedDateOnly.data.checked, true);
  assert.match(writes.at(-1), /^- \[x\] *$/m);
  assert.doesNotMatch(writes.at(-1), /^- \[x\] \[x\]$/m);
  const { manager: reopened } = await openBoard(writes.at(-1), false);
  const saved = reopened.state.children[0].children;
  assert.equal(saved[2].data.titleRaw, escaped.data.titleRaw);
  assert.equal(saved[3].data.titleRaw, external.data.titleRaw);
  assert.equal(saved[4].data.titleRaw, '');
  assert.equal(saved[4].data.checked, true);
});

test('adds a card date outside a trailing unclosed code fence', async () => {
  const { getBoardModifiers } = defaultKanban;
  const source = '---\nkanban-plugin: board\n---\n\n## Todo\n\n- [ ] Draft\n\n    ```text\n    body\n';
  const { manager, view, writes } = await openBoard(source, false);
  const item = manager.state.children[0].children[0];
  getBoardModifiers(view, manager).updateItemDate([0, 0], item.id, moment([2026, 11, 9]));
  const { manager: reopened } = await openBoard(writes.at(-1), false);
  const saved = reopened.state.children[0].children[0];
  assert.equal(saved.data.metadata.dateStr, '2026-12-09');
  assert.match(saved.data.titleRaw, /@\{2026-12-09\}\n\n```text\nbody$/);
});

test('selects the host language and falls back to English for unknown languages and missing keys', () => {
  const { en, zhCN } = defaultKanban;
  for (const key of Object.keys(en)) {
    assert.ok(zhCN[key]?.trim(), `Missing Simplified Chinese translation for ${key}`);
  }

  assert.equal(loadKanban('zh').t('Board view'), '切换视图');
  // The Traditional Chinese word list is empty, so this path should use English.
  assert.equal(loadKanban('zh-TW').t('Archive'), en.Archive);
  assert.equal(loadKanban('fr').t('Hours'), 'Hours');
  assert.equal(loadKanban('missing-locale').t('Board view'), en['Board view']);
  assert.equal(defaultKanban.t('Board view'), en['Board view']);
});

test('localizes Kanban settings when Obsidian derives its language from the system', () => {
  const { t } = loadKanban(null, 'zh');
  assert.equal(t('Kanban Plugin'), '看板插件');
  assert.equal(t('Display card checkbox'), '展示卡片复选框');
  assert.equal(loadKanban('zh', 'en').t('Kanban Plugin'), 'Kanban Plugin');
});

test('localizes the Simplified Chinese date picker and honors the configured start of the week', () => {
  const previousLocale = moment.locale();
  try {
    moment.locale('zh-cn');
    const { getDefaultLocale } = loadKanban('zh');
    const locale = getDefaultLocale();
    assert.equal(locale.months.longhand[0], '一月');
    assert.equal(locale.weekdays.shorthand[1], '周一');
    assert.deepEqual(
      [locale.yearAriaLabel, locale.monthAriaLabel, locale.hourAriaLabel, locale.minuteAriaLabel],
      ['年份', '月份', '小时', '分钟']
    );
    for (const day of [0, 1, 6]) {
      assert.equal(getDefaultLocale({ getSetting: () => day }).firstDayOfWeek, day);
    }
  } finally {
    moment.locale(previousLocale);
  }
});

const markdownLabels = [
  ['Complete', 'Complete', 'Archive'],
  ['完成', '完成', '归档'],
  ['Complete', '完成', '归档'],
];

for (const [firstMarker, secondMarker, archiveTitle] of markdownLabels) {
  test(`round-trips a board with ${firstMarker}, ${secondMarker}, and ${archiveTitle} markers in English and Chinese`, async () => {
    const settings = { 'show-checkboxes': true, 'lane-width': 320 };
    const source = [
      '---',
      'kanban-plugin: board',
      'owner: Ada',
      '---',
      '',
      '## Archive',
      '',
      '- [ ] 原文 **keep**',
      '- [x] Stay',
      '',
      '## 归档',
      '',
      '- [ ] Regular list',
      '',
      '## Done',
      '',
      `**${firstMarker}**`,
      '- [x] Done already',
      '',
      '## Empty done list',
      '',
      `**${secondMarker}**`,
      '',
      '***',
      '',
      `## ${archiveTitle}`,
      '',
      '- [x] Old card',
      '',
      '%% kanban:settings',
      '```',
      JSON.stringify(settings),
      '```',
      '%%',
    ].join('\n');

    for (const [language, complete, archive] of [
      ['en', 'Complete', 'Archive'],
      ['zh', '完成', '归档'],
    ]) {
      const host = loadKanban(language);
      const { manager, writes } = await openBoard(source, false, host);
      assert.equal(manager.hasError(), false);
      const { state } = manager;
      assert.deepEqual(
        state.children.map((lane) => [lane.data.title, lane.data.shouldMarkItemsComplete]),
        [
          ['Archive', false],
          ['归档', false],
          ['Done', true],
          ['Empty done list', true],
        ]
      );
      assert.deepEqual(
        state.data.archive.map(({ data }) => [data.titleRaw, data.checked]),
        [['Old card', true]]
      );
      assert.equal(state.data.frontmatter.owner, 'Ada');
      assert.equal(state.data.settings['lane-width'], 320);

      const from = [0, 0];
      const to = [2, 1];
      manager.setState(
        host.moveEntity(
          state,
          from,
          to,
          (item) => host.maybeCompleteForMove(manager, state, from, manager, state, to, item).next
        )
      );
      assert.equal(writes.length, 1);
      assert.ok(writes[0].includes(`**${complete}**\n- [x] Done already`));
      assert.ok(writes[0].includes(`***\n\n## ${archive}\n\n- [x] Old card`));

      const otherHost = loadKanban(language === 'en' ? 'zh' : 'en');
      const { manager: reopened } = await openBoard(writes[0], false, otherHost);
      assert.equal(reopened.hasError(), false);
      assert.deepEqual(
        reopened.state.children.map((lane) => [
          lane.data.title,
          lane.data.shouldMarkItemsComplete,
          lane.children.map(({ data }) => [data.titleRaw, data.checked]),
        ]),
        [
          ['Archive', false, [['Stay', true]]],
          ['归档', false, [['Regular list', false]]],
          [
            'Done',
            true,
            [
              ['Done already', true],
              ['原文 **keep**', true],
            ],
          ],
          ['Empty done list', true, []],
        ]
      );
      assert.deepEqual(
        reopened.state.data.archive.map(({ data }) => [data.titleRaw, data.checked]),
        [['Old card', true]]
      );
      assert.deepEqual(reopened.state.data.settings, state.data.settings);
      assert.deepEqual(reopened.state.data.frontmatter, state.data.frontmatter);
    }
  });
}

test('preserves same-language legacy markers and checks cross-language marker structure', async () => {
  for (const [language, complete, archive, alternate] of [
    ['en', 'Complete', 'Archive', '完成'],
    ['zh', '完成', '归档', 'Complete'],
    ['ja', '完了', 'アーカイブ', 'Complete'],
  ]) {
    const alternateArchive = language === 'en' ? '归档' : 'Archive';
    const source = [
      '---\nkanban-plugin: board\n---',
      `## Legacy\n\n<!-- note -->\n\n**${complete}**\n- [x] Done`,
      `## Plain text\n\n${alternate}\n\n- [ ] Task`,
      `## Other paragraph\n\n**${alternate}**\n\nNotes\n\n- [ ] Task`,
      `## Plain list\n\n**${alternate}**\n\n- Note`,
      `## Formatted checkbox\n\n**${alternate}**\n\n- **[x]**`,
      `## Empty card\n\n**${alternate}**\n\n- [ ]`,
      `***\n\n## ${alternateArchive}\n\n- \\[x\\]`,
      `***\n\n## ${archive}\n\n<!-- note -->\n\n- [x] Old task\n- Old plain bullet`,
    ].join('\n\n');

    const host = loadKanban(language);
    const { manager } = await openBoard(source, false, host);
    assert.equal(manager.hasError(), false);
    assert.deepEqual(
      manager.state.children.map((lane) => [lane.data.title, lane.data.shouldMarkItemsComplete]),
      [
        ['Legacy', true],
        ['Plain text', false],
        ['Other paragraph', false],
        ['Plain list', false],
        ['Formatted checkbox', false],
        ['Empty card', true],
        [alternateArchive, false],
      ]
    );
    assert.deepEqual(
      manager.state.data.archive.map(({ data }) => data.titleRaw),
      ['Old task', 'Old plain bullet']
    );
  }
});

test('shows localized parse errors and protects the original Markdown in a Chinese environment', async (testContext) => {
  testContext.mock.method(console, 'error', () => {});
  const host = loadKanban('zh');
  for (const [source, message] of [
    ['---\nkanban-plugin: board\ninvalid: [\n---\n', '无效的看板文件：无法解析笔记属性'],
    [
      '---\nkanban-plugin: board\n---\n\n%% kanban:settings\n```\ninvalid\n```\n%%',
      '无效的看板文件：无法解析看板设置',
    ],
  ]) {
    const { manager, writes, view } = await openBoard(source, false, host);
    assert.equal(manager.hasError(), true);
    assert.equal(manager.state.data.errors[0].description, message);
    manager.saveToDisk();
    assert.deepEqual(writes, []);
    assert.equal(view.getViewData(), source);
  }
});
