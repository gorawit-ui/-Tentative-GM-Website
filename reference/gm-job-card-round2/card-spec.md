# GM One Stop Service — Job Card Round 2
**Approved direction: Hybrid Colorful Pastel · 23 Dec 2026**

Scope: job card only, in the existing GM-facing internal views. This is an additive component handoff after Step 3–7 v3, not a replacement for the full prior handoff. Do not change navigation, headers, filters, status group headers, canvas (#F5F5F0), fonts, other UI, database, permissions, or the integration contract. The fictional fixtures are for authorized GM preview only.

## 1. Color = category, not priority or assignee

The card is white while a new draft has no category. Selecting exactly one valid **category** updates the surface instantly; saving uses the existing create flow and persists the category, not an arbitrary UI color. Changing category changes color; changing topic, PIC, priority, SLA or status does not change the card theme. No separate color picker. Category names/dots remain visible; do not communicate meaning through color alone.

| Canonical key | Category | Strong accent | Card surface | Existing dot |
|---|---|---|---|---|
| asset_building | ทรัพย์สิน & อาคาร | #ABDEE6 | #C3E7ED | #2F6FDE |
| admin_docs | เอกสาร & ธุรการ | #FED7C3 | #FEE2D4 | #2091BA |
| purchasing_bills | จัดซื้อ & บิล | #CCE2CB | #DAEADA | #2E995A |
| gov_compliance | ภาครัฐ & Compliance | #CBAACB | #DAC2DA | #7B4FC9 |
| project_system | Project & ระบบ | #F6EAC2 | #F9F0D3 | #669412 |
| employee_activity | กิจกรรมพนักงาน | #F3B0C3 | #F6C6D4 | #D9559B |
| damage_scrap | Damage & Scrap | #ECEAE4 | #F1F0EC | #3B3F45 |

Use the approved slightly stronger tint, not the brand blue and not a white wash. Category is neutral ink #243443 plus existing 8px dot; if used as a chip elsewhere, use neutral outline (no brand fill, never link/selected style). Priority retains its own badge. Avoid per-person/status colors on the card surface. Existing topic, status, SLA and priority token values remain in card-tokens.json; main text on pastel uses neutral ink to meet contrast. The unused soft tier is reserved, not the default.

### Trello integration guardrails
- The existing registry resolves (board_id, trello_label_id) to canonical master label key; do not match by label display text, raw Trello color, or ID without board scope. “ทรัพย์สิน & อาคาร” means asset_building even when the Trello label has a different color.
- Validate one and only one category label, correct topic/category association and existing mapping integrity. For invalid / unknown / multiple category labels, do not select the first one. Route existing conflict handling, not a normal colored card.
- A new Trello card without an OSS category is not eligible to sync to OSS. An existing synced card that loses its category enters the established “ยังไม่ระบุประเภท” / Conflicts workflow. Draft without category stays white while editing.
- Using the existing transactional save/sync mechanism, recompute color when an accepted category change arrives from OSS or Trello; retain last confirmed presentation until successful server response, handle conflict or error through existing flows. Do not add Trello labels or change registry/schema solely for coloring.
- The color helper is UI-only; it receives normalized keys after server mapping. Authorization, valid label set, category/topic conflicts, related-member GM confirmation, and membership are handled by the existing service, never by CSS.
- Keep A4/A6 behavior and Admin B4/B5/B6 contracts unchanged. PIC is single owner; ผู้เกี่ยวข้อง multi-select; new related member on confidential work requires GM confirmation. Confidential displays lock + “ลับ” only for users authorized to receive that card. Viewer C1/C3 titles are allowed only under the approved allowlist (asset_building excluding #สถานที่ & สัญญาเช่า, and employee_activity); other categories count-only; never HR & Payroll titles/details; obey confidential ACL server-side. Preserve no-SLA C3 variant. Do not use the GM fixture HTML as a viewer-rendering template.

## 2. Content hierarchy
1. Title (primary, 16px/24px, weight 700, 2 lines max). Underlying full title remains available in detail and accessible name.
2. Priority, ID, confidential lock (13px minimum). P4 label exactly “7 days”. Priority is separate from SLA, regardless of dates. Long IDs (GM-10000) must not be cut.
3. Any alert(s), each with icon and the given wording. Retain all alerts, never line-clamp. See order below.
4. Category dot/name, optional #topic and optional location (pin icon); wrap naturally rather than hiding essential data.
5. Footer: owner letter avatar (20×20) and full display name, or dashed-circle icon + “ยังไม่มอบหมาย”; last updated text aligned on right where possible. If insufficient width wrap footer to the next line. No photo, no new attributes displayed.
6. When shown, status is only for by-person / by-location. In grouped list or Kanban, status is already supplied by the header so omitted from cards.
7. Use “อัปเดต วันนี้ 09:20”, “อัปเดต เมื่อวาน 15:05”, “อัปเดต 11 ธ.ค. 10:00”. Relative date computed with actual current Asia/Bangkok date, not fixture time; 24-hour digits. Full date in detail/accessible timestamp: e.g. 23 ธ.ค. 2569 09:20 น.; include year for dates outside current year. Use tabular-nums for all figures.

## 3. Layout / responsive contract
- Existing viewport shell remains unchanged. Use actual component/container width (not viewport width) for layout selection.
- 358 and 328px: flex, title top-left and right rail (Priority, ID, lock). Alert(s) immediately below header; context follows; owner/time last. Context can wrap. Footer separated by subtle neutral line.
- 250, 228 and 200px: top rail spans width (ID/lock left, Priority right where it fits); title moves to full-width row. Keep status/SLA/optional action flexible. Wrap context and footer; longest labels are allowed to split across natural breakpoints. Never shrink typography or discard alert/owner to force arbitrary height.
- 1,100px row: same information in horizontal grid. Without alerts: header rail + context + owner/time. With alerts: header rail + alert stack + context + owner/time. Target 64–72px where content permits; taller for multi-alert card (e.g. fixture GM-0412) rather than clipping.
- Card padding 8px; row 8px 12px; internal gap multiples of 4; compact optional mode on 328/358 uses 4px block padding/0 vertical gap, maintains font metrics. Card border #DDE1E1, radius 14px, top inset category accent 4px (2px compact optional mode); shadow 0 1px 3px rgba(36,52,67,.08). Alert radius 8px; badge radius 12px, padding 0 4px, priority inline 8px. Default gap between cards 8px on stacked mobile.
- Font Inter + Noto Sans Thai (actual local WOFFs included; 400/700), 13px/20px body, 16px/24px bold title, badges 13px/18px; never less than 13px. Line-height intentionally allows Thai vowels/marks, no fixed text container heights or clipping except intentional title clamp. Normal Thai shaping / browser line breaking; avoid letter spacing in Thai. Icons outlined 13–14px; larger icon 20px in action button.
- 390×844 acceptance: available card content width 358px; show three full no-alert cards simultaneously in the remaining content area; card height ≤120px including future buttons. Design estimates 115/119/115px when all optional flags are shown (based on reference renderer, **not a verified browser measurement**). Use the live measurement in card.html plus real production viewport QA. If a case exceeds 120px, keep detail accessible and put future actions in compact 44×44 menu; do not reduce text below 13 or omit required information. Alert cards may be taller. For stacked mobile with 8px gaps target ≤376px for the three no-alert cards.
- Full card hit target is a detail button/overlay; separate sibling menu, not nested interactive elements. Focus outline 2px #0F4C81 with 2px offset, hover border #0F4C81; no size change. Keyboard Enter/Space works on native buttons; menus open via click/Enter/Space, navigate via Arrow keys/Home/End, Escape closes and restores focus. Use existing accessible portal/popover to avoid clipping.

## 4. Warning order (highest first)
1. ผู้ขอยังไม่ได้รับแจ้ง
2. ฝ่ายที่รอตอบแล้ว
3. ไม่ขยับ 8 วันทำการ · ถึงเวลาติดตาม
4. รอ ช่างไฟภายนอก · 2 วันทำการ
5. พักตั้งแต่ 21 ธ.ค. 2569
6. รอผู้ขอยืนยัน · ปิดอัตโนมัติ 26 ธ.ค. 2569

Use actual alert text from the business rules; samples are illustrative. Warning #805719 on #FFF3D9; danger #A22E42 on #FBE7E7; response #0F4C81 on #E7F0F9; neutral #586574 on white. Use icon and text, not color alone. Multiple alerts keep order even in row view. No CSS manipulation of data state.

## 5. Optional features and interaction
Phase 1: SLA **OFF** and on-card actions **OFF** by default. Status is governed by view, not a new business setting. No empty placeholder for omitted content. Demo switches allow all combinations; SLA values and action results are fictional.
- SLA: separate display tokens / source field on_track, near, over, paused; no derivation from P1–P5; no SLA state -> no badge. Use label and icon; “SLA · ตามกำหนด” / “SLA · ใกล้ครบ” / “เกิน SLA” / “พัก SLA”.
- Future actions: 44×44 menu trigger always separates from detail. Order primary first: queued = รับงาน; in_progress = เสร็จ, รอผู้อื่น, พักงาน; on_hold = ทำต่อ; waiting = กลับมาทำ. Clicking menu then command = two clicks. Actual permission checks, confirms/reasons and transition API come from existing app, not this demo. Closed/reopen and cancel flows stay in existing A4 detail per v3.
- Saving: aria-busy=true, label “กำลังบันทึก…”, disable repeated actions and card click during pending. On success refresh the authoritative state; on failure retain prior state, restore controls/focus, announce error and use current error handling. Reference HTML simulates pending only; no API writes.
- Default / hover / focus / saving shown alongside SLA on/off and buttons on/off. Use reduced motion preferences; no animation necessary, no glass, no gradients, no mascot. Card state cannot be shown by color alone.

## 6. Handoff / validation
- card.html + card.css + card.js + card-data.js: offline static component reference (no external libraries). card-color.js models UI color resolution. fixtures.json contains the six original fictional jobs, fixed reference date, and demo-only SLA values. card-tokens.json is the scoped color/type contract. PNGs are original static design exports at 2× (not browser screenshots).
- Never use hardcoded fixture data for production. Adapt existing component, don't replace all pages. Keep v3 design tokens except approved card surface additions and neutral foreground for legibility.
- QA: verify all six jobs at all six widths, both Thai/English, long ID/name/topic, two-line title, no clipped marks/overflows; check three no-alert cards at 390×844, all status/SLA/action combinations, keyboard/focus and menu; category mapping cases and correct alert order; no leaks or unauthorized changes. Contrast table is provided as QA/contrast.csv. See QA/README.md for testing limitations.
