import update from 'immutability-helper';
import { App, MarkdownView, TFile, moment } from 'obsidian';
import { useEffect, useState } from 'preact/compat';

import { KanbanView } from './KanbanView';
import {
  BoardVisibilitySetting,
  KanbanFormat,
  KanbanSettings,
  SettingRetrievers,
} from './Settings';
import { getDefaultDateFormat, getDefaultTimeFormat } from './components/helpers';
import { Board, BoardTemplate, Item } from './components/types';
import { isCardComplete } from './helpers/cardCompletion';
import { ListFormat } from './parsers/List';
import { BaseFormat, frontmatterKey, shouldRefreshBoard } from './parsers/common';
import { getTaskStatusDone } from './parsers/helpers/inlineMetadata';
import { setBoardViewMode } from './parsers/parseMarkdown';
import { defaultDateTrigger, defaultMetadataPosition, defaultTimeTrigger } from './settingHelpers';

export type HistoryDirection = 'undo' | 'redo';

interface MarkdownChange {
  before: string;
  after: string;
  modeChange?: { view: KanbanView; before: KanbanFormat };
  collapseChanges: Array<{ view: KanbanView; before: boolean[]; after: boolean[] }>;
}

const historyLimit = 50;
const expanded: boolean[] = [];

export class StateManager {
  onEmpty: () => void;
  getGlobalSettings: () => KanbanSettings;

  stateReceivers: Array<(state: Board) => void> = [];
  settingsNotifiers: Map<keyof KanbanSettings, Array<() => void>> = new Map();

  viewSet: Set<KanbanView> = new Set();
  compiledSettings: KanbanSettings = {};

  app: App;
  state: Board;
  file: TFile;

  parser: BaseFormat;
  private markdown: string;
  private undoHistory: MarkdownChange[] = [];
  private redoHistory: MarkdownChange[] = [];
  private viewCollapses = new Map<KanbanView, boolean[]>();

  constructor(
    app: App,
    initialView: KanbanView,
    initialData: string,
    onEmpty: () => void,
    getGlobalSettings: () => KanbanSettings
  ) {
    this.app = app;
    this.file = initialView.file;
    this.onEmpty = onEmpty;
    this.getGlobalSettings = getGlobalSettings;
    this.parser = new ListFormat(this);
    this.markdown = initialData;

    this.registerView(initialView, initialData, true);
  }

  getAView(): KanbanView {
    return this.viewSet.values().next().value;
  }

  hasError(): boolean {
    return !!this.state?.data?.errors?.length;
  }

  async registerView(view: KanbanView, data: string, shouldParseData: boolean) {
    this.viewSet.add(view);

    const newMarkdown = shouldParseData && data !== this.markdown;
    if (newMarkdown) {
      this.clearHistory();
      this.updateMarkdown(data);
      if (this.state) this.setState(this.getParsedBoard(data, false), false);
    } else {
      view.data = this.markdown;
    }

    if (!this.state) {
      // Let the loading indicator render before parsing the first view.
      await new Promise((res) => activeWindow.setTimeout(res, 10));
      if (!this.viewSet.has(view)) return;
      if (!this.state) this.setState(this.getParsedBoard(this.markdown), false);
    }

    try {
      await view.prerender(this.state);
      if (this.viewSet.has(view)) {
        view.populateViewState(this.state.data.settings);
        this.viewCollapses.set(view, view.viewSettings?.['list-collapse'] ?? expanded);
      }
    } catch (e) {
      if (this.viewSet.has(view)) this.setError(e);
    }
  }

  unregisterView(view: KanbanView) {
    if (this.viewSet.has(view)) {
      this.viewSet.delete(view);
      this.viewCollapses.delete(view);

      if (this.viewSet.size === 0) {
        this.onEmpty();
      } else {
        for (const change of [...this.undoHistory, ...this.redoHistory]) {
          if (change.modeChange?.view === view) delete change.modeChange;
          change.collapseChanges = change.collapseChanges.filter((entry) => entry.view !== view);
        }
      }
    }
  }

  buildSettingRetrievers(): SettingRetrievers {
    return {
      getGlobalSettings: this.getGlobalSettings,
      getGlobalSetting: this.getGlobalSetting,
      getSetting: this.getSetting,
    };
  }

  private updateMarkdown(data: string) {
    this.markdown = data;
    this.viewSet.forEach((view) => {
      view.data = data;
    });
  }

  private clearHistory() {
    this.undoHistory.length = 0;
    this.redoHistory.length = 0;
  }

  saveToDisk(history: 'record' | 'reset' = 'record') {
    if (!this.getAView() || !this.state || this.hasError()) return false;
    return this.saveMarkdown(this.parser.boardToMd(this.state), history);
  }

