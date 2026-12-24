---
version: "1.1"
name: "openCHA-CN Crisp Clinical White Design System"
description: "Crisp modern medical-white design system for openCHA-CN — harmonizing Apple Health's vital-sign clarity, Linear's cool-slate neutral precision, Notion's structured clinical workbench, and Vercel's shadow-as-border governance discipline."
inspiration:
  - "VoltAgent/awesome-design-md (Google Stitch 9-section schema)"
  - "Apple Health (Crisp clinical white canvas, coherent vital quartet, inline chart threshold labels)"
  - "Linear (Cool Slate neutral hierarchy, modern geometric sans typography, zero visual clutter)"
  - "Notion (Whisper layered elevation, dual-view clinical triage table, document property sheet)"
  - "Vercel (shadow-as-border sub-pixel rings, unified monochrome metric ribbon, strict token discipline)"

colors:
  canvas: "#F8FAFC"
  sidebar: "#F1F5F9"
  surface: "#FFFFFF"
  subtle: "#E2E8F0"
  hover: "#CBD5E1"
  ink-primary: "#0F172A"
  ink-secondary: "#475569"
  ink-muted: "#64748B"
  border-hairline: "rgba(15, 23, 42, 0.08)"
  border-strong: "rgba(15, 23, 42, 0.16)"
  semantic-positive: "#15803D"
  semantic-positive-bg: "#F0FDF4"
  semantic-warning: "#B45309"
  semantic-warning-bg: "#FFFBEB"
  semantic-negative: "#DC2626"
  semantic-negative-bg: "#FEF2F2"

roles:
  patient:
    data-role: "patient"
    accent: "#0F766E"
    accent-hover: "#115E59"
    accent-soft: "rgba(15, 118, 110, 0.08)"
    accent-border: "rgba(15, 118, 110, 0.24)"
    persona: "Warm home chronic-care assistant (editorial calm + vital clarity)"
  clinician:
    data-role: "clinician"
    accent: "#1E4E79"
    accent-hover: "#173D60"
    accent-soft: "rgba(30, 78, 121, 0.08)"
    accent-border: "rgba(30, 78, 121, 0.24)"
    persona: "Structured clinical follow-up triage & evidence review workbench"
  admin:
    data-role: "admin"
    accent: "#18181B"
    accent-hover: "#27272A"
    accent-soft: "rgba(24, 24, 27, 0.07)"
    accent-border: "rgba(24, 24, 27, 0.18)"
    persona: "Monochromatic observability, MCP governance & audit console"

typography:
  display: '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif'
  sans: '"Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif'
  mono: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  scale:
    display-hero: { size: "30px / 36px", weight: 600, lineHeight: 1.32, family: "display" }
    page-title: { size: "24px", weight: 600, lineHeight: 1.35, family: "display" }
    section-title: { size: "16px", weight: 600, lineHeight: 1.45, family: "sans" }
    prose: { size: "15px", weight: 400, lineHeight: 1.75, family: "sans" }
    body-ui: { size: "14px", weight: 400, lineHeight: 1.6, family: "sans" }
    label: { size: "12px", weight: 500, lineHeight: 1.4, family: "sans" }
    kpi-number: { size: "30px", weight: 500, lineHeight: 1.0, family: "mono", numeric: "tabular-nums" }
    citation-tick: { size: "12px", weight: 500, lineHeight: 1.33, family: "mono", numeric: "tabular-nums" }

spacing:
  reading-max-width: "740px"
  workbench-max-width: "1440px"
  top-bar-height: "56px"
  sidebar-expanded: "256px"
  sidebar-collapsed: "64px"
  trace-drawer-width: "448px"

radii:
  badge: "4px"
  control: "8px"
  card: "12px"
  composer: "16px"
  pill: "999px"

elevation:
  flat: "none (crisp clinical white canvas, cool-slate sidebar rail, top bar)"
  hairline-ring: "0 0 0 1px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.03)"
  whisper: "0 0 0 1px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(15, 23, 42, 0.05), 0 12px 32px rgba(15, 23, 42, 0.06)"

motion:
  curve: "cubic-bezier(0.22, 1, 0.36, 1)"
  fast: "150ms"
  enter: "260ms"
  ring-progress: "500ms"

components:
  surface-card: { bg: "{colors.surface}", shadow: "{elevation.hairline-ring}", radius: "{radii.card}" }
  surface-panel: { bg: "{colors.surface}", shadow: "{elevation.whisper}", radius: "{radii.card}" }
  evidence-tick: { bg: "{colors.sidebar}", color: "{roles.*.accent}", border: "{roles.*.accent-border}", font: "{typography.mono}" }
  user-message: { bg: "{colors.subtle}", color: "{colors.ink-primary}", radius: "{radii.composer}" }
  assistant-message: { bg: "transparent", maxWidth: "{spacing.reading-max-width}", typography: "{typography.scale.prose}" }
