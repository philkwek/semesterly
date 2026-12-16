# Design — Semesterly

The locked design system for the app. Every page and component follows it.
Change this file (not individual pages) when the system needs to grow.

Theme name: **Graphite**. Apple-calm surfaces and motion, with a computing
character carried by a monospace display face and one signal-orange accent.

## Genre

modern-minimal (app UI, not marketing). No hero art, no decoration that does
not carry information.

## Principles

1. **Calm first.** Grouped white surfaces on a warm off-white page, hairline
   edges instead of heavy borders, generous spacing. Nothing shouts except the
   one thing that is due now.
2. **Mono is the voice.** Page titles, section headers, module codes, numbers,
   times, dates and week labels are set in JetBrains Mono. Running text, task
   titles, buttons and form inputs stay in the system sans (SF Pro on Apple
   devices, Inter elsewhere).
3. **Ink for actions, orange for signal.** Primary buttons are graphite ink
   (white ink in dark mode). Orange marks "now / current / selected / progress":
   today's date, the now-line, the active nav icon, progress rings, focus rings.
   Keep orange to well under 5 % of any screen.
   The accent is user-selectable (Settings → Appearance, saved to the
   account as `settings.accentColor`). `src/lib/accent.ts` derives contrast-
   safe light/dark tokens from the chosen hex, so always style signal elements
   with `accent` tokens, never a fixed orange.
4. **Status colours mean status.** danger = overdue / destructive,
   warning = due soon, success = done. Never use them decoratively.
5. **Instant feedback.** Press states fire on pointer-down (`pressable`,
   `active:scale-[0.97]`). No artificial delays.

## Tokens (src/app/globals.css)

Use Tailwind utilities that map to tokens. Never inline hex / rgb / oklch in
components (module colours from `src/lib/colors.ts` are the only exception).

| Token | Utility | Use |
| --- | --- | --- |
| `--bg` | `bg-bg` | Page background |
| `--bg-subtle` | `bg-bg-subtle` | Recessed areas, wells |
| `--surface` | `bg-surface` | Cards, grouped lists, sheets |
| `--surface-2` | `bg-surface-2` | Hover fill, segmented-control track, inputs inside cards |
| `--border` / `--border-strong` | `border-border` / `border-border-strong` | Form fields, dividers where a hairline is too faint |
| `--hairline` | `border-hairline`, `ring-hairline` | 0.5px edges of surfaces, row dividers |
| `--text` / `--text-muted` / `--text-faint` | `text-text` / `text-text-muted` / `text-text-faint` | Ink hierarchy |
| `--ink` / `--ink-fg` | `bg-ink text-ink-fg` | Primary buttons, FAB, selected chip |
| `--accent` / `--accent-soft` | `text-accent`, `bg-accent`, `bg-accent-soft` | Signal: now, today, selected, progress, focus |
| `--danger` `--warning` `--success` (+ `-soft`) | `text-danger`, `bg-danger-soft` … | Status only |
| `--material` | `material` utility | Translucent sticky chrome (headers, tab bar, sidebar) |
| shadows | `shadow-card`, `shadow-float` | Card edge / floating layers (menus, sheets, toasts) |

## Typography

- Display: **JetBrains Mono 600**, tracking −0.035em, leading 1.1 — utility
  `font-display`. Never italic. Headings are always `font-style: normal`.
- Body: system UI sans (`font-sans`), 400/500/600. Tracking near 0.
- Mono label: utility `label-mono` — 11px, 500, uppercase, +0.06em, muted.
  Used for grouped-list headers (like iOS Settings group titles) and small
  metadata. Not used as marketing-style section numbers ("01 ·").
- Numbers: utility `num` (mono + tabular figures) for counts, times, dates,
  week numbers, percentages.
- Module codes (e.g. `CS2040S`): `font-mono font-medium`.

Scale (use these, not ad-hoc sizes):

