# Obsidian Kanban

## 开工必读

1. 新会话、清空上下文或压缩上下文后，先读 [docs/STATE.md](docs/STATE.md)。
2. 如果 [specs/](specs/) 中已有规格，阅读编号最大的三份和当前任务的规格。
3. 开始任务前，用两行复述当前主轴和第一项下一步。

## 收工必做

- 会话结束或压缩上下文前，更新 [docs/STATE.md](docs/STATE.md) 的主轴、下一步、验证结果和最近改动。
- 在 [docs/PLAN.md](docs/PLAN.md) 更新任务状态和规格链接。涉及持久化格式或分层边界的决策同步记入 [docs/decisions.md](docs/decisions.md)。

## 分层与边界

- Obsidian 命令、工作区事件和插件生命周期从 `KanbanPlugin` 进入。笔记视图和文件保存由 `KanbanView` 对接宿主。 [src/main.ts](src/main.ts) · [src/KanbanView.tsx](src/KanbanView.tsx)
- 看板操作沿用 `getBoardModifiers` 和 `StateManager.setState`，让同一笔记的视图共享状态和保存流程。拖放通过 `DragDropApp` 找到对应笔记的状态管理器。 [src/helpers/boardModifiers.ts](src/helpers/boardModifiers.ts) · [src/DragDropApp.tsx](src/DragDropApp.tsx)
- 日常文件编辑沿用 `ListFormat` 的 Markdown 解析和序列化。改动格式时核对旧笔记的读写和设置迁移。 [src/parsers/List.ts](src/parsers/List.ts) · [docs/data-models.md](docs/data-models.md)

## 错误处理

- 看板读写错误通过 `Board.data.errors` 交给现有视图处理。`StateManager.saveToDisk` 遇到错误状态会暂停写入，`KanbanView.getViewData` 返回视图保留的 Markdown。涉及错误分支时验证笔记内容。 [src/StateManager.ts](src/StateManager.ts) · [src/KanbanView.tsx](src/KanbanView.tsx)

## 命名

- 沿用 `Board`、`Lane`、`Item`、`KanbanSettings` 等现有类型名。用户可见的新增文案沿用 `t(...)` 和语言文件。 [src/components/types.ts](src/components/types.ts) · [src/lang/helpers.ts](src/lang/helpers.ts)

## 核心路径

- 笔记从 Markdown 打开为看板，编辑后写回，再次打开时保留列、卡片、完成状态和设置。
- 列内、跨列和跨看板拖放，以及同一笔记在多个视图中的状态同步。
- 全局设置、看板设置和链接笔记元数据变动后的渲染与保存。

## 怎么跑

| 用途 | 命令 |
|---|---|
| 安装依赖 | `npm install` |
| 开发监听构建 | `npm run dev` |
| 生产构建 | `npm run build` |
| 类型检查 | `npm run typecheck` |
| 静态检查 | `npm run lint` |

发布工作流使用 Node.js 18，构建后发布 `main.js`、`styles.css` 和 `manifest.json`。 [package.json](package.json) · [发布工作流](.github/workflows/release.yml)

项目技能中提到的测试命令对应上表中与改动相关的检查。涉及 Obsidian 运行行为时，验证受影响的路径。修复现有检查时，用该命令确认修复前的错误和修复后的结果，并记录验证结果。 [docs/STATE.md](docs/STATE.md)

`fix` 用本页的分层定位问题。处理接入前的存量问题时，根据当前任务的验收标准和已有代码、用户指南确认预期行为。 [docs/PLAN.md](docs/PLAN.md) · [用户文档](<docs/Obsidian Kanban Plugin.md>)

手工验证时，将构建产物和 `manifest.json` 放进独立测试库的 `.obsidian/plugins/obsidian-kanban/`，启用插件后创建看板。添加两列和一张卡片，移动并勾选卡片，切换到 Markdown 检查顺序和完成状态，再关闭并重开看板确认保存。 [创建看板](<docs/How do I/Create a Kanban board.md>)