---

# openCHA-CN Frontend Design System (`DESIGN.md`)

## 1. Visual Theme & Atmosphere

**openCHA-CN** serves three distinct healthcare audiences — home chronic-care patients, follow-up clinicians, and platform governance administrators — inside one calm, verifiable clinical workspace.

- **Aesthetic Direction**: **Crisp Clinical White & Modern Medical Precision**. The cool-white canvas (`#F8FAFC`) and recessed cool-slate sidebar (`#F1F5F9`) create an uncluttered Apple Health / Linear clinical atmosphere with pure `#FFFFFF` floating sheets and crisp dark-slate ink (`#0F172A`).
- **Emotional Tone**: Clean, modern, authoritative, verifiable, and unhurried. Medical AI must never look like a flashy consumer chatbot or a neon cyberpunk dashboard; every pixel exists to lower patient anxiety and sharpen clinical scanning speed.
- **Unified Core, Surgical Differentiation**: All three roles share the exact same crisp clinical white system, modern sans + mono typography stack, elevation physics, and spacing rhythm. Role identity is expressed solely through a root `data-role` attribute (`patient` / `clinician` / `admin`) driving CSS custom properties (`--accent`, `--accent-hover`, `--accent-soft`, `--accent-border`).

---

## 2. Color Palette & Role-Semantic Tokens

### 2.1 Crisp Clinical White Neutral Ramp (Slate Scale)
| Token | Hex / Value | Functional Role |
| :--- | :--- | :--- |
| `--bg-page` | `#F8FAFC` | Primary crisp clinical white canvas & top bar |
| `--bg-sidebar` | `#F1F5F9` | Recessed left navigation rail & report archive rail |
| `--bg-card` | `#FFFFFF` | Primary pure white clinical sheet / input / active segment |
| `--bg-raised` | `#E2E8F0` | Segmented control track, user chat message bubble, skeleton block |
| `--bg-hover` | `#CBD5E1` | Subtle hover surface on slate controls |
| `--text-primary` | `#0F172A` | Deep slate ink for headings, body text, and primary numbers |
| `--text-secondary` | `#475569` | Supporting copy, table headers, secondary metadata |
| `--text-muted` | `#64748B` | Placeholders, units, subtle labels (maintains >= 4.5:1 on white) |
| `--border-hairline` | `rgba(15, 23, 42, 0.08)` | Hairline dividers and `shadow-as-border` outer edge |
| `--border-strong` | `rgba(15, 23, 42, 0.16)` | Interactive control focus/hover boundary |

### 2.2 Role Accent Tokens (`[data-role="..."]`)
| Role | `--accent` | `--accent-hover` | Usage Scope |
| :--- | :--- | :--- | :--- |
| `patient` | `#0F766E` (Pine Teal) | `#115E59` | Primary CTA, active nav icon, `[G-XXX-01]` evidence tick, streaming caret, chart primary line |
| `clinician` | `#1E4E79` (Clinical Slate Blue) | `#173D60` | Primary CTA, active nav icon, evidence tick, streaming caret, triage primary action |
| `admin` | `#18181B` (Graphite Ink) | `#27272A` | Primary CTA, metric peak bar, bottleneck span waterfall, governance focus ring |

> **Strict Rule**: Shared components (`MarkdownRenderer`, `TraceInspector`, `ChatWorkspace`, `index.css`) MUST NEVER hardcode `#0F766E`. Always reference `var(--accent)`, `var(--accent-soft)`, or `var(--accent-border)` so accents never leak across roles.

### 2.3 Clinical Semantic Status Colors
- **Positive / Normal**: `#15803D` on `#F0FDF4` (`border: rgba(21, 128, 61, 0.20)`)
- **Warning / Borderline / HITL**: `#B45309` on `#FFFBEB` (`border: rgba(180, 83, 9, 0.22)`)
- **Negative / High Risk / Contraindication**: `#DC2626` on `#FEF2F2` (`border: rgba(220, 38, 38, 0.20)`)

---

## 3. Typography Rules

All fonts are **100% offline-bundled via `@fontsource/*`** (zero external CDN requests, deterministic rendering inside private hospital/campus intranets):

1. **Modern Display Sans (`.font-display`)** — `Noto Sans SC` (`600`, tight `-0.025em` tracking)
   - Used for anchor moments: Login 2-line hero headline, Login form title, Chat welcome title, Page top titles (`h2`), Report document cover title, and Markdown `h1`/`h2`.
