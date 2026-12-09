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
      export { SettingsManager } from './src/Settings';
      export { StateManager } from './src/StateManager';
      export { getDefaultLocale } from './src/components/Editor/datePickerLocale';
      export { bindEditorClickOutside } from './src/components/Editor/useEditorClickOutside';
      export { maybeCompleteForMove } from './src/components/helpers';
      export { DragManager } from './src/dnd/managers/DragManager';
      export { getLaneInsertion } from './src/dnd/util/hitbox';
      export { moveEntity } from './src/dnd/util/data';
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

async function openBoard(data, useTab, kanban = defaultKanban) {
  const { KanbanView, StateManager } = kanban;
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
  const manager = new StateManager(
    app,
    view,
    data,
    () => {},
    () => ({})
  );
  await ready;
  return { manager, view, writes };
}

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
  manager.saveToDisk();
  assert.deepEqual(writes, []);
  assert.equal(view.getViewData(), source);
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
