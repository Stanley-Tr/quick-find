# Design System — Quick Find · 速寻

> Surface Mode: **Operate** (Windows Personal Desktop App — Electron + React + TypeScript)
> Seed Reference: `seed:bb475cad21609231`

---

## 1. Visual Philosophy & Signature Moves

- **Operational Clarity First**: Every screen is built for rapid scanning, zero-friction keyboard/mouse lookup, and long-session reading of descriptions and Windows paths.
- **Signature Visual Moves**:
  1. **3px Left Status Accent Bar** on cards: Pinned items carry the theme's accent stripe; broken/missing-file items carry the amber warning stripe; regular items remain quiet.
  2. **Monospace Path Capsule**: Full local paths (`D:\...`) and URLs render in a subtle inset monospace container with clean line wrapping (`break-all`), immediately distinguishable from titles and descriptions.
  3. **Hierarchical Tree Guide Lines**: The N-level left tag tree uses crisp 1px vertical indent guides so 3–5+ nested levels stay effortlessly scannable.
  4. **Zero-Clutter Filter Bar**: Pure search input (no long tag chips crammed inside the input) paired with an on-demand filter strip that collapses completely when no filters are active, plus `#` keyboard tag autocomplete.

---

## 2. Semantic Theme Token Architecture (4 Built-in Themes)

All UI components consume semantic CSS custom properties bound to `<html data-theme="...">`. Switching themes in Settings updates `data-theme` immediately and persists locally.

| Token | 1. 墨蓝档案 (`slate-cobalt`, Default) | 2. 冷静青松 (`nordic-pine`) | 3. 专注暗夜 (`obsidian-carbon`) | 4. 极简中性 (`linear-neutral`) |
|---|---|---|---|---|
| `--bg-app` | `#F6F7F9` | `#F4F6F5` | `#111318` | `#FAFAFA` |
| `--bg-sidebar` | `#EEF1F5` | `#EBF0ED` | `#0D0F14` | `#F2F2F3` |
| `--bg-card` | `#FFFFFF` | `#FFFFFF` | `#181B22` | `#FFFFFF` |
| `--bg-input` | `#FFFFFF` | `#FFFFFF` | `#14171E` | `#FFFFFF` |
| `--bg-path` | `#F3F5F8` | `#F1F5F3` | `#101319` | `#F4F4F5` |
| `--border` | `#E2E6EE` | `#D9E2DD` | `#262B36` | `#E4E4E7` |
| `--text-primary` | `#151922` | `#16211D` | `#E6E8EE` | `#18181B` |
| `--text-muted` | `#5C6577` | `#52655E` | `#8B93A7` | `#71717A` |
| `--accent` | `#2563EB` | `#1F6F5B` | `#3B82F6` | `#18181B` |
| `--accent-fg` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `--nav-active-bg` | `#E3EAF8` | `#DCEAE4` | `#1C2433` | `#E4E4E7` |
| `--nav-active-fg` | `#1D4ED8` | `#145343` | `#93C5FD` | `#18181B` |
| `--tag-bg` | `#EDF2FF` | `#E6F2EE` | `#1E293B` | `#F4F4F5` |
| `--tag-fg` | `#1E40AF` | `#165243` | `#93C5FD` | `#3F3F46` |
| `--warn-bg` | `#FEF3C7` | `#FEF3C7` | `#3A2A12` | `#FEF3C7` |
| `--warn-fg` | `#B45309` | `#92400E` | `#FBBF24` | `#B45309` |
| `--warn-border` | `#F59E0B` | `#D97706` | `#D97706` | `#D97706` |
| `--danger` | `#DC2626` | `#DC2626` | `#EF4444` | `#DC2626` |

---

## 3. Typography & Rhythm

- **Primary UI Sans**: `'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'PingFang SC', system-ui, sans-serif`
- **Monospace (Paths, URLs, Shortcuts)**: `'Cascadia Code', 'JetBrains Mono', Consolas, ui-monospace, monospace`
- **Numeric Alignment**: All counts (`open_count`, tag item counts, badge counts) use `font-variant-numeric: tabular-nums`.
- **Scale**:
  - App Title / Modal Title: `15px–16px` (`font-semibold`)
  - Card Title: `14px` (`font-semibold`, line-height `1.4`)
  - Card Description: `13px–14px` (`font-normal`, line-height `1.65`, never truncated)
  - Path / URL Capsule, Tags, Sidebar Items, Controls: `12px` (minimum readable size; avoid `< 11px`)

---

## 4. Window Layout & Responsive Breakpoints

- **Minimum Window Size**: `minWidth: 460px`, `minHeight: 560px` (enforced in Electron `BrowserWindow`).
- **Wide Mode (`>= 860px`)**:
  - Fixed left rail (`248px`) housing Built-in Views (`全部资料`, `待整理`, `已置顶`, `本地文件`, `网页链接`), N-level collapsible Tag Tree, Drag-and-Drop Add Zone, and Settings trigger.
  - Right single-column stream (`flex-1 min-w-0`) housing Pure Search + Sort toolbar, on-demand Filter Strip, and full-detail item cards.
  - Top-left **Sidebar Toggle Button (`Ctrl + B`)** collapses/expands the left rail in place and persists user preference.
- **Narrow Mode (`460px – 859px`)**:
  - Left rail automatically collapses so the main column stays clean (Spotlight Stream style).
  - Clicking the same top-left Sidebar Toggle opens the rail as a smooth slide-over drawer (`max-w-[85vw]`), closing automatically on view selection or backdrop click.
- **Collapsed Untagged Indicator**: Whenever the left rail is hidden (either narrow mode or manually collapsed in wide mode) and `untaggedCount > 0`, show a subtle 8px amber dot on the corner of the sidebar toggle icon.

- **Settings Entry & Layout (Mainstream Desktop Pattern — VS Code / Obsidian / Linear / Windows 11)**:
  - **Icon-only Gear Button** (no text label, no heavy border, subtle hover surface + tooltip `设置 Ctrl+,`): anchored at the **bottom-left of the sidebar** when expanded, and surfaced as a quiet icon-only button beside `+ Add` in the top bar only when the sidebar is collapsed or in narrow mode.
  - **Settings Modal**: Fixed-height left category nav + right **Setting Rows** separated by hairlines (`Left: title + muted one-line description` / `Right: modern toggle switch, select dropdown, hotkey input, or action button`), with **mini-window thumbnail previews** for the 4 built-in themes.

---

## 5. Internationalization (i18n)

- **Supported Locales**: `zh-CN` (default, `Quick Find · 速寻`) and `en` (`Quick Find`).
- **Implementation**: Lightweight typed dictionary (`zh-CN.ts` / `en.ts`) with instant runtime switching in Settings and local persistence.
- **Layout Resilience**: All buttons, sidebar items, badges, and sort dropdowns accommodate both concise Chinese labels and longer English equivalents without wrapping or clipping down to `460px` width.

---

## 6. Key Keyboard Shortcuts

- `Ctrl + K` / `/`: Focus search input
- `#` (inside search input): Open existing tag tree autocomplete popover
- `Ctrl + B`: Toggle left sidebar (in-place on wide, drawer on narrow)
- `Ctrl + N`: Open Add Item modal
- `Ctrl + ,`: Open Settings modal (Theme, Language, Data Folder, JSON Backup, MCP Config)
