# 002 恢复 Windows lint 检查

## 目标

修复 Windows 检出的行尾和 ESLint 的 TypeScript 项目范围，让现有 `npm run lint` 检查全部 `src` 下的 TypeScript 文件并成功退出。

修复前在 Windows 检出中共扫描 197 个文件，报告 27,166 个行尾错误和 13 个解析错误。解析错误涉及未通过 `tsconfig.json` 的匹配规则或导入语句纳入项目的文件，包括仓库内的 flatpickr 模块和乌克兰语词表。

## 不做

- 依赖升级、发布流程变更、插件运行时代码或 Markdown 格式调整。

## 要碰的跨层边界

- Git 通过 `.gitattributes` 将 `src` 下的 `.ts` 和 `.tsx` 检出为 LF，覆盖根目录下的 `src/main.ts` 以及嵌套目录下的声明和源码文件。范围与 ESLint 的行尾规则及现有 Prettier 配置一致。
- `.eslintrc.js` 从仓库根目录加载专用的 `tsconfig.eslint.json`。该配置继承现有编译选项，递归纳入 `src` 下的 `.ts` 和 `.tsx`，供需要类型信息的 lint 规则使用。`npm run typecheck` 继续读取 `tsconfig.json`。

## 验收

- 在 Windows 上用 `core.autocrlf=true` 的干净检出验证根目录下的源码、嵌套的 `.tsx` 和 `.d.ts` 均为 LF。现有 `npm run lint` 退出码为 0，并核对它覆盖全部 197 个 TypeScript 源文件。
- 回归检查覆盖原来无法解析的 `src/lang/locale/uk.ts` 和 `src/components/Editor/flatpickr/typings.d.ts`，并确认 lint 仍能检出 CRLF 和违反 `@typescript-eslint/await-thenable` 的代码。
- `npm run typecheck`、`npm run build` 和 `node --test` 均以退出码 0 完成。

## 决策记录

- 以 Git 属性统一 TypeScript 文件的检出行尾。 [决策 #6](../docs/decisions.md#6-由-git-统一-typescript-检出行尾2026-12-08)
- 由 ESLint 专用配置覆盖全部源文件。 [决策 #7](../docs/decisions.md#7-为-eslint-使用独立的-typescript-项目2026-12-08)
