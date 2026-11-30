# Visual Assets · 视觉资产与复现说明

本目录存放 **Quick Find · 速寻** 的官方视觉资产及复现记录，方便后续新增功能或调整文案时保持视觉风格与配色一致。

## 资产清单

| 文件 | 规格 | 用途 |
|---|---|---|
| `quick-find-icon.png` | `1024×1024` (1:1, PNG) | 项目主图标；用于仓库 README 顶部、后续 Windows 桌面应用图标（`.ico` 源文件）及头像 |
| `quick-find-social-preview.png` | `1280×640` (2:1, PNG, < 1 MB) | GitHub 仓库 Social Preview 分享封面图（在仓库 `Settings → General → Social preview` 上传） |

## 品牌色板（晴空蓝白 · Daylight Blue）

- **背景渐变**：`#FAFCFF` → `#E5F0FE`（清爽浅天蓝白，无暗灰调）
- **文件夹主蓝**：`#2563EB`（前层）、`#60A5FA`（中层）、`#BFDBFE`（后层）、`#1D4ED8`（描边）
- **放大镜与点缀**：纯白镜框 + 钴蓝描边 + 清透浅青镜片 + 暖金星芒 `#F59E0B`
- **文字色**：主标题 `#0F172A`、副标题 `#334155`

## 后续改图建议（图生图 + 提示词配合）

以后新增功能需要改副标题、增减标签胶囊或扩展新宣传图时，**优先把现有 PNG 作为参考图传入，再只修改下面对应提示词里的变化部分**，即可稳住造型和色系、避免风格漂移。

### 1. 项目图标 (`quick-find-icon.png`) 复现提示词

- **比例**：`1:1`（原生输出 `1024×1024`，转为无损 PNG 保存）
- **核心提示词**：

```text
Minimalist modern desktop app icon for "Quick Find", a personal local file and web bookmark index tool with quiet AI assistance. Centered composition with generous padding so it works in square, rounded-square, and circular crops. Bright, fresh, airy daylight style (no dark or gloomy tones). Background: soft sky-tinted white gradient (#FAFCFF at top to #E6F1FE at bottom). Center icon: layered index folder in vibrant cerulean blue (#2563EB front, #60A5FA middle tab, #BFDBFE back tab) with crisp cobalt-blue (#1D4ED8) outlines, paired with a pure white magnifying glass overlapping the lower-right corner, crystal-clear pale-cyan glass lens, and a bright warm golden-amber (#F59E0B) four-point spark inside. Ultra-clean modern flat-plus-subtle-depth vector icon, crisp smooth edges. No text, no watermark.
```

### 2. GitHub 封面图 (`quick-find-social-preview.png`) 复现提示词与裁切规格

- **参考图**：传入 `assets/quick-find-icon.png`
- **生成比例**：先按 `16:9` 生成（上下留足安全边距），再居中裁切为严格 `2:1` 并缩放到 `1280×640` 无损 PNG（保持文件小于 1 MB）。
- **核心提示词**（以后改功能时，主要替换双引号里的副标题和标签词即可）：

```text
A crisp, refined GitHub repository social preview banner (horizontal cover card) matching the exact daylight-blue style and exact icon from the reference image. Generous outer safe margins on all four sides (especially extra breathing room at top and bottom so it crops cleanly to 2:1). Background: bright, airy soft daylight sky-white gradient (#FAFCFF to #E5F0FE) with ultra-subtle, clean pale-blue geometric grid lines fading gently near the edges—calm, bright, modern open-source product aesthetic (no dark or gloomy areas). Centered horizontal lockup with two balanced sides: on the left, the exact layered blue folder and white magnifying glass with warm golden spark icon from the reference image, presented cleanly inside a crisp pure-white rounded-square icon tile with a soft subtle sky-blue drop shadow. On the right, neatly left-aligned modern typography: bold deep-navy geometric sans-serif title "Quick Find · 速寻", a clean medium slate-blue subtitle below it reading "Local Files & Web Links · Desktop + MCP", and three subtle soft sky-blue rounded pill badges underneath reading "Windows", "SQLite", and "MCP". Ultra-clean, razor-sharp typography, high contrast, zero clutter, zero watermarks, no browser frame, no extra decorations.
```
