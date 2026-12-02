# Design System — Quick Find · 速寻

> Surface Mode: **Operate** (Windows Personal Desktop App — Electron + React + TypeScript)
> Seed Reference: `seed:bb475cad21609231`

---

## 1. Visual Philosophy, Desktop Standards & Signature Moves

- **Operational Clarity First**: Every screen is built for rapid scanning, zero-friction keyboard/mouse lookup, and long-session reading of descriptions and Windows paths.
- **5 Desktop UI Design Standards (Operate Mode Iron Rules)**:
  1. **Earned Chrome（常驻空间配额）**: Every permanent pixel on the main screen must pay rent via high-frequency utility or irreplaceable navigation; one-time onboarding copy and rare actions never stay welded into persistent chrome.
  2. **Single Clear Affordance（单一热区、零冗余竞争）**: When a whole-window gesture already covers an intent (e.g., whole-window drag-and-drop), never add a competing local dropzone that shrinks the user's mental target.
  3. **Progressive Disclosure（渐进披露）**: Low-frequency or destructive actions (`Pin`, `Edit`, `Relocate` on healthy files, `Remove`, tag tree management) live in `···` / right-click context menus rather than repeating on every card or tree row.
  4. **Desktop-Native Polish（原生桌面质感）**: Zero web-form leftovers—no dashed upload boxes, no raw browser `<select>` popups that clash with dark themes, and no raw text boxes forcing users to type Electron accelerator syntax.
  5. **Honest Affordance（表里如一）**: Icons and labels must match actual behavior; never hide click actions behind "Drop here" copy or surface ambiguous icon-only buttons for rare actions.
- **Signature Visual Moves**:
  1. **3px Left Status Accent Bar** on cards: Pinned items carry the theme's accent stripe; broken/missing-file items carry the amber warning stripe; regular items remain quiet.
  2. **Monospace Path Capsule**: Full local paths (`D:\...`) and URLs render in a subtle inset monospace container with clean line wrapping (`break-all`). Clicking the capsule **copies the full path/URL** with inline "Copied" feedback (while clicking the Title or `Open` button opens the target).
  3. **Hierarchical Tree Guide Lines**: The N-level left tag tree uses crisp 1px vertical indent guides so 3–5+ nested levels stay effortlessly scannable.
  4. **Zero-Clutter Filter Bar**: Pure search input with a clear `focus-within` accent ring (no long tag chips crammed inside the input) paired with an on-demand filter strip that collapses completely when no filters are active, plus `#` keyboard tag autocomplete.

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
| `--text-muted` | `#5C6577` | `#52655E` | `#8B93A7` | `#52525B` |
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

> **Contrast Rule**: All interactive buttons (including warning/merge confirmations) must meet WCAG AA (`>= 4.5:1`); never place pure `#FFFFFF` text on bright amber `#F59E0B`.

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

## 4. Window Layout, Controls & Responsive Breakpoints

- **Minimum Window Size**: `minWidth: 460px`, `minHeight: 560px` (enforced in Electron `BrowserWindow`).
- **Wide Mode (`>= 860px`)**:
  - Fixed left rail (`248px`) housing Built-in Views (`全部资料`, `待整理`, `已置顶`, `本地文件`, `网页链接`), full-height N-level collapsible Tag Tree (no permanent dashed dropzone box), and bottom-left icon-only Settings trigger.
  - Right single-column stream (`flex-1 min-w-0`) housing Pure Search + themed Sort dropdown toolbar (with consistent hover states on all topbar buttons), on-demand Filter Strip, and full-detail item cards.
  - Top-left **Sidebar Toggle Button (`Ctrl + B`)** collapses/expands the left rail in place and persists user preference.
- **Narrow Mode (`460px – 859px`)**:
  - Left rail automatically collapses so the main column stays clean (Spotlight Stream style).
  - Clicking the same top-left Sidebar Toggle opens the rail as a smooth slide-over drawer (`max-w-[85vw]`), closing automatically on view selection or backdrop click.
- **Collapsed Untagged Indicator**: Whenever the left rail is hidden (either narrow mode or manually collapsed in wide mode) and `untaggedCount > 0`, show a subtle 8px amber dot on the corner of the sidebar toggle icon.