  private saveMarkdown(
    after: string,
    history?: 'record' | 'reset',
    modeChange?: MarkdownChange['modeChange']
  ) {
    const before = this.markdown;
    const collapseChanges: MarkdownChange['collapseChanges'] = [];
    for (const view of this.viewSet) {
      const previous = this.viewCollapses.get(view) ?? expanded;
      const next = view.viewSettings?.['list-collapse'] ?? expanded;
      this.viewCollapses.set(view, next);
      if (history === 'record' && previous !== next) {
        collapseChanges.push({ view, before: previous, after: next });
      }
    }
    if (before === after) return true;

    this.getAView().requestSaveToDisk(after);
    this.updateMarkdown(after);
    if (history === 'reset') {
      this.clearHistory();
    } else if (history === 'record') {
      this.undoHistory.push({ before, after, modeChange, collapseChanges });
      if (this.undoHistory.length > historyLimit) this.undoHistory.shift();
      this.redoHistory.length = 0;
    }
    return true;
  }

  private canReplaceMarkdown(expected: string) {
    return (
      !this.hasError() &&
      this.getAView()?.data === expected &&
      !this.app.workspace.getLeavesOfType('markdown').some(({ view }) => {
        return (
          view instanceof MarkdownView && view.file === this.file && view.getViewData() !== expected
        );
      })
    );
  }

  canRestoreHistory(direction: HistoryDirection) {
    const history = direction === 'undo' ? this.undoHistory : this.redoHistory;
    const change = history[history.length - 1];
    return (
      !!change &&
      this.canReplaceMarkdown(direction === 'undo' ? change.after : change.before) &&
      !Array.from(this.viewSet).some((view) =>
        view.contentEl?.querySelector('.cm-table-widget .cm-editor')
      )
    );
  }

  restoreHistory(direction: HistoryDirection, view = this.getAView()) {
    if (!this.canRestoreHistory(direction)) return false;
    const undo = direction === 'undo';
    const from = undo ? this.undoHistory : this.redoHistory;
    const to = undo ? this.redoHistory : this.undoHistory;
    const change = from[from.length - 1];
    const markdown = undo ? change.before : change.after;
    const board = this.getParsedBoard(markdown, false);
    const [error] = board.data.errors;
    if (error) {
      this.setError(new Error(error.description));
      return false;
    }

    const oldSettings = this.state.data.settings;
    const newSettings = board.data.settings;

    if (!this.setState(board, false)) return false;
    for (const entry of change.collapseChanges) {
      entry.view.setViewState('list-collapse', undo ? entry.before : entry.after);
    }
    if (oldSettings[frontmatterKey] !== newSettings[frontmatterKey]) {
      const modeChange = change.modeChange;
      const mode = undo && modeChange ? modeChange.before : newSettings[frontmatterKey];
      (modeChange?.view ?? view).setViewState(frontmatterKey, mode);
    }
    this.saveMarkdown(markdown);
    from.pop();
    to.push(change);
    return true;
  }

  changeBoardViewMode(view: KanbanView, mode: KanbanFormat) {
    if (!this.state || !this.canReplaceMarkdown(this.markdown)) return;

    try {
      const markdown = setBoardViewMode(this.markdown, mode);
      const before = view.getViewState(frontmatterKey);
      view.setViewState(frontmatterKey, mode);
      if (markdown === this.markdown) {
        this.softRefresh();
        return;
      }
      const board = update(this.state, {
        data: {
          settings: { [frontmatterKey]: { $set: mode } },
          frontmatter: { [frontmatterKey]: { $set: mode } },
        },
      });
      if (this.setState(board, false)) this.saveMarkdown(markdown, 'record', { view, before });
    } catch (e) {
      this.setError(e);
    }
  }

  isVisibilitySettingEnabled(key: BoardVisibilitySetting) {
    return this.state?.data.settings[key] === true;
  }

  toggleVisibilitySetting(key: BoardVisibilitySetting) {
    if (!this.state || !this.canReplaceMarkdown(this.markdown)) return false;

    try {
      const enabled = !this.isVisibilitySettingEnabled(key);
      const markdown = this.parser.setVisibilitySetting(this.markdown, key, enabled);
      const board = update(this.state, {
        data: { settings: { [key]: { $set: enabled } } },
      });
      return this.setState(board, false) && this.saveMarkdown(markdown, 'record');
    } catch (e) {
      this.setError(e);
      return false;
    }
  }

  softRefresh() {
    this.stateReceivers.forEach((receiver) => receiver({ ...this.state }));
  }

  forceRefresh() {
    if (this.state) {
      try {
        this.compileSettings();
        this.state = this.parser.reparseBoard();

        this.stateReceivers.forEach((receiver) => receiver(this.state));
        this.settingsNotifiers.forEach((notifiers) => {
          notifiers.forEach((fn) => fn());
        });
        this.viewSet.forEach((view) => view.initHeaderButtons());
      } catch (e) {
        console.error(e);
        this.setError(e);
      }
    }
  }

