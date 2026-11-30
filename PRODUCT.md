# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Electron + React + TypeScript + SQLite (pnpm monorepo: `packages/core`, `packages/mcp-server`, `apps/desktop`), targeting Windows desktop with a co-located standard stdio MCP server.

## Users

A single individual user managing their own local files (such as PPTs, study/exam prep materials, lecture notes) and frequently visited web URLs on Windows. This is a personal productivity tool, not a commercial SaaS product.

## Product Purpose

Provide a fast, reliable personal index for local files and web URLs—combining manual management in a Windows desktop app with AI-assisted organization via a local MCP server—so materials can be found in seconds, opened directly, and recovered cleanly even if files are renamed or moved.

## Positioning

Unlike cloud bookmark managers or full-text desktop search engines, Quick Find (速寻) stores only user-curated metadata (title, full description, tags, pin state, usage counts) locally in SQLite, never indexes file contents, and exposes the exact same data and rules to both the desktop UI and local AI assistants over standard MCP (where AI analyzes on request without writing, and writes directly via MCP once the user gives a save instruction).

## Operating Context

- **Environment**: Windows desktop; local single-file SQLite database (WAL mode) stored in `%APPDATA%` with manual JSON backup export and data-folder access.
- **Dual entry points**:
  1. Standalone desktop app opened directly for adding (file picker, drag-and-drop without AI analysis, URL input), searching, filtering, sorting, opening, editing, pinning, tag management, and broken-file relocation.
  2. Local standard MCP server (`stdio`) called by AI clients (e.g., Claude Desktop, Cursor) to add, search, edit, pin/unpin, remove items, and manage tags, with automatic live refresh in the desktop app.
- **Source of truth specs**: `docs/资料清单需求.md` and `docs/功能规格与验收标准.md`.

## Capabilities and Constraints

- **Core capabilities**: Add local files or URLs (optional description/tags); multi-keyword AND search across title, filename, full description, tag paths, and path/URL; unlimited-depth (N-level) hierarchical tag tree with parent-includes-children filtering; built-in "待整理" (untagged) view; full-detail display in results (complete path/URL, full description, all tag paths); edit metadata; governed tag tree management (explicit create with parent selection, unified rename, move parent with cycle protection, auto-merge with prompt on same-parent conflict, safe delete for parents with children); pin/unpin; automatic usage tracking (`open_count`, `last_opened_at`) and sort switching (最近活跃 / 最常用 / 最近添加); remove record without deleting local file; broken-file relocation with conflict protection; JSON backup export.
- **Strict boundaries**:
  - Never index or search inside local file contents (S3).
  - Never implicitly create ad-hoc tags during item add/edit (neither UI text entry nor MCP `add_item`/`update_item`); tags are governed via the tag tree and explicit creation.
  - Strict deduplication by normalized Windows file path (case-insensitive, slash-normalized) and normalized URL (protocol/host lowercased, full path and query preserved).
  - Concurrency-safe deduplication and transactional rollback with clear error messaging on failure.
  - Drag-and-drop into desktop app fills path/filename only in v1; automatic AI analysis on drop is deferred to a future version.

## Brand Commitments

- **Name**: `Quick Find · 速寻` (English: `Quick Find`, Chinese: `速寻`).
- **Existing visual assets**:
  - `assets/quick-find-icon.png` (1024×1024 daylight-blue project/app icon: layered index folder + magnifying glass with warm amber spark).
  - `assets/quick-find-social-preview.png` (1280×640 2:1 GitHub repository Social Preview cover matching the daylight-blue icon).

## Evidence on Hand

- Confirmed v1 requirements: `docs/资料清单需求.md`.
- Confirmed v1 functional specification & acceptance criteria (A1–M2, B1): `docs/功能规格与验收标准.md`.
- No user testimonials, commercial metrics, or marketing claims exist; none should be fabricated.

## Product Principles

1. **Instant clarity over hidden detail**: Show complete paths/URLs, full descriptions, and all tags directly so the user can verify a match in one glance.
2. **One source of truth across human and AI**: Desktop UI and local MCP share the same core logic and SQLite database, with live UI refresh on MCP writes.
3. **Never lose user curation**: Removing a record preserves the local file; moving or renaming a file preserves all notes, tags, pins, and usage stats via relocation.
4. **Personal-first restraint**: Optimize for speed, calm daily usability, and zero friction for one owner rather than commercial bloat.
