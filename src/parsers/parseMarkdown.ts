import { fromMarkdown } from 'mdast-util-from-markdown';
import { frontmatterFromMarkdown } from 'mdast-util-frontmatter';
import { frontmatter } from 'micromark-extension-frontmatter';
import { moment, parseYaml, stringifyYaml } from 'obsidian';
import {
  BoardVisibilitySetting,
  KanbanFormat,
  KanbanSettings,
  settingKeyLookup,
} from 'src/Settings';
import { StateManager } from 'src/StateManager';
import { getNormalizedPath } from 'src/helpers/renderMarkdown';
import { t } from 'src/lang/helpers';

import { frontmatterKey, getLinkedPageMetadata, settingsToCodeblock } from './common';
import { blockidExtension, blockidFromMarkdown } from './extensions/blockid';
import { genericWrappedExtension, genericWrappedFromMarkdown } from './extensions/genericWrapped';
import { internalMarkdownLinks } from './extensions/internalMarkdownLink';
import { tagExtension, tagFromMarkdown } from './extensions/tag';
import { gfmTaskListItem, gfmTaskListItemFromMarkdown } from './extensions/taskList';
import { FileAccessor, decodeLinkPath } from './helpers/parser';

function extractFrontmatter(md: string) {
  let frontmatterStart = -1;
  let openDashCount = 0;

  for (let i = 0, len = md.length; i < len; i++) {
    if (openDashCount < 3) {
      if (md[i] === '-') {
        openDashCount++;
        continue;
      }
      break;
    }

    if (frontmatterStart < 0) frontmatterStart = i;

    if (md[i] === '-' && /[\r\n]/.test(md[i - 1]) && md[i + 1] === '-' && md[i + 2] === '-') {
      try {
        const data = parseYaml(md.slice(frontmatterStart, i - 1).trim());
        if (data && typeof data === 'object') return { data, start: frontmatterStart, end: i };
      } catch (cause) {
        throw Object.assign(new Error(t('Invalid Kanban file: problems parsing frontmatter')), {
          cause,
        });
      }
      break;
    }
  }
  throw new Error(t('Invalid Kanban file: problems parsing frontmatter'));
}

export function setBoardViewMode(md: string, mode: KanbanFormat) {
  const { data, start, end } = extractFrontmatter(md);
  if (data[frontmatterKey] === mode) return md;
  data[frontmatterKey] = mode;
  const lineEnding = md.startsWith('\r\n', start) ? '\r\n' : '\n';
  const yaml = stringifyYaml(data).replace(/\r?\n/g, lineEnding);
  return md.slice(0, start) + lineEnding + yaml + md.slice(end);
}

function extractSettingsFooters(md: string) {
  const openingPattern =
    /^( {0,3}%% kanban:settings(?:[ \t]*[\r\n])+ {0,3})```[ \t]*(?:\r\n?|\n)/gm;
  const openings: RegExpExecArray[] = [];
  for (let opening = openingPattern.exec(md); opening; opening = openingPattern.exec(md)) {
    openings.push(opening);
  }
  const footers: Array<{ settings: KanbanSettings; start: number; end: number }> = [];
  if (!openings.length) return footers;

  // Inspect the Markdown structure before trusting a marker that may be part of a code example.
  const root = fromMarkdown(md, {
    extensions: [frontmatter(['yaml'])],
    mdastExtensions: [frontmatterFromMarkdown(['yaml'])],
  });
  const topLevelFences = new Set(
    root.children.filter((node) => node.type === 'code').map((node) => node.position.start.offset)
  );
  for (const opening of openings) {
    if (!topLevelFences.has(opening.index + opening[1].length)) continue;
    const start = opening.index + opening[0].length;
    const body = md.slice(start);
    const closing = /^ {0,3}```[ \t]*$/m.exec(body);
    if (!closing) continue;

    const remainder = body.slice(closing.index + closing[0].length);
    if (!/^(?:[ \t]*[\r\n])+ {0,3}%%[ \t]*(?:[\r\n]|$)/.test(remainder) && remainder.trim()) {
      continue;
    }

    const rawSettings = body.slice(0, closing.index).trimEnd();
    try {
      footers.push({
        settings: JSON.parse(rawSettings) as KanbanSettings,
        start,
        end: start + rawSettings.length,
      });
    } catch (cause) {
      throw Object.assign(new Error(t('Invalid Kanban file: problems parsing board settings')), {
        cause,
      });
    }
  }
  return footers;
}

export function setVisibilitySetting(md: string, key: BoardVisibilitySetting, enabled: boolean) {
  const footers = extractSettingsFooters(md);
  const footer = footers[footers.length - 1];
  const settings = { ...footer?.settings, [key]: enabled };
  if (footer) {
    return md.slice(0, footer.start) + JSON.stringify(settings) + md.slice(footer.end);
  }
  const lineEnding = md.match(/\r\n?|\n/)?.[0] ?? '\n';
  const block = settingsToCodeblock(settings, lineEnding);
  const appended = md + block;
  if (extractSettingsFooters(appended).length) return appended;

  // An unclosed code fence at the end can consume an appended settings block.
  const { end } = extractFrontmatter(md);
  const frontmatterEnd = end + md.slice(end).search(/[\r\n]/);
  return md.slice(0, frontmatterEnd) + block + lineEnding + md.slice(frontmatterEnd);
}

