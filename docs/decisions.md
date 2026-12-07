# 决策记录（ADR）

## #1 接入 agent-kit（2026-12-07）

以 `AGENTS.md` 作为项目协作入口，在现有 `docs/` 中维护计划、状态、架构和决策。规格放在 `specs/`，Codex 和 Claude 使用各自的项目技能目录。现有 Obsidian 用户指南继续作为功能验证的依据。 [AGENTS.md](../AGENTS.md) · [用户文档](<Obsidian Kanban Plugin.md>)

团队采用新的仓库协作入口，或开发文档有了统一的维护位置时，重议这些文件的归属和更新方式。

## #2 Markdown 笔记作为看板持久化格式（既有设计，2026-12-07 记录）

仓库以 Markdown 笔记为插件的产品入口。`ListFormat` 在笔记文本和 `Board` 状态之间转换，使用户能够从看板和 Markdown 两种视图操作同一份笔记。 [README.md](../README.md) · [ListFormat](../src/parsers/List.ts) · [架构](architecture.md)

涉及存储格式迁移，或宿主 API 变化影响现有笔记的读写时重议。评估时须用已有 Markdown 看板验证读取、修改和重新打开。

## #3 沿用宿主语言与现有词表（待确认）

003 沿用 `t(...)`、Obsidian 语言设置和英文回退。现有语言表已经注册宿主使用的简中 `zh` 和繁中 `zh-TW`，能够覆盖首期的语言选择。引入新的翻译框架会增加依赖及迁移成本，插件独立语言设置还需额外维护状态。 [规格](../specs/003-simplified-chinese-i18n.md) · [语言入口](../src/lang/helpers.ts)

有经过验证的插件独立语言需求，或宿主取值方式发生兼容性变化时，重议语言选择和翻译接口。

## #4 读取中英文旧标记（待确认）

003 在既有 Markdown 结构内识别英文、简中旧笔记的完成列和归档标记，常规保存沿用现有写入规则。仅补界面词表会留下已复现的跨语言读取错误，批量改写旧笔记还会触及用户库中的文件。 [规格](../specs/003-simplified-chinese-i18n.md) · [Markdown 读写](../src/parsers/formats/list.ts)

若现有结构出现无法可靠区分的真实笔记样例，或项目明确需要跨语言统一的写入标识，再评估增加格式标记及迁移方案。

## #5 使用插件提供的 Obsidian App 实例

001 宿主入口使用 `KanbanPlugin.app`，视图和解析路径从现有视图或 `StateManager` 取得同一个宿主实例。Obsidian 将全局 `app` 留作调试用途，因此排除补全局声明。放宽 TypeScript 检查会掩盖未验证的工作区文件路径，也不采用。 [规格](../specs/001-restore-local-typecheck.md) · [Obsidian 插件指南](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines#Avoid+using+global+app+instance)

宿主为插件提供新的受支持实例入口，或为工作区视图公开稳定的文件路径类型时，重议对应的实例获取或路径检查。
