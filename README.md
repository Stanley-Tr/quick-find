<p align="center">
  <img src="./assets/quick-find-icon.png" alt="Quick Find · 速寻" width="128" height="128" />
</p>

<h1 align="center">Quick Find · 速寻</h1>

<p align="center">本地资料清单 — Windows 桌面端与本机标准 MCP 服务</p>

---

## 核心特性

- **双入口单一事实源**：Electron 桌面应用与本机标准 `stdio` MCP Server 100% 共享同一份 `@quick-find/core` 核心逻辑与本地 WAL 模式 SQLite 数据库，外部 AI 客户端写入后桌面端自动实时刷新。
- **可控的 N 层层级标签树**：支持任意深度标签嵌套、父子继承筛选、内置「待整理」视图、防循环移动、同父级冲突合并去重与安全删除；严禁手动或 AI 隐式创建野标签。
- **元数据极速定位**：支持空格多关键词 AND 搜索与高亮、完整路径与完整说明直出、置顶优先与 3 种排序（最近活跃 / 最常用 / 最近添加）、文件失链巡检与无损重定位，**绝不读取本地文件正文**。
- **桌面高频体验**：4 套内置语义主题（墨蓝档案 / 冷静青松 / 专注暗夜 / 极简中性）、中英双语即时切换、宽/窄屏自适应（`minWidth: 460px`）、单实例锁、系统托盘、可配全局快捷键、5 秒防误删撤销、JSON 备份恢复与最近 7 份每日 SQLite 滚动快照。
- **零外部 Node 依赖的本机 MCP**：通过 `ELECTRON_RUN_AS_NODE=1` 复用内置运行时与同 ABI `better-sqlite3`，同时支持 Windows **NSIS 安装版（`Setup.exe`）** 与 **绿色便携压缩包（`QuickFind-Portable-<version>-win-x64.zip`）**。

## Monorepo 结构

- `packages/core` — `@quick-find/core` 共享核心层（SQLite WAL、规范化去重、N 层标签树、搜索排序、重定位、备份快照）
- `packages/mcp-server` — `@quick-find/mcp-server` 本机 `stdio` MCP Server（12 个工具，单文件 CJS 产物 `dist/index.cjs`）
- `apps/desktop` — `@quick-find/desktop` Windows Electron + React 19 桌面应用与双形态打包配置
- `docs/` — 权威需求文档、功能规格与验收标准（A1–B3）及架构设计文档

## 开发与打包命令

```bash
# 安装依赖
pnpm install

# 全工作区类型检查、构建与测试
pnpm typecheck
pnpm build
pnpm test

# Windows 双形态打包（在 Windows 环境执行，同时输出 NSIS Setup.exe 与绿色便携 .zip）
pnpm --filter @quick-find/desktop pack:win
```
