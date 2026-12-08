# 数据模型

## 笔记中的格式

- YAML frontmatter 中的 `kanban-plugin` 标识看板并记录视图形式。当前形式有 `board`、`list` 和 `table`，解析时把旧值 `basic` 归一为 `board`。用户的其它 frontmatter 字段纳入看板文件数据。 [Markdown 解析](../src/parsers/parseMarkdown.ts) · [视图类型](../src/Settings.ts)
- 看板列写为二级标题，卡片写为 Markdown 任务列表项。卡片的勾选字符、原始文本和已有块 ID 会写回笔记。若有归档，卡片写在分隔线后的归档标题下。 [Markdown 读写](../src/parsers/formats/list.ts) · [查看归档](<How do I/View a Kanban's archive.md>)
- 看板设置写在笔记末尾的 `%% kanban:settings` 注释区域，以 JSON 保存。解析也读取旧笔记 frontmatter 中可识别的插件设置键。 [设置序列化](../src/parsers/common.ts) · [设置读取](../src/parsers/parseMarkdown.ts)

## 内存中的对象

| 对象 | 含义 |
|---|---|
| `Board` | 以笔记路径标识，`children` 是有序的列。`data` 包含 frontmatter、看板设置、归档卡片和搜索、错误等运行时状态。 |
| `Lane` | 看板中的一列。标题、可选的卡片数量上限和完成规则属于列，`children` 是有序的卡片。 |
| `Item` | 活动或归档卡片。`titleRaw` 用于写回 Markdown，`title` 和搜索文本供视图使用。勾选信息和块 ID 独立于显示内容。 |
| `ItemMetadata` | 从卡片内容和关联笔记读取的日期、时间、标签、链接及字段，供渲染、搜索和排序使用。 |

列和卡片的内存 ID 由解析器生成。卡片持久化的块 ID 来自正文，可用于 Obsidian 块链接。 [实体类型](../src/components/types.ts) · [Markdown 读写](../src/parsers/formats/list.ts)

## 设置来源

全局设置由 Obsidian 的插件数据接口保存，单个看板的设置随笔记保存。`StateManager` 优先读取该看板的设置，再按需应用全局设置和默认值。要展示的链接笔记字段由全局和看板配置合并。 [插件设置](../src/main.ts) · [设置合成](../src/StateManager.ts) · [全局与看板设置](<Settings/Local vs. global settings.md>)