- **Governed Control Patterns (Desktop-Native)**:
  - **Whole-Window Drop Only**: Batch multi-file import into `待整理` is handled purely by whole-window drag-and-drop (no permanent sidebar dropzone box); the top-right `+ Add` button stays dedicated to single-item entry.
  - **Tag Tree Actions**: Hovering or keyboard-focusing a tag row reveals a single `···` button; right-clicking any tag row opens the same context menu (`New Child Tag`, `Rename`, `Move Parent`, divider, `Delete Tag`). Never cram 4 inline icons onto a narrow tree row.
  - **Card Action Bar**: Always keep at most 3 high-frequency actions visible (`Open`, `Show in Folder` for files, `Copy Path/URL`) plus a single `···` overflow menu (`Pin/Unpin`, `Edit`, `Relocate` for healthy files, divider, `Remove`). When a file is broken (`isBroken === true`), keep `Relocate` surfaced prominently as a warning action. Hide `openCount` badge when `openCount === 0`.
  - **Unified Themed `SelectMenu`**: All 5 dropdowns (wide Sort, narrow Sort, Settings Language, Add/Edit inline new-tag parent, Tag Manage parent) use one shared themed custom dropdown (`--bg-card`, `--border-strong`, `--shadow-popover`, full keyboard Arrow/Enter/Esc support) instead of native `<select>`.
  - **Key-Capture `ShortcutRecorder`**: Global hotkey configuration uses a click-to-record control requiring at least one modifier (`Ctrl`/`Alt`/`Shift`) + a non-modifier key; valid combos auto-validate and save immediately on key press (no separate "Apply" button), `Escape` cancels recording without closing the Settings modal, and a compact reset icon restores default `Alt+Shift+F`.
  - **Resilient Modals & Undo**: All modals trap keyboard focus; `AddEditItemModal` prevents accidental backdrop-click dismissal when unsaved edits exist; the 5-second Undo toast supports `Ctrl + Z` and pauses countdown on hover/focus; `showInFolder` surfaces a warning toast on failure.
  - **Settings Entry & Layout (Mainstream Desktop Pattern — VS Code / Obsidian / Linear / Windows 11)**:
    - **Icon-only Gear Button** (no text label, no heavy border, subtle hover surface + tooltip `设置 Ctrl+,`): anchored at the **bottom-left of the sidebar** when expanded, and surfaced as a quiet icon-only button beside `+ Add` in the top bar only when the sidebar is collapsed or in narrow mode.
    - **Settings Modal**: Fixed-height left category nav + right **Setting Rows** separated by hairlines (`Left: title + muted one-line description` / `Right: modern toggle switch, themed select dropdown, key recorder, or action button`), **mini-window thumbnail previews** for the 4 built-in themes, and a compact read-only **In-App Shortcuts** reference section under General.

---

## 5. Internationalization (i18n)

- **Supported Locales**: `zh-CN` (default, `Quick Find · 速寻`) and `en` (`Quick Find`).
- **Implementation**: Lightweight typed dictionary (`zh-CN.ts` / `en.ts`) with instant runtime switching in Settings and local persistence.
- **Layout Resilience**: All buttons, sidebar items, badges, and sort dropdowns accommodate both concise Chinese labels and longer English equivalents without wrapping or clipping down to `460px` width.

---

## 6. Key Keyboard Shortcuts

- `Ctrl + K` / `/`: Focus search input (with visible `focus-within` accent ring)
- `↓` / `↑` (when `#` autocomplete is closed): Move active highlight across search results (auto-highlights the 1st result while a non-empty search query is active; stays quiet during empty-query browsing until `↓` is pressed)
- `Enter` / `Ctrl + Enter` (on active result): Open item / Show file in folder
- `#` (inside search input): Open existing tag tree autocomplete popover
- `Ctrl + Z` (while Undo toast is active): Undo item removal
- `Ctrl + B`: Toggle left sidebar (in-place on wide, drawer on narrow)
- `Ctrl + N`: Open Add Item modal
- `Ctrl + ,`: Open Settings modal (Theme, Language, Data Folder, JSON Backup, MCP Config)