2. **UI & Editorial Sans (`body`)** — `Noto Sans SC` (`400`, `500`, `600`)
   - All navigation, controls, forms, clinical prose (`15px / leading-[1.75]` in Chat & Reports; `14px / leading-6` in UI cards), and descriptions.
   - `em { font-style: normal; }` — **Zero synthetic CJK oblique italics**.
3. **Clinical Monospace (`.font-mono`)** — `IBM Plex Mono` (`400`, `500`)
   - Mandatory for all clinical measurements, timestamps, latencies, JSON schemas, `<kbd>` keycaps, and `[G-XXX-01]` citation ticks.
   - Always pair with `tabular-nums` (`font-variant-numeric: tabular-nums`) so vertical columns align cleanly.
   - **Clinical Numeric Precision**:
     - Blood Pressure: integer pair `135/85 mmHg`
     - Fasting Glucose: 2 decimals `5.48 mmol/L`
     - Sleep Duration: 1 decimal `6.3 小时`
     - Resting Heart Rate: integer `76 次/分`

---

## 4. Component Stylings

- **Surface Cards (`.surface-card`)**: Pure white (`#FFFFFF`), `rounded-xl` (`12px`), styled with Vercel's `shadow-as-border` ring instead of heavy solid borders.
- **Floating Panels (`.surface-panel`)**: Drawers (`TraceInspector`), custom chart tooltips, scroll-to-bottom pills, and toasts use Notion's layered `Whisper` elevation.
- **Primary & Secondary Buttons**:
  - Primary: Solid `var(--accent)` background, `#FFFFFF` text, `h-9` (or `h-11` on login), `rounded-lg`, `active:scale-[0.98]`.
  - Secondary: White surface with hairline ring, dark ink text, hover `#F1F5F9`.
- **Segmented Controls**: Recessed `#E2E8F0` track (`p-1 rounded-lg`) with floating `#FFFFFF` active thumb (`shadow-[0_1px_2px_rgba(15,23,42,0.08)]`).
- **Editorial Chat Flow (`ChatWorkspace`)**:
  - Centered `max-w-[740px]` column.
  - **User Turn**: Right-aligned cool-slate pill (`#E2E8F0` bg, `#0F172A` ink) — never a heavy solid accent block competing with clinical text.
  - **Assistant Turn**: Unboxed clean editorial document directly on the `#F8FAFC` canvas, led by a compact `BrandMark + 循证健康建议` header, collapsible step pills, `15px / 1.75` Markdown body, and a hairline-separated footer for verification badge, copy, and trace drawer trigger.
  - **Floating Composer**: Sticky bottom `740px` white card with `Whisper` shadow, crisp focus ring, `<kbd>` shortcut hints, and role-accent send button.
- **Collapsible Conversation History Panel (`SessionHistoryPanel`)**: Collapsed by default (`historyOpen = false`) behind a quiet context-bar trigger pill (`历史记录` + count + amber HITL dot). Expands as a `268px` `#F1F5F9` docked rail (`>= xl`) or left-edge `Whisper` slide-over drawer (`< xl` / when `TraceInspector` is open). Features automatic date grouping (`今天 / 昨天 / 近 7 天 / 更早`), instant search, conditional HITL pending filter, role-accent active bar, inline rename, and inline two-step safe delete (never browser `<select>` or `window.confirm`).
- **Signature Detail — Clinical Evidence Tick (`.evidence-tick`)**: Inline monospace clickable button `[G-HTN-01]` using `var(--accent)` text and `var(--accent-border)` outline; clicking immediately opens the trace drawer to inspect guideline provenance.
- **Unified Metric Ribbon (Admin `ObservabilityDashboard`)**: Single `.surface-card` container split into 4 equal columns by crisp `1px` inner hairline dividers (Vercel governance discipline).
- **Clinical Document Properties Header (`ReportModal`)**: Notion-style structured metadata rows (`患者档案 / 评估周期 / 风险分层 / 循证引用`) paired with a flat solid-stroke `ScoreRing` and printable sheet button.

---

## 5. Layout Principles & Whitespace

