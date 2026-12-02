# AGENTS.md — Quick Find · 速寻 协作准则与会话复盘沉淀

本文件沉淀了项目前期需求、原型与架构阶段复盘出的核心协作规则、产品边界与工程铁律。每次开启新会话时请优先阅读本文件及下列权威文档，确保工作顺畅、不重复踩坑。

---

## 1. 单一事实源（SDD 权威文档）

动手编码或做任何变更前，先核对仓库内以下 5 份定稿文档（**不依赖外部过期草稿**）：
1. `docs/资料清单需求.md` — 已确认的产品需求与业务范围
2. `docs/功能规格与验收标准.md` — 完整验收标准（A1–B3）、MCP 工具契约与 6 条底线规则
3. `docs/架构设计.md` — Monorepo 分层、配置/数据分离、SQLite Schema、零 ABI 冲突 MCP 运行架构与双形态打包
4. `PRODUCT.md` — `impeccable` 产品事实源
5. `DESIGN.md` — 4 套内置主题 Token、中英双语、窗口断点与主流桌面端 UI 规范

> 纪律：任何新确认的产品或架构决定，必须先更新对应文档并提交，再写业务代码。

---

## 2. 与用户的协作方式（Retro 核心经验）

- **用普通对话，避免阻塞式多选弹窗**：不要弹出阻塞聊天的交互式提问模态框，保持自然文字沟通，方便用户随时补充或反驳。
- **小步聚焦提问**：讨论设计或排查盲区时，**每轮只聚焦 2–3 个相关问题**，避免一次性抛出 10 条信息墙。
- **主动前置，不被动等提示**：扮演专业产品设计师与桌面端架构师角色——主动发现盲区（如窗口窄屏、单实例锁、撤销防误删、原生模块 ABI 冲突、备份导入等），不要催促进入编码，先把前置设计做牢。
- **坦诚给出最优解，不盲目迁就**：用户明确欢迎理性反驳。遇到容易踩坑或违背定位的想法时，直白讲清利弊并给出最优推荐。
- **UI 先对标主流桌面端最佳实践**：设计任何界面或控件前，先对照 VS Code、Obsidian、Linear、Notion、Windows 11 原生应用的主流规范自查（例如纯图标设置按钮置底左侧栏、细线分隔的 Setting Row + 滑动 Toggle 开关、迷你窗口主题缩略图），绝不用粗糙原生表单凑数。

---

## 3. 不可越界的产品与工程铁律

- **定位与角色**：纯个人自用的 Windows 桌面工具（`Quick Find · 速寻`）；**Quick Find 是本机 MCP Server（服务提供方）**，向外部 AI Agent（Claude Desktop / Cursor 等）提供标准工具接口。
- **首版严格不做的事**：
  - 不做应用内直连大模型 API 或内置 PPT/Word/Excel/网页解析（留给外部 AI Agent 通过 MCP 协作，v2 再视需要评估）。
  - 严禁索引或检索本地文件正文内容（S3）。
  - 首版不收录文件夹本身（仅收录具体本地文件与网址；支持一次拖入多个文件批量进「待整理」并跳过重复）。
- **层级标签强管控**：支持任意 N 层标签树 + 系统内置「待整理（未打标签）」视图；手动编辑与 MCP `add_item` / `update_item` **严禁隐式创建野标签**。
- **工程实现底线**：
  - 配置（`settings.json`）与业务库（`data.db`）彻底分离，启动自动留存 7 天滚动快照。
  - Windows 打包同时输出 **NSIS 安装版（`Setup.exe`）** 与 **绿色便携压缩包（`Portable-win-x64.zip`）**，本机 MCP Server 通过 `ELECTRON_RUN_AS_NODE=1` 复用内置运行时，零外部 Node 依赖、零 `better-sqlite3` ABI 冲突。
  - 交付任何前端 HTML 预览/原型前，必须检查路径反斜杠转义并用 `node` 校验脚本语法通过后再给用户打开。

---

## 4. 当前进度与下一步交接

- **已完成**：
  - 需求对齐、Functional Spec、Architecture Spec、`PRODUCT.md`、`DESIGN.md`、终版交互原型 v3 全部定稿。
  - **阶段 1**：pnpm Monorepo 初始化（`packages/core`、`packages/mcp-server`、`apps/desktop` 骨架）与 `@quick-find/core` 共享核心层（SQLite WAL/FK/迁移、路径/网址规范化、并发去重、N 层标签树强管控、搜索/排序/统计、文件重定位、JSON 备份恢复、7 天滚动快照）及 28 项 Vitest 单元测试全部通过并推送至 `main`。
  - **阶段 2**：`@quick-find/mcp-server` 标准 `stdio` 本机 MCP Server（12 个工具、`camelCase` 统一契约、`instructions` + 结构化 `{ code, message, details, hint }` 错误、`esbuild` 单文件 `dist/index.cjs` 打包且仅将 `better-sqlite3` 置为 external 兼容 `NODE_PATH`）及 5 项真实 `stdio` 协议级集成测试全部通过并推送至 `main`。
  - **阶段 3**：`apps/desktop`（Electron + React 19 + Tailwind v4 + 4 套语义主题 + 中英双语 + 宽/窄屏自适应 + `#` 标签联想 + 拖放去重 + 5 秒撤销 + 单实例锁/托盘/可配全局快捷键/失链巡检/WAL 实时刷新 + Windows NSIS 安装版与绿色便携压缩包 `electron-builder.yml` 双形态打包 + 6 项桌面模块测试 + `impeccable` polish/harden 收尾打磨）全部通过并推送至 `main`。
- **已确认待执行的 UI 深度打磨计划（已固化进 `DESIGN.md`）**：
  - **Batch 1（#1–#5）**：① 移除左侧虚线拖拽框；② 全局快捷键改为按键录制框（录制态 `Esc` 不关设置窗）；③ 标签树 hover 4 图标改为「右键菜单 + hover/focus 单一 `···`」；④ 卡片 7 按钮精简为「打开 / 定位文件夹 / 复制 + `···` 菜单」（失链保留醒目重定位）且隐藏 `打开 0 次`；⑤ 封装统一主题化 `SelectMenu` 替换全部 5 处原生 `<select>`。
  - **Batch 2（N1–N5）**：① `N1` 搜索结果支持 `↓`/`↑` 选中 + `Enter` 打开 + `Ctrl+Enter` 定位文件夹；② `N2` 搜索框 `focus-within` 聚焦环 + 弹窗 Focus Trap + 未保存草稿防误点蒙层关闭 + 5 秒撤销支持 `Ctrl+Z` 与悬停暂停；③ `N3` 修复标签冲突合并按钮对比度、`linear-neutral` 次要文字对比度与顶栏按钮 hover 态；④ `N4` `showInFolder` 失败提示 + 设置页内置应用快捷键速查；⑤ `N5` 点击等宽路径胶囊改为一键复制路径/网址（标题与打开按钮负责打开）。
- **下一步**：
  1. 按上述已固化的 `DESIGN.md` 规范，统一实现 Batch 1 + Batch 2 前端改造、跑通 typecheck/测试并复跑 `impeccable critique` 验收提分。
  2. 在 Windows 实机验收 GitHub Actions 产出的 `QuickFind-Setup-0.1.0.exe` 与 `QuickFind-Portable-0.1.0-win-x64.zip`（A1–B3）。
