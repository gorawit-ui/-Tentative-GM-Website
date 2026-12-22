# State and response contract (Step 4 + 5 + 6)
Use original illustrations in Step06/Scenes and the essential UI text independently. Loading uses skeleton, not a blank white view. Screen-specific counts calculated only within authenticated role scope.

| Screen | No items / complete | Error, stale, denied | Action |
|--|--|--|--|
| Today | No jobs / all done when all visible tasks closed | Error; stale timestamp only if cache allowed; denied separate | View all, retry |
| Board | No jobs vs no search matches | Preserve filters and showing stale data flag; private records never leak in count | Reset search, retry, create only authorized |
| Detail | Deleted/archived state only if accessible | Generic permission denial for unauthorized detail, no title; never expose private via URL or toast | Retry, back; waiting action requires waiting_on; confirm success on server |
| Maintenance | Empty per filtered topic/site | Retry, offline; don't imply there are no jobs if load failed | Reset, retry |
| Quick-create | n/a | Inline field errors, retain valid input; pending disables submit, sync failure visible | Retry idempotently; close/confirm unsaved changes |
| SLA policy | Draft prefill is not active | Error on save, role-denied for non-admin, unchanged prior policy | Confirm only intentional and authorized changes |
| Viewer home / maintenance | No published jobs (not no private jobs) | Offline only authorized projection; denied no details | Retry and clear search; no create/edit |
| Login | n/a | Error, no access; no unsafe account disclosure | Retry, contact GM |

## Hub reactions (v3)
- Welcome on entry / friendly short acknowledgment. Search/thinking/load only while real pending operation. Success after API confirmation. Waiting while state persists. Error apology once, persistent plain-language error + retry if possible.
- Speech bubble anchored near head, with extra clearance for jump. Immediate Thai speech, aria-live polite, reduced-motion still/quiet. Never present Hub's expression alone as state, and never celebrate or joke on overdue or confidential failure.
- Use static PNG/WebP pose only in Phase 1. No persistent animation during task review; no blocking or covering action controls.


## v3 Phase 1 — authoritative override (21 Dec 2026)
- A4 queued: primary **รับงาน** (authenticated GM accepts atomically; assign PIC under permission); closed: **เปิดกลับ** (confirm, preserve history and SLA snapshot per existing policy); confidential: lock + related person **รอยืนยัน**, no detail access until GM confirms. In-progress retains coordinate/wait/Hold/close. Change PIC (one owner), Priority (P1–P5), cancel (confirmation + required nonblank reason); enforce permission, state, version and audit server-side; no success until API confirms. Cancelled/closed do not expose invalid transitions; only authorized reopen. Waiting and Hold stay distinct.
- A6 PIC = owner single-select; ผู้เกี่ยวข้อง = multi-select, dedupe, remove chips. Owner and related roles separate. Work-secret note verbatim: **ผู้เกี่ยวข้องใหม่ในงานลับต้องรอ GM ยืนยันก่อนเห็นรายละเอียด**. Prevent related access (including notification contents, search, cache, direct URL) until confirmed. No auto-share by Trello member assignment; enforce ACL on backend.
- B3–B6 admin-only nav. B4 registry: three configured boards, per-board OSS Inbox actual presence, 42 required label IDs health, member↔People mapping; no auto-create/repair labels or Inbox without explicit authorization. B5 conflict inbox: show local/remote fields and versions; choose permitted resolution then confirm, or defer; retain audit, no blind overwrite, respect private ACL. B6 health: last successful sync, webhook last delivery/state, nightly reconcile result/next run, retry queue; use existing worker tick, no new scheduler. Screens show illustrative values only.
- Asset category chip is noninteractive: surface background, text, 1px neutral control-border, 8px category dot #2F6FDE; never brand fill, link styling, selected treatment or focus indicator. Contrast verified in both themes. Selection is separate parent state/checkbox.
- C1/C3 public DTO server-side: only public, eligible jobs. Titles only for asset_building topics ซ่อมบำรุง, IT & อุปกรณ์, แม่บ้าน & ความสะอาด; exclude #สถานที่ & สัญญาเช่า (normalize optional # prefix). employee_activity allowed; unknown/missing asset topics deny by default. Other categories/topic show aggregated counts only, no per-item title/id/status/age/links. Completely exclude HR & Payroll (including counts, filters, links, search, hidden metadata, exports/cache). Never expose private jobs/counts. C3 SLA-off variant omits public_sla from serialization and UI; no inference through labels/tooltips, users see permitted operational status only. C1 category/site counts may include eligible counts-only public records. Keep coarse SLA only when configured for allowed titles. Deal with sensitive taxonomy by stable IDs not display names; enforce on all Viewer endpoints, test deny cases.
- Static Hub Phase 1 only: six 512×512 transparent PNG + lossless WebP poses (Step05/Static/Poses), six transparent scenes (Step06/Scenes/Static), true path/mask monochrome SVG Step05/Avatar/Hub-Avatar-Monochrome.svg. No runtime 3D or animation model. Reaction maps to still + compact Thai speech/status beside mascot; don't announce success before confirmed. Use existing backgrounds/logos and approved typography. Original rendering style remains.