function getExtensions(stateManager: StateManager) {
  return [
    gfmTaskListItem,
    genericWrappedExtension('date', `${stateManager.getSetting('date-trigger')}{`, '}'),
    genericWrappedExtension('dateLink', `${stateManager.getSetting('date-trigger')}[[`, ']]'),
    genericWrappedExtension('time', `${stateManager.getSetting('time-trigger')}{`, '}'),
    genericWrappedExtension('embedWikilink', '![[', ']]'),
    genericWrappedExtension('wikilink', '[[', ']]'),
    tagExtension(),
    blockidExtension(),
  ];
}

function getMdastExtensions(stateManager: StateManager, md: string) {
  return [
    gfmTaskListItemFromMarkdown,
    genericWrappedFromMarkdown('date', (text, node) => {
      if (!text) return;
      node.date = text;
    }),
    genericWrappedFromMarkdown('dateLink', (text, node) => {
      if (!text) return;
      node.date = text;
    }),
    genericWrappedFromMarkdown('time', (text, node) => {
      if (!text) return;
      node.time = text;
    }),
    genericWrappedFromMarkdown('embedWikilink', (text, node) => {
      if (!text) return;

      const normalizedPath = getNormalizedPath(text);

      const file = stateManager.app.metadataCache.getFirstLinkpathDest(
        normalizedPath.root,
        stateManager.file.path
      );

      node.fileAccessor = {
        target: normalizedPath.root,
        isEmbed: true,
        stats: file?.stat,
      } as FileAccessor;
    }),
    genericWrappedFromMarkdown('wikilink', (text, node) => {
      if (!text) return;

      const normalizedPath = getNormalizedPath(text);

      const file = stateManager.app.metadataCache.getFirstLinkpathDest(
        normalizedPath.root,
        stateManager.file.path
      );

      node.fileAccessor = {
        target: normalizedPath.root,
        isEmbed: false,
      } as FileAccessor;

      if (file) {
        const metadata = getLinkedPageMetadata(stateManager, file);

        node.fileMetadata = metadata.fileMetadata;
        node.fileMetadataOrder = metadata.fileMetadataOrder;
      }
    }),
    internalMarkdownLinks((node, isEmbed, offset) => {
      if (!node.url || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(node.url) || !/\.md$/.test(node.url)) {
        return;
      }

      const trigger = stateManager.getSetting('date-trigger');
      const triggerStart = offset - trigger.length;
      const label =
        node.children?.length === 1 && node.children[0].type === 'text'
          ? node.children[0].value
          : undefined;
      if (
        !isEmbed &&
        triggerStart >= 0 &&
        md.slice(triggerStart, offset) === trigger &&
        (triggerStart === 0 || /\s/.test(md[triggerStart - 1])) &&
        label &&
        moment(label, stateManager.getSetting('date-format'), true).isValid()
      ) {
        node.date = label;
        node.datePath = decodeLinkPath(node.url);
        return;
      }

      const target = decodeLinkPath(node.url);
      const file = stateManager.app.metadataCache.getFirstLinkpathDest(
        target,
        stateManager.file.path
      );

      if (isEmbed) {
        node.type = 'embedLink';
        node.fileAccessor = {
          target,
          isEmbed: true,
          stats: file.stat,
        } as FileAccessor;
      } else {
        node.fileAccessor = {
          target,
          isEmbed: false,
        } as FileAccessor;

        if (file) {
          const metadata = getLinkedPageMetadata(stateManager, file);

          node.fileMetadata = metadata.fileMetadata;
          node.fileMetadataOrder = metadata.fileMetadataOrder;
        }
      }
    }),
    tagFromMarkdown(),
    blockidFromMarkdown(),
  ];
}

export function parseMarkdown(stateManager: StateManager, md: string) {
  const { data: mdFrontmatter } = extractFrontmatter(md);
  // Older builds appended another block when blank lines surrounded the settings fence.
  const settings = extractSettingsFooters(md).reduce<KanbanSettings & Record<string, unknown>>(
    (merged, footer) => ({ ...merged, ...footer.settings }),
    {}
  );
  const fileFrontmatter: Record<string, any> = {};

  Object.keys(mdFrontmatter).forEach((key) => {
    if (key === frontmatterKey) {
      const val = mdFrontmatter[key] === 'basic' ? 'board' : mdFrontmatter[key];
      settings[key] = val;
      fileFrontmatter[key] = val;
    } else if (settingKeyLookup.has(key as keyof KanbanSettings)) {
      settings[key] = mdFrontmatter[key];
    } else {
      fileFrontmatter[key] = mdFrontmatter[key];
    }
  });

  stateManager.compileSettings(settings);

  return {
    settings,
    frontmatter: fileFrontmatter,
    ast: fromMarkdown(md, {
      extensions: [frontmatter(['yaml']), ...getExtensions(stateManager)],
      mdastExtensions: [frontmatterFromMarkdown(['yaml']), ...getMdastExtensions(stateManager, md)],
    }),
  };
}

export function parseFragment(stateManager: StateManager, md: string) {
  return fromMarkdown(md, {
    extensions: getExtensions(stateManager),
    mdastExtensions: getMdastExtensions(stateManager, md),
  });
}
