# Step 03 revised — Cloud Dancer / Freedom at Work
**Decision:** Approved hybrid of GM Overview, Team Board, Employee Viewer (20 Dec 2026). Replaces Matcha/Paper & Vermilion identity from earlier explorations. The Trello pivot and data contracts do not change.

## Visual system
- Canvas: Cloud Dancer 11-4201, digital reference #F5F5F0. Solid off-white surface, no paper texture, no blanket gradient. Surface #FFFFFF, ink #243443, muted #586574.
- Classic Blue #0F4C81 primary navigation/actions. Cerulean, Aqua Sky, Serenity, Mimosa, Very Peri, Peach Fuzz and Rose Quartz are **inspired by** the user's annual-color reference; HEX approximations for display rather than certified print matches. Use their dedicated accent bg/fg pairs for decorative grouping. Preserve #0F4C81 for primary actions and separate semantic warning/error palettes. No accent-only data encoding.
- Overview: asymmetric summary and restrained art as visual breathing space. Do not make every KPI the same size. Large featured metric is a count with a label, never a proxy for utilization.
- Team Board: neutral card content; color-tint owner headers only, plus category label/dot, priority, status and SLA independent. Default **list grouped by status** remains canonical for heavy queues, optional boards by owner/status/site. Unassigned is a real group. No color-only labels.
- Viewer: spacious cards with colored-pencil buildings, no private fields or actions. Site tints are decorative; labels and counts provide meaning. Primary action still Classic Blue (not a new viewer-only brand).
- Artwork: freeform colored pencil strokes with selected accent colors, no fake-paper background/no 3D glossy rendering. Art behind text forbidden, small functional icons stay crisp. Concept artwork is supplied as draft; final logo, mascot and production-ready individual compressed images are Steps 5–6.

## Type
Typography revision v2: Inter for Latin and ASCII digits; Noto Sans Thai (loopless) for Thai, Tahoma / system-ui fallback. Noto Sans Thai Looped is superseded because its Bold vowel and tone-mark shapes visually crowded in the original screenshot. Use genuine font weights (400, 500, 600, 700), natural Thai shaping and the same baseline; no artificial tracking or faux bold. Thai body line-height 1.6, headings/labels 1.5, minimum visible UI text 12px (caption target 13px), metric digits 1.2. Use wrapping rather than cutting combining vowel/tone-mark sequences. Input rows expand to fit text; no hard line-height or clipping. Digits use Inter tabular-nums lining-nums, right-align comparable numbers. The exact licensed OFL 400/700 binaries and typography.css are bundled in Step03-04/Fonts. Load these in the actual site. Use nearest available real weight for 500/600; do not synthesize bold. Mockups use local 400/700 font files.

| Role | Desktop px | Mobile px | Line height | Weight |
|---|---:|---:|---:|---:|
| Caption | 13 | 13 | 1.5 | 400 |
| Body / input | 16 | 16 | 1.6 | 400 |
| Lead | 18 | 17 | 1.5 | 500 |
| H3 | 20 | 18 | 1.5 | 600 |
| H2 | 26 | 23 | 1.5 | 600 |
| H1 | 38 | 32 | 1.5 | 600–700 |
| Metric | 48 | 32 | 1.2 | 700 |
| Featured metric (digits only) | 92 | 48 | 1.2 | 700 |

## Geometry and motion
- Grid: 4px step; 2px only for optical correction. Spacing scale 0/2/4/8/12/16/20/24/28/32/36/40/48/56/64/80px.
- Input/button 48px typical, 44px minimum target; radius 14px. Task/card radius 14px, panel 20px, Viewer card/Modal sheet 24px. Badge rounded 12px, priority pill; clickable chips have separate ≥44px hit target.
- GM sidebar 220px at desktop; compact 72px only at intermediate width where helpful. Board column target 272px, grid minmax(0,1fr) not fixed minimum, 16px gap, 14px padding. Mobile 16px margin, desktop 24px, content max 1536, form max 720px. Bottom bar 72px plus safe area, compact 64px for short screen. Buttons/supporting actions may wrap with text.
- Borders: decorative border 1px, essential control-border verified ≥3:1, focus 3px with 2px offset, selected/danger emphasis 2px. Card subtle elevation only; raised dropdown and dialog shadow. No glass, blur, parallax, auto count-up.
- Motion 150ms fast; 200ms interaction, 250ms chart max. Reduced motion: 0ms transform/animation, opacity-only feedback optional 120ms; no skeleton shimmer, no chart/count animation or drag momentum. Background motif if used in Step 6 ≤6% opacity; fallback solid.
- Viewports: 360×640 and 390×844: one-column grouped cards, may use 2-column site tiles for viewer only if content fits; no document horizontal scroll. 1366×768 and 1440×900: compact defaults (list), optional board with 4 open status lanes, completed/cancelled collapse. Real keyboard/touch and responsive QA in actual implementation.

## Semantic / privacy requirements
- Preserve fixed category bases (7): asset_building, admin_docs, purchasing_bills, gov_compliance, project_system, employee_activity, damage_scrap; priority bases P1–P5 fixed. Use fg/bg/border/dot for usable components, never raw base as body text or lone indicator.
- Status: queued, in_progress, waiting, on_hold, closed, cancelled only. completed is legacy alias of closed, not seventh status. Priority English text exactly as tokens. SLA ok/near/over/paused/unset separate with label/icon; due date separate. Paused retains breach when breached before pause. No fabricated SLA or countdown when unset.
- GM: authorized cards and actions including Trello link, PIC and confidential tag. Viewer: server-side allowlist separate projection: public summary title, category, site, status, age, public SLA state on-track/late; no confidential jobs or counts, names/PIC, priority, private notes/details/links. Never blur private content on client. If paused with accrued breach, retain late. Near maps on-track. Omit paused/unset public label unless authorized.
- Lucide 1.75px strokes, 16 inline / 20 control & nav / 24 site. State labels accompany icons. Functional icon names in Step 04 spec. Colored pencil icons are decorative and never replace functional labels.
- Contrast report: 1,288 declared pairs (644 each Light/Dark). All text contexts ≥4.5:1; essential UI contexts ≥3:1. Tests use unrounded ratios; dark prepared only, not activated. This is an audited token contract, not a WCAG certification of the app. Recheck actual app backgrounds, focus, keyboard, contrast and reduced motion.


v3 override: see Step07/Docs/Revision-v3.md. Asset building category = neutral border, neutral surface and blue dot. Phase 1 static Hub; updated Viewer allowlist, admin and card variants override earlier descriptions.
