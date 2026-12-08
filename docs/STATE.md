# 当前状态（2026-12-08）

## 主轴

Obsidian Kanban 2.0.51 的 Windows lint 和本地类型检查均已恢复，默认看板图标已更新。003 简体中文界面支持已完成规格评估，待确认。 [开发计划](PLAN.md) · [002 规格](../specs/002-restore-windows-lint.md)

## 下一步

确认 **003 简体中文界面支持** 的规格。词表还缺 60 项，现有中英文笔记切换语言后会丢失归档识别或完成列规则。确认后补齐文案并验证中英文笔记互读。 [开发计划](PLAN.md#003-实施评估)

## 验证结果

本地基线为 Windows、Node.js v24.12.0、npm 11.6.2、TypeScript 5.4.5 和 Obsidian 类型包 1.16.0。标签发布工作流使用 Node.js 18。 [依赖和命令](../package.json) · [发布工作流](../.github/workflows/release.yml)

| 检查 | 最近结果 |
|---|---|
| `npm run lint` | Windows 干净检出使用 `core.autocrlf=true`，197 个 TypeScript 文件均为 LF。lint 覆盖这 197 个文件，零错误、零警告。 |
| `npm run typecheck` | 通过。 |
| `npm run build` | 通过，`main.js`、`styles.css` 和 `manifest.json` 均有内容。 |
| `node --test` | 七项通过。新增回归覆盖原先无法解析的词表和声明文件，并验证 ESLint 仍能报告 CRLF 和 `await-thenable` 违规。 |

002 的独立审查未发现问题。001 在 Obsidian 1.15.1 独立测试库确认跨列移动和勾选卡片会写入 Markdown，重开后恢复看板，普通笔记以 Markdown 视图打开。004 在同版本确认桌面的创建按钮、看板标签页、文件夹菜单和视图切换菜单均渲染新图标。移动端菜单待实机验证。

## 最近改动

- 2026-12-08 完成 002。Git 以 LF 检出 `src` 下的 TypeScript 文件，ESLint 使用专用 TypeScript 配置。 [002 规格](../specs/002-restore-windows-lint.md) · [决策记录](decisions.md#6-由-git-统一-typescript-检出行尾2026-12-08)
- 2026-12-07 完成 004。默认图标改为 `lucide-square-kanban`，桌面和移动端视图菜单共用该图标。 [图标定义](../src/KanbanView.tsx#L29)
- 2026-12-07 完成 001。命令、事件和看板读写使用宿主实例，工作区恢复先验证文件路径再查询元数据。 [001 规格](../specs/001-restore-local-typecheck.md) · [决策 #5](decisions.md#5-使用插件提供的-obsidian-app-实例)
- 2026-12-07 编写 003 规格与实施评估，并接入 agent-kit 项目流程。 [开发计划](PLAN.md) · [决策记录](decisions.md)
