# 决策记录（ADR）

## #1 接入 agent-kit（2026-12-07）

以 `AGENTS.md` 作为项目协作入口，在现有 `docs/` 中维护计划、状态、架构和决策。规格放在 `specs/`，Codex 和 Claude 使用各自的项目技能目录。现有 Obsidian 用户指南继续作为功能验证的依据。 [AGENTS.md](../AGENTS.md) · [用户文档](<Obsidian Kanban Plugin.md>)

团队采用新的仓库协作入口，或开发文档有了统一的维护位置时，重议这些文件的归属和更新方式。

## #2 Markdown 笔记作为看板持久化格式（既有设计，2026-12-07 记录）

仓库以 Markdown 笔记为插件的产品入口。`ListFormat` 在笔记文本和 `Board` 状态之间转换，使用户能够从看板和 Markdown 两种视图操作同一份笔记。 [README.md](../README.md) · [ListFormat](../src/parsers/List.ts) · [架构](architecture.md)

涉及存储格式迁移，或宿主 API 变化影响现有笔记的读写时重议。评估时须用已有 Markdown 看板验证读取、修改和重新打开。

## #3 沿用宿主语言与现有词表（2026-12-08）

003 沿用 `t(...)`、Obsidian 语言设置和英文回退。现有语言表已经注册宿主使用的简中 `zh` 和繁中 `zh-TW`，能够覆盖首期的语言选择。引入新的翻译框架会增加依赖及迁移成本，插件独立语言设置还需额外维护状态。 [规格](../specs/003-simplified-chinese-i18n.md) · [语言入口](../src/lang/helpers.ts)

有经过验证的插件独立语言需求，或宿主取值方式发生兼容性变化时，重议语言选择和翻译接口。

## #4 读取中英文旧标记（2026-12-08）

003 保留宿主当前语言的旧笔记读取规则。识别另一语言的完成标记时检查独立加粗段落和任务列表，空完成列也可读取。识别另一语言的归档时检查分隔线、二级标题和任务列表。正常保存按当前语言生成标记。仅补界面词表会留下已复现的跨语言读取错误，批量改写旧笔记还会触及用户库中的文件。 [规格](../specs/003-simplified-chinese-i18n.md) · [Markdown 读写](../src/parsers/formats/list.ts)

若现有结构出现无法可靠区分的真实笔记样例，或项目明确需要跨语言统一的写入标识，再评估增加格式标记及迁移方案。

## #5 使用插件提供的 Obsidian App 实例

001 宿主入口使用 `KanbanPlugin.app`，视图和解析路径从现有视图或 `StateManager` 取得同一个宿主实例。Obsidian 将全局 `app` 留作调试用途，因此排除补全局声明。放宽 TypeScript 检查会掩盖未验证的工作区文件路径，也不采用。 [规格](../specs/001-restore-local-typecheck.md) · [Obsidian 插件指南](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines#Avoid+using+global+app+instance)

宿主为插件提供新的受支持实例入口，或为工作区视图公开稳定的文件路径类型时，重议对应的实例获取或路径检查。

## #6 由 Git 统一 TypeScript 检出行尾（2026-12-08）

Git 对 `src` 下的 `.ts` 和 `.tsx` 使用 LF，与 ESLint 和 Prettier 的行尾要求一致。依赖个人 Git 设置会使检查结果因机器而异，关闭 ESLint 行尾规则会失去对工作树中 CRLF 的检测。 [规格](../specs/002-restore-windows-lint.md) · [Git 属性](../.gitattributes)

项目统一调整受检文件的行尾要求时，同步重议 Git、ESLint 和 Prettier 的配置。

## #7 为 ESLint 使用独立的 TypeScript 项目（2026-12-08）

`tsconfig.eslint.json` 继承原有编译选项并递归收录 TypeScript 源文件。扩大 `tsconfig.json` 的范围会改变本地类型检查的输入，忽略原来解析失败的文件会降低 lint 覆盖率。 [规格](../specs/002-restore-windows-lint.md) · [ESLint 项目配置](../tsconfig.eslint.json)

类型检查和 lint 的文件范围统一，或 ESLint 更换类型信息的获取方式时，重议这个独立配置。

## #8 月度看板按笔记顺序逐行排列（2026-12-09）

010 将「自动换行」作为单看板选项，把 `wrap-lanes` 写入已有的 Markdown 设置块。网格随窗格宽度逐行放置列，卡片继续使用现有拖放与保存入口。逐行排布让日期保持可预测的顺序。按最短列补位的瀑布流会让任务量的变化影响后续日期位置。 [010 规格](../specs/010-monthly-board-layout.md)

当用户需要按星期定位日期，或需要在网格中重排列时，分别重议月历布局和跨行插入规则。

## #9 瀑布流独立堆叠日期列（2026-12-09）

依据用户反馈，取代 #8 的按行对齐。按笔记顺序轮流分配轨道，每条轨道根据实际列高独立堆叠。列内容高度变化时，轨道内的后续列调整位置，日期的轨道归属保持稳定。窗口宽度改变可调整轨道数量。整列拖放用插入线表达一维的笔记顺序，并复用现有保存入口。

复用 `wrap-lanes`。该字段可持久化为全局默认；笔记设置块中的 `true` 和 `false` 优先，缺省时继承。如果用户改为按星期浏览，或日常主要依赖日期在同一水平线上的对齐方式，再评估增加独立布局选项。 [010 修正](../specs/010-monthly-board-layout.md#修正2026-12-09)

## #10 完成复选框复用卡片日期操作（2026-12-09）

011 的完成复选框和卡片菜单共用日期更新与删除。勾选时把卡片日期设为今天，取消时执行同一删除操作。日期触发符、日记链接、显示和持久化均沿用卡片日期。全局设置及单看板覆盖沿用已有持久化。 [011 规格](../specs/011-record-card-completion-date.md)

当明确需要同一张卡片并存计划日期与完成日期，或保留多个完成历史日期时，再评估新的持久化字段。
