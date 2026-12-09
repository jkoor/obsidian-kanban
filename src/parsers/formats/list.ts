import update from 'immutability-helper';
import { Content, List, Parent, Root } from 'mdast';
import { ListItem } from 'mdast-util-from-markdown/lib';
import { toString } from 'mdast-util-to-string';
import { App, stringifyYaml } from 'obsidian';
import { KanbanSettings } from 'src/Settings';
import { StateManager } from 'src/StateManager';
import { generateInstanceId } from 'src/components/helpers';
import {
  Board,
  BoardTemplate,
  Item,
  ItemData,
  ItemTemplate,
  Lane,
  LaneTemplate,
} from 'src/components/types';
import { laneTitleWithMaxItems } from 'src/helpers';
import { defaultSort } from 'src/helpers/util';
import { visit } from 'unist-util-visit';

import {
  archiveHeading,
  archiveLabel,
  archiveLabels,
  archiveString,
  completeLabel,
  completeLabels,
  completeString,
  settingsToCodeblock,
} from '../common';
import { DateNode, FileNode, TimeNode, ValueNode } from '../extensions/types';
import {
  ContentBoundary,
  getNextOfType,
  getNextSibling,
  getNodeContentBoundary,
  getPrevSibling,
  getStringFromBoundary,
} from '../helpers/ast';
import { hydrateItem, preprocessTitle } from '../helpers/hydrateBoard';
import { extractInlineFields, taskFields } from '../helpers/inlineMetadata';
import {
  addBlockId,
  dedentNewLines,
  executeDeletion,
  indentNewLines,
  markRangeForDeletion,
  parseLaneTitle,
  removeBlockId,
  replaceBrs,
  replaceNewLines,
} from '../helpers/parser';
import { parseFragment } from '../parseMarkdown';

interface TaskItem extends ListItem {
  checkChar?: string;
}

