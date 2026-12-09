// 简体中文
import { Lang } from './en';

const lang: Lang = {
  // main.ts
  'Open as kanban board': '打开为看板',
  'Create new board': '创建新看板',
  'Archive completed cards in active board': '在当前看板中归档已完成卡片',
  'Undo board operation': '撤销看板操作',
  'Redo board operation': '重做看板操作',
  'Error: current file is not a Kanban board': '错误：当前文件不是看板文件',
  'Convert empty note to Kanban': '转换空白笔记为看板',
  'Error: cannot create Kanban, the current note is not empty':
    '错误：无法转换当前文件，当前笔记不是空白笔记',
  'New kanban board': '新看板',
  'Untitled Kanban': '未命名看板',
  'Toggle between Kanban and markdown mode': '在看板和 Markdown 模式之间进行切换',
  'View as board': '切换到看板视图',
  'View as list': '切换到列表视图',
  'View as table': '切换到表格视图',
  'Board view': '切换视图',

  // KanbanView.tsx
  'Open as markdown': '切换到 Markdown 视图',
  'Open board settings': '打开看板设置',
  'Archive completed cards': '归档已完成卡片',
  'Something went wrong': '看板发生错误',
  'Error details': '错误详情',
  'You may wish to open as markdown and inspect or edit the file.':
    '你可能希望以 Markdown 方式打开，并检查或编辑该文件。',
  'Are you sure you want to archive all completed cards on this board?':
    '确定归档此看板上所有已完成的卡片吗？',

  // parser.ts
  Complete: '完成',
  Archive: '归档',
  'Invalid Kanban file: problems parsing frontmatter': '无效的看板文件：无法解析笔记属性',
  'Invalid Kanban file: problems parsing board settings': '无效的看板文件：无法解析看板设置',
  "I don't know how to interpret this line:": '无法解析此行：',
  Untitled: '未命名', // auto-created column

  // settingHelpers.ts
  'Note: No template plugins are currently enabled.': '注意：当前没有启用模板插件',
  default: '默认',
  'Search...': '搜索……',
  'Board filters': '筛选',
  'Hide completed cards': '隐藏已完成卡片',
  'Hide empty lists': '隐藏空列',
  'All lists are hidden': '所有列都已隐藏',
  'Show hidden lists': '显示隐藏的列',
  'No results found': '没有找到匹配项',
  'No choices to choose from': '没有可选项',
  'Press to select': '按 Enter 选择',

  // Settings.ts
  'New line trigger': '换行触发器',
  'Select whether Enter or Shift+Enter creates a new line. The opposite of what you choose will create and complete editing of cards and lists.':
    '选择 Enter 或 Shift+Enter 用于换行。另一个快捷键用于创建卡片或列，以及完成编辑。',
  'Shift + Enter': 'Shift + Enter',
  Enter: 'Enter',
  'Prepend / append new cards': '新卡片的添加位置',
  'This setting controls whether new cards are added to the beginning or end of the list.':
    '设置新卡片追加到列头部或尾部。',
  Prepend: '头部',
  'Prepend (compact)': '头部（紧凑）',
  Append: '尾部',
  'These settings will take precedence over the default Kanban board settings.':
    '当前看板设置将会覆盖默认的看板设置。',
  'Set the default Kanban board settings. Settings can be overridden on a board-by-board basis.':
    '更改默认的看板设置。为每个看板单独进行设置将覆盖默认设置。',
  'Note template': '笔记模板',
  'This template will be used when creating new notes from Kanban cards.':
    '从看板卡片创建新笔记时会使用该模板。',
  'No template': '没有模板',
  'Note folder': '笔记存放位置',
  'Notes created from Kanban cards will be placed in this folder. If blank, they will be placed in the default location for this vault.':
    '从看板卡片创建的笔记会放置到该文件夹中。如果为空，笔记将会放置到 Obsidian 的默认文件存放位置。',
  'Default folder': '默认文件夹',
  'List width': '列宽',
  'Wrap lists': '瀑布流（自动换行）',
  'Stack lists independently in a masonry layout and scroll vertically.':
    '让每列紧接着上方的列排列，上下滚动看板。',
  'Expand lists to full width in list view': '在列表视图中将列扩展至全宽',
  'Enter a number to set the list width in pixels.': '输入一个像素值来设置列的宽度',
  'Maximum number of archived cards': '单个看板内已归档卡片的最大数量',
  "Archived cards can be viewed in markdown mode. This setting will begin removing old cards once the limit is reached. Setting this value to -1 will allow a board's archive to grow infinitely.":
    '可在 Markdown 视图中查看归档卡片。达到上限后将删除最早归档的卡片。设为 -1 表示不限数量。',
  'Display card checkbox': '展示卡片复选框',
  'When toggled, a checkbox will be displayed with each card': '打开时，复选框会出现在每张卡片上',
  'Record card completion date': '勾选完成时记录日期',
  'Set the card date to today when you check it. Unchecking removes the card date.':
    '勾选卡片时将卡片日期设为今天，取消勾选时删除卡片日期。',
  'Reset to default': '还原初始设置',
  'Date & Time': '日期和时间',
  'Date trigger': '日期触发字符',
  'When this is typed, it will trigger the date selector': '输入此字符会打开日期选择器',
  'Time trigger': '时间触发字符',
  'When this is typed, it will trigger the time selector': '输入此字符会打开时间选择器',
  'Date format': '日期格式',
  'This format will be used when saving dates in markdown.':
    '这个格式会在日期保存到 Markdown 格式时使用。',
  'For more syntax, refer to': '更多格式，请查看',
  'format reference': '格式参考',
  'Your current syntax looks like this': '你当前设置的格式会是',
  'Time format': '时间格式',
  'Date display format': '日期展示格式',
  'This format will be used when displaying dates in Kanban cards.': '看板卡片会以该格式展示日期。',
  'Show relative date': '展示相对日期',
  "When toggled, cards will display the distance between today and the card's date. eg. 'In 3 days', 'A month ago'. Relative dates will not be shown for dates from the Tasks and Dataview plugins.":
    '启用后，卡片会显示所设日期距今天的时间，例如「3 天后」或「1 个月前」。来自 Tasks 和 Dataview 插件的日期仍以原格式显示。',
  'Move dates to card footer': '将日期移至卡片底部',
  "When toggled, dates will be displayed in the card's footer instead of the card's body.":
    '启用后，日期将显示在卡片底部。',
  'Move tags to card footer': '将标签移至卡片底部',
  "When toggled, tags will be displayed in the card's footer instead of the card's body.":
    '启用后，标签将显示在卡片底部。',
  'Move task data to card footer': '将任务数据移至卡片底部',
  "When toggled, task data (from the Tasks plugin) will be displayed in the card's footer instead of the card's body.":
    '启用后，Tasks 插件的任务数据将显示在卡片底部。',
  'Inline metadata position': '行内元数据位置',
  'Controls where the inline metadata (from the Dataview plugin) will be displayed.':
    '设置 Dataview 插件的行内元数据显示在何处。',
  'Card body': '卡片正文',
  'Card footer': '卡片底部',
  'Merge with linked page metadata': '与链接笔记的元数据合并',
  'Hide card counts in list titles': '在列标题上隐藏卡片计数',
  'When toggled, card counts are hidden from the list title': '打开时，列标题上的卡片计数将隐藏',
  'Link dates to daily notes': '链接日期到日记',
  'When toggled, dates will link to daily notes. Eg. [[2021-04-26]]':
    '打开时，日期会自动链接到日记页面，例如[[2021-04-26]]',
  'Add date and time to archived cards': '给归档卡片添加日期和时间',
  'When toggled, the current date and time will be added to the card title when it is archived. Eg. - [ ] 2021-05-14 10:00am My card title':
    '启用后，归档卡片时会将当前日期和时间添加到卡片标题，例如「- [ ] 2021-05-14 10:00 我的卡片标题」。',
  'Add archive date/time after card title': '在卡片标题后添加归档日期和时间',
  'When toggled, the archived date/time will be added after the card title, e.g.- [ ] My card title 2021-05-14 10:00am. By default, it is inserted before the title.':
    '默认将归档日期和时间加在标题前。启用后会加在标题后，例如「- [ ] 我的卡片标题 2021-05-14 10:00」。',
  'Archive date/time separator': '归档时间分隔符',
  'This will be used to separate the archived date/time from the title':
    '用于分隔卡片标题和归档日期及时间',
  'Archive date/time format': '归档日期和时间格式',
  'Kanban Plugin': '看板插件',
  'Tag click action': '点击标签时的操作',
  'Search Kanban Board': '搜索当前看板',
  'Search Obsidian Vault': '搜索 Obsidian 库',
  'This setting controls whether clicking the tags displayed below the card title opens the Obsidian search or the Kanban board search.':
    '设置点击卡片下方的标签时，是搜索当前看板还是整个 Obsidian 库。',
  'Tag colors': '标签颜色',
  'Set colors for tags displayed in cards.': '设置卡片上标签的颜色。',
  'Linked Page Metadata': '链接笔记的元数据',
  'Inline Metadata': '行内元数据',
  'Display metadata for the first note linked within a card. Specify which metadata keys to display below. An optional label can be provided, and labels can be hidden altogether.':
    '显示卡片中第一个笔记链接所指向的笔记的元数据。可在下方选择要显示的元数据字段，并自定义或隐藏字段标签。',
  'Board Header Buttons': '看板顶部按钮',
  'Calendar: first day of week': '日历：一周的第一天',
  'Override which day is used as the start of the week': '设置哪一天作为一周的开始',
  Sunday: '周日',
  Monday: '周一',
  Tuesday: '周二',
  Wednesday: '周三',
  Thursday: '周四',
  Friday: '周五',
  Saturday: '周六',
  'Background color': '背景颜色',
  Tag: '标签',
  'Text color': '文字颜色',
  'Date is': '日期条件',
  Today: '今天',
  'After now': '晚于当前时间',
  'Before now': '早于当前时间',
  'Between now and': '距当前时间不超过',
  Hours: '小时',
  Days: '天',
  Weeks: '周',
  Months: '个月',
  'Display date colors': '显示日期颜色',
  'Set colors for dates displayed in cards based on the rules below.':
    '根据下方规则为卡片上显示的日期设置颜色。',
  'Add date color': '添加日期颜色规则',

  // MetadataSettings.tsx
  'Metadata key': '元数据字段名',
  'Display label': '显示标签',
  'Hide label': '隐藏标签',
  'Drag to rearrange': '拖动以重排顺序',
  Delete: '删除',
  'Add key': '添加字段',
  'Add tag': '添加标签',
  'Field contains markdown': '字段包含 Markdown',
  'Tag sort order': '标签排序',
  'Set an explicit sort order for the specified tags.': '指定所选标签的排列顺序。',

  // TagColorSettings.tsx
  'Add tag color': '添加标签颜色',

  // Table.tsx
  List: '列',
  Card: '卡片',
  Date: '日期',
  Tags: '标签',

  // inlineMetadata.ts
  Priority: '优先级',
  Start: '开始日期',
  Created: '创建日期',
  Scheduled: '计划日期',
  Due: '截止日期',
  Cancelled: '取消日期',
  Recurrence: '重复规则',
  'Depends on': '依赖项',
  ID: 'ID',

  // components/Item/Item.tsx
  'More options': '更多选项',
  Cancel: '取消',
  Done: '完成',
  Save: '保存',

  // components/Item/ItemContent.tsx
  today: '今天',
  yesterday: '昨天',
  tomorrow: '明天',
  'Change date': '更改日期',
  'Change time': '更改时间',

  // components/Item/ItemForm.tsx
  'Card title...': '卡片标题……',
  'Add card': '添加',
  'Add a card': '添加卡片',

  // components/Item/ItemMenu.ts
  'Edit card': '编辑卡片',
  'New note from card': '从卡片新建笔记',
  'Archive card': '归档卡片',
  'Delete card': '删除卡片',
  'Edit date': '编辑日期',
  'Add date': '添加日期',
  'Remove date': '移除日期',
  'Edit time': '编辑时间',
  'Add time': '添加时间',
  'Remove time': '移除时间',
  'Duplicate card': '复制卡片',
  'Split card': '拆分卡片',
  'Copy link to card': '复制卡片链接',
  'Insert card before': '在上方插入卡片',
  'Insert card after': '在下方插入卡片',
  'Add label': '添加标签',
  'Move to top': '移到顶部',
  'Move to bottom': '移至底部',
  'Move to list': '移至其他列',

  // components/Lane/LaneForm.tsx
  'Enter list title...': '输入新的列标题……',
  'Mark cards in this list as complete': '将该列设置为完成列',
  'Add list': '添加',
  'Add a list': '添加列',

  // components/Lane/LaneHeader.tsx
  'Move list': '移动列',
  Close: '关闭',

  // components/Lane/LaneMenu.tsx
  'Are you sure you want to delete this list and all its cards?':
    '你确定你要删除整列以及该列下所有卡片吗？',
  'Yes, delete list': '是，删除列',
  'Are you sure you want to archive this list and all its cards?':
    '你确定你要归档整列以及该列下所有卡片吗？',
  'Yes, archive list': '是，归档列',
  'Are you sure you want to archive all cards in this list?': '你确认你要归档当前列的所有卡片吗？',
  'Yes, archive cards': '是，归档所有卡片',
  'Edit list': '编辑列',
  'Archive cards': '归档卡片',
  'Archive list': '归档列',
  'Delete list': '删除列',
  'Insert list before': '在上方插入列',
  'Insert list after': '在下方插入列',
  'Sort by card text': '以卡片文本排序',
  'Sort by date': '以日期排序',
  'Sort by tags': '按标签排序',
  'Sort by': '排序依据',

  // components/helpers/renderMarkdown.ts
  'Unable to find': '无法找到',
  'Open in default app': '在默认应用中打开',

  // components/Editor/MarkdownEditor.tsx
  Submit: '提交',
};

export default lang;
