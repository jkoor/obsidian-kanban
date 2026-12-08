# 当前状态（2026-12-08）

## 主轴

Obsidian Kanban 已将版本更新至 2.1.0，作者为 Hardy，项目链接指向 `jkoor/obsidian-kanban`。插件按 Obsidian 解析后的界面语言选词表，覆盖由系统语言推导的简中环境。切换中英文后，旧看板的归档和完成列状态可以继续读取。 [开发计划](PLAN.md)

## 下一步

实际使用的库换用 003 修复构建后复验设置页。跟踪 004 的移动端菜单实机验证。

## 验证结果

| 检查 | 结果 |
|---|---|
| `node --test` | 17 项通过，涵盖发布元数据、系统语言推导和语言回退、中英文看板往返、解析失败时保护原文、ESLint 的 TypeScript 项目范围和行尾规则。 |
| `npm run typecheck` | 通过。 |
| `npm run build` | 通过，生成 `main.js` 和 `styles.css`，与现有 `manifest.json` 一起用于独立测试库。 |
| `npm run lint` | Windows 工作区的 TypeScript 源码按 LF 检出，全仓 lint 通过。 |

003 在 Obsidian 1.15.1 独立测试库验证了简中创建看板、三种视图切换、搜索、全局和看板设置、列与卡片菜单、日历和解析错误提示。将卡片拖入完成列后自动勾选，磁盘保存简中标记，切换到英文重新打开后保留列、卡片和归档。英文及繁中环境通过命令与视图切换验证。繁中词表为空，插件文案回退到英文。

003 设置页回归在 Obsidian 1.15.1 独立库复现。系统语言为 `zh-CN` 且 `localStorage.language` 为空时，宿主界面为简中，旧构建两处设置页均显示 `Display card checkbox`。重载修复构建后，两处均显示「展示卡片复选框」。

004 在同版本验证了桌面的创建按钮、看板标签页、文件夹菜单和视图切换菜单。

## 最近改动

- 2026-12-08 修复 003 的实机语言回退问题。优先使用 `getLanguage()`，旧宿主沿用本地存储中的语言。新增回归在修复前失败、修复后通过。 [003 规格](../specs/003-simplified-chinese-i18n.md)
- 2026-12-08 完成 005。纳入原有的未追踪项目文件，更新作者、GitHub 链接、插件清单、兼容版本表和发布说明。 [005 规格](../specs/005-update-project-metadata.md)
- 2026-12-08 合并 002 和 003，完成全仓 lint 验收。 [002 规格](../specs/002-restore-windows-lint.md) · [003 规格](../specs/003-simplified-chinese-i18n.md)
- 2026-12-07 完成 004。默认图标改为 `lucide-square-kanban`，看板视图菜单复用该图标。 [图标定义](../src/KanbanView.tsx#L29)
- 2026-12-07 完成 001。命令、事件和看板读写使用现有宿主实例，工作区恢复先验证文件路径再查询元数据。 [001 规格](../specs/001-restore-local-typecheck.md)