  setState(
    state: Board | ((board: Board) => Board),
    shouldSave: boolean = true,
    history: 'record' | 'reset' = 'record'
  ) {
    try {
      const oldState = this.state;
      const oldSettings = oldState?.data.settings;
      const newState = typeof state === 'function' ? state(this.state) : state;
      if (shouldSave && oldState === newState) return !this.hasError();
      const newSettings = newState?.data.settings;

      if (
        shouldSave &&
        oldSettings &&
        newSettings &&
        shouldRefreshBoard(oldSettings, newSettings)
      ) {
        this.state = update(this.state, {
          data: {
            settings: {
              $set: newSettings,
            },
          },
        });
        this.compileSettings();
        this.state = this.parser.reparseBoard();
      } else {
        this.state = newState;
        this.compileSettings();
      }

      this.viewSet.forEach((view) => {
        view.initHeaderButtons();
        view.validatePreviewCache(newState);
      });

      const saved = !shouldSave || this.saveToDisk(history);

      this.stateReceivers.forEach((receiver) => receiver(this.state));

      if (oldSettings !== newSettings && newSettings) {
        this.settingsNotifiers.forEach((notifiers, key) => {
          if ((!oldSettings && newSettings) || oldSettings[key] !== newSettings[key]) {
            notifiers.forEach((fn) => fn());
          }
        });
      }
      return saved;
    } catch (e) {
      console.error(e);
      this.setError(e);
      return false;
    }
  }

  useState(): Board {
    const [state, setState] = useState(this.state);

    useEffect(() => {
      this.stateReceivers.push((state) => setState(state));
      setState(this.state);
      return () => {
        this.stateReceivers.remove(setState);
      };
    }, []);

    return state;
  }

  useSetting<K extends keyof KanbanSettings>(key: K): KanbanSettings[K] {
    const [state, setState] = useState<KanbanSettings[K]>(this.getSetting(key));

    useEffect(() => {
      const receiver = () => setState(this.getSetting(key));

      if (this.settingsNotifiers.has(key)) {
        this.settingsNotifiers.get(key).push(receiver);
      } else {
        this.settingsNotifiers.set(key, [receiver]);
      }

      return () => {
        this.settingsNotifiers.get(key).remove(receiver);
      };
    }, []);

    return state;
  }

  compileSettings(suppliedSettings?: KanbanSettings) {
    const globalKeys = this.getGlobalSetting('metadata-keys') || [];
    const localKeys = this.getSettingRaw('metadata-keys', suppliedSettings) || [];
    const metadataKeys = Array.from(new Set([...globalKeys, ...localKeys]));

    const dateFormat =
      this.getSettingRaw('date-format', suppliedSettings) || getDefaultDateFormat(this.app);
    const dateDisplayFormat =
      this.getSettingRaw('date-display-format', suppliedSettings) || dateFormat;

    const timeFormat =
      this.getSettingRaw('time-format', suppliedSettings) || getDefaultTimeFormat(this.app);

    const archiveDateFormat =
      this.getSettingRaw('archive-date-format', suppliedSettings) || `${dateFormat} ${timeFormat}`;

    this.compiledSettings = {
      [frontmatterKey]: this.getSettingRaw(frontmatterKey, suppliedSettings) || 'board',
      'date-format': dateFormat,
      'date-display-format': dateDisplayFormat,
      'date-time-display-format': dateDisplayFormat + ' ' + timeFormat,
      'date-trigger': this.getSettingRaw('date-trigger', suppliedSettings) || defaultDateTrigger,
      'inline-metadata-position':
        this.getSettingRaw('inline-metadata-position', suppliedSettings) || defaultMetadataPosition,
      'time-format': timeFormat,
      'time-trigger': this.getSettingRaw('time-trigger', suppliedSettings) || defaultTimeTrigger,
      'link-date-to-daily-note': this.getSettingRaw('link-date-to-daily-note', suppliedSettings),
      'move-dates': this.getSettingRaw('move-dates', suppliedSettings),
      'move-tags': this.getSettingRaw('move-tags', suppliedSettings),
      'move-task-metadata': this.getSettingRaw('move-task-metadata', suppliedSettings),
      'metadata-keys': metadataKeys,
      'archive-date-separator':
        this.getSettingRaw('archive-date-separator', suppliedSettings) || '',
      'archive-date-format': archiveDateFormat,
      'show-add-list': this.getSettingRaw('show-add-list', suppliedSettings) ?? true,
      'show-archive-all': this.getSettingRaw('show-archive-all', suppliedSettings) ?? true,
      'show-view-as-markdown':
        this.getSettingRaw('show-view-as-markdown', suppliedSettings) ?? true,
      'show-board-settings': this.getSettingRaw('show-board-settings', suppliedSettings) ?? true,
      'show-search': this.getSettingRaw('show-search', suppliedSettings) ?? true,
      'show-set-view': this.getSettingRaw('show-set-view', suppliedSettings) ?? true,
      'tag-colors': this.getSettingRaw('tag-colors', suppliedSettings) ?? [],
      'tag-sort': this.getSettingRaw('tag-sort', suppliedSettings) ?? [],
      'date-colors': this.getSettingRaw('date-colors', suppliedSettings) ?? [],
      'tag-action': this.getSettingRaw('tag-action', suppliedSettings) ?? 'obsidian',
    };
  }

