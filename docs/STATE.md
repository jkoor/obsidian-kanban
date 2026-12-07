# 当前状态（2026-12-07）

## 主轴

Obsidian Kanban 2.0.51 已完成 001 本地类型检查修复和 004 默认图标更新。002 跟踪 Windows lint 基线，003 的简体中文界面规格待确认。 [开发计划](PLAN.md) · [001 规格](../specs/001-restore-local-typecheck.md) · [003 规格](../specs/003-simplified-chinese-i18n.md)

## 下一步

1. 确认 **003 简体中文界面支持** 的规格。确认后补齐界面文案，验证中英文笔记互读。
2. 处理 **002 恢复 Windows lint 检查**。检查 Git 检出行尾和 ESLint 的 TypeScript 项目范围，使用原有 `npm run lint` 验收。

## 验证结果

本地基线为 Windows、Node.js v24.12.0、npm 11.6.2、TypeScript 5.4.5 和 Obsidian 类型包 1.16.0。标签发布工作流使用 Node.js 18。 [依赖和命令](../package.json) · [发布工作流](../.github/workflows/release.yml)

| 检查 | 最近结果 |
|---|---|
| `npm run typecheck` | 001 修复前因全局 `app`、隐式 `any` 和工作区文件路径的类型错误退出。修复后退出码为 0。 |
| `npm run build` | 通过。`main.js`、`styles.css` 和 `manifest.json` 均有内容。 |
| `node --test tests/local-typecheck.test.cjs` | 四项通过，覆盖工作区视图恢复、两种 Markdown 缩进、禁用插件时的元数据回退和解析错误的写入保护。 |
| `npm run lint` | 003 评估时复现失败。工作副本的 CRLF 触发行尾规则。临时关闭行尾规则后，仍有 13 个文件因 TypeScript 项目范围而解析失败。 |

004 的图标回归在旧代码上复现失败。修改后 `node --test` 五项通过，`npm run typecheck` 和 `npm run build` 通过。`npm run lint` 修改前后均报告 27,179 个错误，由 002 跟踪。在 Obsidian 1.15.1 独立测试库确认创建看板按钮、看板标签页、文件夹菜单和桌面视图切换菜单均渲染新图标。移动端菜单待实机验证。

Obsidian 1.15.1 独立测试库验证通过。创建两列和一张卡片，跨列拖放并勾选，切换到 Markdown 核对磁盘内容，再关闭重开确认列顺序和勾选状态。普通笔记以 Markdown 视图打开。独立审查已复核测试改进，无遗留问题。

003 评估发现简中词表已填写英文词表 200 个键中的 140 个。两种语言的归档和完成标记在各自语言下可读，切换语言后归档被读作普通列且完成标记失效。桌面验收待 003 实施后完成。

## 最近改动

- 2026-12-07 完成 004。默认图标改为 `lucide-square-kanban`，桌面和移动端的看板视图菜单复用该图标。 [图标定义](../src/KanbanView.tsx#L29)
- 2026-12-07 完成 001。命令、事件和看板读写使用现有宿主实例，工作区恢复验证文件路径后再查询元数据。补充回归测试并完成独立审查。 [决策 #5](decisions.md#5-使用插件提供的-obsidian-app-实例)
- 2026-12-07 编写 003 规格、实施评估及两条待确认的决策。
- 2026-12-07 接入 agent-kit，建立仓库协作指引、架构和数据文档、开发计划及项目技能。初始化检查前工作区已有 `yarn.lock` 改动。
