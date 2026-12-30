# Master UI & Design Guidelines

**Document Version:** 1.0.0

**Language:** English

**Scope:** Design system, layout architecture, theming, typography, responsive behavior, modern CSS, and UI accessibility (implementation-agnostic).

## 1. Visual System & Theming (60-30-10 Rule)

All interfaces must support **Light** and **Dark** themes built on a disciplined **60-30-10 color balance**:

| Proportion | Role | Usage |
| --- | --- | --- |
| **60% (Dominant)** | Canvas, background surfaces, open reading/list areas | Calm, low-fatigue neutrals |
| **30% (Secondary)** | Panels, cards, toolbars, sidebars, drawers, table headers | Elevated or frosted surfaces with subtle separation |
| **10% (Accent)** | Active states, focus rings, primary CTAs, status/alert badges | High-contrast focal color(s) |

* **Theme Consistency:** Store all color, surface, elevation, radius, and spacing decisions as CSS custom properties (`tokens.css`).
* **Contrast Floor:** Typography and interactive icons must always meet **WCAG AA** contrast over their background—especially inside translucent, glass, or textured surfaces.
* **No Color-Only Signifiers:** Never communicate status, severity, or selection by color alone; pair color with text labels, icons, borders, or position.
* **No Default Emojis:** Do not use emojis in UI copy, labels, navigation, or empty states. Use crisp vector icons instead.

## 2. Layout Architecture (Zero-Margin Policy)

* **Zero-Margin Spacing:** Never use CSS `margin` for layout spacing. Rely strictly on:
  * **`display: flex`**
  * **`display: grid`**
  * **`gap`** for spacing between sibling elements
  * **`padding`** for internal container breathing room
* **Grid Overflow Guard:** Always define explicit tracks (e.g., `grid-template-columns: minmax(0, 1fr)`) and apply `min-width: 0` on grid/flex children to prevent horizontal overflow from wide inner strips, tables, or code blocks.
* **Viewport Lock (App Shells):** Lock full-screen studio/app shells to `100dvh` with `overflow: hidden` and delegate scrolling to bounded inner regions.
* **Explicit Positioning Exception:** Coordinate-driven floating elements (e.g., draggable windows or canvas items) use `transform: translate3d(x, y, 0)` rather than margins.

## 3. Mobile-First & Responsive Ergonomics

* **Mobile-First Breakpoints:** Design for small viewports first (`360px`–`390px`), then progressively expand for tablet (`>= 768px`) and desktop (`>= 1024px`–`1440px`).
* **Touch Targets:** Every interactive control (buttons, icon buttons, tabs, checkboxes, window controls) must have a minimum hit area of **`44×44 px`** on touch viewports.
* **Adaptive Chrome:**
  * Collapse side inspectors into scrollable bottom drawers or full-screen sheets on mobile (`< 768px` / `< 1024px`).
  * Ensure right-click context actions are also reachable from a visible menu or toolbar on touch devices.
  * Clamp or reflow floating panels/windows automatically when the viewport resizes down.
* **Horizontal Tables:** Wrap dense tables in bounded horizontal-scroll containers without widening the outer page shell.

## 4. Typography & Readability

* **Self-Hosted Assets:** Bundle fonts and icon sets locally so the interface renders reliably offline without external CDN dependencies.
* **Numeric Stability:** Apply `font-variant-numeric: tabular-nums` to clocks, counters, timers, metrics, progress meters, and table numbers so ticking or updating values never jitter.
* **Hierarchy & Semantic Structure:** Use clear typographic scale, semantic HTML headings (`<h1>`–`<h3>`), and readable line lengths/heights.
* **Content Integrity:** Keep source/user content in its original language, and use calm, concise UI copy free of generic hype.

## 5. Progressive Modern CSS (2026 Enhancements)

Apply modern CSS features progressively wrapped in `@supports` with clean fallbacks:

* **`contrast-color()` & `alpha()`:** Automatically derive legible ink over dynamic/user accent badges and build translucent glass surfaces from single theme tokens.
* **`light-dark()` (including images):** Swap theme-aware assets, subtle textures, and patterns cleanly between Light and Dark modes.
* **`border-shape`:** Create chamfered corners, notched pills, and styled tags without extra SVG wrappers.
* **`[focusgroup]`:** Provide roving-tabindex keyboard navigation across toolbars, tab strips, and candidate lists natively.
* **Element-Scoped View Transitions:** Animate view switches, drawer toggles, and state changes smoothly without blocking the whole viewport.
* **Scroll-Triggered Animations & `@scroll-state` (`scrolled`):** Reveal shelves gently on scroll and adapt sticky headers based on scroll state.
* **`CSS Gap Decorations` & `flex-wrap: balance`:** Render crisp dividers between grid/flex items and balance tag/chip clouds without orphan items.
* **`text-fit`:** Scale bold headings inside fixed posters, cards, or frames without clipping or overflow.
* **`overscroll-behavior: contain`:** Prevent scroll chaining inside modals, drawers, and inner app panels.

## 6. Interaction, Keyboard & Accessibility Baseline

* **Full Keyboard Navigation:** Ensure all core flows work via keyboard with clearly visible focus indicators (`:focus-visible`). Do not rely solely on double-click or OS-intercepted shortcuts (`Alt+Tab`).
* **Reduced Motion:** Respect `prefers-reduced-motion: reduce` and expose a user toggle to disable non-essential transitions and animations.
* **Safe Feedback States:** Provide clear visual feedback for saved/unsaved state, loading, empty states, and errors—never leave the user guessing whether an action succeeded.
* **Destructive Safeguards:** Always require confirmation (and offer Undo when possible) for destructive actions like reset, delete, or overwrite.
* **Privacy & Spoilers:** Keep sensitive, mature, or spoiler content hidden behind explicit reveal controls/toggles by default, without preloading hidden images.
* **Accessibility Audits:** Verify contrast, landmarks, ARIA labels, `aria-live` announcements, and keyboard order at both `390px` (mobile) and `1440px` (desktop) using `axe-core` or equivalent checks.

## 7. Quick Visual QA Checklist

- [ ] **60-30-10 balance** holds cleanly in both Light and Dark themes.
- [ ] **Zero CSS `margin`** used for layout spacing (`flex`/`grid` + `gap` + `padding` only).
- [ ] **Zero horizontal overflow** at `360px`, `390px`, `768px`, `1024px`, `1280px`, and `1440px`.
- [ ] All touch targets measure at least **`44×44 px`** on mobile.
- [ ] Fonts and icons are self-hosted; `tabular-nums` applied to numbers/clocks.
- [ ] No color-only status indicators and no emojis in default UI copy.
- [ ] Keyboard focus rings, `prefers-reduced-motion`, and modal scroll containment verified.