- **Reading Measure**: Long-form AI consultation replies and clinical evaluation reports cap at **`max-w-[740px]`** (~38–42 CJK characters per line) to prevent horizontal eye fatigue.
- **Data Workbench Ceiling**: Multi-column dashboards (`VitalsDashboard`, `PatientCohortOverview`, `ObservabilityDashboard`, `PluginManager`) cap at **`max-w-[1440px]`** with generous outer padding (`p-6 lg:p-8`).
- **Asymmetric 8:4 Data Grids**: Pair one primary focal visualization (`xl:col-span-8`, e.g., BP clinical curve or Tool call bar chart) with a narrow structured breakdown panel (`xl:col-span-4`, e.g., independent-axis Glucose/Sleep breakdown or ranked intent list).
- **Navigation Shell**: Quiet `56px` top bar flush with `#F8FAFC` canvas + `256px` (`64px` collapsed) recessed `#F1F5F9` left sidebar.
- **Login 58/42 Split**: Full-height unobstructed morning still-life photography (`lg:col-span-7`) paired with an optically centered pure-white auth column (`lg:col-span-5`) with zero peripheral small text.

---

## 6. Depth & Elevation

Only **3 surface tiers** exist across the entire application — never stack arbitrary shadows:

1. **Level 0 — Recessed / Canvas**: `#F1F5F9` (sidebar) and `#F8FAFC` (page & top bar). Zero shadow.
2. **Level 1 — Hairline Card (`.surface-card`)**: `#FFFFFF` with `0 0 0 1px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.03)`.
3. **Level 2 — Whisper Floating (`.surface-panel`)**: `#FFFFFF` with `0 0 0 1px rgba(15, 23, 42, 0.08), 0 4px 12px rgba(15, 23, 42, 0.05), 0 12px 32px rgba(15, 23, 42, 0.06)`. Used exclusively for slide-out drawers, custom chart tooltips, floating chat composer, and toasts.

---

## 7. Responsive Behavior & Clinical Print

- **Breakpoints**:
  - `< lg` (`< 1024px`): Login collapses to a compact `176px` still-life top banner above the auth form; 8:4 grids stack vertically.
  - `xl` (`>= 1280px`): 4-column KPI strips/ribbons and 8:4 chart grids activate; Report Center displays a fixed 3:9 left archive rail + right document sheet.
  - `2xl` (`>= 1536px`): `TraceInspector` (`448px`) docks inline beside `ChatWorkspace` instead of overlaying with a backdrop scrim.
- **Print Stylesheet (`@media print`)**:
  - Elements marked `.no-print` (top bar, sidebar, report archive rail, action buttons, toasts) hide completely.
  - `.print-sheet` expands to full A4 width on pure `#FFFFFF` with zero box-shadow, preserving `ScoreRing`, clinical property table, and `[G-XXX-01]` citations for outpatient clinic visits.

---

## 8. Do's and Don'ts (Anti-Slop Guardrails)

### Do
- Use `var(--accent)` / `var(--accent-soft)` / `var(--accent-border)` for any role-tinted accent inside shared components.
- Use `.font-display` (`Noto Sans SC`, tight tracking) for display/page/document titles and `.font-mono tabular-nums` for every clinical number.
- Keep chart threshold lines (`140`, `90`, `7.0`) directly labeled inside the plot and render custom `.surface-panel` tooltips.
- Animate only `opacity` and `transform` with `cubic-bezier(0.22, 1, 0.36, 1)` (`150ms`–`280ms`).

### Don't (Zero-Tolerance Audit List)
- **NO** `backdrop-blur`, glassmorphism, ambient floating blobs, or decorative dot grids.
- **NO** `bg-gradient-*` gradients, gradient text, neon glows, or rainbow multi-hue charts.
- **NO** `indigo-*`, `violet-*`, or `purple-*` palette classes anywhere in the app.
- **NO** `Sparkles` icons, emoji labels, `"New"` badges, exclamation-mark greetings, or peripheral `12px` footnote clutter on the login screen.
- **NO** `animate-ping`, `animate-pulse`, `transition-all`, or layout-width transitions (`transition-[width]`).
- **NO** hardcoded `#0F766E` in shared components (`MarkdownRenderer`, `TraceInspector`, `ChatWorkspace`, `index.css`).

---

## 9. Agent Prompt Guide

When asking an AI coding agent to add or refine any page in `opencha-project/frontend`, attach this instruction:

> Follow `@frontend/DESIGN.md` strictly as the single source of truth. Use the Crisp Clinical White tokens (`#F8FAFC` canvas, `#F1F5F9` sidebar, `#FFFFFF` cards with `.surface-card` shadow-as-border, `.surface-panel` Whisper floating layers, `#0F172A` primary ink), `.font-display` (`Noto Sans SC`, `-0.025em`) for page/document headings, `Noto Sans SC` for UI/prose (`15px / 1.75` for reading columns capped at `740px`), and `IBM Plex Mono tabular-nums` for all clinical metrics. Never hardcode `#0F766E` in shared components — consume `var(--accent)` via `data-role`. Pass the Section 8 zero-tolerance anti-slop audit and `npm run build` before finishing.
