# 架构

## Obsidian 宿主

看板存储在用户库的 Markdown 笔记中，Obsidian 同时提供看板和普通 Markdown 编辑入口。`KanbanPlugin` 注册命令、视图和工作区事件，`KanbanView` 通过 `TextFileView` 对接笔记加载与保存。 [README.md](../README.md) · [KanbanPlugin](../src/main.ts) · [KanbanView](../src/KanbanView.tsx)

同一 `TFile` 的面板共享一个 `StateManager`，各窗口通过 `DragDropApp` 挂载 Preact 看板视图并处理拖放。跨看板移动时，拖放回调分别更新源笔记和目标笔记的状态管理器。 [视图注册](../src/main.ts) · [拖放入口](../src/DragDropApp.tsx)

## 看板读写

1. `KanbanView.setViewData` 检查笔记里的 `kanban-plugin` 标记并把看板数据交给插件注册。`StateManager` 使用 `ListFormat.mdToBoard` 从 Markdown 解析列、卡片、设置和归档，再填充视图使用的元数据。 [视图入口](../src/KanbanView.tsx) · [ListFormat](../src/parsers/List.ts)
2. 界面操作和拖放更新 `Board`。`StateManager` 按需重新计算设置，通知共享此笔记的视图，并在需要时调用 `ListFormat.boardToMd`。 [看板操作](../src/helpers/boardModifiers.ts) · [StateManager](../src/StateManager.ts)
3. 序列化后的 Markdown 经主视图向 Obsidian 请求保存，同一笔记的视图同步接收文件内容。解析或状态更新产生错误时，保存会暂停。 [保存链路](../src/StateManager.ts) · [视图写入](../src/KanbanView.tsx)

## 关联笔记元数据

卡片可以展示链接笔记的字段。读取经过 Obsidian 的 `metadataCache`，启用 Dataview 且其 API 可用时也可读取 Dataview 字段。链接笔记变更通过插件事件触发看板重新解析。 [元数据读取](../src/parsers/common.ts) · [监听入口](../src/main.ts)

持久化格式参见 [data-models.md](data-models.md)。变更架构边界时同步更新 [decisions.md](decisions.md)。
