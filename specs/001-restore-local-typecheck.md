# 001 恢复本地类型检查

## 目标

修复宿主 `App` 引用和工作区视图状态的类型错误，让现有 `npm run typecheck` 在本地通过。

## 不做

- Windows lint 基线由 [002](../docs/PLAN.md) 跟踪。
- 本任务的范围限于 Obsidian 宿主实例传递和文件路径检查。依赖升级、Markdown 格式和设置迁移另行处理。

## 要碰的跨层边界

- 宿主入口 [`src/main.ts`](../src/main.ts) 用插件提供的 `App` 注册命令和事件，保留回调的类型推断。工作区恢复时只用非空字符串文件路径查询元数据和记录视图模式。缺失或无效的路径交给原工作区方法处理。
- 视图与状态层的模板、链接元数据和任务操作使用现有 `KanbanView.app` 或 `StateManager.app`。辅助函数和它们的调用点明确传递所需的宿主实例。Tasks 和 Dataview 沿用现有启用检查、状态规则及回退值。
- 解析和序列化沿用 [`ListFormat`](../src/parsers/List.ts) 入口，由所属看板的 `StateManager` 提供宿主上下文。卡片创建、编辑和保存使用当前库的缩进设置，保留空格、制表符、归档及完成状态的 Markdown 写法。

## 验收

- 在当前依赖基线上，`npm run typecheck` 和 `npm run build` 均以退出码 0 完成。保持现有 TypeScript 检查范围和选项，确认 `main.js`、`styles.css` 和 `manifest.json` 均有内容。
- 回归检查覆盖带看板标记的字符串路径触发看板视图，普通笔记和缺失、空字符串或非字符串路径沿用原视图。无效路径不查询元数据、不写入看板视图模式。
- 使用 `ListFormat` 读写多行卡片，分别覆盖四空格和制表符、普通列和归档卡片。在未启用 Tasks 和 Dataview 时，检查默认完成标记和元数据回退。触发既有解析错误时，确认保留原始 Markdown，并跳过磁盘写入。
- 在独立 Obsidian 测试库创建两列和一张卡片，跨列移动并勾选，切到 Markdown 检查列顺序和勾选状态。关闭并重开笔记后，确认看板仍可打开且卡片状态一致。再检查一份普通 Markdown 笔记按原视图打开。

## 决策记录

- 排除添加全局 `app` 声明和放宽 TypeScript 检查。Obsidian 将全局对象留作调试用途，插件已有带类型的宿主实例可用。[决策 #5](../docs/decisions.md#5-使用插件提供的-obsidian-app-实例)
