import type { List } from 'mdast';
import type { StateManager } from 'src/StateManager';
import type { Item } from 'src/components/types';
import { visit } from 'unist-util-visit';

import { buildLinkToDailyNote } from '../helpers';
import type { DateNode, ValueNode } from '../parsers/extensions/types';
import { dedentNewLines, indentNewLines } from '../parsers/helpers/parser';
import { parseFragment } from '../parsers/parseMarkdown';

export function changeCardDate(stateManager: StateManager, item: Item, date?: moment.Moment) {
  const title = item.data.titleRaw;
  const trigger = stateManager.getSetting('date-trigger');
  const prefix = '- [ ] ';
  const indentedTitle = indentNewLines(stateManager.app, title);
  const list = parseFragment(stateManager, prefix + indentedTitle).children[0] as List;
  const dates: { start: number; end: number }[] = [];

  visit(list.children[0], (child) => {
    const node = child as unknown as ValueNode;
    if (node.type === 'date' || node.type === 'dateLink') {
      dates.push({
        start: node.position.start.offset - prefix.length,
        end: node.position.end.offset - prefix.length,
      });
    } else if (node.type === 'link' && (node as unknown as DateNode).date) {
      dates.push({
        start: node.position.start.offset - prefix.length - trigger.length,
        end: node.position.end.offset - prefix.length,
      });
    }
  });

  let replacement = '';
  if (date) {
    const formatted = date.format(stateManager.getSetting('date-format'));
    const wrapped = stateManager.getSetting('link-date-to-daily-note')
      ? buildLinkToDailyNote(stateManager.app, formatted)
      : `{${formatted}}`;
    replacement = trigger + wrapped;
  }

  if (!dates.length) {
    if (!replacement) return item;
    const lastBlock = list.children[0].children.last();
    if (lastBlock?.type === 'code') {
      const marker = lastBlock.position.start.offset - prefix.length;
      const before = dedentNewLines(indentedTitle.slice(0, marker));
      const block = dedentNewLines(indentedTitle.slice(marker));
      const content = [before, replacement, block].filter(Boolean).join('\n\n');
      return stateManager.updateItemContent(item, content);
    }
    const separator = lastBlock?.type === 'paragraph' ? ' ' : '\n\n';
    return stateManager.updateItemContent(
      item,
      title ? title + separator + replacement : replacement
    );
  }

  let result = indentedTitle;
  for (let i = dates.length - 1; i >= 0; i--) {
    const { start, end } = dates[i];
    const insert = i === 0 ? replacement : '';
    const from = !insert && result[start - 1] === ' ' ? start - 1 : start;
    result = result.slice(0, from) + insert + result.slice(end);
  }

  // Strip the indentation added by indentNewLines before handing it back to ListFormat.
  return stateManager.updateItemContent(item, dedentNewLines(result));
}