| Role | Classes |
| --- | --- |
| Page title (h1) | `font-display text-[26px] sm:text-[32px] text-text` |
| Section title (h2) | `font-display text-[17px] text-text` |
| Card / group title (h3) | `font-display text-[15px] text-text` |
| Group header | `label-mono` (sits above a grouped surface, `px-1 mb-2`) |
| Body | `text-[15px] leading-6` (rows), `text-sm` (dense) |
| Secondary | `text-[13px] text-text-muted` |
| Caption / meta | `text-xs text-text-muted` or `num text-xs` |

## Surfaces & shape

- Grouped surface: `surface-card` utility (white, 16px radius, hairline
  shadow). Prefer the `Card` component. Rows inside a grouped surface are
  separated with `divide-hairline` (0.5px hairlines, inset feel) instead of
  gaps of separate bordered boxes.
- Radii: surfaces 16px (`rounded-2xl`), controls 10–12px (`rounded-[10px]`,
  `rounded-xl`), pills and chips full (`rounded-full`), small tiles 8px.
- Spacing on a 4px grid. Page sections `gap-8 sm:gap-10`; inside cards `p-4
  sm:p-5`; row padding `px-4 py-3`.
- No drop shadows on resting cards beyond `shadow-card`. `shadow-float` only for
  layers above the page (menus, popovers, sheets, toasts).
- Do not stack translucent material on translucent material.

## Motion

- Spring physics via `motion/react` (`src/lib/motion.ts`) and `<MotionProvider>`:
  - `SPRING_DEFAULT` (critically damped, `visualDuration: 0.34`, `bounce: 0`): tabs, nav pills, desktop dialogs, accordions, layout reflows.
  - `SPRING_SNAPPY` (`visualDuration: 0.22`, `bounce: 0`): menus, popovers, chevrons, clear buttons, view crossfades.
  - `SPRING_TACTILE` (`visualDuration: 0.28`, `bounce: 0.22`): switches, checkmarks, accent swatches, FAB & tab icon pops.
  - `SPRING_SHEET` (`visualDuration: 0.36`, `bounce: 0.06`): mobile bottom sheet enter and snap-back.
  - `SPRING_MOMENTUM` (`visualDuration: 0.34`, `bounce: 0.16`): momentum-driven toasts and flick releases.
- Animate compositor-friendly properties (`transform`, `opacity`) and `stroke-dashoffset`.
- Press: `pressable` utility (`100ms` instant pointer-down) or `whileTap` springs.
- Sheets slide from the bottom on mobile with 1:1 Pointer Events drag-to-dismiss, rubber-banding (`rubberband()`), and velocity projection (`project()`); on desktop they materialize (scale + blur + fade) and exit symmetrically.
- Menus and popovers scale from their trigger (`origin-top-right` etc.).
- Reduced motion: handled globally by `<MotionConfig reducedMotion="user">` and `globals.css`.

## Components (src/components/ui)

- `Button` variants: `primary` (ink fill), `secondary` (surface + hairline),
  `ghost`, `danger`, `tinted` (accent-soft fill + accent text, for the
  occasional "signal" action). Shapes: `rounded-full` pills.
- `Tabs` is an iOS segmented control: `bg-surface-2` track, white raised thumb.
- `Badge` / `ModuleBadge`: small pills; module code in mono.
- `PageHeader`: mono display title, optional mono subtitle, translucent sticky
  material on mobile.
- `EmptyState`: mono title, short sentence, one action. No illustration.
- `Checkbox`: round, module-coloured when checked.

## Copy voice

Short, plain, specific. Sentence case for labels and buttons ("New task",
"Add module"). Mono text is still sentence/title case; do not fake terminal
prompts (`$`, `>_`, `~/`) or ASCII art. No invented numbers.

## Per-page shape

- App pages share: `PageHeader` → content as grouped surfaces with `label-mono`
  group headers above them.
- Today: a large mono date + week line, then grouped sections.
- Calendar: grid lines are hairlines, today and the now-line are accent.
- Settings: iOS-style inset grouped lists.