export function listItemToItemData(stateManager: StateManager, md: string, item: TaskItem) {
  const moveTags = stateManager.getSetting('move-tags');
  const moveDates = stateManager.getSetting('move-dates');

  const startNode = item.children.first();
  const endNode = item.children.last();
  const startBoundary = startNode?.type === 'paragraph' ? getNodeContentBoundary(startNode) : null;
  const endBoundary = endNode?.type === 'paragraph' ? getNodeContentBoundary(endNode) : null;

  const start = startBoundary?.start ?? startNode?.position.start.offset ?? item.position.end.offset;
  const end = endBoundary?.end ?? endNode?.position.end.offset ?? start;
  const itemBoundary: ContentBoundary = { start, end };

  let itemContent = getStringFromBoundary(md, itemBoundary);

  // Handle empty task
  if (
    (startNode?.type === 'paragraph' && !startNode.children.length) ||
    itemContent === '[' + (item.checked ? item.checkChar : ' ') + ']'
  ) {
    itemContent = '';
  }

  let title = itemContent;
  let titleSearch = '';

  visit(
    item,
    ['text', 'wikilink', 'embedWikilink', 'image', 'inlineCode', 'code', 'hashtag'],
    (node: any, i, parent) => {
      if (node.type === 'hashtag') {
        if (!parent.children.first()?.value?.startsWith('```')) {
          titleSearch += ' #' + node.value;
        }
      } else {
        titleSearch += node.value || node.alt || '';
      }
    }
  );

  const itemData: ItemData = {
    titleRaw: removeBlockId(dedentNewLines(replaceBrs(itemContent))),
    blockId: undefined,
    title: '',
    titleSearch,
    titleSearchRaw: titleSearch,
    metadata: {
      dateStr: undefined,
      date: undefined,
      time: undefined,
      timeStr: undefined,
      tags: [],
      fileAccessor: undefined,
      file: undefined,
      fileMetadata: undefined,
      fileMetadataOrder: undefined,
    },
    checked: item.checked,
    checkChar: item.checked ? item.checkChar || ' ' : ' ',
  };

  visit(
    item,
    (node) => {
      return node.type !== 'paragraph';
    },
    (node, i, parent) => {
      const genericNode = node as ValueNode;

      if (genericNode.type === 'blockid') {
        itemData.blockId = genericNode.value;
        return true;
      }

      if (
        genericNode.type === 'hashtag' &&
        !(parent.children.first() as any)?.value?.startsWith('```')
      ) {
        if (!itemData.metadata.tags) {
          itemData.metadata.tags = [];
        }

        itemData.metadata.tags.push('#' + genericNode.value);

        if (moveTags) {
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (
        genericNode.type === 'date' ||
        genericNode.type === 'dateLink' ||
        (genericNode.type === 'link' && (genericNode as DateNode).date)
      ) {
        itemData.metadata.dateStr = (genericNode as DateNode).date;
        itemData.metadata.datePath = (genericNode as DateNode).datePath;

        if (moveDates) {
          const triggerLength =
            genericNode.type === 'link' ? stateManager.getSetting('date-trigger').length : 0;
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start - triggerLength,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (genericNode.type === 'time') {
        itemData.metadata.timeStr = (genericNode as TimeNode).time;
        if (moveDates) {
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (genericNode.type === 'embedWikilink') {
        itemData.metadata.fileAccessor = (genericNode as FileNode).fileAccessor;
        return true;
      }

      if (genericNode.type === 'wikilink') {
        itemData.metadata.fileAccessor = (genericNode as FileNode).fileAccessor;
        itemData.metadata.fileMetadata = (genericNode as FileNode).fileMetadata;
        itemData.metadata.fileMetadataOrder = (genericNode as FileNode).fileMetadataOrder;
        return true;
      }

      if (genericNode.type === 'link' && (genericNode as FileNode).fileAccessor) {
        itemData.metadata.fileAccessor = (genericNode as FileNode).fileAccessor;
        itemData.metadata.fileMetadata = (genericNode as FileNode).fileMetadata;
        itemData.metadata.fileMetadataOrder = (genericNode as FileNode).fileMetadataOrder;
        return true;
      }

      if (genericNode.type === 'embedLink') {
        itemData.metadata.fileAccessor = (genericNode as FileNode).fileAccessor;
        return true;
      }
    }
  );

  itemData.title = preprocessTitle(stateManager, dedentNewLines(executeDeletion(title)));

  const firstLineEnd = itemData.title.indexOf('\n');
  const inlineFields = extractInlineFields(stateManager.app, itemData.title, true);

  if (inlineFields?.length) {
    const inlineMetadata = (itemData.metadata.inlineMetadata = inlineFields.reduce((acc, curr) => {
      if (!taskFields.has(curr.key)) acc.push(curr);
      else if (firstLineEnd <= 0 || curr.end < firstLineEnd) acc.push(curr);

      return acc;
    }, []));

    const moveTaskData = stateManager.getSetting('move-task-metadata');
    const moveMetadata = stateManager.getSetting('inline-metadata-position') !== 'body';

    if (moveTaskData || moveMetadata) {
      let title = itemData.title;
      for (const item of [...inlineMetadata].reverse()) {
        const isTask = taskFields.has(item.key);

        if (isTask && !moveTaskData) continue;
        if (!isTask && !moveMetadata) continue;

        title = title.slice(0, item.start) + title.slice(item.end);
      }

      itemData.title = title;
    }
  }

  itemData.metadata.tags?.sort(defaultSort);

  return itemData;
}

function isCompletionMarker(node: Content) {
  if (node?.type !== 'paragraph' || node.children.length !== 1) return false;

  const [strong] = node.children;
  if (strong.type !== 'strong' || strong.children.length !== 1) return false;

  const [label] = strong.children;
  return label.type === 'text' && completeLabels.has(label.value);
}

function isTaskList(node: Content, md: string) {
  return (
    node?.type === 'list' &&
    node.children.every((item) => {
      if (typeof item.checked === 'boolean') return true;

      // An empty card's bare checkbox token remains a plain paragraph in the AST.
      const [paragraph] = item.children;
      return (
        item.children.length === 1 &&
        paragraph.type === 'paragraph' &&
        /^\[.\]$/.test(md.slice(paragraph.position.start.offset, paragraph.position.end.offset))
      );
    })
  );
}

function isSettingsFooter(node: Content) {
  return node?.type === 'paragraph' && toString(node).startsWith('%% kanban:settings');
}

export function astToUnhydratedBoard(
  stateManager: StateManager,
  settings: KanbanSettings,
  frontmatter: Record<string, any>,
  root: Root,
  md: string
): Board {
  const lanes: Lane[] = [];
  const archive: Item[] = [];
  root.children.forEach((child, index) => {
    if (child.type === 'heading') {
      const headingBoundary = getNodeContentBoundary(child as Parent);
      const title = getStringFromBoundary(md, headingBoundary);
      const next = getNextSibling(root.children, index);
      let shouldMarkItemsComplete = false;
      let hasEmptyCompletionMarker = false;

      const list = getNextOfType(root.children, index, 'list', (node, nodeIndex) => {
        if (node.type === 'heading' || isSettingsFooter(node)) return false;

        if (!shouldMarkItemsComplete && node.type === 'paragraph') {
          if (toString(node) === completeLabel) {
            shouldMarkItemsComplete = true;
          } else if (isCompletionMarker(node)) {
            const following = getNextSibling(root.children, nodeIndex);
            shouldMarkItemsComplete = isTaskList(following, md);
            hasEmptyCompletionMarker ||=
              !following ||
              following.type === 'heading' ||
              following.type === 'thematicBreak' ||
              isSettingsFooter(following);
          }
        }

        return true;
      }) as List | null;

      shouldMarkItemsComplete ||= !list && hasEmptyCompletionMarker;

      if (
        list &&
        getPrevSibling(root.children, index)?.type === 'thematicBreak' &&
        (toString(child, { includeImageAlt: false }) === archiveLabel ||
          (child.depth === 2 && archiveLabels.has(title) && next === list && isTaskList(list, md)))
      ) {
        archive.push(
          ...list.children.map((listItem) => {
            return {
              ...ItemTemplate,
              id: generateInstanceId(),
              data: listItemToItemData(stateManager, md, listItem),
            };
          })
        );

        return;
      }

      if (!list) {
        lanes.push({
          ...LaneTemplate,
          children: [],
          id: generateInstanceId(),
          data: {
            ...parseLaneTitle(title),
            shouldMarkItemsComplete,
          },
        });
      } else {
        lanes.push({
          ...LaneTemplate,
          children: list.children.map((listItem) => {
            const data = listItemToItemData(stateManager, md, listItem);
            return {
              ...ItemTemplate,
              id: generateInstanceId(),
              data,
            };
          }),
          id: generateInstanceId(),
          data: {
            ...parseLaneTitle(title),
            shouldMarkItemsComplete,
          },
        });
      }
    }
  });

  return {
    ...BoardTemplate,
    id: stateManager.file.path,
    children: lanes,
    data: {
      settings,
      frontmatter,
      archive,
      isSearching: false,
      errors: [],
    },
  };
}

export function updateItemContent(stateManager: StateManager, oldItem: Item, newContent: string) {
  const content = indentNewLines(stateManager.app, newContent);
  const md = `- [${oldItem.data.checkChar}] ${addBlockId(content, oldItem)}`;

  const ast = parseFragment(stateManager, md);
  const itemData = listItemToItemData(stateManager, md, (ast.children[0] as List).children[0]);
  const newItem = update(oldItem, {
    data: {
      $set: itemData,
    },
  });

  try {
    hydrateItem(stateManager, newItem);
  } catch (e) {
    console.error(e);
  }

  return newItem;
}

export function newItem(
  stateManager: StateManager,
  newContent: string,
  checkChar: string,
  forceEdit?: boolean
) {
  const md = `- [${checkChar}] ${indentNewLines(stateManager.app, newContent)}`;
  const ast = parseFragment(stateManager, md);
  const itemData = listItemToItemData(stateManager, md, (ast.children[0] as List).children[0]);

  itemData.forceEditMode = !!forceEdit;

  const newItem: Item = {
    ...ItemTemplate,
    id: generateInstanceId(),
    data: itemData,
  };

  try {
    hydrateItem(stateManager, newItem);
  } catch (e) {
    console.error(e);
  }

  return newItem;
}

export function reparseBoard(stateManager: StateManager, board: Board) {
  try {
    return update(board, {
      children: {
        $set: board.children.map((lane) => {
          return update(lane, {
            children: {
              $set: lane.children.map((item) => {
                return updateItemContent(stateManager, item, item.data.titleRaw);
              }),
            },
          });
        }),
      },
    });
  } catch (e) {
    stateManager.setError(e);
    throw e;
  }
}

function itemToMd(app: App, item: Item) {
  return `- [${item.data.checkChar}] ${addBlockId(indentNewLines(app, item.data.titleRaw), item)}`;
}

function laneToMd(app: App, lane: Lane) {
  const lines: string[] = [];

  lines.push(`## ${replaceNewLines(laneTitleWithMaxItems(lane.data.title, lane.data.maxItems))}`);

  lines.push('');

  if (lane.data.shouldMarkItemsComplete) {
    lines.push(completeString);
  }

  lane.children.forEach((item) => {
    lines.push(itemToMd(app, item));
  });

  lines.push('');
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

function archiveToMd(app: App, archive: Item[]) {
  if (archive.length) {
    const lines: string[] = [archiveString, '', archiveHeading, ''];

    archive.forEach((item) => {
      lines.push(itemToMd(app, item));
    });

    return lines.join('\n');
  }

  return '';
}

export function boardToMd(app: App, board: Board) {
  const lanes = board.children.reduce((md, lane) => {
    return md + laneToMd(app, lane);
  }, '');

  const frontmatter = ['---', '', stringifyYaml(board.data.frontmatter), '---', '', ''].join('\n');

  return (
    frontmatter +
    lanes +
    archiveToMd(app, board.data.archive) +
    settingsToCodeblock(board.data.settings)
  );
}