  getSetting = <K extends keyof KanbanSettings>(
    key: K,
    suppliedLocalSettings?: KanbanSettings
  ): KanbanSettings[K] => {
    if (suppliedLocalSettings?.[key] !== undefined) {
      return suppliedLocalSettings[key];
    }

    if (this.compiledSettings?.[key] !== undefined) {
      return this.compiledSettings[key];
    }

    return this.getSettingRaw(key);
  };

  getSettingRaw = <K extends keyof KanbanSettings>(
    key: K,
    suppliedLocalSettings?: KanbanSettings
  ): KanbanSettings[K] => {
    const localSettings = suppliedLocalSettings ?? this.state?.data?.settings;
    if (localSettings?.[key] !== undefined) {
      return localSettings[key];
    }

    return this.getGlobalSetting(key);
  };

  getGlobalSetting = <K extends keyof KanbanSettings>(key: K): KanbanSettings[K] => {
    const globalSettings = this.getGlobalSettings();

    if (globalSettings?.[key] !== undefined) {
      return globalSettings[key];
    }

    return null;
  };

  getParsedBoard(data: string, reuseState = true) {
    const trimmedContent = data.trim();

    let board: Board = {
      ...BoardTemplate,
      id: this.file.path,
      children: [],
      data: {
        archive: [],
        settings: { [frontmatterKey]: 'board' },
        frontmatter: {},
        isSearching: false,
        errors: [],
      },
    };

    try {
      if (trimmedContent) {
        board = this.parser.mdToBoard(trimmedContent, reuseState);
      }
    } catch (e) {
      console.error(e);

      board = update(board, {
        data: {
          errors: {
            $push: [{ description: e.message || e.toString(), stack: e.stack }],
          },
        },
      });
    }

    return board;
  }

  setError(e: Error) {
    this.setState(
      update(this.state, {
        data: {
          errors: {
            $push: [{ description: e.message || e.toString(), stack: e.stack }],
          },
        },
      }),
      false
    );
  }

  onFileMetadataChange() {
    this.reparseBoardFromMd();
  }

  async reparseBoardFromMd() {
    try {
      if (this.state) this.setState(this.getParsedBoard(this.markdown), false);
    } catch (e) {
      console.error(e);
      this.setError(e);
    }
  }

  archiveCompletedCards() {
    if (!this.state || this.hasError()) return;
    const board = this.state;

    const archived: Item[] = [];
    const doneStatus = getTaskStatusDone(this.app);
    const shouldAppendArchiveDate = !!this.getSetting('archive-with-date');
    const archiveDateSeparator = this.getSetting('archive-date-separator');
    const archiveDateFormat = this.getSetting('archive-date-format');
    const archiveDateAfterTitle = this.getSetting('append-archive-date');

    const appendArchiveDate = (item: Item) => {
      const newTitle = [moment().format(archiveDateFormat)];

      if (archiveDateSeparator) newTitle.push(archiveDateSeparator);

      newTitle.push(item.data.titleRaw);

      if (archiveDateAfterTitle) newTitle.reverse();

      const titleRaw = newTitle.join(' ');

      return this.parser.updateItemContent(item, titleRaw);
    };

    const lanes = board.children.map((lane) => {
      return update(lane, {
        children: {
          $set: lane.children.filter((item) => {
            const isComplete = isCardComplete(lane, item, doneStatus);
            if (isComplete) {
              archived.push(item);
            }

            return !isComplete;
          }),
        },
      });
    });

    if (!archived.length) return;

    try {
      this.setState(
        update(board, {
          children: {
            $set: lanes,
          },
          data: {
            archive: {
              $push: shouldAppendArchiveDate ? archived.map(appendArchiveDate) : archived,
            },
          },
        })
      );
    } catch (e) {
      this.setError(e);
    }
  }

  getNewItem(content: string, checkChar: string, forceEdit?: boolean) {
    return this.parser.newItem(content, checkChar, forceEdit);
  }

  updateItemContent(item: Item, content: string) {
    return this.parser.updateItemContent(item, content);
  }
}
