# Decision register

หนึ่งแถวต่อหนึ่งรหัส; ข้อความสรุปใช้ค้นเรื่อง ไม่แทนต้นทาง ลำดับตาม INDEX; P7-ADMIN-02/03 ใช้ข้อใหม่ไม่เป็น blocker A; รหัส task S/A/B/T ไม่ใช่ decision IDs

| ID | การตัดสินใจ | ไฟล์ต้นทาง / หัวข้อ |
|---|---|---|
| `C1` | แบ่ง A/B; Trello milestone ท้ายไม่เป็น gate; phase stories ตามรายการ | [Part-1-Changelog.md](Part-1-Changelog.md) / C1 |
| `C2` | `gm_task`, `created_by_id`, `origin`; GM เริ่มเอง/เปิดแทนจริง; ไม่มี `requester` ใน `gm_task` | [Part-1-Changelog.md](Part-1-Changelog.md) / C2 |
| `C3` | แจ้ง current `waiting` recipients; secret grant แยก; follow reminder จำกัด/ส่งล้มเหลวไม่ย้อนงาน | [Part-1-Changelog.md](Part-1-Changelog.md) / C3 |
| `C4` | `related_person_ids` ให้รายละเอียด; `team_labels` รายงานเท่านั้น ไม่ให้สิทธิ์ | [Part-1-Changelog.md](Part-1-Changelog.md) / C4 |
| `C5` | auto-close 3 วันทำการ; A company calendar+B site calendar; production ปีใหม่ต้องใส่ holiday | [Part-1-Changelog.md](Part-1-Changelog.md) / C5 |
| `C6` | secret default เฉพาะสัญญา/บุคคล; `summary_title` เปิดเผยได้; ปลดธง Admin พร้อมเหตุผล | [Part-1-Changelog.md](Part-1-Changelog.md) / C6 |
| `C7` | focus หนึ่งงาน; latest `in_progress` fallback; presence reset; secret focus “งานภายใน” | [Part-1-Changelog.md](Part-1-Changelog.md) / C7 |
| `C8` | SLA/calendar snapshot ไม่มี version registry; B 2 policy; shared pure time+unit tests ตั้งแต่ A | [Part-1-Changelog.md](Part-1-Changelog.md) / C8 |
| `C9` | วัด A+30 วัน/B แยก; release gates แยก A/B; baseline ก่อน A | [Part-1-Changelog.md](Part-1-Changelog.md) / C9 |
| `C10` | ก่อน A เตรียม people/slack IDs/company holidays/FAQ; team contacts optional | [Part-1-Changelog.md](Part-1-Changelog.md) / C10 |
| `C11` | public/private collections แยก; prefix/number search; server aggregates; scheduler idempotent | [Part-1-Changelog.md](Part-1-Changelog.md) / C11 |
| `A1` | in-app pending/unread, email fallback, no-company QR/contact, no-channel badge | [Part-2-Addendum.md](Part-2-Addendum.md) / A1 |
| `A2` | current `waiting` party respond; no status/stale change; `waiting`/SLA pause ends at response | [Part-2-Addendum.md](Part-2-Addendum.md) / A2 |
| `A3` | leave end date; default owner on leave→unassigned new tasks + all GM | [Part-2-Addendum.md](Part-2-Addendum.md) / A3 |
| `A4` | short sequential request number ทุกงาน เช่น `GM-0427` | [Part-2-Addendum.md](Part-2-Addendum.md) / A4 |
| `U1` | duplicate public maintenance match→watcher summary-only/idempotent/no new Request | [Part-3-Addendum.md](Part-3-Addendum.md) / U1 |
| `U2` | maintenance auto `summary_title`; free text private; `requester` ไม่แก้ title | [Part-3-Addendum.md](Part-3-Addendum.md) / U2 |
| `U3` | closed/`cancelled` 7 วัน; `completed` pending confirm always; all paginated not live | [Part-3-Addendum.md](Part-3-Addendum.md) / U3 |
| `U4` | GM เท่านั้น stale badge; employee/Viewer/`requester` neutral latest-update copy | [Part-3-Addendum.md](Part-3-Addendum.md) / U4 |
| `U5` | client compress image/progress each/partial upload ไม่ block request | [Part-3-Addendum.md](Part-3-Addendum.md) / U5 |
| `P1` | tokens import `layer(components)`; CSS ทุกกฎใน layer; utilities override ได้ | [Part-4-Patch.md](Part-4-Patch.md) / P1 |
| `P2` | 1366 แสดง 3 open columns; <1536 ย่อ closed/`cancelled`; confirm badge; >=1536 five | [Part-4-Patch.md](Part-4-Patch.md) / P2 |
| `F1` | mobile filter chips+sheet; first full card 360; create GM small header button | [Part-5-Patch.md](Part-5-Patch.md) / F1 |
| `F2` | compact cards/remove duplicate location/one meta line;390 เห็น 3 ใบ; actions 44 px | [Part-5-Patch.md](Part-5-Patch.md) / F2 |
| `F3` | `waiting`/person empty required; notify/grant หลังเลือก; secret grant separate | [Part-5-Patch.md](Part-5-Patch.md) / F3 |
| `F4` | Thai stale wording/integer floor display; raw thresholds; bottleneck business days | [Part-5-Patch.md](Part-5-Patch.md) / F4 |
| `F5` | Thai image picker; hidden native file input; Thai selected list | [Part-5-Patch.md](Part-5-Patch.md) / F5 |
| `F6` | form hide bottom nav/compact action bar; back follows actual `origin` | [Part-5-Patch.md](Part-5-Patch.md) / F6 |
| `R1` | `renewal_items` GM-only fields/default owner Gorawit/lead 90,60,45,30/secret contract | [Infrastructure-Budget-and-Renewals.md](Infrastructure-Budget-and-Renewals.md) / R1 |
| `R2` | one `gm_task` per cycle/single tick;30/7/overdue;holiday notification next business morning | [Infrastructure-Budget-and-Renewals.md](Infrastructure-Budget-and-Renewals.md) / R2 |
| `R3` | close requires new expiry; otherwise no-renew reason+archive/next cycle atomic | [Infrastructure-Budget-and-Renewals.md](Infrastructure-Budget-and-Renewals.md) / R3 |
| `R4` | GM renewal groups/form; real renewal Scorecard; full register Phase 2 | [Infrastructure-Budget-and-Renewals.md](Infrastructure-Budget-and-Renewals.md) / R4 |
| `R5` | CSV preview/row errors/BE→CE explicit confirm before write | [Infrastructure-Budget-and-Renewals.md](Infrastructure-Budget-and-Renewals.md) / R5 |
| `P7-UX-01` | <1 BD ไม่แสดง 0; last update มี “ที่แล้ว”; raw stale ไม่ปัด | [Part-7-Directives.md](Part-7-Directives.md) / D5 |
| `P7-UX-02` | manual GM category starts empty required; ไม่เลือกจัดซื้อไว้ล่วงหน้า | [Part-7-Directives.md](Part-7-Directives.md) / D5 |
| `P7-INFRA-01` | Tim ยืนยัน pipeline/project/domain/location/IAM/shared quota ก่อน cloud deploy | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.15; WEEK-0 |
| `P7-ADMIN-01` | Admin people CSV หรือ Directory readonly approved; CSV แทน API ได้ | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.15; WEEK-0 |
| `P7-ADMIN-02` | central existing mailbox/internal OAuth/gmail.send; approval ไม่ block A | [Part-7-Directives.md](Part-7-Directives.md) / D2,D4; Part 6 §6.15 |
| `P7-ADMIN-03` | Slack plan/slots/scopes/IDs/signing; approval ไม่ block A | [Part-7-Directives.md](Part-7-Directives.md) / D2; Part 6 §6.15 |
| `P7-ADMIN-04` | GM/Admin company holidays/FAQ/contact/roles/budget recipients ก่อน pilot | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.15; WEEK-0 |
| `P7-RENEW-01` | B renewal lifecycle/reminders/single tick/real Scorecard ไม่พึ่ง A gate | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.8,6.15 |
| `P7-RENEW-02` | CSV preview/BE/errors/idempotency + confirm certificate lead | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.8,6.15 |
| `P7-COST-01` | bounded listeners/unsubscribe/pagination/reconnect/idle usage ทุก dev deploy | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.11,6.15 |
| `P7-COST-02` | regression กัน write-back trigger/worker วนลูปทุก integration change | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.15 |
| `P7-COST-03` | Firestore usage dev หลังทุก deploy+Billing/export/retry/retention | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.12,6.15 |
| `P7-OPS-01` | alerts 100/300/1000 project/min 0/limits/outbox/backup / restore ก่อน pilot | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.12–6.15 |
| `P7-TRELLO-01` | labels-only/read-only/privacy review; ท้ายสุดเลื่อน Phase 2 ได้ | [Part-6-Technical-Spec-Clean.md](Part-6-Technical-Spec-Clean.md) / §6.10,6.15 |
| `P7-DOC-01` | CLAUDE concise objective/stack/commands/invariants/spec links | [Part-7-Directives.md](Part-7-Directives.md) / D1 |
| `P7-DOC-02` | INDEX map topic→file+section; disclose missing full Part 3 | [Part-7-Directives.md](Part-7-Directives.md) / D1 |
| `P7-DOC-03` | newer decision wins; C1–C11 always over CH-01–09; clean format not new policy | [Part-7-Directives.md](Part-7-Directives.md) / D1 |
| `P7-DOC-04` | DECISIONS all C/A/U/P/F/R/P7 one-line/source each | [Part-7-Directives.md](Part-7-Directives.md) / D1 |
| `P7-PLAN-01` | W0 before code owners+A blockers ชัดเจน; assumptions/questions not silent | [Part-7-Directives.md](Part-7-Directives.md) / D2 |
| `P7-PLAN-02` | tasks single 2–4 h session with dependencies/acceptance/DoD | [Part-7-Directives.md](Part-7-Directives.md) / D2 |
| `P7-PLAN-03` | time/domain test-first§6.7→Rules/Emulator→UI | [Part-7-Directives.md](Part-7-Directives.md) / D2 |
| `P7-PILOT-01` | Slack/Gmail approval not A gate; in-app+not-notified badge mandatory | [Part-7-Directives.md](Part-7-Directives.md) / D2 |
| `P7-ASSUME-01` | confirm 100 users/20 tasks per BD/200 renewals/certificate lead 30 days before pilot | [Part-7-Directives.md](Part-7-Directives.md) / D3 |
| `P7-MAIL-01` | central existing mailbox; ask Tim if unknown; no individual sender/new license | [Part-7-Directives.md](Part-7-Directives.md) / D4 |

## S01 — คำตอบที่ผู้ใช้ยืนยัน 4 ต.ค. 2569 (D-S01-1 ถึง D-S01-6)

ใหม่กว่าคำถามใน S01 และใช้แทนส่วนที่ขัดกัน รายละเอียด/ผลทดสอบ: [S02](../sessions/S02.md)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S01-1` | Persisted snapshot อยู่ `packages/contracts`: `timezone`, `open_weekdays`, `holidays`, `hash`, `source`; ISO weekdays 1–7 คงเดิม; `packages/time` ใช้ `timeZone`/`openWeekdays` ภายในได้; ยังไม่เขียน Firestore | ตรง snake_case ของ Part 6 และเก็บ provenance ตาม §6.7; แยก persisted shape จาก calculation input ตามคำยืนยันผู้ใช้ / [S02](../sessions/S02.md) |
| `D-S01-2` | ใช้ `business_days` ตาม C8 ทั้งระบบ; `business_day` ใน Part 6 เป็นการพิมพ์ต่างกัน ไม่รับเป็น alias; อีกหน่วยคือ `continuous_24h` | ป้องกันหลาย spelling ใน policy/snapshot/caller; ใช้ canonical key เดียวตามคำยืนยันผู้ใช้ / [S02](../sessions/S02.md) |
| `D-S01-3` | Configured duration = 0 เป็น invalid input; ยังคงโยน `RangeError` | คงกติกา TEST-CHECKLIST และไม่สร้าง SLA ที่ budget เป็นศูนย์; measured elapsed ที่ยังไม่มีเวลาอาจคืน 0 ได้ / [S02](../sessions/S02.md) |
| `D-S01-4` | Phase 1 configured durations เป็นจำนวนเต็มวันบวกเท่านั้น ผ่าน `addDuration`; สองหน่วย `business_days`/`continuous_24h`; ไม่มี fractional-day/hour policy unit | ลดความซับซ้อนตามคำยืนยันผู้ใช้; raw elapsed/interval calculations และ `addBusinessDuration` ยังคำนวณเป็น milliseconds เพื่อไม่ปัด clock / [S02](../sessions/S02.md) |
| `D-S01-5` | ทุก company/site calendar snapshot รับเฉพาะ `Asia/Bangkok`; timezone อื่นโยน `RangeError` ใน validation แม้เป็น IANA zone ที่ถูกต้อง | บริษัทใช้งานในไทยซึ่งไม่มี DST; หลีกเลี่ยงความหมายวันเปิด 23/25 ชั่วโมงใน Phase 1 ตามคำยืนยันผู้ใช้ / [S02](../sessions/S02.md) |
| `D-S01-6` | `packages/time` ปฏิเสธ holiday year นอก ค.ศ. 2000–2100 inclusive ด้วย `RangeError` ระบุว่าน่าจะกรอกเป็น พ.ศ.; แปลง พ.ศ.→ค.ศ. พร้อม preview/confirm ใน Admin/import tasks เท่านั้น | กันวันหยุดปี 2569 ที่รูปแบบ valid แต่ไม่ตรงวันใช้งาน ทำให้วันหยุดกลายเป็นวันทำงานเงียบๆ; สองชั้นตามคำยืนยันผู้ใช้และ R5 / [S02](../sessions/S02.md) |

## S03 — คำตอบที่ผู้ใช้ยืนยัน 4 ต.ค. 2569 (D-S03-1 ถึง D-S03-4)

ใหม่กว่าคำถามใน S03 และใช้แทนส่วนที่ขัดกัน ผล implement: [S03](../sessions/S03.md)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S03-1` | เวลาที่น้อยกว่า 1 วันทำการแสดง “ไม่ถึง 1 วันทำการ” ทุกหน้าจอ ไม่ใช้คำว่า “วันนี้” | ปิดความกำกวม “วันนี้” ใน P7-UX-01/Part 6 §6.7 ตามคำยืนยันผู้ใช้ / [S03](../sessions/S03.md) |
| `D-S03-2` | แสดงเป็นจำนวนวันทำการเต็ม ปัดลง ตาม F4; ไม่ใช้ทศนิยมหนึ่งตำแหน่งของ U4 | F4 ใหม่กว่าและอยู่ลำดับสูงกว่า U1–U5 ใน INDEX ตามคำยืนยันผู้ใช้ / [S03](../sessions/S03.md) |
| `D-S03-3` | ป้าย GM “ไม่ขยับ 3 วันทำการ · ถึงเวลาติดตาม” ตอนเพิ่ง stale (raw > 3 วันทำการ แต่ปัดลงได้ 3) ยอมรับได้ | การตัดสินใช้ raw ส่วนการแสดงปัดลงตาม D-S03-2 ตามคำยืนยันผู้ใช้ / [S03](../sessions/S03.md) |
| `D-S03-4` | `hash` = SHA-256 (hex) ของ canonical JSON `{"timezone","open_weekdays","holidays"}` (weekdays เรียงน้อยไปมาก, holidays เรียงวันที่และตัดซ้ำ, ไม่มีช่องว่าง); `source` = id ปฏิทินต้นทาง + เวลาที่ snapshot ในรูป `<calendar id>@<ISO-8601 UTC>`; คำนวณฝั่ง server ตอนบันทึกข้อมูล ไม่ใช่ใน `packages/time` | เก็บ provenance ตาม Part 6 §6.7 และ D-S01-1 โดย `packages/time` ยัง pure ตามคำยืนยันผู้ใช้; รูปแบบสตริง `@` เป็นรายละเอียด implement / [S03](../sessions/S03.md) |

## S04 — คำตอบที่ผู้ใช้ยืนยัน 4 ต.ค. 2569 (D-S04-1 ถึง D-S04-6)

ใหม่กว่าคำถามใน S04 และใช้แทนส่วนที่ขัดกัน ผล implement: [S05](../sessions/S05.md) ส่วนที่ 1

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S04-1` | หมวดเก็บเป็น key คงที่ snake_case ชื่อไทยเป็น label แยก: `damage` = บริหารสินค้า Damage, `documents_admin` = เอกสารและธุรการ, `assets_facilities` = ทรัพย์สินและอาคารสถานที่, `purchasing_bills` = จัดซื้อทั่วไปและบิล, `government_compliance` = ภาครัฐ กฎหมาย Compliance, `improvement_projects` = Project ปรับปรุงระบบ, `employee_activities` = กิจกรรมพนักงาน; command/draft รับเฉพาะ key | เปลี่ยนชื่อที่แสดงได้โดยข้อมูลที่เก็บไม่พัง ตามคำยืนยันผู้ใช้ / PRD §5.1 |
| `D-S04-2` | หมวดอัตโนมัติ: `maintenance` → `assets_facilities`; `document_request`/`document_intake` → `documents_admin`; งานต่ออายุ (B): สัญญา / ประกันภัย / อื่นๆ → `documents_admin`, ใบอนุญาตหรือเอกสารภาครัฐ / ใบรับรองมาตรฐาน → `government_compliance`; `gm_task` ยังต้องเลือกเองไม่มีค่าเริ่มต้น (P7-UX-02) | ให้ทุกงานมีหมวดสำหรับรายงานโดยไม่ต้องกรอกเพิ่ม; mapping ต่ออายุใช้ใน B14/B15 ตามคำยืนยันผู้ใช้ |
| `D-S04-3` | คำตอบเรื่องลับ `contract` / `personnel` / `general` บังคับตอบสำหรับ `document_*` และ `gm_task`; `sensitivity_reason` เก็บ `contract` / `personnel` | ยืนยันรูปแบบที่ทำใน S04 ตามคำยืนยันผู้ใช้ |
| `D-S04-4` | ตอนสร้างงาน GM เปิดธงลับเพิ่มเองได้; ปิดธงลับที่เป็นค่าเริ่มต้นของสัญญา/บุคคลไม่ได้ (ปลดธงทำได้เฉพาะ GM Admin พร้อมเหตุผลตาม C6 ภายหลัง); ผู้แจ้งทั่วไปตั้งธงลับไม่ได้ | กันการลดระดับความลับตอนสร้างโดยไม่มีเหตุผล ตามคำยืนยันผู้ใช้ / C6 |
| `D-S04-5` | งานแจ้งซ่อมไม่ลับเสมอ (แม้ GM ขอเปิดธง) | ชื่อบนบอร์ดสร้างอัตโนมัติจึงไม่มีข้อมูลอ่อนไหว รายละเอียดที่พิมพ์จำกัดสิทธิ์อยู่แล้ว และการกันแจ้งซ้ำ U1 ต้องใช้งานที่ไม่ลับ ตามคำยืนยันผู้ใช้ |
| `D-S04-6` | Viewer เปิดคำขอของตัวเองได้ | Viewer เป็นพนักงานคนหนึ่งเหมือนกัน ตามคำยืนยันผู้ใช้ |

## S05 — คำตอบที่ผู้ใช้ยืนยัน 4 ต.ค. 2569 (D-S05-1 ถึง D-S05-6)

ใหม่กว่าคำถามใน S05 และใช้แทนส่วนที่ขัดกัน ผล implement: [S06](../sessions/S06.md) ส่วนที่ 1

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S05-1` | กดเสร็จได้เฉพาะจาก `in_progress`; งาน `waiting` ต้องกด “กลับมาทำต่อ” ก่อน | ให้ช่วงรอถูกปิดอย่างถูกต้องเสมอ (exit ของ interval) ก่อนเข้ารอบเสร็จ ตามคำยืนยันผู้ใช้ / F04 |
| `D-S05-2` | ยกเลิกงาน `completed` ที่รอยืนยันไม่ได้ ต้องเปิดกลับก่อน | คงเส้นทาง F04 และไม่ให้รอบเสร็จที่ค้างยืนยันถูกยกเลิกโดยไม่มีบันทึกเปิดกลับ ตามคำยืนยันผู้ใช้ |
| `D-S05-3` | กฎ `last_updated_at` ชุดเดียวทั้งระบบ: การเปลี่ยน `status` ทุกครั้งอัปเดต ไม่ว่าใครทำ (รวมผู้ขอแจ้ง “ยังไม่เรียบร้อย”); action ของ GM อัปเดตเสมอ; เหตุการณ์ที่ไม่เปลี่ยน `status` จากคนนอกทีม GM ไม่อัปเดต (watcher ติดตาม, ฝ่ายที่ถูกรอตอบกลับ, ปักหมุด) | กฎเดียวที่ทุก command ใช้ได้ตรงกัน stale ไม่ขึ้นทันทีหลังงานกลับมาเป็นกำลังทำ ตามคำยืนยันผู้ใช้; การยืนยันปิดและ auto-close ไม่เปลี่ยน `status` (ยัง `completed`) และ scheduler ห้ามแตะ (§6.9) จึงไม่อัปเดต |
| `D-S05-4` | เปิดกลับงานที่ยกเลิก (`cancelled → queued`) คงผู้รับผิดชอบเดิม | คงความต่อเนื่องของงาน ตามคำยืนยันผู้ใช้; กฎลา/`queued` unassigned เป็นของ S07 |
| `D-S05-5` | GM รับงานที่มอบให้ GM คนอื่นอยู่แล้วต้องส่งการยืนยันรับต่ออย่างชัดเจน (`takeOver: true`) ไม่ส่ง → ปฏิเสธ; history บันทึกว่ารับต่อจากใคร (`previousAssigneeId`) | กันการแย่งงานโดยไม่ตั้งใจและให้ตรวจย้อนหลังได้ ตามคำยืนยันผู้ใช้ |
| `D-S05-6` | เพิ่ม `sensitivity_reason` = `other` สำหรับธงลับที่ GM เปิดเองในเรื่องอื่น ต้องมีหมายเหตุสั้น (`sensitivity_note` เก็บในรายละเอียดจำกัดสิทธิ์); คำสั่งปลดธงลับใน domain: เฉพาะ GM Admin, ต้องมีเหตุผล, บันทึก history | ให้ทุกธงลับมีเหตุผลที่ตรวจได้ และทำ C6 “ปลดธง Admin พร้อมเหตุผล” ให้ครบ ตามคำยืนยันผู้ใช้ |

## S06 — คำตอบที่ผู้ใช้ยืนยัน 4 ต.ค. 2569 (D-S06-1 ถึง D-S06-6)

ใหม่กว่าคำถามใน S06 และใช้แทนส่วนที่ขัดกัน ผล implement: [S07](../sessions/S07.md) ส่วนที่ 1

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S06-1` | “ติดตามแล้ว” ใช้ได้เฉพาะ `waiting`; งาน `queued`/`in_progress` GM อัปเดตด้วยคอมเมนต์ ซึ่งเป็น action ของ GM และอัปเดต `last_updated_at` ตาม D-S05-3 (domain ยังไม่มีคำสั่งคอมเมนต์ → [FU-02](../FOLLOW-UPS.md)) | “ติดตามแล้ว” ผูกกับการรอฝ่ายอื่นและโควตาเตือนซ้ำ; ความคืบหน้าอื่นบันทึกเป็นคอมเมนต์ ตามคำยืนยันผู้ใช้ |
| `D-S06-2` | การแจ้งที่เลื่อนจากวันปิดส่งเวลา 09:00 Asia/Bangkok ของวันทำการถัดไป ผ่าน `nextWorkingMorning` (Part 6 §6.7) เวลาตั้งค่าได้ใน settings | ตรงกับ digest 09:00 ใน Part 3 §13.6 และฟังก์ชันที่ Part 6 กำหนด ตามคำยืนยันผู้ใช้ |
| `D-S06-3` | งานลับที่ GM ไม่ยืนยันให้สิทธิ์ → ปฏิเสธ (`CONFIDENTIAL_GRANT_REQUIRED`); ไม่มีการปิดแจ้งรายคน ถ้าไม่ต้องการแจ้งผู้ติดต่อคนใดก็ไม่เลือกเป็นผู้ติดต่อ | ผู้ติดต่อ = ผู้รับแจ้ง จึงไม่มีสถานะครึ่งๆ ที่ต้องตรวจสิทธิ์แยก ตามคำยืนยันผู้ใช้ |
| `D-S06-4` | ฝ่ายที่รอ (person หรือผู้ติดต่อทีม) ที่เป็น GM Staff/GM Admin ถือว่ามีสิทธิ์อยู่แล้ว: ได้รับแจ้งตามปกติ ไม่เพิ่มเป็น related person ไม่ต้องยืนยันงานลับ และตอบ “ฝั่งฉันเรียบร้อยแล้ว” ได้ | GM มีสิทธิ์จาก role อยู่แล้ว การเพิ่ม related ซ้ำทำให้รายชื่อผู้เกี่ยวข้องรก ตามคำยืนยันผู้ใช้ |
| `D-S06-5` | ผู้รับของช่วงรอเก่ายังเป็น related person ต่อไป ไม่ถอนสิทธิ์อัตโนมัติ (คำสั่งให้ GM ถอดผู้เกี่ยวข้องเอง → [FU-03](../FOLLOW-UPS.md)) | คนที่เคยช่วยยังต้องอ่านประวัติได้ และการถอดสิทธิ์ควรเป็นการตัดสินใจของ GM ตามคำยืนยันผู้ใช้; ตอบช่วงใหม่ไม่ได้อยู่แล้ว (A2.1) |
| `D-S06-6` | ยืนยันการตีความใน S06: (ก) ผู้ขอยืนยันปิดและ auto-close ไม่เปลี่ยน `status` จึงไม่อัปเดต `last_updated_at`; (ข) ปลดธงลับเป็น action ของ GM จึงอัปเดต; (ค) หมายเหตุธงลับที่ส่งมาโดยไม่ได้เปิดธงถูกปฏิเสธ (`CONFIDENTIAL_NOTE_NOT_APPLICABLE`) | สอดคล้อง D-S05-3/D-S05-6 ตามคำยืนยันผู้ใช้ |

## S07 — คำตอบที่ผู้ใช้ยืนยัน 5 ต.ค. 2569 (D-S07-1 ถึง D-S07-7)

ใหม่กว่าคำถามใน S07 และใช้แทนส่วนที่ขัดกัน ผล implement: [S08](../sessions/S08.md) ส่วนที่ 1

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S07-1` | `presence_status` เก็บเป็น `{ kind: at_location, location_id }` / `off_site` / `on_leave` / `unspecified`; `location_id` อ้างจากรายการ `locations` ของ Admin ไม่สร้าง key ตายตัวรายสถานที่; ข้อความ “อยู่ FAC16” สร้างจากชื่อสถานที่ปัจจุบัน | สถานที่ที่ Admin เพิ่มภายหลังเลือกได้ทันทีโดยไม่แก้โค้ด และเปลี่ยนชื่อสถานที่แล้วข้อความตามทันที ตามคำยืนยันผู้ใช้; ค่า C7 ห้าสถานที่เดิมเป็นข้อมูลใน `locations` ไม่ใช่ enum |
| `D-S07-2` | `gm_task` ใช้ GM ผู้สร้างเป็นผู้รับผิดชอบเริ่มต้น; งานที่ GM เปิดแทนผู้ขอใช้กติกาตามประเภทงานเหมือนผู้ขอเปิดเอง; งานเอกสารใช้ค่าจาก settings ถ้าไม่ได้ตั้งเป็น “ยังไม่มอบหมาย” ตามเดิม | งานที่ GM สร้างเองเป็นงานของคนนั้นโดยธรรมชาติ ส่วนงานบริการต้องเข้าคนดูแลประเภทนั้นไม่ว่าใครเป็นคนกรอก ตามคำยืนยันผู้ใช้ / C2, A3 |
| `D-S07-3` | “แจ้ง GM ทุกคน” ไม่รวม GM ที่ลาอยู่ (effective leave ณ ตอนนั้น); ถ้า GM ที่ active ลาหมดทุกคน ให้แจ้งทุกคนรวมคนที่ลา; GM ที่ไม่ active ไม่ได้รับแจ้งเลย | ไม่รบกวนคนที่ลาแต่ไม่ให้งานเงียบหาย ตามคำยืนยันผู้ใช้ / A3 |
| `D-S07-4` | GM ที่ลาอยู่รับเรื่องเองได้ (อาจทำงานจากที่อื่น) domain ไม่ห้าม; คำสั่งมอบหมายงานให้ GM คนอื่นและคำเตือนเมื่อมอบหมายให้คนที่ลา → [FU-04](../FOLLOW-UPS.md) | การลาไม่ใช่สิทธิ์ การบล็อกทำให้งานด่วนช้า ส่วนการมอบให้คนอื่นที่ลาต้องเห็นชัด ตามคำยืนยันผู้ใช้ / A3 “ต้องแสดงสถานะลาให้เห็น” |
| `D-S07-5` | ผู้รับผิดชอบเริ่มต้นที่ถูกปิดใช้งาน ถือว่ายังไม่ได้ตั้งค่า: งาน `queued` “ยังไม่มอบหมาย” และแจ้ง GM ตาม D-S07-3 | ไม่ส่งงานไปหาบัญชีที่ใช้งานไม่ได้ ตามคำยืนยันผู้ใช้; หน้า Admin ยังต้องแสดง error ตาม Part 3 |
| `D-S07-6` | ปักหมุดได้เฉพาะงาน `in_progress` จึงปลดหมุดอัตโนมัติเมื่องานออกจาก `in_progress` ไม่ว่าจะไป `waiting` / `queued` / `completed` (รวมรอยืนยัน) / `cancelled`; กลับมาทำต่อแล้วไม่ปักคืนให้เอง | “กำลังทำตอนนี้” ต้องตรงกับความจริง ตามคำยืนยันผู้ใช้; ใหม่กว่าและแทน C7/F06 ที่ให้ปลดเฉพาะปิด/ยกเลิก |
| `D-S07-7` | การ์ดที่มาจาก Trello (`source = trello`) ปักหมุดไม่ได้ใน Phase 1 | การ์ด Trello เป็นข้อมูลอ่านอย่างเดียวบนเว็บ ตามคำยืนยันผู้ใช้ / P7-TRELLO-01, F04 |

## S08 — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-S08-1 ถึง D-S08-8)

ใหม่กว่าคำถามใน S08 และใช้แทนส่วนที่ขัดกัน ผล implement: [S09](../sessions/S09.md) ส่วนที่ 1

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S08-1` | GM ที่ลาอยู่แต่สร้าง `gm_task` เอง เป็นผู้รับผิดชอบงานนั้น; กติกา A3 (ผู้รับผิดชอบเริ่มต้นลา → ยังไม่มอบหมาย) ใช้กับการส่งงานตามประเภทเท่านั้น | การสร้างงานแปลว่ากำลังทำงานอยู่ สอดคล้อง D-S07-4 ตามคำยืนยันผู้ใช้; แทนพฤติกรรม S08 ที่ใช้ A3 กับผู้สร้าง |
| `D-S08-2` | ไม่แจ้งเตือนผู้ที่เป็นคนทำ action นั้นเอง (ผู้รับผิดชอบที่เป็นผู้สร้าง/ผู้เลือกตัวเอง, “แจ้ง GM ทุกคน”, แจ้งฝ่ายที่รอ, เตือนซ้ำ); ผู้ทำ action ยังนับเป็น GM ที่ว่างในกติกา D-S07-3 และยังเป็นผู้รับของช่วงรอ (ตอบได้) | คนทำรู้อยู่แล้ว การแจ้งตัวเองเป็นเสียงรบกวน ตามคำยืนยันผู้ใช้ |
| `D-S08-3` | สถานที่ที่ถูกปิดใช้งานเลือกเป็นสถานะที่อยู่ใหม่ไม่ได้ (`PRESENCE_LOCATION_INACTIVE`); ถ้าตั้งไว้ก่อนปิด แสดงชื่อเดิมจนถึงการรีเซ็ตสิ้นวัน | ไม่ให้เลือกสถานที่ที่เลิกใช้ แต่ไม่ลบข้อมูลที่ตั้งไว้กลางวัน ตามคำยืนยันผู้ใช้ / C7 |
| `D-S08-4` | Part 6 §6.5 กำหนดแค่ว่า `person_id` คงที่และแยกจาก Firebase UID ไม่ได้กำหนดรูปแบบ → `person_id` = อีเมล `@tdfb.co` ตัวพิมพ์เล็กจาก CSV รายชื่อ (ตัดช่องว่างหัวท้าย) และผูก UID ตอน login ครั้งแรกด้วย verified email; คำสั่งรับ `person_id` เฉพาะรูปแบบนี้; `command_id` เป็น UUID ตามเดิม | ใช้ค่าที่มีอยู่จริงใน export Workspace ไม่ต้องสร้างรหัสใหม่ และจับคู่ตอน login ได้ตรง ตามคำยืนยันผู้ใช้ / P7-ADMIN-01 |
| `D-S08-5` | คำสั่งที่ถูกปฏิเสธไม่เก็บบันทึก; ส่ง `command_id` เดิมซ้ำให้ตรวจใหม่ตามสถานะล่าสุด | ยืนยันตามที่ทำใน S08 ตามคำยืนยันผู้ใช้ |
| `D-S08-6` | `commands/{id}` เก็บ 30 วันด้วย Firestore TTL policy บน field `expire_at` (= เวลาบันทึก + 30 วัน) ไม่เก็บถาวร | TTL มีผลแค่การลบซึ่งอยู่ในโควตาฟรี และ retry จริงเกิดภายในไม่กี่นาที ตามคำยืนยันผู้ใช้ / P7-COST-03 |
| `D-S08-7` | งาน `completed` ที่รอผู้ขอยืนยัน ติดตามไม่ได้ (`WATCH_NOT_OPEN`); ถ้าปัญหายังอยู่ ผู้แจ้งรายใหม่สร้างงานใหม่ | ยืนยันตามที่ทำใน S08 ตามคำยืนยันผู้ใช้ / U1 |
| `D-S08-8` | prefix เลขงานตาม environment: prod `GM-`, dev และ local `DEV-`; environment อื่นถูกปฏิเสธ (ไม่เดาเป็น `GM-`) | เลขงานทดสอบไม่ปนกับเลขจริงในภาพหน้าจอ/ข้อความ ตามคำยืนยันผู้ใช้ / Part 6 “dev ติดป้ายชัด” |

## S09 — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-S09-1 ถึง D-S09-8)

ใหม่กว่าคำถามใน S09 และใช้แทนส่วนที่ขัดกัน ผล implement: [S09](../sessions/S09.md) “งานต่อ: D-S09 และ ACL-MATRIX”; ตารางสิทธิ์ที่คนอ่านตรวจได้: [ACL-MATRIX](ACL-MATRIX.md)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S09-1` | ฝ่ายที่รอบนสรุปสาธารณะ: พนักงานรายบุคคลแสดงชื่อทีมของคนนั้น (ไม่รู้ทีม → “พนักงาน”) ไม่แสดงชื่อคน; ทีมแสดงชื่อทีม; ผู้รับเหมาแสดงแค่ “ผู้รับเหมา”; หน่วยงานรัฐแสดงชื่อที่ GM กรอก; อื่นๆ แสดง “อื่นๆ”; ไม่มีช่องยืนยันแยก แต่ฟอร์มต้องบอกว่าชื่อหน่วยงานรัฐจะแสดงบนบอร์ด ([FU-06](../FOLLOW-UPS.md)) | ให้คนทั่วไปรู้ว่างานติดอยู่ที่ฝ่ายไหนโดยไม่เปิดเผยชื่อบุคคลหรือคู่ค้า ตามคำยืนยันผู้ใช้ / Part 6 §6.4.1 |
| `D-S09-2` | Viewer อ่านงานลับได้เฉพาะเมื่อถูกเพิ่มเป็น related person แบบยืนยันสิทธิ์งานลับแล้ว (C3) — เก็บใน `confidential_grant_ids`; role Viewer อย่างเดียวไม่ให้สิทธิ์งานลับ — **ขยายเป็นทุก role โดย [D-ACL-2](#acl-review--คำตอบที่ผู้ใช้ยืนยัน-7-ตค-2569-d-acl-1-ถึง-d-acl-7)** | รวม PRD (Viewer ไม่เปิดงานลับ) กับ Part 2 F05/Part 6 (related ให้สิทธิ์) ด้วยการยืนยันสิทธิ์ที่ตรวจย้อนได้ ตามคำยืนยันผู้ใช้ |
| `D-S09-3` | หน้าเว็บอ่าน `calendars` / `sla_policies` / `settings` ตรงไม่ได้ ให้ API ส่งค่าที่จำเป็น | ยืนยันตามที่ทำใน S09 ตามคำยืนยันผู้ใช้ |
| `D-S09-4` | ตัวนับ `board_counters/public` นับ “งานภายใน X รายการ” เฉพาะงานลับที่ยังเปิด (รอคิว / กำลังทำ / รอผู้อื่น / เสร็จรอยืนยัน) ไม่นับงานลับที่ปิดหรือยกเลิกแล้ว ตัวนับจึงเปลี่ยนเฉพาะตอนเขียนข้อมูล | ไม่ต้องคำนวณใหม่ตามเวลาหรือเพิ่มงาน scheduler ตามคำยืนยันผู้ใช้ / P7-COST-01 |
| `D-S09-5` | รายชื่อ watcher และหมายเหตุธงลับอยู่ใน `gm_request_details/{id}` ที่ GM อ่านได้เท่านั้น; `requests/{id}` คง `related_person_ids` ไว้ (ผู้ร่วมงานควรรู้ว่าใครเกี่ยวข้อง) | Rules ซ่อนราย field ใน document เดียวไม่ได้ จึงแยก document ตามคำยืนยันผู้ใช้ / Part 6 §6.5 |
| `D-S09-6` | บัญชีที่ปิดใช้งานอ่าน `access` ของตัวเองได้อย่างเดียว เพื่อให้หน้าเว็บบอกว่าบัญชีถูกปิด | ยืนยันตามที่ทำใน S09 ตามคำยืนยันผู้ใช้ |
| `D-S09-7` | สรุปสาธารณะแสดง “ฝ่ายที่รอตอบกลับแล้ว” เป็นป้ายกลาง (`waiting_party_responded`) ไม่ระบุว่าใครตอบหรือตอบเมื่อไร | ให้ผู้ขอ/คนทั่วไปเห็นความคืบหน้า ตามคำยืนยันผู้ใช้ / A2.1 |
| `D-S09-8` | งานที่ปิดหรือยกเลิกครบ 168 ชั่วโมงพอดีถือว่าพ้นกรอบบอร์ด | ยืนยันตามที่ทำใน S09 ตามคำยืนยันผู้ใช้ / U3 |

## ACL review — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-ACL-1 ถึง D-ACL-7)

ใหม่กว่า D-S09-2 และ ACL-MATRIX รุ่น S09 ใช้แทนส่วนที่ขัดกัน ผล implement: [S10](../sessions/S10.md) “ส่วนที่ 1: D-ACL”; ตารางสิทธิ์: [ACL-MATRIX](ACL-MATRIX.md)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-ACL-1` | `people_picker` อ่านได้เฉพาะ GM Staff / GM Admin; `person_id` คงเป็นอีเมล (D-S08-4) ไม่เปลี่ยนเป็น ID สุ่ม; ผู้ร่วมงานเห็นอีเมลของ related คนอื่นในงานเดียวกันได้ (อยู่ใน `requests/{id}`) — ตรวจ spec แล้วช่องเลือกคนมีเฉพาะหน้าจอของ GM (UI-04 สร้างงาน GM/เปิดแทน, UI-07 sheet รอผู้อื่น/มอบหมาย/เพิ่มคนในงานลับ) ไม่พบหน้าจอของคนที่ไม่ใช่ GM ที่ต้องใช้ จึงไม่ต้องหยุด แต่ชื่อคนบนหน้ารายละเอียดของคนที่ไม่ใช่ GM ยังไม่มีแหล่ง → Q-S10-1 | ช่องเลือกคนมีแค่ในงานของ GM ไม่ต้องแจกรายชื่อ/อีเมลทั้งบริษัทให้ทุกคน ตามคำยืนยันผู้ใช้ / Part 6 §6.4 แถว `people_picker` |
| `D-ACL-2` | รายละเอียดงานลับอ่านได้เฉพาะ GM, ผู้ขอ และคนใน `confidential_grant_ids` — ใช้กับทุก role ไม่ใช่แค่ Viewer (แทน D-S09-2); เพิ่ม related ในงานลับพร้อมการยืนยัน (C3) → บันทึกใน `confidential_grant_ids` (related เดิมที่ยังไม่มี grant ก็ต้องยืนยัน); ติดธงลับภายหลัง (`markConfidential`) GM ต้องยืนยันรายชื่อ related เดิมว่าคงสิทธิ์ใคร (`[]` = ไม่คงใคร, ไม่ส่งรายชื่อ = ปฏิเสธ) คนที่ไม่ได้รับการยืนยันยังอยู่ใน `related_person_ids` แต่อ่านรายละเอียดไม่ได้; ปลดธงลับล้าง `confidential_grant_ids` | สิทธิ์งานลับต้องได้รับการยืนยันรายคน ตรวจย้อนได้ และเหมือนกันทุก role ตามคำยืนยันผู้ใช้ / C3, C6 |
| `D-ACL-3` | `board_counters` อ่านได้แค่ `get` ของ document `public`; ไม่อนุญาต `list` ทั้ง collection และ document อื่นใน collection นี้ไม่เปิดให้ client | กันการไล่อ่าน counter อื่นที่อาจเพิ่มในอนาคต ตามคำยืนยันผู้ใช้ |
| `D-ACL-4` | `announcements` / `content_pages`: spec ไม่มีสถานะฉบับร่างหรือยังไม่เผยแพร่ (Part 3 §13.5 มีเพียง preview, Part 6 §6.4 ไม่มี field สถานะ) จึงคงตามเดิม — ทุกบัญชีที่ใช้งานได้อ่านได้; ถ้าเพิ่มสถานะร่างภายหลังต้องให้คนที่ไม่ใช่ GM Admin อ่านได้เฉพาะที่เผยแพร่แล้ว | ตามคำสั่งผู้ใช้: ไม่มีสถานะนี้ให้บันทึกว่าไม่มีและคงตามเดิม |
| `D-ACL-5` | Storage: client อ่าน/เขียน/list/ลบตรงไม่ได้ทุก role (`infra/storage.rules` ปฏิเสธทั้งหมด) รูป/ไฟล์ผ่าน API เท่านั้น: ดูไฟล์ = API ตรวจ ACL ปัจจุบันทุกครั้งแล้วออก signed URL แบบ GET เฉพาะ object อายุสั้น 5 นาที (ตัวอย่างใน §6.10) ไม่ log URL, private/no-store; อัปโหลด = browser ส่งตรงไป Storage ด้วยลิงก์เฉพาะ object อายุสั้นที่ API ออกให้ (pending ผูก actor+request/contribution, finalize ตรวจขนาด/decode, orphan ลบ 24 ชม.) — ชนิดลิงก์อัปโหลดยังไม่ระบุใน spec → Q-S10-3 | private bucket, ไม่มี download-token URL อายุยาว ตาม Part 6 §6.10 และคำสั่งผู้ใช้ |
| `D-ACL-6` | ACL-MATRIX มีตาราง “หน้าจอ → แหล่งข้อมูล” ที่ test ตรวจว่าทุกแหล่ง Firestore อนุญาตจริงสำหรับทุกคนที่เปิดหน้านั้น; หน้าที่โหลดข้อมูลไม่ได้ภายใต้สิทธิ์นี้บันทึกเป็นคำถาม (Q-S10-1 ชื่อคนบนหน้ารายละเอียด, Q-S10-2 จำนวนงานรอยืนยัน) ไม่แก้สิทธิ์เอง | ให้ UI รู้ล่วงหน้าว่าโหลดข้อมูลจาก path ไหน และกันการเปิดสิทธิ์เพิ่มเพื่อให้หน้าจอทำงาน ตามคำสั่งผู้ใช้ |
| `D-ACL-7` | ป้ายทีมบนสรุปสาธารณะ (ฝ่ายที่รอเป็นพนักงานรายบุคคล, D-S09-1) ใช้ทีมเดียวจากคอลัมน์ทีมใน CSV รายชื่อพนักงาน; ไม่มีหรือว่าง → “พนักงาน” ตามที่ทำไว้ (`personTeamLabel` คืนค่าเดียว) | ตามคำยืนยันผู้ใช้; ตัวนำเข้า CSV ต้องเก็บทีมเป็นค่าเดียว ([FU-10](../FOLLOW-UPS.md)) |

## S10 — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-S10-1 ถึง D-S10-5)

ใหม่กว่าคำถามใน S10 และใช้แทนส่วนที่ขัดกัน ผล implement: [S11](../sessions/S11.md) “ส่วนที่ 1”; ตารางสิทธิ์: [ACL-MATRIX](ACL-MATRIX.md)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S10-1` | ชื่อที่แสดงในหน้ารายละเอียดของคนที่ไม่ใช่ GM: API เขียนชื่อลงใน `requests/{id}` ตอนบันทึก — ผู้ขอ (`requester_display`), ผู้รับผิดชอบ (`assignee_display`) และ related แต่ละคน (`related_people_display`) เป็นคู่ `person_id` + `display_name`; ไม่แสดงอีเมลแทนชื่อ (ไม่มีชื่อ/ชื่อเป็นอีเมล → “พนักงาน”) และไม่ต้องเรียก API เพิ่มเพื่อดึงชื่อ; การอัปเดตชื่อในงานที่ยังเปิดหลัง import รายชื่อใหม่ → [FU-11](../FOLLOW-UPS.md) | ปิด Q-S10-1 ตามคำยืนยันผู้ใช้; `people_picker` ยังเป็นของ GM (D-ACL-1) |
| `D-S10-2` | แถบ “มี X งานรอคุณยืนยัน” ใช้ endpoint ส่วนบุคคลเดียวกับหน้าคำขอของฉัน | ปิด Q-S10-2 ตามที่เสนอ; Firestore ตรงโหลดไม่ได้ภายใต้สิทธิ์นี้ |
| `D-S10-3` | อัปโหลดรูปใช้ signed URL แบบ PUT อายุ 15 นาที; ดูรูปใช้ signed URL แบบ GET อายุ 5 นาทีตาม Part 6; หน้าเว็บขอ URL ใหม่เองเมื่อหมดอายุ | ปิด Q-S10-3: รูปย่อแล้วไฟล์เล็ก และเผื่อเน็ตช้าที่คลังและโรงงาน |
| `D-S10-4` | Rules บังคับ limit ของ list query ไม่เกิน 200 (ไม่มี limit = ปฏิเสธ) ทุก collection; หน้า “ดูทั้งหมด” แบ่งหน้าละ 50 (`MAX_LIST_LIMIT`, `ARCHIVE_PAGE_SIZE`, `pageLimit` ใน `@gm/contracts`); ประมาณการบอร์ดที่อาจเกิน 200 อยู่ใน [S11](../sessions/S11.md) | ปิด Q-S10-4: กันการอ่านไม่จำกัดจาก bug ตามข้อกำหนด budget (Part 6 §6.11) |
| `D-S10-5` | Rules ตรวจโดเมนอีเมลหลัง `lower()` ให้ตรงกับ D-S08-4 ที่แปลงอีเมลจาก CSV — TDFB.CO เป็นโดเมนเดียวกัน; โดเมนหน้าตาคล้ายอื่น (tdfb.co.th, mail.tdfb.co ฯลฯ) ยังถูกปฏิเสธ | แทน risk “อีเมลตัวพิมพ์ใหญ่” ของ S10 ตามคำยืนยันผู้ใช้ |

## S11 — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-S11-1 ถึง D-S11-3)

ใหม่กว่าคำถามใน S11 และใช้แทนส่วนที่ขัดกัน ผล implement: [S12](../sessions/S12.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S11-1` | เก็บชื่อผู้สร้าง (`created_by_id`) เป็นคู่ `person_id` + `display_name` ใน `requests/{id}` (`created_by_display`) สำหรับข้อความ “เปิดเรื่องโดย [GM]”; กติกาเดียวกับ D-S10-1 (ไม่มีชื่อ → “พนักงาน”) | ปิด Q-S11-1 ตามคำยืนยันผู้ใช้; UI-07 แสดงผู้สร้าง |
| `D-S11-2` | การเพิ่ม/ถอดผู้เกี่ยวข้อง และการติดหรือปลดธงลับ นับเป็น action ของ GM และอัปเดต `last_updated_at` ตามเดิม (D-S05-3) ไม่มีข้อยกเว้น | ปิด Q-S11-2: ป้าย stale เป็นตัวเตือนของทีม GM เอง กติกาเดียวเข้าใจง่ายกว่า |
| `D-S11-3` | Query บอร์ดแยกตามส่วนเสมอ: งานเปิด / เสร็จรอยืนยัน / ปิดใน 7 วัน / การ์ดจาก Trello; query งานเปิดใช้ `limit(200)` และมีปุ่ม “โหลดเพิ่ม” เมื่อได้ครบ 200 ห้ามตัดรายการทิ้งเงียบๆ — สำหรับ task หน้าบอร์ดในด่าน A ([FU-13](../FOLLOW-UPS.md)) | ใช้ข้อเสนอใน S11 (ประมาณการรวมทุกส่วน ~260 เกินเพดาน 200 ของ D-S10-4); Part 6 §6.11 “ไม่ silently cap” |

## S12 — คำตอบที่ผู้ใช้ยืนยัน 7 ต.ค. 2569 (D-S12-1 ถึง D-S12-4)

ใหม่กว่าคำถามใน S12 และใช้แทนส่วนที่ขัดกัน ผล implement: [A01](../sessions/A01.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-S12-1` | รับรูป `image/jpeg` / `image/png` / `image/webp` ไม่เกิน 2 MiB ตามค่าชั่วคราวของ S12 ไม่รับ HEIC ที่ server; ถ้าเบราว์เซอร์เปิดไฟล์ไม่ได้ หน้าจอแจ้งเป็นภาษาไทยให้ถ่ายใหม่หรือเลือกรูปอื่น ([FU-18](../FOLLOW-UPS.md) สำหรับ A15) | หน้าเว็บย่อรูปและเข้ารหัสใหม่ก่อนอัปโหลดเสมอ (U5) รูป HEIC จาก iPhone จึงเป็น jpeg/webp ก่อนส่ง |
| `D-S12-2` | related person แนบรูปไม่ได้ใน Phase 1 ใช้คอมเมนต์แทน (ตามที่ทำไว้: 403 `ATTACH_NOT_ALLOWED`) | UI-07: related อ่าน/คอมเมนต์ ผู้ขอคอมเมนต์/แนบรูป |
| `D-S12-3` | watcher ส่ง contribution ได้ 1 ครั้งตาม U1 แต่แนบได้หลายรูป ใช้เพดานเดียวกับผู้แจ้ง: Part 6 ไม่กำหนด จึงใช้ **3 รูปต่อครั้ง** ทั้งผู้แจ้งและ watcher (`MAX_PHOTOS_PER_SUBMISSION`); watcher ดูรูปของตัวเองหลังส่งไม่ได้ (ตามที่ทำไว้) | ตามคำยืนยันผู้ใช้; Part 6 ประมาณ 2 รูป/งาน ไม่มีเพดาน |
| `D-S12-4` | แนบรูปได้เฉพาะงานที่ยังไม่ปิดและไม่ถูกยกเลิก รวมงานที่เสร็จแบบรอยืนยัน (ปิด/ยกเลิก → 409 `REQUEST_CLOSED` ทั้งตอนขอลิงก์และตอน finalize) | ให้ผู้ขอแนบหลักฐานตอนกด “ยังไม่เรียบร้อย” ได้ |


## A01 — คำตอบที่ผู้ใช้ยืนยัน 8 ต.ค. 2569 (D-A01-1 ถึง D-A01-4)

ใหม่กว่าคำถามใน A01 (Q-A01-1 ถึง Q-A01-4) และใช้แทนส่วนที่ขัดกัน ผล implement: [A02](../sessions/A02.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A01-1` | CORS: API ของ dev รับเฉพาะ origin ของเว็บ dev และ prod รับเฉพาะของ prod **ไม่รับ localhost** (รวม `*.localhost`, `127.x.x.x`, `[::1]` ทั้ง http และ https แม้ใส่ผ่าน `GM_ALLOWED_ORIGINS`); เว็บที่รันบนเครื่องคุยกับ API ที่รันบนเครื่อง (environment `local` + ชุด emulator) ซึ่งยังรับ Vite dev/preview ตามเดิม; รายการ origin ยังตั้งค่าได้ | domain จริงรอ P7-INFRA-01 จึงต้องตั้งค่าได้; ไม่เปิดทางให้เครื่องนักพัฒนาเรียก API dev/prod ด้วย token จริงจากเบราว์เซอร์ |
| `D-A01-2` | ยืนยัน: ไม่มี `settings/routing` หรือ `calendars/company` → ปฏิเสธการสร้างงาน 503 (`ROUTING_NOT_CONFIGURED` / `CALENDAR_NOT_CONFIGURED`) ไม่สร้างงานแบบไม่มีคนรับแจ้ง; หน้าจอต้องแจ้งเป็นภาษาไทยพร้อมช่องทางติดต่อทีม GM แทน ([FU-21](../FOLLOW-UPS.md) สำหรับ task หน้าแจ้งซ่อม) และ checklist ก่อน deploy ต้องตรวจว่ามี settings และปฏิทินครบ ([FU-22](../FOLLOW-UPS.md) สำหรับ A26/A27) | fail closed ดีกว่างานที่ไม่มีใครเห็น; ค่าจริงมาจาก P7-ADMIN-04 |
| `D-A01-3` | outbox **1 รายการต่อผู้รับ** ใช้ `channel: auto` ตามที่ทำไว้; worker/adapter เลือกช่องทางตอนส่งจริงตาม A1.2 (Slack ถ้าจับคู่ได้ ไม่งั้น email บริษัท ไม่มีช่องทาง → ไม่ส่ง) แล้วบันทึกช่องทางที่ใช้จริง (`delivery_channel`) และผลการส่ง (`state`, `provider_id`, `attempts`, `last_attempt_at`, `last_error_code`) กลับลงรายการนั้น เพื่อใช้แสดงป้าย “ผู้ขอยังไม่ได้รับแจ้ง” | Part 6 §6.10 key = event + recipient + channel; ไม่ส่งสองทางซ้ำเป็นค่าเริ่มต้น (A1.2) |
| `D-A01-4` | ผู้ขอที่สร้างงานเองไม่ได้รับแจ้งตอนสร้าง (D-S08-2) แต่ถ้า **GM เปิดแทนผู้ขอที่มีบัญชี** ให้แจ้งผู้ขอพร้อมเลขงาน (`audience: requester`, `request_number`) เพราะผู้ขอไม่ใช่คนทำ action; งานเปิดแทนแบบชื่อข้อความไม่มีคนให้แจ้ง | ผู้ขอควรรู้ว่ามีงานในชื่อตัวเองและเลขที่ใช้ติดตาม |

## A02 — คำตอบที่ผู้ใช้ยืนยัน 8 ต.ค. 2569 (D-A02-1 ถึง D-A02-7)

ใหม่กว่าคำถามใน A02 (Q-A02-1 ถึง Q-A02-6) และใช้แทนส่วนที่ขัดกัน ไม่เปลี่ยนพฤติกรรมของโค้ด A02 (ตรวจแล้วว่าโค้ดตรงกับข้อ 2–4) ผลบันทึก: [A03](../sessions/A03.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A02-1` | retry ของ outbox และ `scheduled_work` ใช้ 5 ครั้ง เว้น 5 / 15 / 60 / 240 นาที (`BOUNDED_RETRY`) | ยืนยันค่าที่เสนอใน A02; Part 6 §6.9/§6.10 กำหนดเพียง bounded retry |
| `D-A02-2` | worker ตายระหว่างส่ง (lease หมดขณะ `processing`) → `delivery_unknown` ไม่ส่งซ้ำอัตโนมัติ ตามที่ทำไว้; ปุ่ม “ส่งอีกครั้ง” ของ GM สร้าง**รายการแจ้งใหม่แบบตั้งใจ** (event ใหม่ ไม่แก้รายการเดิม) อยู่ task เดียวกับหน้าจอผลการส่ง ([FU-23](../FOLLOW-UPS.md)) | §6.10 ไม่อ้าง exactly-once กับผู้ให้บริการภายนอก; รายการเดิมคงเป็นหลักฐานของผลที่ไม่แน่นอน |
| `D-A02-3` | ไม่มีช่องทางหรือ adapter ปิด → `failed` (`NO_CHANNEL` / `CHANNEL_DISABLED`) ไม่ใช่ `suppressed`; เปิด adapter ภายหลัง**ไม่ส่งย้อนหลัง** ตามที่ทำไว้ | ข้อความเก่าที่ส่งตามหลังมาหลายวันสร้างความสับสน และแถบในแอปแสดงสถานะล่าสุดอยู่แล้ว |
| `D-A02-4` | คนเดียวกันที่เป็นทั้งผู้ขอและผู้รับฝั่ง GM ได้รายการเดียวแบบ `gm` ตามที่ทำไว้ | 1 รายการต่อผู้รับต่อเหตุการณ์ (D-A01-3) |
| `D-A02-5` | หน้าจอผลการส่งของ GM อยู่ A06/A17 ตาม [FU-23](../FOLLOW-UPS.md); หน้า Admin แสดงเวลาของ tick ล่าสุดอยู่ task หน้า Admin ตาม A00-plan ([FU-25](../FOLLOW-UPS.md)) — tick ล่าสุดเกิน **30 นาที** แสดงเป็นสีแดง และเพิ่มการตรวจนี้ใน checklist ก่อน pilot ([FU-22](../FOLLOW-UPS.md)) | tick ที่หยุดเงียบทำให้ปิดงานอัตโนมัติ รีเซ็ตสถานะที่อยู่ และการเตือนซ้ำหยุดทั้งหมด |
| `D-A02-6` | ค่า Cloud Run / Scheduler ที่เสนอเป็นค่าเริ่มต้น: worker request timeout 600 วินาที, Scheduler `attempt_deadline` 600 วินาที, Scheduler ไม่ retry (`retry_count: 0`) — อยู่ในรายการให้ผู้ดูแลยืนยันตอน P7-INFRA-01 ([FU-24](../FOLLOW-UPS.md)) | tick ถัดไปเก็บงานต่ออยู่แล้ว การ retry ของ Scheduler จึงซ้ำซ้อน |
| `D-A02-7` | การต่อ Cloud Tasks (ส่วนที่เหลือของ [FU-20](../FOLLOW-UPS.md)) ต้องเสร็จ**ก่อน pilot** และอยู่ใน checklist ก่อน pilot ([FU-22](../FOLLOW-UPS.md)) | ถ้ามีแต่ tick การแจ้งเตือนช้าได้ถึง 15 นาที |

## A03 — คำตอบที่ผู้ใช้ยืนยัน 8 ต.ค. 2569 (D-A03-1 ถึง D-A03-7)

ใหม่กว่าคำถามใน A03 (Q-A03-1 ถึง Q-A03-7) และใช้แทนส่วนที่ขัดกัน ผล implement: [A06](../sessions/A06.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A03-1` | ไม่แจ้ง related persons เมื่อสถานะเปลี่ยน ตามที่ทำไว้ | เขาได้รับแจ้งตอนที่เกี่ยวข้องอยู่แล้ว เช่น ตอนถูกรอ และเปิดดูงานเองได้ (จุด “มีอัปเดตใหม่”) |
| `D-A03-2` | ผู้ขอกด “ยังไม่เรียบร้อย” → **แจ้ง GM ผู้รับผิดชอบ** (`audience: gm`); ผู้ขอยืนยันปิด → ไม่แจ้ง GM | งานกลับมาเป็นงานที่ต้องทำต่อ; การยืนยันปิดไม่มีอะไรต้องทำต่อ |
| `D-A03-3` | การยืนยันปิดและการปิดอัตโนมัติไม่แจ้งใคร ตามที่ทำไว้ | ข้อความตอนงานเสร็จบอกวันปิดอัตโนมัติไว้แล้ว |
| `D-A03-4` | GM รับงานต่อจาก GM คนอื่น (`take_over`) → **แจ้ง GM คนเดิม** | ไม่ให้ทำงานซ้ำกัน |
| `D-A03-5` | ใช้โครง `activity_seq` (ตัวงาน) + ลำดับล่าสุดที่เห็นใน `user_state` ตามที่เสนอ; action ของตัวเองไม่ทำให้ตัวเองขึ้นจุด “มีอัปเดตใหม่” และเปิดดูงานแล้วจุดหายไป | Part 6 §6.4.1 / Part 2 A1.1 |
| `D-A03-6` | `confirmation_calendar_snapshot` อยู่ใน `requests/{id}` ได้ ตามที่ทำไว้ | วันทำการและวันหยุดบริษัทไม่ใช่ข้อมูลลับ |
| `D-A03-7` | ประกาศสถานะที่ยังไม่ส่งแล้วงานเปลี่ยนต่อไปแล้ว → **ระงับรายการเก่า** (`suppressed`, เหตุผล `SUPERSEDED`) เฉพาะประกาศสถานะถึงผู้รับคนเดียวกันในงานเดียวกัน ส่งเฉพาะรายการล่าสุด; ไม่ใช้กับการแจ้งฝ่ายที่ถูกรอและการเตือนซ้ำ | ถ้า GM รับเรื่องแล้วกดเสร็จในไม่กี่นาที ผู้ขอควรได้ข้อความเดียวว่าเสร็จแล้ว โดยเฉพาะช่วงที่ยังไม่มี Cloud Tasks และการส่งต้องรอ tick |

## A06 — คำตอบที่ผู้ใช้ยืนยัน 8 ต.ค. 2569 (D-A06-1 ถึง D-A06-6)

ใหม่กว่าคำถามใน A06 (Q-A06-1 ถึง Q-A06-5 และ risk การค้น outbox) และใช้แทนส่วนที่ขัดกัน ข้อ 1–5 ตรงกับโค้ด A06 อยู่แล้ว ข้อ 6 เปลี่ยนวิธีตรวจ (พฤติกรรมของ D-A03-7 เท่าเดิม) ผล implement: [A04](../sessions/A04.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A06-1` | ประกาศ “GM เปิดงานแทนคุณ” (`request_created` ถึงผู้ขอ, D-A01-4) **ไม่ถูกระงับ**ด้วยประกาศสถานะ ตามที่ทำไว้ | เป็นข้อมูลคนละแบบ (บอกว่ามีงานในชื่อเขาพร้อมเลขงาน); หลังต่อ Cloud Tasks แล้วกรณีได้ 2 ข้อความติดกันจะเกิดน้อยมาก |
| `D-A06-2` | ป้าย “ผู้ขอยังไม่ได้รับแจ้ง” หายเมื่อประกาศถึงผู้ขอที่ใหม่กว่า (ลำดับเดียวกันหรือใหม่กว่า) ส่งถึง หรือผู้ขอเปิดดูในเว็บ ตามที่ทำไว้ | ผู้ขอรู้สถานะล่าสุดแล้ว |
| `D-A06-3` | คนที่ทำ action ถือว่าเห็นแล้ว (`last_seen_activity_seq` = ลำดับใหม่) ตามที่ทำไว้ | คำสั่งต้องใช้ revision ล่าสุด จึงเห็นทุกอย่างถึงตรงนั้น |
| `D-A06-4` | นับ**ทุกประกาศถึงผู้ขอ**เป็นการแจ้งที่จำเป็น (A1.2) ตามที่ทำไว้ | ทุกประกาศถึงผู้ขอบอกความคืบหน้าของงานในชื่อเขา |
| `D-A06-5` | ป้าย `NO_ACCOUNT` (ผู้ขอแบบชื่อข้อความ) ล้างด้วยคำสั่ง GM “แจ้งผู้ขอแล้ว” (เช่น โทรบอก) ใน **A17** ตาม [FU-29](../FOLLOW-UPS.md) | A1.2 “การแจ้งด้วยตนเองใช้ประวัติการติดต่อจริง” — บันทึกการติดต่อจริงใน history |
| `D-A06-6` | เลิกค้น outbox (สูงสุด 100 รายการ) ก่อนส่งประกาศสถานะ: transaction ที่สร้างประกาศสถานะบันทึก **revision ล่าสุดของประกาศสถานะต่อ (งาน, ผู้รับ)** ไว้ในที่เดียว (`outbox_heads/{request_id}`, server เท่านั้น) แล้ว worker อ่านเอกสารนี้ **1 ครั้ง**ใน transaction ที่ claim เพื่อตัดสินว่ารายการนั้นถูกแทนที่แล้วหรือยัง | ค่าอ่านคงที่ต่อการส่ง 1 ครั้ง ไม่ขึ้นกับจำนวนประกาศ และไม่พลาดเมื่อเกินเพดานการค้น (Part 6 §6.11 / Infrastructure budget) |

## A04 — คำตอบที่ผู้ใช้ยืนยัน 8 ต.ค. 2569 (D-A04-1 ถึง D-A04-9)

ใหม่กว่าคำถามใน A04 (Q-A04-1 ถึง Q-A04-9) และใช้แทนส่วนที่ขัดกัน ข้อ 2, 3, 8 เปลี่ยนพฤติกรรม (test fail ก่อน) ข้อ 4 เพิ่มแถวในตาราง ACL ข้ออื่นตรงกับโค้ด A04 อยู่แล้ว ผล implement: [A05](../sessions/A05.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A04-1` | ผู้ขอที่เป็นฝ่ายถูกรอได้**ข้อความเดียว** (DM ที่ขอให้ทำ, `audience: requester`) ตามที่ทำไว้ | 1 รายการต่อผู้รับต่อเหตุการณ์ (D-A01-3); DM บอกมากกว่าประกาศสถานะ |
| `D-A04-2` | ผู้ขอและ watcher ได้แจ้ง**เฉพาะตอนเข้ารอ** (บอกว่างานรอใครอยู่); ตอน “กลับมาทำต่อ” **ไม่ส่งข้อความ** ขึ้นจุด “มีอัปเดตใหม่” อย่างเดียว | ไม่มีอะไรให้เขาทำ และข้อความตอนงานเสร็จจะตามมาอยู่แล้ว |
| `D-A04-3` | คนที่ถูก**เพิ่มเป็นผู้เกี่ยวข้อง**ได้ DM **ครั้งเดียวตอนถูกเพิ่ม**; ถอดออกไม่แจ้ง; ถ้าถูกเพิ่มพร้อมกับเป็นฝ่ายถูกรอ ได้ข้อความเดียว (DM ของการรอ) | คนที่ไม่รู้ว่าถูกเพิ่มจะไม่เข้าไปดูแท็บ “เกี่ยวข้องกับฉัน” |
| `D-A04-4` | `system_counters/public_visibility` (`public_visibility_epoch`) ใช้ได้ และระบุในตาราง ACL ให้ชัดว่าอ่านได้เฉพาะ server/API (client ทุก role ปฏิเสธ) | ยืนยันที่เก็บ; B aggregates เทียบ epoch ฝั่ง API (§6.4) |
| `D-A04-5` | `people/{person_id}.team_label` ใช้ได้; ตัวนำเข้า CSV ใน [FU-10](../FOLLOW-UPS.md) ต้องเขียน field นี้ | ยืนยันชื่อ field |
| `D-A04-6` | เวลาส่งการเตือนที่เลื่อนจากวันปิด 09:00 เป็นค่าเริ่มต้นได้ และย้ายไปตั้งค่าใน settings ตาม [FU-30](../FOLLOW-UPS.md) | D-S06-2 |
| `D-A04-7` | ฝ่ายถูกรอตอบในเว็บแล้ว ข้อความที่ยังไม่ส่งถึงเขา**ระงับ** (`ALREADY_RESPONDED`) ตามที่ทำไว้ | ไม่ทวงสิ่งที่ตอบแล้ว |
| `D-A04-8` | **เหตุผลการปลดธงลับอยู่ในส่วนที่ GM เห็นเท่านั้น**; history ที่ผู้ขอและผู้เกี่ยวข้องเห็นแสดงแค่ว่า “งานนี้เปลี่ยนเป็นงานทั่วไปแล้ว”; หมายเหตุตอบกลับของฝ่ายที่ถูกรอยังอยู่ใน history ให้ผู้ร่วมงานเห็นตามเดิม | เหตุผลของ GM Admin อาจอ้างข้อมูลที่เคยเป็นความลับ |
| `D-A04-9` | ปรับ focus เมื่อติดธงลับภายหลังทำใน **A23** ตาม [FU-28](../FOLLOW-UPS.md) | ยังไม่มีใครเขียน `gm_profile_summaries` |

## A05 — คำตอบที่ผู้ใช้ยืนยัน 9 ต.ค. 2569 (D-A05-1 ถึง D-A05-5)

ใหม่กว่าคำถามใน A05 (Q-A05-1 ถึง Q-A05-5) และใช้แทนส่วนที่ขัดกัน ข้อ 1 และ 5 เปลี่ยนพฤติกรรม (test fail ก่อน) ข้อ 2–4 ตรงกับโค้ด A05 อยู่แล้ว ผล implement: [A07](../sessions/A07.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A05-1` | ผู้เกี่ยวข้องที่ใส่**ตั้งแต่ตอนสร้างงาน**ได้ DM ครั้งเดียวเหมือนถูกเพิ่มภายหลัง (D-A04-3) **ยกเว้นคนที่สร้างงานเอง** | เหตุผลเดียวกับ D-A04-3: คนที่ไม่รู้ว่าถูกเพิ่มจะไม่เข้าไปดูแท็บ “เกี่ยวข้องกับฉัน” |
| `D-A05-2` | ผู้เกี่ยวข้องเดิมที่เพิ่งได้สิทธิ์อ่านงานลับ**ไม่ได้ DM** ตามที่ทำไว้ | ไม่ได้ถูกเพิ่มเข้างานใหม่ |
| `D-A05-3` | การแก้ปฏิทินมีผลภายในรอบ tick ถัดไป (≤ 15 นาที) **พอแล้ว**; ปิด FU-32 ไม่ต้องทำ | วันหยุดประกาศล่วงหน้าเป็นวันหรือสัปดาห์ |
| `D-A05-4` | tick แรกที่ยังไม่มี hash ของปฏิทินคำนวณงานเปิดใหม่ 1 รอบ ใช้ได้ | ปลอดภัยไว้ก่อน (เช่น deploy ครั้งแรก) |
| `D-A05-5` | **job รายวัน (เช่น รีเซ็ตสถานะที่อยู่) ต้องถูกสร้างใหม่ทุกวันแม้ของวันก่อน `failed`**; job ที่ `failed` ยังค้างให้ Admin เห็นตามเดิม และนับรวมในสถานะสุขภาพของระบบตาม [FU-25](../FOLLOW-UPS.md) | ไม่งั้นล้มครั้งเดียวแล้วหยุดถาวร |

## A07 — คำตอบที่ผู้ใช้ยืนยัน 9 ต.ค. 2569 (D-A07-1 ถึง D-A07-8)

ใหม่กว่าคำถามใน A07 (Q-A07-1 ถึง Q-A07-8) และใช้แทนส่วนที่ขัดกัน — **D-A07-1 แทนแถว “งานลับทุกเหตุการณ์ใช้ ‘งานภายในมีอัปเดต’” ของ UI-15 (Part 3 §16)**; ข้อ 1, 3, 4, 8 เปลี่ยนพฤติกรรม (test fail ก่อน; ข้อ 3 ตรงกับโค้ด A07 แล้วจึงมีแค่ test ยืนยัน) ข้อ 2, 5, 6, 7 ตรงกับโค้ด A07 อยู่แล้ว ผล implement: [A08](../sessions/A08.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A07-1` | ถ้อยคำ (ข้อความอื่นตาม A07): **ถูกรอ / เตือนซ้ำ → ฝ่ายที่ถูกรอ** บอกชื่อ GM ที่รอ เช่น “*GM-0427* ป๊อป (ทีม GM) รอการดำเนินการจากคุณ” (เตือนซ้ำขึ้นต้น “เตือนอีกครั้ง: ”) พร้อมบรรทัด “ทำเสร็จแล้ว กด 'ฝั่งฉันเรียบร้อยแล้ว' ในลิงก์” และหมายเหตุที่ GM ใส่ตอนเข้ารอ (ไม่เกิน 200 ตัวอักษร); **เข้าสถานะรอ → ผู้ขอ/ผู้ติดตาม** “กำลังรอทีมบัญชีดำเนินการ”; **งานเสร็จรอยืนยัน → ผู้ขอ** เพิ่มบรรทัด “ถ้ายังไม่เรียบร้อย กด 'ยังไม่เรียบร้อย' ในลิงก์”; **รับงานต่อ → GM คนเดิม** บอกชื่อ GM ที่รับต่อ; **ถูกเพิ่มเป็นผู้เกี่ยวข้อง** บอกชื่อ GM ที่เพิ่ม; **ฝ่ายที่รอตอบกลับ → GM** บอกว่าใคร/ฝ่ายไหนตอบ และหมายเหตุตอบกลับ (ไม่เกิน 200 ตัวอักษร) — ชื่อและหมายเหตุ**เฉพาะงานทั่วไป**; **งานลับ**: ไม่มีชื่องาน หมายเหตุ ชื่อคน หรือชื่อฝ่ายภายนอก แต่ใช้ข้อความกลางตามชนิด (เช่น “รอการดำเนินการจากฝั่งคุณ”, “งานเสร็จแล้ว กรุณาตรวจและยืนยัน”) พร้อมบรรทัดบอกว่าต้องกดอะไร **แทน “งานภายในมีอัปเดต” ทุกชนิด** | คนที่ได้ข้อความกลางเกินไปไม่รู้ว่าต้องทำอะไร และงานอาจปิดอัตโนมัติโดยที่ผู้ขอไม่ได้ตรวจ |
| `D-A07-2` | วันที่แบบ “6 ม.ค. 2570 16:00 น.” ใช้ได้ (`formatThaiDateTime` ใน `@gm/time`) และ**หน้าจอต้องใช้ฟังก์ชันเดียวกัน** | ข้อความกับหน้าเว็บที่ลิงก์ไปต้องบอกวันเดียวกัน |
| `D-A07-3` | ใส่ชื่อบนบอร์ด (`summary_title`) ในข้อความของ**ทุกประเภทงานที่ไม่ลับ**; งานลับไม่ใส่ | เป็นชื่อสาธารณะที่ทุกคนเห็นบนบอร์ดอยู่แล้ว |
| `D-A07-4` | ผู้ใช้ Slack ที่**ถูกปิด** → ส่ง email แทนใน**รอบเดียวกัน**เหมือนกรณีจับคู่ไม่ได้ | แปลว่า Slack ส่งถึงคนนั้นไม่ได้ ไม่ได้แปลว่าไม่ควรแจ้งคนนั้น |
| `D-A07-5` | Retry-After นับเป็น 1 ใน 5 ครั้งของ A02 และรอไม่เกิน 24 ชม. ต่อครั้ง ใช้ได้ | ยืนยันค่าที่ทำใน A07 |
| `D-A07-6` | ข้อความ “ยังไม่มอบหมาย รอทีม GM รับเรื่อง” ใช้กับทุกกรณีที่แจ้ง GM ทุกคน ใช้ได้ | ทุกกรณียังไม่มีผู้รับผิดชอบจริง |
| `D-A07-7` | ผู้ติดตามตอนงานเสร็จไม่ใส่เวลาปิดอัตโนมัติ ใช้ได้ | ผู้ขอเท่านั้นที่ต้องยืนยัน |
| `D-A07-8` | **dev ส่งได้เฉพาะ Slack ID และอีเมลที่อยู่ในรายชื่ออนุมัติ** (เช่น ทีม GM); ผู้รับที่ไม่อยู่ในรายชื่อบันทึกเป็น `suppressed`; **prod ไม่มีรายชื่อนี้** | ไม่ให้พนักงานจริงได้ข้อความทดสอบ (CLAUDE.md “dev notification ใช้ sandbox recipients”) |

## A08 — คำตอบที่ผู้ใช้ยืนยัน 9 ต.ค. 2569 (D-A08-1 ถึง D-A08-12)

ใหม่กว่าคำถามใน A08 (Q-A08-1 ถึง Q-A08-12) และใช้แทนส่วนที่ขัดกัน — **D-A08-5 แทนเครื่องหมาย `' '` ที่พิมพ์ใน D-A07-1**; **D-A08-6 แทนข้อ “การสลับจาก Slack ที่ล่มไป email อัตโนมัติไม่ได้เพิ่มในรอบนี้” ของ Part 2 Addendum A1.2 เฉพาะ error ระดับแอป** (Slack ล่มจริง เช่น 5xx/503/timeout ยังรายงานและ retry ตาม A1.2); ข้อ 5 และ 6 เปลี่ยนพฤติกรรม (test fail ก่อน) ข้อ 9, 11 เพิ่มรายการตรวจใน follow-up ข้ออื่นตรงกับโค้ด A08 อยู่แล้ว ผล implement: [A09](../sessions/A09.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A08-1` | หมายเหตุที่ GM ใส่ตอนเข้ารอ**ผู้ขอและผู้เกี่ยวข้องเห็นใน history ได้** ตามที่ทำไว้; ฟอร์ม “รอผู้อื่น” ต้องบอกใต้ช่องว่า “ผู้ขอและผู้เกี่ยวข้องเห็นหมายเหตุนี้” ([FU-35](../FOLLOW-UPS.md)) | เป็นข้อมูลประสานงานแบบเดียวกับหมายเหตุตอบกลับ (D-A04-8) |
| `D-A08-2` | “GM ที่รอ” ในข้อความเตือนซ้ำ = **GM ที่กดเตือน** ตามที่ทำไว้ | เป็นคนที่กำลังตามเรื่องอยู่ |
| `D-A08-3` | ฝ่ายที่ตอบแสดง**ชื่อคนตอบ + ทีมในวงเล็บ** (ไม่มีทีม → ชื่ออย่างเดียว) ตามที่ทำไว้ | ยืนยันรูปแบบ |
| `D-A08-4` | งานลับตอนงานเสร็จ**คงวันปิดอัตโนมัติ**และบรรทัด “ถ้ายังไม่เรียบร้อย …” ตามที่ทำไว้ | ไม่ใช่เนื้อหาของงาน และผู้ขอต้องรู้ว่างานจะปิดเมื่อไร |
| `D-A08-5` | ชื่อปุ่มในข้อความใช้เครื่องหมาย **“ ”** แบบเดียวกับปุ่มบนหน้าจอ: “ทำเสร็จแล้ว กด “ฝั่งฉันเรียบร้อยแล้ว” ในลิงก์”, “ถ้ายังไม่เรียบร้อย กด “ยังไม่เรียบร้อย” ในลิงก์” (ทั้ง Slack และอีเมล) | คนมองหาปุ่มจากคำในข้อความ |
| `D-A08-6` | Slack ตอบ **error ระดับแอป** (token/บัญชี/สิทธิ์ของแอป: `account_inactive`, `invalid_auth`, `not_authed`, `token_revoked`, `token_expired`, `missing_scope`, `no_permission`, `not_allowed_token_type`, `team_access_not_granted`, `org_login_required`, `ekm_access_denied`) → **ส่งอีเมลแทนในรอบเดียวกัน** บันทึกเหตุผลในรายการ (`slack_fallback_code` เช่น `SLACK_INVALID_AUTH`) และ worker บันทึกสถานะแอป Slack ที่ `integration_state/slack_app` (`status: app_error`, `code`, `since`; server เท่านั้น) ให้**สถานะสุขภาพของ Admin เป็นสีแดง** ([FU-25](../FOLLOW-UPS.md)) จนกว่า Slack จะส่งสำเร็จอีกครั้ง | ถ้าแอป Slack ใช้ไม่ได้ ทุกข้อความทาง Slack ล้มพร้อมกันแล้วไม่มีใครได้รับแจ้งเลย; แทน Q-A08-6 (เดิม `failed` ไม่ส่งอีเมล) |
| `D-A08-7` | `local` ที่ไม่ตั้ง `GM_NOTIFY_SANDBOX` **ไม่ส่งใครเลย** (`suppressed`) ตามที่ทำไว้ | กติกาเดียวกับ dev (D-A07-8) |
| `D-A08-8` | รายการที่ `suppressed NOT_IN_SANDBOX` **ไม่ขึ้นป้าย** “ผู้ขอยังไม่ได้รับแจ้ง” ตามที่ทำไว้ | ไม่ส่งโดยตั้งใจ เหมือน suppressed อื่น |
| `D-A08-9` | **ยอมรับว่าระบบตรวจอีเมลตีกลับไม่ได้** (`gmail.send` อย่างเดียว); เพิ่มใน checklist ก่อน pilot ([FU-22](../FOLLOW-UPS.md)): ทีม GM เปิดดูกล่องกลางสัปดาห์ละครั้งว่ามีอีเมลตีกลับไหม | รายชื่อมาจาก CSV ของ Admin จึงควรเกิดน้อย และไม่เพิ่ม scope อ่านกล่อง |
| `D-A08-10` | ชื่อผู้ส่ง “ทีม GM” ใช้ได้ | ยืนยันค่าเริ่มต้น `GM_MAIL_FROM_NAME` |
| `D-A08-11` | เพดาน **30 ฉบับ/นาที 500 ฉบับ/วัน** เป็นค่าเริ่มต้น และอยู่ในรายการให้ผู้ดูแลยืนยันตอน P7-ADMIN-02 ([FU-34](../FOLLOW-UPS.md)) | assumption ของ Part 6 §6.10 ยังต้องเทียบกับกล่องจริง |
| `D-A08-12` | **ไม่ตั้ง Reply-To** | ผู้ส่งเป็นกล่องกลางอยู่แล้ว การตอบกลับเข้ากล่องนั้นให้ทีม GM เห็น |

## A09 — คำตอบที่ผู้ใช้ยืนยัน 21 ต.ค. 2569 (D-A09-1 ถึง D-A09-7)

ใหม่กว่าคำถามใน A09 (Q-A09-1 ถึง Q-A09-7) และใช้แทนส่วนที่ขัดกัน — **D-A09-2 แทน “Viewer ใช้เมนูอ่าน 4 รายการ” ของ Part 3 §0.2** (ยืนยัน D-S04-6); ข้อ 4 และ 7 เปลี่ยนพฤติกรรม / เพิ่ม test (fail ก่อน) ข้อ 2, 5, 6 ตรงกับโค้ด A09 อยู่แล้ว ข้อ 1 ทำใน A10 ข้อ 3 ทำใน A21 ผล implement: [A11](../sessions/A11.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A09-1` | **A10 นำเข้า role และสถานะไว้ใน `people/{person_id}` (แหล่งข้อมูลหลัก)**; API สร้าง `access/{uid}` ตอน login ครั้งแรกเมื่ออีเมลที่ **verified** (ตัวพิมพ์เล็ก `@tdfb.co`) ตรงกับรายชื่อและสถานะใช้งานได้ — **ห้ามผูกบัญชีจากชื่อ**; `access/{uid}` เป็นข้อมูลที่ **API เขียนจาก `people` เท่านั้น** เมื่อ Admin แก้ role หรือปิดบัญชีใน `people` ต้องอัปเดต `access/{uid}` ทันที; คนที่ login แต่ไม่อยู่ในรายชื่อ → บันทึก**อีเมลกับเวลา**ให้ Admin เห็นในหน้ารายชื่อพนักงานและเพิ่มเข้ารายชื่อได้ทันที — ข้อมูลนี้**อ่านได้เฉพาะ GM Admin** ([FU-38](../FOLLOW-UPS.md), A10) | ตอบ Q-A09-1: `access/{uid}` สร้างได้หลังรู้ UID เท่านั้น จึงเก็บ role ก่อน login ไว้ที่รายชื่อ; ชื่อซ้ำ/สะกดต่างกันได้ อีเมลที่ Google ยืนยันแล้วเท่านั้นที่ผูกได้ปลอดภัย (D-S08-4); รายการคนที่ยังไม่อยู่ในรายชื่อช่วยให้ Admin เปิดบัญชีได้โดยไม่ต้องถามอีเมลซ้ำ แต่เป็นข้อมูลบุคคลจึงจำกัดที่ GM Admin |
| `D-A09-2` | **Viewer มีปุ่ม “แจ้งซ่อม”** ตาม D-S04-6 ตามที่ทำไว้ | ตอบ Q-A09-2: Viewer เป็นพนักงานที่แจ้งซ่อมของตัวเองได้ (ใหม่กว่า Part 3 §0.2) |
| `D-A09-3` | “สร้างงาน GM / เปิดแทน” เป็น**ปุ่มเดียว ไปฟอร์มเดียว**ที่มีตัวเลือกด้านบน “งานของ GM เอง / เปิดแทนผู้ขอ”; **คง URL แยกของแต่ละแบบ** (`/requests/new?type=gm_task&origin=gm_initiated`, `…type=maintenance&origin=gm_on_behalf`) ให้ลิงก์ตรงได้ — ทำใน **A21** | ตอบ Q-A09-3: GM ไม่ต้องเลือกเมนูก่อนรู้ว่างานเป็นแบบไหน และลิงก์เดิมยังใช้ได้ |
| `D-A09-4` | ช่องทางติดต่อก่อน login (`content_pages/contact.prelogin_contacts[]`) เพิ่ม field **`url` (ไม่บังคับ)** แสดงเป็น**ลิงก์ที่กดได้** เช่น LINE OA หรือกลุ่ม LINE — **รับเฉพาะ `https:` และ `tel:`** (อย่างอื่นตัดทิ้ง ส่วนที่เหลือของรายการยังแสดง); **ยังคงไม่เกิน 5 รายการ** ([FU-39](../FOLLOW-UPS.md) หน้าแก้ใน A23) | ตอบ Q-A09-4: LINE เป็นช่องทางที่พนักงานใช้จริง แต่ลิงก์จากเอกสารที่แสดงก่อน login ต้องไม่เปิดช่อง `javascript:`/`data:`/`http:` |
| `D-A09-5` | “เมนูเพิ่มเติม” บนมือถือ = **ปุ่มที่ top bar เปิด sheet** (บัญชี, สร้างงาน GM / เปิดแทน, Admin, ออกจากระบบ) ตามที่ทำไว้ | ตอบ Q-A09-5 |
| `D-A09-6` | ใช้ค่าเริ่มต้นของ Firebase: **อยู่ในระบบจนกด “ออกจากระบบ”** ตามที่ทำไว้; เพิ่มใน checklist ก่อน pilot ([FU-22](../FOLLOW-UPS.md)): **เครื่องที่ใช้ร่วมกันที่หน้างานต้องกดออกจากระบบทุกครั้ง** | ตอบ Q-A09-6: ผู้ใช้มือถือไม่ต้อง login บ่อย; ความเสี่ยงของเครื่องร่วมกันแก้ด้วยขั้นตอนหน้างาน |
| `D-A09-7` | “input h 2” (TEST-CHECKLIST §4 / P1) หมายถึง **class `text-h2` บน input** (ขนาดตัวอักษร token h2 = **24px**) ไม่ใช่ `h-2`; ค่าที่คาดหวังคือ `font-size: 24px` — test บน input จริงในหน้าที่มีช่องกรอก (A11) | ตอบ Q-A09-7: ตรวจว่า utility ของ Tailwind ชนะสไตล์ของ input ใน layer `components` |

## A11 — คำตอบที่ผู้ใช้ยืนยัน 21 ต.ค. 2569 (D-A11-1 ถึง D-A11-8)

ใหม่กว่าคำถามใน A11 (Q-A11-1 ถึง Q-A11-7) และใช้แทนส่วนที่ขัดกัน — **D-A11-1 แทนการให้แก้วันทำงานในสัปดาห์ได้ทุกวันที่ทำใน A11**; **D-A11-4 แทน “สถานที่มี 5 แห่งจาก seed แก้ได้แค่เปิด/ปิด” ของ A11**; ข้อ 1, 4, 5, 6 เปลี่ยนพฤติกรรม (test fail ก่อน) ข้อ 3 เปลี่ยนที่มาของค่า (config) ข้อ 2, 7 ตรงกับโค้ด A11 ข้อ 8 เป็น follow-up ผล implement: [A10](../sessions/A10.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A11-1` | ด่าน A **ล็อกวันทำงานในสัปดาห์ไว้ที่จันทร์–ศุกร์** ตาม Part 3 §13.4: หน้าปฏิทินแสดงทั้ง 7 วันแต่กดไม่ได้ (จันทร์–ศุกร์ติ๊กไว้, เสาร์–อาทิตย์ไม่ติ๊ก) พร้อมข้อความว่าจะตั้งรายสถานที่ได้ในรุ่นถัดไป (B02); API ปฏิเสธค่าอื่นที่ไม่ใช่จันทร์–ศุกร์ (`WEEKDAYS_LOCKED`) | ตอนนี้มีปฏิทินเดียวทั้งบริษัท ถ้าเลือกเสาร์เพื่อโรงงาน ออฟฟิศจะถูกนับวันเสาร์ไปด้วย; ตอบ Q-A11-1 |
| `D-A11-2` | ระดับหน้าสุขภาพระบบตามที่ทำไว้: tick / แอป Slack / job ที่ล้มเหลว = **แดง**, การแจ้งเตือนที่ส่งไม่สำเร็จ = **ควรตรวจ** | ตอบ Q-A11-2 |
| `D-A11-3` | โดเมน prod ที่ปลดลายน้ำ QR **ตั้งผ่าน config** (`VITE_GM_PROD_BASE_URL`, ค่าที่เสนอ `https://gm.tdfb.co`) **ไม่ hardcode** — ไม่ตั้ง = ลายน้ำเสมอ; ปลดลายน้ำเมื่อ base URL ของ QR ตรงกับค่านี้ และรอผู้ดูแลยืนยันตอน P7-INFRA-01 ([FU-42](../FOLLOW-UPS.md)) | ตอบ Q-A11-3; โดเมนยังไม่ยืนยัน จึงไม่ควรอยู่ในโค้ด |
| `D-A11-4` | Admin **เพิ่มสถานที่ใหม่และแก้ชื่อสถานที่ได้** (ชื่อไม่ซ้ำ 1–60 ตัวอักษร); **รหัสสถานที่ไม่เปลี่ยน**เมื่อแก้ชื่อ QR เดิมจึงยังใช้ได้; งานเก็บ `location_id` จึงแสดงชื่อใหม่ในงานที่ยังเปิดอยู่ด้วย (หน้าจออ่านชื่อจาก `locations` ตามรหัส) | ตอบ Q-A11-4 ตามเหตุผลของ D-S07-1 (สถานที่ที่เพิ่มภายหลังเลือกได้ทันที เปลี่ยนชื่อแล้วข้อความตามทัน) |
| `D-A11-5` | **ลบวันหยุดต้องมีหน้าต่างยืนยัน** (บอกวันที่และชื่อ, ปุ่ม “ลบวันหยุด” / “ยกเลิก”) | ปุ่มอยู่ติดกับ “แก้ไข” บนมือถือ และวันหยุดที่หายไปทำให้ stale กับการปิดอัตโนมัติเพี้ยนทันที; ตอบ Q-A11-5 |
| `D-A11-6` | ตัวเลขการแจ้งเตือนในหน้าสุขภาพ (`failed` / `delivery_unknown` / ส่งอีเมลแทน Slack) **นับเฉพาะ 7 วันล่าสุด** (ตามเวลาที่พยายามส่งครั้งสุดท้าย); ที่ค้างเพราะเพดานอีเมลเป็นคิวปัจจุบันจึงนับทั้งหมด; `outbox` **มีอายุ 90 วัน** ด้วย TTL ของ Firestore (`expire_at`) — ปิด [FU-44](../FOLLOW-UPS.md) | ตอบ Q-A11-6: ตัวเลขสะสมตลอดไปทำให้สถานะไม่สะท้อนปัญหาปัจจุบัน และเอกสารไม่ควรค้างตลอดไป |
| `D-A11-7` | ชื่อวันหยุดบังคับกรอก 1–60 ตัวอักษร ตามที่ทำไว้ | ตอบ Q-A11-7 |
| `D-A11-8` | หน้าแรกของ **GM Staff และ GM Admin** ขึ้นแถบสีแดง **“ระบบอัตโนมัติมีปัญหา”** พร้อมลิงก์ไปหน้าสุขภาพระบบ เมื่อสถานะรวมเป็นสีแดง ([FU-45](../FOLLOW-UPS.md), task หน้าแรก GM) | หน้าสุขภาพมีคนเห็นเฉพาะตอนตั้งใจเปิดดู |

## A10 — คำตอบที่ผู้ใช้ยืนยัน 21 ต.ค. 2569 (D-A10-1 ถึง D-A10-6)

ใหม่กว่าคำถามใน A10 (Q-A10-1 ถึง Q-A10-6) และใช้แทนส่วนที่ขัดกัน — **D-A10-1 แทน `settings/routing.gm_person_ids`** (รายชื่อ GM ที่เก็บซ้ำ) ที่ใช้ตั้งแต่ A01; ข้อ 1, 2, 3, 5, 6 เปลี่ยนพฤติกรรม (test fail ก่อน) ข้อ 4 ตรงกับโค้ด A10 ผล implement: [A12](../sessions/A12.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A10-1` | **รายชื่อ GM** (ผู้ได้รับ “แจ้ง GM ทุกคน”, GM ที่ปักหมุด/สถานะที่อยู่, GM ที่อ่านงานได้ตามบทบาท) **มาจาก role ใน `people` โดยตรง** (`gm_staff` / `gm_admin`; ปิดบัญชี = ไม่ active) **ไม่เก็บซ้ำใน `settings/routing`** (`gm_person_ids` เลิกใช้); `settings/routing` เหลือ “ผู้รับผิดชอบเริ่มต้น” ตามประเภทงานที่ Admin เลือก — ถ้าคนนั้น**ไม่ได้เป็น GM แล้วหรือถูกปิดบัญชี** ถือว่ายังไม่ได้ตั้งค่า (D-S07-5: งานใหม่ “ยังไม่มอบหมาย” + แจ้ง GM ทุกคน) และหน้าสุขภาพระบบขึ้น **“ควรตรวจ”** บอกประเภทงานที่ผู้รับผิดชอบเริ่มต้นใช้ไม่ได้ — ปิด [FU-46](../FOLLOW-UPS.md) | ตอบ Q-A10-1: แหล่งข้อมูลเดียว ไม่มีรายชื่อสองชุดที่หลุดกันเมื่อ Admin เปลี่ยน role; ผู้รับผิดชอบเริ่มต้นเป็นการตัดสินใจของ Admin จึงไม่เปลี่ยนเอง แต่ต้องเห็นเมื่อใช้ไม่ได้ |
| `D-A10-2` | ปิดบัญชี **GM ที่ยังมีงานเปิดอยู่** (เป็นผู้รับผิดชอบงาน `queued` / `in_progress` / `waiting`): หน้าต่างยืนยัน**บอกจำนวนงานที่ค้าง**; เมื่อยืนยัน งานเหล่านั้นกลับเป็น **“ยังไม่มอบหมาย”** (ล้างผู้รับผิดชอบ; `in_progress` กลับเป็น `queued`), **ปลดหมุด** และ**แจ้ง GM ที่เหลือ**ตามกติกาการส่งงาน (D-S07-3); API ปฏิเสธการปิดบัญชี GM ที่มีงานค้างถ้าไม่ได้ยืนยันจำนวนนั้น; ปิดบัญชี**ผู้ใช้ทั่วไป**ที่มีคำขอค้างได้ตามปกติ (งานไม่เปลี่ยน) | ตอบ Q-A10-2: งานไม่ค้างอยู่กับบัญชีที่ใช้งานไม่ได้ และทีมรู้ทันทีว่าต้องมีคนรับต่อ |
| `D-A10-3` | นำเข้า CSV: **เดาชนิดไฟล์ให้เอง** — UTF-8 (มีหรือไม่มี BOM), UTF-16 (LE/BE) และ Windows-874 — แล้ว**แสดงตัวอย่าง 3 แถวแรก**ให้ Admin ยืนยันว่าอ่านภาษาไทยออกก่อนไปเลือกคอลัมน์ (อ่านไม่ออกเลือกชนิดไฟล์เองได้) | ตอบ Q-A10-3: ไฟล์ที่เปิดแล้ว Save ด้วย Excel ภาษาไทยมักไม่ใช่ UTF-8 |
| `D-A10-4` | งาน `completed` ที่รอผู้ขอยืนยัน**นับเป็นงานที่ยังเปิด**และได้ชื่อใหม่ (FU-11) ตามที่ทำไว้ | ตอบ Q-A10-4 |
| `D-A10-5` | หน้ารายชื่อมี**ฟอร์มเพิ่มคนด้วยมือ** (อีเมล ชื่อที่แสดง ทีม) สำหรับพนักงานใหม่ที่ยังไม่อยู่ใน CSV — ตรวจอีเมลแบบเดียวกับการนำเข้า (`@tdfb.co`, ตัวพิมพ์เล็ก) และเป็นผู้ใช้ทั่วไป | ตอบ Q-A10-5 |
| `D-A10-6` | **แก้ชื่อและทีมรายคน**ในหน้ารายชื่อได้ พร้อมข้อความ **“การนำเข้า CSV ครั้งถัดไปจะเขียนทับค่าที่แก้ด้วยมือ”**; ชื่อใหม่ถึงงานที่ยังเปิดเหมือนการนำเข้า (FU-11) | ตอบ Q-A10-6 |

## A12 — คำตอบที่ผู้ใช้ยืนยัน 1 พ.ย. 2569 (D-A12-1 ถึง D-A12-5)

ใหม่กว่าคำถามใน A12 (Q-A12-1 ถึง Q-A12-5) และใช้แทนส่วนที่ขัดกัน; ข้อ 1, 2 เปลี่ยนพฤติกรรมหรือเพิ่มเส้นทางที่ต้องยืนยัน (test fail ก่อน) ข้อ 3, 4 ตรงกับโค้ด A12 ข้อ 5 เป็น follow-up ของ A14 ผล implement: [A13](../sessions/A13.md) “ส่วนที่ 1”

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A12-1` | งาน `waiting` ของ GM ที่ถูกปิดบัญชี **ยังรอฝ่ายเดิมต่อ** ตามที่ทำไว้ แต่ **ไม่มีผู้รับผิดชอบ** (“ยังไม่มอบหมาย”); เมื่อฝ่ายที่ถูกรอกด “ฝั่งฉันเรียบร้อยแล้ว” ข้อความต้องไป**ถึง GM ทุกคน**ที่ใช้งานอยู่ (D-S07-3) **ไม่ใช่**ไปหาคนที่ถูกปิดบัญชี | ตอบ Q-A12-1: ฝ่ายที่ถูกรอยังทำงานของตนอยู่ ไม่ควรตัดช่วงรอ แต่คำตอบต้องถึงคนที่รับงานต่อได้ |
| `D-A12-2` | **ลด role ของ GM ที่มีงานค้าง** (เป็นผู้ใช้ทั่วไป / ผู้ดูภาพรวม โดยไม่ได้ปิดบัญชี) ใช้วิธี**ปล่อยงานแบบเดียวกับ D-A10-2** — หน้าต่างยืนยันบอกจำนวนงาน, API ต้องได้จำนวนล่าสุด, งานกลับเป็น “ยังไม่มอบหมาย” ปลดหมุด แจ้ง GM ที่เหลือ | ตอบ Q-A12-2: คนนั้นทำงานในฐานะ GM ไม่ได้แล้ว |
| `D-A12-3` | รหัสอาการ snake_case ภาษาอังกฤษตามที่ตั้งไว้ใน A12 **ใช้ได้**; Phase 1 ใช้รายการคงที่ตาม brief — การให้ Admin เพิ่ม/ปิดอาการเอง**เป็นข้อเสนอหลัง Phase 1** ไม่ทำตอนนี้ | ตอบ Q-A12-3 |
| `D-A12-4` | ข้อความ QR **หลัง login บอกเหตุแยกกัน** (ไม่พบ / ปิดใช้งาน / สถานที่ปิด / บริเวณปิด) และ**ก่อน login ไม่บอกอะไรเลย** ตามที่ทำไว้ | ตอบ Q-A12-4 |
| `D-A12-5` | **จำค่าที่กรอกค้างในฟอร์มแจ้งซ่อม — ทำพร้อม A14**: เก็บใน **session ของ tab** (ไม่ใช่ storage ถาวร), เก็บเฉพาะค่าที่เลือกและข้อความ **ไม่เก็บไฟล์รูป**, และ**ล้างตอน logout** (เครื่องที่ใช้ร่วมกันหน้างาน) — follow-up ของ A14 | ตอบ Q-A12-5; Part 3 §0.2 “ร่างพักเฉพาะ session บนอุปกรณ์”; D-A09-6 เครื่องใช้ร่วมกัน |

## A13 — คำตอบที่ผู้ใช้ยืนยัน 3 พ.ย. 2569 (D-A13-1 ถึง D-A13-5)

ใหม่กว่าคำถามใน A13 (Q-A13-1 ถึง Q-A13-4) และใช้แทนส่วนที่ขัดกัน; ข้อ 2 และ 5 เปลี่ยนพฤติกรรม (test fail ก่อนใน A14 ส่วนที่ 1)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-A13-1` | หมายเหตุตอนกดติดตาม **ยาวไม่เกิน 1,000 ตัวอักษร** (`MAX_WATCH_NOTE_CHARS`) ทั้งหน้าและ API ตามที่ทำใน A13 | ตอบ Q-A13-1: ค่าเดียวกับ `maxlength` ใน prototype |
| `D-A13-2` | **กดติดตามไม่ส่งข้อความหา GM** (Slack/email); แต่ถ้าการติดตามมี **หมายเหตุ** ให้ขึ้นจุด “มีอัปเดตใหม่” บนงานนั้น **ฝั่ง GM เท่านั้น** — ลำดับเหตุการณ์ฝั่ง GM `gm_activity_seq` (+1 ต่อหมายเหตุ) อยู่ใน `gm_request_details` / `gm_request_summaries` (GM อ่านได้เท่านั้น D-S09-5); **ไม่ขยับ** `activity_seq` ของงาน และไม่ขึ้นจุดให้ผู้ขอ related หรือ watcher คนอื่น; ไม่ขยับ `last_updated_at`/stale | ตอบ Q-A13-2: วันที่มีคนแจ้งพร้อมกันหลายคน GM จะได้ข้อความติดกันเป็นสิบ; หมายเหตุนี้ GM อ่านได้คนเดียว จุดฝั่งอื่นจะชี้ไปสิ่งที่เปิดดูไม่ได้ (U1 “มีอัปเดตใหม่ของ watcher นับเฉพาะเหตุการณ์ที่มีสิทธิ์เห็น”) |
| `D-A13-3` | บรรทัด **สถานที่ · บริเวณ** บนการ์ดหน้าคั่น แสดง **เฉพาะเมื่อชื่อสรุปไม่มีชื่อสถานที่อยู่แล้ว** ตามที่ทำใน A13 | ตอบ Q-A13-3: ชื่ออัตโนมัติ (U2) มีสถานที่/บริเวณอยู่แล้ว ไม่ซ้ำ; ชื่อที่ GM แก้ยังบอกที่ตั้ง |
| `D-A13-4` | รายการที่ตอบ “ไม่ใช่” **จำไว้เฉพาะในฟอร์มที่เปิดอยู่** ตามที่ทำใน A13 (รวมร่างใน session ของ tab ตาม D-A12-5 และส่งไปกับการตรวจซ้ำตอนกดส่งใน A14 เพื่อไม่ถามซ้ำ) | ตอบ Q-A13-4 |
| `D-A13-5` | **มือถือ: ปุ่มติดตามต้องเห็นได้โดยไม่ต้องเลื่อน** — ทั้งสองทางเลือกอยู่บนแถบล่าง: **“ใช่ ติดตามเรื่องนี้”** เป็นปุ่มหลัก และ **“แจ้งเรื่องใหม่”** เป็นปุ่มรอง; ปุ่มย้อนกลับย้ายไปด้านบนของหน้าคั่น; ชื่อปุ่มไม่ตัดเป็นสองบรรทัดที่ 360×640; ที่ 360×640 และ 390×844 ทั้งสองปุ่มอยู่ในจอโดยไม่ต้องเลื่อน | ผู้ใช้เพิ่ม: ถ้าเห็นแต่ “แจ้งเรื่องใหม่” คนจะกดแล้วแจ้งซ้ำ ซึ่งตรงข้ามกับจุดประสงค์ของ U1 (แทนตำแหน่งปุ่มของ A13 ที่ปุ่มติดตามอยู่ในการ์ด) |

## Scope Addendum พ.ย. 2569 — ประชุมกับพี่ป๊อป (GM Admin) 3 พ.ย. 2569 (D-SC-1 ถึง D-SC-14)

ต้นทาง [Scope-Addendum-2026-11](Scope-Addendum-2026-11.md) — ชนะ Part 6, Part 7 และ R1–R5 ในเรื่องที่ทับกัน; บันทึกเฉพาะข้อที่ไม่ใช่ “รอยืนยัน” (ข้อรอยืนยันและข้อขัดที่พบอยู่ในหัวข้อคำถามค้างของ addendum: Q-SC-1 ถึง Q-SC-16)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-SC-1` | **งานตามรอบเป็นระบบเดียว ใช้กับ 3 แบบ**: ต่ออายุเอกสาร, ภาระประจำ (รายงาน/ภาษี/โควตา), แผนบำรุงรักษา (PM); ข้อมูลร่วม: บริษัท, หมวด, ชื่อ, PIC, ลิงก์ SOP, หมายเหตุ, สถานะใช้งาน; PM เพิ่มสถานที่ บริเวณ ช่างประจำ; **รวมและแทนที่ระบบต่ออายุเดิม (R1–R5) ในส่วนที่ทับกัน** | SC-1 |
| `D-SC-2` | **บริษัทเป็นหลายนิติบุคคล รายการตั้งค่าได้** (เช่น TDFB, CW, Began, Daily Happiness, Superfood, TT, Harvest Health) | SC-1 |
| `D-SC-3` | **ต่ออายุ: วันเริ่ม = วันหมดอายุ − (ยื่นได้ก่อนกี่วัน + เวลาเตรียมกี่วัน)** แทน `expires_on − lead_days`; งานแสดง **“ยื่นได้ตั้งแต่วันที่ …”** ให้ PIC เห็น | SC-1 (แทน R1 / Part 6 §6.4.3, §6.8 ข้อ 1) |
| `D-SC-4` | **ภาระประจำถึงรอบตามวันหรือช่วงวันในปฏิทิน** (เช่น ภาษีป้ายภายในเดือนมีนาคมทุกปี, ขอโควตา 1–10 ธ.ค.); **PM ถึงรอบตามความถี่** (เช่น ทุก 3 เดือน) — จุดนับรอบถัดไปของ PM รอยืนยัน (Q-SC-3) | SC-1 |
| `D-SC-5` | **แต่ละรอบสร้าง `gm_task` 1 งาน** idempotent ตาม R2 (job เดิม ไม่เพิ่ม Scheduler) **มอบให้ PIC ในสถานะยังไม่รับเรื่อง** ใช้กับทุกแบบ | SC-1 (แทนผู้รับผิดชอบเริ่ม Gorawit ของ R1 / Part 6 §6.8 ข้อ 4) |
| `D-SC-6` | **PIC ต้องกด “รับเรื่อง”** — การกดรับคือหลักฐานว่าได้รับสาร; ก่อนรับเรื่องเตือน **ทุกวันทำการ**; **7 วันสุดท้ายก่อนกำหนดเตือนทุกวัน**; **เลยกำหนดเตือน PIC และ GM Admin ทุกวัน และขึ้นสีแดงบนหน้าแรก GM**; ใช้ระบบผลการส่งเดิม (Slack ไม่ถึง → อีเมล + ป้ายส่งไม่ถึง); **แทนการเตือน 30/7 วัน** — จำนวนวันก่อนแจ้ง GM Admin (Q-SC-1) และการเตือนหลังรับเรื่อง (Q-SC-2) รอยืนยัน | SC-2 (แทน R2 / Part 6 §6.8 ข้อ 5–8 ในส่วนการเตือน) |
| `D-SC-7` | **ปิดงานต่ออายุต้องกรอกวันหมดอายุใหม่** (R3 คงเดิม); **ปิดงาน PM ต้องกรอกวันที่ทำ**; รอบถัดไปเริ่มเอง | SC-2 |
| `D-SC-8` | **นำเข้าจากชีทเดิม 4 แท็บ** แบบ A10 (CSV + เลือกคอลัมน์ + preview + เดาชนิดไฟล์): ต่ออายุ “[New] รายการต่ออายุเอกสาร” (Owner เป็นชื่อ → Admin จับคู่กับพนักงานใน preview), ภาระประจำ “รายการส่ง report/ชำระ” (period ข้อความ → Admin กำหนดวันใน preview), PM “แผนบำรุงรักษา” (ตารางรายสัปดาห์ → เสนอความถี่และวันถัดไป Admin ยืนยันทีละรายการ), ช่าง “เบอร์ช่าง”; **ข้อมูลจริงนำเข้าผ่านหน้า Admin หลัง deploy เท่านั้น ใน repo ใช้ fixture ปลอมที่หัวคอลัมน์เหมือนจริง** | SC-3 (แทน R5 ในส่วนชีทต้นทาง; การแปลง พ.ศ. และ preview ก่อนบันทึกของ R5 คงเดิม) |
| `D-SC-9` | **สิทธิ์**: ต่ออายุและภาระประจำเห็นเฉพาะ GM (สัญญาเป็นงานลับตาม C6); **แผน PM ทุกคนดูได้แบบอ่านอย่างเดียว เฉพาะ GM แก้ได้**; รายชื่อช่าง ผังสถานที่ และวันลาเห็นเฉพาะ GM — ขอบเขตกับงานบนบอร์ด รอตอบ Q-SC-14 | SC-4 |
| `D-SC-10` | **หน้าแรก GM แบบใหม่ ออกแบบ desktop ก่อน** (GM ใช้คอม ~80%): กล่องสรุป (แจ้งซ่อมค้าง, รอผู้อื่น, ต่ออายุใกล้ถึงหรือเลยกำหนด, PM สัปดาห์นี้หรือเลยกำหนด, งานไม่ขยับหรือเกินเวลา), feed ความเคลื่อนไหวล่าสุดของทุกงาน, ปฏิทินรายเดือนสีแยกต่อคน (PM, กำหนดต่ออายุและภาระประจำ, งานที่มีวันวางแผน, วันลา) — ผู้ที่ปฏิทินแสดงรอยืนยัน (Q-SC-4); **`gm_task` เพิ่ม `planned_date` (ไม่บังคับ)** | SC-5 |
| `D-SC-11` | **วันลา**: ทีม GM เพิ่มหรือแก้วันลาให้กันได้ เก็บเป็นช่วงวันที่ ไม่มีช่องเหตุผล ไม่ sync กับ HR; แสดงบนปฏิทิน; วันในช่วงลาสถานะที่อยู่เป็น “ลา” อัตโนมัติ เพื่อใช้กับกติกาส่งงาน A3 | SC-6 (เพิ่มจาก A3 / C7) |
| `D-SC-12` | **รายชื่อช่าง** ใช้เลือกตอน “รอผู้รับเหมา” (สรุปสาธารณะยังแสดงแค่ “ผู้รับเหมา” ตาม D-S09-1) และเป็นช่างประจำของรายการ PM | SC-7 |
| `D-SC-13` | **ผังสถานที่**: รูปหรือ PDF ต่อสถานที่ GM ดูได้อย่างเดียว ความสำคัญต่ำ ทำท้ายสุดของด่าน B | SC-8 |
| `D-SC-14` | **แผนงาน**: ด่าน A คงเดิม + **A23 มีกล่องสรุปเฉพาะข้อมูลที่มีอยู่แล้ว** (แจ้งซ่อมค้าง, รอผู้อื่น, ยังไม่มอบหมาย, ไม่ขยับ); ด่าน B เพิ่ม SC-1 ถึง SC-8 (SC-8 ท้ายสุด); **Phase 2 เพิ่มนำเข้าทะเบียนทรัพย์สิน** (~730 รายการ จากชีท “[Master] ทะเบียนทรัพย์สิน”) — การย้าย Trello sync / PWA / ประกาศ / ฟอร์มขอ-ส่งเอกสารไป Phase 2 รอยืนยัน (Q-SC-5) | SC-9 |

## Trello Pivot ธ.ค. 2569 — brief ส่งต่อจากแชทออกแบบการ์ด Trello 19 ธ.ค. 2569 (D-TP-1 ถึง D-TP-64)

ต้นทาง [Trello-Pivot-2026-12](Trello-Pivot-2026-12.md) — ชนะ Scope Addendum, Part 7, C1–C11, Part 1–3, Part 6 และ ACL-MATRIX ในเรื่องที่ทับกัน; บันทึกเฉพาะทิศทางและข้อที่ brief ระบุว่า “ตกลงแล้ว” ข้อ D1–D13 และ Q-TP-1 ถึง Q-TP-11 อยู่ในหัวข้อคำถามค้างของเอกสารนั้น ยังไม่มีผล **ยังไม่มีการแก้โค้ด** (ขั้น 2.2/2.3 รอคำตอบ)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-TP-1` | **การ์ด Trello คือต้นทางของทุกงาน**; ผู้ใช้งานคือ**ทีม GM เท่านั้น** คนนอกทีม**ดูได้อย่างเดียว** ไม่แจ้งงานเอง; ไม่มีฟอร์มให้คนนอกกรอก (วิธีปิดฟอร์มเดิม = D3 ยังค้าง) | brief §1–2; แทนผู้ใช้ `requester` และ US-03/US-05 ของ Part 1 / C1 |
| `D-TP-2` | **ซิงก์ Trello ↔ OSS สองทาง เป็นแกนของ Phase 1** ไม่ใช่ milestone ท้ายและไม่ย้าย Phase 2 | brief §1; แทน Part 1 §6.9 / ตาราง milestone, C1 “Milestone ท้าย”, Part 6 “Trello — milestone ท้าย”, P7-TRELLO-01 และส่วน Trello ของ Q-SC-5 |
| `D-TP-3` | **คงแยก 3 บอร์ด** ไม่รวม และไม่เปลี่ยนบอร์ด private เป็น public; OSS รวมมุมมองให้ | brief §2 |
| `D-TP-4` | **บัญชี bot ของ OSS เป็นสมาชิกทุกบอร์ด** (บอร์ด private ต้องได้รับอนุญาตจากเจ้าของ); token เก็บใน Secret Manager | brief §2; ค่าที่นั่ง = Q-TP-7 |
| `D-TP-5` | **ซิงก์เฉพาะการ์ดที่ติด label หมวด** การ์ดไม่ติดไม่เข้า OSS; การ์ดผิดกติกาเข้ากล่อง “ยังไม่ระบุประเภท” | brief §2, §4; กันความเป็นส่วนตัวของบอร์ด private |
| `D-TP-6` | **หมวด = 7 หมวดเดิมของ OSS** รหัส `asset_building`, `admin_docs`, `purchasing_bills`, `gov_compliance`, `project_system`, `employee_activity`, `damage_scrap` (Damage **รวม Scrap**); **หัวข้อย่อย 23 ข้อ** ไม่บังคับ ต้องอยู่ใต้หมวดแม่; ชุดเดียวกันทุกบอร์ด — ปิด **Q-SC-6** (งานตามรอบใช้ 7 หมวดชุดนี้) | brief §2, §3.1–3.2 |
| `D-TP-7` | **Priority 5 ระดับ** `very_urgent` P1 / `urgent` P2 / `important` P3 / `normal` P4 (ไม่ติด label) / `not_urgent` P5; **ไม่แปลง** label เดิมอัตโนมัติ | brief §1, §3.3; นิยามแต่ละระดับ = D9 |
| `D-TP-8` | **เพิ่มสถานะ `on_hold`** (GM พักเอง ไม่มีผู้ที่รอ) แยกจาก `waiting`, ซิงก์กับ label `Hold`; `waiting` อยู่ใน OSS เท่านั้น | brief §1–2, §4; ผลต่อนาฬิกา = D2 |
| `D-TP-9` | **ไม่ใช้ Custom Fields / Power-Up ที่เสียเงิน**: ใช้ label + Members + ช่อง Complete + due date เท่านั้น; **ไม่ใช้ list เป็นสถานะ** (list ของแต่ละบอร์ดต่างกัน) | brief §2, §9; ตรงกับกฎ “ใช้ของฟรี/บริการบริษัทเดิม” |
| `D-TP-10` | **PIC = Members ของการ์ด** (คนแรก = `assignee_id`, ที่เหลือ = `related_person_ids`) ไม่ใช่ label; รายชื่อ/username/อีเมล **อยู่นอก repo** ผูกกับ `people` ผ่านหน้า Admin | brief §2, §3.5, §4; ข้อมูลพนักงานจริงห้าม commit (CLAUDE.md); งานลับ = Q-TP-3 |
| `D-TP-11` | **label ทีม `HR`** ใช้ชื่อเดิม (ทีมที่รับผิดชอบ ไม่ใช่ PIC) | brief §2 |
| `D-TP-12` | **สถานที่** `@WH300` `@FAC16` `@FAC17` `@195` `@EXP` = `loc-wh300` / `loc-fac16` / `loc-fac17` / `loc-office195` / `loc-cafe222`; ไม่ติด = ส่วนกลาง | brief §2, §3.4 |
| `D-TP-13` | **OSS เป็นเจ้าของรายการ label และสีจริง (hex)**; Trello ใช้สีใกล้เคียง; จับคู่ด้วย **label ID ต่อบอร์ด** ไม่ใช่ชื่อหรือสี; label `ลับ` = `is_confidential` | brief §2, §3 |
| `D-TP-14` | **กติกาซิงก์**: เก็บคู่ `request_id ↔ (board_id, trello_card_id)`; การ์ดใหม่จาก OSS ลง list “OSS Inbox” ของแต่ละบอร์ด; **ห้ามลบถาวรทั้งสองฝั่ง**; กันลูปด้วย action ID/hash ที่เราเขียน + HMAC + dedupe + fetch-latest; reconcile รายคืนใน worker/tick เดิม (ไม่เพิ่ม Scheduler); due date ไม่ใช่ SLA clock | brief §4; ข้อที่ขัดกับโค้ดเดิม = Q-TP-1, Q-TP-2, Q-TP-4, Q-TP-5 |
| `D-TP-15` | **หน้า “งานซ่อมบำรุง” `/maintenance`** (ค่าเริ่มต้นหมวดทรัพย์สิน & อาคาร, ตามหัวข้อ → สถานที่, แถบสรุป, ตัวกรอง, quick-create เฉพาะ GM) และ **SLA ต่อหัวข้อ × priority** ตั้งค่าโดย Admin (snapshot แบบ C8, ไม่มีนโยบาย = “ยังไม่กำหนด SLA”) | brief §1, §5; ค่าตั้งต้น/จุดเริ่มนับ/Hold = D7, D4, D2 |

### คำตอบคำถามค้าง 20 ธ.ค. 2569 (D-TP-16 ถึง D-TP-30)

| ID | การตัดสินใจ | เหตุผล / ต้นทาง |
|---|---|---|
| `D-TP-16` | **ลำดับซิงก์ 3 ขั้น**: OSS → Trello ก่อน → Trello → OSS (webhook) → สร้าง/archive จาก Trello + reconcile รายคืน | ตอบ D1 (ตามข้อเสนอ) |
| `D-TP-17` | **`on_hold` พักนาฬิกา SLA เหมือน `waiting`**; อายุงานรวมและ stale เดินต่อ; การพักไม่ล้างการเกินกำหนดที่เกิดแล้ว | ตอบ D2 |
| `D-TP-18` | **ฟอร์มแจ้งซ่อม/QR/บริเวณ/ตรวจงานซ้ำ (A11 บริเวณ+QR, A12–A14) ปิดหลัง feature flag** (ค่าเริ่มต้นปิด) — โค้ดและ test คงอยู่ ลบเมื่อมั่นใจ; สถานที่และปฏิทินใช้ต่อ | ตอบ D3 |
| `D-TP-19` | **SLA เริ่มนับที่เวลาสร้างการ์ด** (เวลาใน Trello card ID) | ตอบ D4 (ตามข้อเสนอ) — การ์ดที่ติดหมวดย้อนหลังและเกิน SLA ทันทีแสดงตามจริง |
| `D-TP-20` | **เริ่ม SLA ที่ระดับหัวข้อ** ไม่มีชนิดงานซ่อมละเอียดกว่า `#ซ่อมบำรุง` จนกว่าจะต้องการ | ตอบ D5 |
| `D-TP-21` | **ความเคลื่อนไหวจาก OSS เขียนเป็น comment บนการ์ด** โดยบัญชี bot (ไม่ใช่ในนามเจ้าของการ์ด) ข้อความขึ้นต้น `[OSS]` + สิ่งที่เกิด + ชื่อ GM ผู้ทำ + เวลา + ลิงก์กลับ OSS และ @mention Member คนแรก; milestone “ประสานช่างแล้ว” กดใน OSS (ไม่ใช้เช็กลิสต์บนการ์ด); comment ของ bot เองถูกข้ามตอนรับ webhook; ไม่ใส่ข้อมูลที่ OSS ไม่ส่งออก (รายละเอียดผู้แจ้ง ไฟล์ private) | ตอบ D6 — Trello API เพิ่ม comment ได้ (`POST /1/cards/{id}/actions/comments`) ไม่ใช่ฟีเจอร์เสียเงิน |
| `D-TP-22` | **ค่า SLA ตั้งต้นทีมเป็นผู้กรอก**; ระหว่างนั้นแสดง “ยังไม่กำหนด SLA” | ตอบ D7 |
| `D-TP-23` | **หมวดที่ไม่มีนโยบาย SLA ใช้ due date** เป็นกำหนด (งานที่ขึ้นกับคิวภายนอก) ไม่นับ SLA | ตอบ D8 |
| `D-TP-24` | **ชื่อ priority เป็นภาษาอังกฤษตามกรอบเวลา**: P1 `Today`, P2 `3 days`, P3 `5 days`, P4 `7 days` (ไม่ติด label = ค่าเริ่มต้น), P5 `No rush` — label บน Trello `P1 · Today` `P2 · 3 days` `P3 · 5 days` `P5 · No rush`; รหัสใน OSS คงเดิม (`very_urgent` … `not_urgent`) | ตอบ D9 — ไฟล์ค่ากลางต้องแก้ชื่อ label ตามนี้ (FU-53); ความสัมพันธ์กับตาราง SLA ดู Q-TP-13 |
| `D-TP-25` | **ติดหมวดย้อนหลังเฉพาะการ์ดที่ยังไม่เสร็จ** (~120 ใบ) | ตอบ D10 |
| `D-TP-26` | **กำหนดการใหม่: เริ่มใช้งานปี 2570**; วันที่ละเอียดรอวางใน build plan ใหม่ (brief 2.3) — ยกเลิกเป้า “จบด่าน B ภายใน Q4 2569” | ตอบ D12 |
| `D-TP-27` | **ตัด A22** (หน้าตอบของผู้ที่ถูกรอ) และการแจ้งฝ่ายที่ถูกรอแบบ C3 | ตอบ D13 |
| `D-TP-28` | **ช่อง Complete = ปิดงาน** (เส้นทาง `gm_task`); เอาติ๊กออก = `reopen_request`; **Archive**: ยังไม่ Complete → `cancelled` เหตุผล “archive ใน Trello”, Complete แล้ว → คง `closed`; **การเปลี่ยนจาก Trello ใช้ revision ล่าสุด** (ผู้ทำ = ระบบซิงก์ + ชื่อ member ใน history) ส่วนคำสั่งจากเว็บตรวจ `expected_revision` เดิม; **การเปลี่ยนที่ lifecycle ไม่อนุญาต** ส่งผ่านคำสั่งเดิมเท่านั้น ทำไม่ได้ → กล่องข้อขัดกันของ Admin | ตอบ Q-TP-1, Q-TP-2, Q-TP-4, Q-TP-5 (ตามข้อเสนอ) |
| `D-TP-29` | **Member ใหม่บนการ์ด `ลับ` = related “รอยืนยัน”** (`viewer_unconfirmed`) ยังไม่เห็นรายละเอียดงานลับจน GM ยืนยันใน OSS และบันทึก grant (C6/FU-07) | ตอบ Q-TP-3 (เรื่องสิทธิ์ — ปลดการหยุดงาน) |
| `D-TP-30` | **คนนอกทีม = role `viewer`** ใช้หน้าตาเว็บ**แยกจากทีม GM** (ออกแบบ UX/UI ใหม่ใน build plan 2.3) ข้อมูลตาม allowlist เดิม ไม่เห็นงานลับ — API/Rules ตรวจสิทธิ์จริง ไม่ใช่ส่งครบแล้วซ่อน UI; **แจ้งเตือน** เฉพาะ PIC/ผู้เกี่ยวข้องในทีม GM + digest SLA ใกล้ครบ คนนอกไม่ได้รับ; **สร้างการ์ดจาก OSS เลือกบอร์ดทุกครั้ง** ค่าเริ่มต้น = บอร์ดที่ผูกกับอีเมล OSS ของผู้สร้าง (ตั้งใน Admin ทะเบียนบอร์ด) | ตอบ Q-TP-6, Q-TP-10, Q-TP-11 — วิธี login ของทีม GM ดู Q-TP-12 |
| `D-TP-31` | **ทะเบียนต่ออายุตาม Trello-Pivot §8.1**: OSS เป็นที่เก็บหลัก (`renewal_items`), นำเข้าชีตครั้งเดียวผ่าน preview, worker สร้างการ์ดครั้งเดียวที่ `expires_on − lead_days` ลง “OSS Inbox” ของบอร์ดเจ้าของ (idempotent ด้วย `renewal_item_id + expires_on`), Complete → ถามวันหมดอายุใหม่; Google Calendar เป็นทางเลือกภายหลัง (FU-59) | ตอบ D11 (ตามข้อเสนอ) |
| `D-TP-32` | **ทุกคน login ด้วย Google เหมือนเดิม** (ไม่มี Sign in with Slack); หน้าตาแยกตาม role (`gm_staff`/`gm_admin` vs `viewer`) | ตอบ Q-TP-12 |
| `D-TP-33` | **กรอบเวลา priority นับวันทำการ** (ปฏิทินของสถานที่, `packages/time`) และเป็น**ค่าที่เติมไว้ให้**ในหน้า Admin SLA — ทีมต้องกดยืนยันก่อนเปิดใช้ ไม่เปิด SLA เอง | ตอบ Q-TP-13 (ตามข้อเสนอ) |
| `D-TP-34` | **PR #29 merge เข้า main** (test FAC17 ยังใช้ได้เมื่อเปิด flag ฟอร์ม); Trello ของบริษัทเป็น**แผนฟรี** ตามความเข้าใจของทีม — ยังต้องยืนยันในหน้า Billing ว่า bot นับรวมขีดจำกัดสมาชิกของแผนฟรีและ webhook ใช้ได้ (FU-52) | ตอบ Q-TP-9, Q-TP-7 |
| `D-TP-35` | **viewer เห็นอะไรของงาน (ตอบ Q-TP-14, ฉบับเข้มของ design handoff v3)**: `title` = งานหมวดทรัพย์สิน & อาคารที่มีหัวข้อ `#ซ่อมบำรุง` / `#IT & อุปกรณ์` / `#แม่บ้าน & ความสะอาด` และหมวดกิจกรรมพนักงาน; `count_only` = ที่เหลือทั้งหมด (รวม `#สถานที่ & สัญญาเช่า` และงานทรัพย์สินที่**ไม่มีหัวข้อ** — ปฏิเสธเป็นค่าเริ่มต้น) ไม่มีชื่อ/ID/สถานะ/อายุ/ลิงก์รายงาน; `excluded` = งานลับ และ `#HR & Payroll` (ไม่นับแม้ในจำนวน ตัวกรอง ค้นหา export cache) — ใช้ ID ที่คงที่ ไม่ใช้ชื่อที่แสดง; SLA แบบหยาบให้ viewer เฉพาะเมื่อ Admin เปิดและงานเป็น `title` — `publicDisclosure` ใน `packages/domain` | ตอบ Q-TP-14 (20 ธ.ค.) + design handoff v3 (21 ธ.ค.) |
| `D-TP-36` | **ดีไซน์ใหม่ = Final Design Handoff v3 (Cloud Dancer + Classic Blue)** แทนโทนเขียวมัทฉะของ Part 4: ฟอนต์ Noto Sans Thai + Inter (OFL, self-host), มาสคอต “น้องฮับ” **ภาพนิ่ง PNG/WebP + SVG สีเดียวเท่านั้น** (ไม่มี 3D/แอนิเมชันใน Phase 1), chip หมวดทรัพย์สินเป็นกรอบกลาง + จุดสี `#2F6FDE` ไม่ใช้สีแบรนด์; ไฟล์ handoff อยู่นอก repo จนถึงงาน UI — นำเข้า token/asset ตาม Part 4 §10 และตรวจ contrast/CSS layer/reduced motion จริงในเบราว์เซอร์ | ผู้ใช้เลือก Classic Blue (21 ธ.ค.); FU-60 |
| `D-TP-37` | **คำขอจาก Trello เขียนได้จาก OSS** (`requireWritable` ไม่ปฏิเสธ `source = trello` อีก) — แทน F04 “Trello read-only” และ D-S07-7 (ปักหมุดการ์ด Trello ได้แล้ว); auto-close และการปล่อยงานของ GM ที่ถูกปิดบัญชีใช้กับงานจาก Trello เหมือนกัน | D-TP-2 |
| `D-TP-38` | **กติกา `on_hold`**: เข้าได้จาก `queued`/`in_progress` เท่านั้น (ไม่ใช่จาก `waiting` — Q-TP-5) เก็บ `held_from_status` + `hold_started_at`; ปล่อย → กลับสถานะเดิม (ถ้าไม่มีผู้รับผิดชอบแล้ว → `queued`); ยกเลิกจาก `on_hold` ได้ (archive) และจบช่วง hold; รับงาน/เสร็จต้องปล่อย hold ก่อน; `on_hold` เป็นสถานะเปิด (บนบอร์ด, นับ, ตรวจ stale, ปล่อยเมื่อปิดบัญชีผู้รับผิดชอบ) — `OPEN_STATUSES` ชุดเดียวใน `packages/domain`; SLA พักตาม `HoldInterval` ใน `packages/time` | D-TP-8, D-TP-17 |
| `D-TP-39` | **รหัสใน label master ≠ คีย์ที่เก็บใน OSS**: หมวด (`asset_building` → `assets_facilities`, `admin_docs` → `documents_admin`, `gov_compliance` → `government_compliance`, `project_system` → `improvement_projects`, `employee_activity` → `employee_activities`, `damage_scrap` → `damage`) และสถานที่ (`exp` → `loc-cafe222` ฯลฯ) แปลงใน `packages/domain/trello-taxonomy.ts` ที่เดียว — **ไม่เปลี่ยนคีย์ที่เก็บแล้ว** | §2.5 |
| `D-TP-40` | **รูปแบบ list ของแต่ละบอร์ดไม่มีผลต่อ OSS**: OSS อ่านการ์ดจาก label + Members + Complete + due + archive เท่านั้น; ชื่อ list เก็บไว้แสดงเป็นข้อมูลประกอบ (“อยู่ใน list …”) ไม่ใช้คำนวณสถานะ; การ์ดที่ OSS สร้างลง “OSS Inbox” เสมอ; การย้ายการ์ดข้าม list ไม่ทำให้ OSS เปลี่ยนอะไร | D-TP-9, D-TP-14; คำถามผู้ใช้ 21 ธ.ค. |
| `D-TP-41` | **ที่เก็บของการพักงาน (TP02)**: คำขอเก็บ `held_from_status` + `hold_started_at` เฉพาะตอน `on_hold` และ `hold_interval_seq`; แต่ละครั้งที่พักเป็นเอกสาร `requests/{id}/hold_intervals/h{n}` (`started_at`, `held_from_status`, `opened_by_id`; ตอนปล่อย/ยกเลิกเติม `released_at`, `ended_by` = `released`/`cancelled`, `closed_by_id`) อ่านผ่าน API เท่านั้นเหมือน waiting intervals; SLA ใช้ `holdIntervalsForSla` → `slaElapsed`; **เหตุผลการพักเป็นบันทึกของ GM** อยู่ใน `gm_history` เท่านั้น (history ที่ผู้แจ้งอ่านได้มีแค่ว่าพักจากสถานะไหน); **พัก/ปล่อยไม่ส่งแจ้งเตือนใคร** (การเขียน comment กลับ Trello = ช่วง 3, D-TP-21); release ทำโดย GM คนใดก็ได้ | D-TP-8, D-TP-17, D-TP-38; ผู้ใช้สั่ง “ทำ TP02” 21 ธ.ค. |
| `D-TP-42` | **หัวข้อและความเร่งของงาน (TP02)**: `create_gm_task` รับ `topic` (รหัส master ต้องอยู่ใต้หมวดที่เลือก — ไม่ตรง = `TOPIC_CATEGORY_MISMATCH`) และ `priority` (คีย์ `very_urgent`…`not_urgent`) ไม่บังคับทั้งคู่; บอร์ด GM แสดง `priority` เสมอ (ไม่เก็บ = `normal` “7 days”) และ `topic` เมื่อมี; **สรุปสาธารณะยังไม่มี topic/priority/ฟิลด์ hold** จนกว่า TP04 ทำ projection ของ viewer ตาม D-TP-35; การแก้ topic/priority หลังสร้างยังไม่มีคำสั่ง (FU-61) | D-TP-7, D-TP-10, D-TP-35 |
| `D-TP-43` | **สวิตช์ “repair intake” (TP03)**: สวิตช์เดียวคุม `my_requests`, `repair` (รวม QR `/q/…`), `gm_on_behalf` (ฟอร์มแจ้งซ่อมแทนผู้อื่นใช้ฟอร์มเดียวกัน — Part 5 Patch F6) และหน้า Admin QR + หน้าบริเวณของสถานที่; ปิด = เมนู/ทางลัดไม่แสดง **และ** URL ถูกปฏิเสธ, API ตอบ `404 FEATURE_DISABLED` ก่อนอ่าน/เขียนข้อมูลคำขอ: `/api/repair/*`, `/api/me/requests`, `create_maintenance`, `create_on_behalf` ชนิดซ่อม, คำสั่ง Admin บริเวณ/QR; **ยังใช้ได้**: งาน GM, เปิดแทนชนิดเอกสาร, สถานที่, ปฏิทิน, คำขอเดิมทุกคำสั่ง, `me.awaiting_confirmation`; ตั้งด้วย `GM_REPAIR_INTAKE` (API) และ `VITE_GM_REPAIR_INTAKE` (build เว็บ) ค่า `on`/`off` เท่านั้น ไม่ตั้ง = ปิด สะกดผิด = ไม่ยอม start/build; e2e ตั้ง `on` | D-TP-18; ผู้ใช้สั่ง “ทำ TP03” 21 ธ.ค. |
| `D-TP-44` | **viewer projection แยก (TP04)**: คนนอกทีม GM อ่านข้อมูลงานจาก `viewer_jobs/{id}` เท่านั้น — มี document **เฉพาะงาน `title`** ของ `publicDisclosure` (D-TP-35) ฟิลด์ allowlist: `request_number`, `summary_title`, `category`, `topic`, `priority` (ไม่เก็บ = `normal`), `location_id`, `status`, `is_assigned`, `assignee_label` (ชื่อที่แสดง ไม่ใช่อีเมล), `created_at`, `last_updated_at`, `completed_at`/`closed_at`/`cancelled_at` — ไม่มีรายละเอียด, person ID, ฝ่ายที่รอ, watcher, stale; ทุกคำสั่งเขียน/ลบ document นี้ใน transaction เดียวกับ projection อื่น; **`count_only`** = ตัวเลขงานเปิดต่อหมวด (ครบ 7 หมวด รวม 0) จาก `GET /api/viewer/counts` (aggregation บน `gm_request_summaries.viewer_disclosure`) ไม่มี ID/ชื่อ/สถานะ/อายุ; **`excluded`** ไม่มี document และไม่นับ; Rules: `viewer_jobs` get ต้องมี document (เปิด ID ของงานที่ไม่มี document = ถูกปฏิเสธ ทุก role รวม GM) และ list แบบมี limit สำหรับทุกบัญชีที่ใช้งานได้; **`request_summaries` และ `board_counters/public` เหลือเฉพาะ GM** (สรุปเดิมมีชื่องานไม่ลับทุกหมวด รวม `#HR & Payroll`; ตัวนับงานลับขัดกับ “ไม่นับแม้ในจำนวน”) — แทน §6.5 แถว `request_summaries` “active employee”, D-S09-4 (“งานภายใน X รายการ” บนบอร์ดสาธารณะ) และ D-ACL-3 ส่วนที่เปิดให้ทุกคน; API ยังอ่าน `request_summaries` ด้วย Admin SDK สำหรับหน้าฟอร์มแจ้งซ่อม (หลังสวิตช์ D-TP-43); SLA แบบหยาบของ viewer ยังไม่มี (รอ B01) | D-TP-35; ผู้ใช้สั่ง “ทำ TP04” 21 ธ.ค. |
| `D-TP-45` | **ทะเบียนบอร์ด/label ID/member (TP05)**: `trello_boards/{board_id}` (`name`, `active`, `label_ids` = รหัส label ของ OSS → label ID ของบอร์ดนั้น, `owner_person_ids` = คนที่การ์ดใหม่ของเขาไปบอร์ดนี้โดยปริยาย, D-TP-30; คนหนึ่งมีบอร์ดปริยายได้บอร์ดเดียว) และ `people.trello_member_id` (Trello member หนึ่งคน = คนหนึ่งคน, FU-54); ตั้งผ่านคำสั่ง Admin `register_board`, `set_board_label_map` (แทนที่ทั้งแผนที่ ไม่ merge; รายงานจำนวน label ที่ยังขาดจาก 42), `set_board_active` (ปิดได้ ไม่ลบ), `set_board_owners`, `set_person_trello_member`; อ่านด้วย `GET /api/admin/trello` — **GM Admin เท่านั้น ทั้งอ่านและเขียน, ไม่มี Rule ฝั่ง client** (ID/ชื่อบอร์ดส่วนตัวไม่ไปที่หน้าเว็บอื่น); ID จริงผู้ดูแลอ่านตอน setup แล้วกรอก **ไม่อยู่ใน repo**; label จับด้วย **ID ต่อบอร์ดเท่านั้น** (`resolveBoardLabels` ไม่ดูชื่อ/สี, ID ของบอร์ดอื่นไม่มีความหมาย); **Members ของการ์ด** (`planCardMembers`): สมาชิกแรกที่ผูกแล้วและเป็น GM = `assignee_id`, คนอื่นที่ผูกแล้ว = `related_person_ids`, ผู้ขอไม่ถูกเพิ่มเป็น related, สมาชิกที่ยังไม่ผูก = รายงานให้ GM ไม่เดา; **D-TP-29**: บนการ์ด `ลับ` การซิงก์ **ไม่เขียน grant เอง** — สมาชิกใหม่เป็น related แต่อ่านรายละเอียดไม่ได้ (`pendingConfirmationIds`) จน GM ยืนยันด้วยทางเดิม `add_related_persons` + ยืนยัน grant แยก (C3/FU-07); grant ที่ยืนยันแล้วอยู่ตราบที่คนนั้นยังอยู่บนการ์ด; GM ไม่ต้องรอ (อ่านงานลับได้อยู่แล้ว) | D-TP-10/13/14/29/30; ผู้ใช้สั่ง “ทำ TP05” 21 ธ.ค. |
| `D-TP-46` | **Build plan 2.3 และธีม U01**: ผู้ใช้ยืนยันแผน “ตามที่เสนอ” — Q-BP-1 ทำหน้าจอ/`/maintenance` ก่อนซิงก์; Q-BP-2 ยังไม่มีวัน pilot; Q-BP-3 ไม่ดึงงานกลุ่ม “หลัง pilot” ขึ้นมาก่อน; Q-BP-4 ปุ่มใน Slack ตัดสินหลัง pilot. ธีม: ค่า token/ฟอนต์/ชื่อสถานะใน `reference/gm-design-v3` แทน Part 3 §0.1 และ Part 4 เมื่อขัดกัน; component CSS อยู่ `components.css` แยกจากไฟล์ token; ใช้โหมดสว่างอย่างเดียว; ฟอนต์จากแพ็กเกจ `@fontsource` (ไฟล์ในแอป น้ำหนัก 400–700) แทนไฟล์ TTF ในชุด handoff | ผู้ใช้: “ตามที่เสนอ เริ่ม U01 ได้เลย” (22 ธ.ค. 2569) |
| `D-TP-47` | **เมนูและ route แยก GM / คนนอกทีม (U02)**: ทุก role ที่ไม่ใช่ `gm_staff`/`gm_admin` (รวม `requester` เดิม) ใช้ layout ผู้ดู — เมนูบน ไม่มีเครื่องมือ: ภาพรวม / รายการงาน / ซ่อมบำรุง / ติดต่อ GM; ทีม GM ใช้ sidebar: ภาพรวม / งานของทีม / ซ่อมบำรุง / ติดต่อ GM. `/board` เป็นของ GM เท่านั้น (Rules ของ `gm_request_summaries` เป็นอย่างนั้นอยู่แล้ว, `D-TP-44`); คนนอกมี `/jobs` จาก `viewer_jobs` ซึ่ง GM เปิดดูได้แต่ไม่อยู่ในเมนู; `/maintenance` เปิดได้ทุก role ข้อมูลต่างกันตามสิทธิ์; `/admin/sla`, `/admin/trello` เฉพาะ GM Admin. `/requests/:id` คงเดิม (เปิดได้ทุก role, API ตัดสินต่อคำขอ). เมนูล่างมือถือไม่เกิน 5 ช่อง ที่เกินไปอยู่ “เมนูเพิ่มเติม” (มีเมื่อเปิดสวิตช์แจ้งซ่อมเท่านั้น). เมนู “แจ้งเตือน” และ “ต่ออายุเอกสาร” ใน mockup ยังไม่ใส่ เพราะยังไม่มีหน้าในแผน 2.3 | `D-TP-30/32/36/43/44`; ผู้ใช้สั่ง “ทำ U02” 23 ธ.ค. 2569 |
| `D-TP-48` | **บอร์ด GM (U03)**: ลำดับสถานะเดียวทุกที่ `queued` → `in_progress` → `waiting` → `on_hold` → `completed` → `cancelled`; ในกลุ่มงานเปิดเรียง priority ก่อน แล้วเก่าก่อน; กลุ่มเสร็จแล้วเรียงรอยืนยันก่อน แล้วปิดล่าสุด. Desktop มี 4 มุมมอง: รายการตามสถานะ (ค่าเริ่มต้นตามดีไซน์ v3) / กระดาน / ตามผู้รับผิดชอบ / ตามสถานที่; มือถือ 3 มุมมอง ไม่มีกระดาน. กระดาน 1024–1535px เห็น 4 คอลัมน์งานเปิดครบโดยไม่เลื่อนข้าง ส่วนเสร็จ/ยกเลิกพับเป็นแถบพร้อมจำนวนและป้าย “รอยืนยัน N”; ตั้งแต่ 1536px เป็น 5 คอลัมน์ (คอลัมน์ที่ 5 = เสร็จแล้ว + ยกเลิก). มุมมองคน/สถานที่แสดงเฉพาะงานเปิด เว้นแต่เลือกสถานะในตัวกรอง. ตัวกรอง: ชิป ทั้งหมด/ของฉัน/ยังไม่มอบหมาย + แผงตัวกรอง (หมวด หัวข้อ priority สถานที่ PIC สถานะ งานลับ) ที่มีผลเมื่อกด “แสดงผล” เท่านั้น; ช่องค้นหาเลข/ชื่อค้นเฉพาะงานที่โหลดแล้ว. มุมมองและตัวกรองจำใน `sessionStorage` ของ tab ผูกกับคน ล้างเมื่อ logout; ไม่อยู่ใน URL (ID คน = อีเมล, `D-S08-4`) และไม่เก็บคำค้น. SLA ยังไม่มีนโยบาย จึงบอก “ยังไม่กำหนด SLA” ครั้งเดียวที่หัวหน้า (`D-TP-22`). ปฏิทินบริษัทอ่านผ่าน `GET /api/gm/calendar` เฉพาะ GM เพราะ stale แสดงเป็นวันทำการ (F4, U4) | แผน 2.3 แถว U03; ดีไซน์ v3 A3; A18–A19; FU-13, `D-S11-3`; ผู้ใช้สั่ง “ทำ U03” 23 ธ.ค. 2569 |
| `D-TP-49` | **การ์ดงาน = Job Card Round 2 “Hybrid Colorful Pastel”** ([สเปก](../../reference/gm-job-card-round2/card-spec.md)) แทนหน้าตาการ์ดของ v3/U03 **เฉพาะ Job Card**. สีพื้นการ์ดมาจาก**หมวด**อย่างเดียว (7 คู่สีใน `board.css` ผูกกับรหัส master `D-TP-39`) ไม่มีตัวเลือกสี ไม่อ่านชื่อหรือสี label ของ Trello; ค่าที่ไม่ใช่หมวด = การ์ดขาว + “ยังไม่ระบุประเภท”. เลือก layout ด้วยความกว้างจริงของการ์ด (container query: ≤ 290 แคบ, 291–799 มือถือ, ≥ 800 แถว) แทนความกว้างจอ. เตือนทุกข้อแสดงครบตามลำดับเดิม; เวลาอัปเดตแบบสั้น `formatThaiUpdated` (วันนี้/เมื่อวาน/วันที่) คำนวณใน `packages/time` วันที่เต็มอยู่ในข้อความสำหรับ screen reader. SLA, ปุ่มคำสั่ง และสถานะกำลังบันทึกมีใน component แต่บอร์ดไม่ส่งค่า จึงไม่แสดงใน Phase 1; ทดสอบใน `tests/e2e/card-lab` ที่ไม่อยู่ใน build ของเว็บ. หัวตาราง 6 คอลัมน์ของรายการ desktop ถูกเอาออก เพราะแถวใหม่ไม่ตรงคอลัมน์เดิม (ผู้ใช้ review แล้ว “การ์ดใช้ได้”). ไม่เปลี่ยน schema, API, Rules, ACL หรือ mapping | ผู้ใช้อนุมัติดีไซน์และสั่งทำ 23 ธ.ค. 2569; `D-TP-5`, `D-TP-36`, `D-TP-48` |
| `D-TP-50` | **คำสั่งบนการ์ดของบอร์ด GM (U04)**: เมนู “…” ของการ์ดให้คำสั่งตามสถานะ — รอรับงาน: รับงาน (หรือ “รับแทน” ถ้ามอบหมายให้ GM คนอื่น มีคำถามยืนยัน), พักงาน, มอบหมาย; กำลังดำเนินการ: เสร็จ, รอผู้อื่น, พักงาน, มอบหมาย; รอผู้อื่น: กลับมาทำ, ติดตามแล้ว (บันทึกอย่างเดียว ไม่ส่งเตือน), มอบหมาย; พักไว้: ทำต่อ, มอบหมาย; งานเสร็จ/ยกเลิกไม่มีเมนู. **≤ 2 แตะ** = เปิดเมนู + เลือกคำสั่ง สำหรับ รับ / พัก / ทำต่อ / กลับมาทำ / ติดตามแล้ว; เสร็จ, รอผู้อื่น, รับแทน และมอบหมายเปิด sheet ที่แตะที่ 2 เพราะต้องมีคำตอบ. พักงานจากการ์ดไม่ถามเหตุผล (ใส่ได้ในหน้ารายละเอียด U06). **มอบหมาย (`assign_request`, FU-04)**: เฉพาะงานที่ยังเปิด, สถานะไม่เปลี่ยน, ผู้รับต้องเป็น GM ที่ใช้งานอยู่, คนที่ลา**เลือกได้แต่เตือนและถามก่อน** (ตรวจซ้ำที่ server ตอนบันทึก), แจ้ง GM คนใหม่และคนเดิม ไม่แจ้งคนกดและไม่แจ้งผู้ขอ, ปลดหมุดของคนเดิม; รายชื่อ GM มาจาก `GET /api/gm/members` (GM เท่านั้น ไม่ส่งอีเมลเป็นชื่อ). **งานลับ**: การให้สิทธิ์อ่านเป็นช่องติ๊กแยก เริ่มไม่ติ๊ก และผูกกับรายชื่อที่เห็นตอนติ๊ก เปลี่ยนคน = ถามใหม่. **คนอื่นแก้ก่อน (409)**: ไม่บันทึกทับ บอกสถานะ/ผู้รับผิดชอบล่าสุด ข้อความที่พิมพ์ไม่หาย กด “บันทึกอีกครั้ง” ได้เฉพาะเมื่อคำสั่งยังทำได้ในสถานะใหม่. **ไม่ได้รับคำตอบ**: “ลองใหม่” ใช้ command ID เดิม จึงไม่บันทึกซ้ำ. การ์ดขึ้น “กำลังบันทึก…” และย้ายเมื่อข้อมูลจริงมาถึงเท่านั้น; ข้อความแจ้งผลใช้เลขงาน ไม่ใช้ชื่องาน | ผู้ใช้อนุมัติการ์ดและสั่งทำ U04 23 ธ.ค. 2569; รายละเอียดย่อยเลือกตามสเปกเดิม (Part 2 F05, A3, C3, D-S07-4, D-S08-2) **รอผู้ใช้ review** |
| `D-TP-51` | **งานช่าง = งานเดียวเห็น 3 ที่** (OSS / หน้าซ่อมบำรุง / Trello) กรอกครั้งเดียว ไม่สร้างงานซ่อมแยก. หัวข้อ `#ซ่อมบำรุง` อย่างเดียวพอ: **ระบบเติมหมวดแม่ให้เอง** จากหัวข้อ แล้วเขียน label หมวดกลับการ์ด (เฉพาะเมื่อการ์ด**ไม่มีหมวด**และมีหัวข้อเดียว; มีหมวดอื่นอยู่แล้ว = `TOPIC_PARENT_MISMATCH` เหมือนเดิม) — แก้ `D-TP-5` เฉพาะข้อนี้. **รายละเอียดช่าง ไม่บังคับทุกช่อง**: อาการ, จุดที่เสีย, สถานที่ (ใช้ `location_id` เดิม ไม่กรอกซ้ำ), ชื่อช่าง, เบอร์ช่าง; ยังไม่กรอก = ป้าย “รอรายละเอียดช่าง” และ bot วางลิงก์ฟอร์มใน comment (Trello เด้งฟอร์มเองไม่ได้โดยไม่ทำ Power-Up). รายละเอียดช่างอ่านได้เฉพาะทีม GM; **ชื่อและเบอร์ช่างเป็นข้อมูลส่วนบุคคล** ไม่อยู่ในสรุปสาธารณะ/viewer, comment บน Trello, Slack หรือ log | ผู้ใช้ตอบ 23 ธ.ค. 2569 (ข้อ 1–3); ขอบเขตการเห็นข้อมูลเลือกตามกฎเดิม (allowlist) |
| `D-TP-52` | **งานเดียวมีเจ้าของได้ 2 คน**: เจ้าของหลัก + ผู้รับงานต่อ (คนทำ). ใครอัปเดตหรือปิด งานเดียวกันของทั้งสองคนเปลี่ยนตามทันที รวมการ์ด Trello ของทั้งคู่; **ผู้รับงานต่อปิดงาน = ปิดทั้งงาน** ไม่ต้องรอเจ้าของหลัก. SLA มีนาฬิกาเดียวจากเวลาเริ่มของงาน ไม่เริ่มใหม่เมื่อจ่ายงานหรือสร้างการ์ดใบที่สอง. ผลต่อแบบเดิม: `D-TP-14` เก็บการ์ดได้ 1 ใบต่องาน → ต้องเป็น**หนึ่งใบต่อบอร์ดของเจ้าของแต่ละคน** (ทั้งคู่ใช้บอร์ดเดียวกัน = ใบเดียว สอง Members); คำสั่ง `assign_request` ของ U04 แทนที่คนเดิม จึงต้องเพิ่มการ “จ่ายงาน” ที่เจ้าของหลักยังอยู่ (Q-TP-15). งาน `ลับ` ไม่สร้างการ์ดบนอีกบอร์ดเองจน GM ยืนยัน (`D-TP-29`) | ผู้ใช้ตอบ 23 ธ.ค. 2569 (ข้อ 1); กติกาการ์ดต่อบอร์ดและงานลับเป็นข้อเสนอ ยืนยันก่อน U10/Y02 |
| `D-TP-53` | **Bot comment บนการ์ด** (ขยาย `D-TP-21`) เฉพาะ: รับงาน, ประสาน/นัดช่างแล้ว, รอผู้อื่น, พัก, ทำต่อ, เปลี่ยน PIC/จ่ายงาน, เสร็จ, ยกเลิก, เปิดกลับ — ลงการ์ดทุกใบของงาน; @mention เจ้าของ**เฉพาะเมื่อคนอื่นเป็นคนอัปเดต**; ใน OSS เหตุการณ์เดียวกันอยู่ในประวัติงาน ไม่เขียนซ้ำเป็นคอมเมนต์ | ผู้ใช้ตอบ “ตามที่แนะนำ” 23 ธ.ค. 2569 (ข้อ 4) |
| `D-TP-54` | **มอบหมายมี 2 แบบใน sheet เดียว** (Q-TP-15): “จ่ายงาน” (ค่าเริ่มต้น; คนเดิมยังเป็นเจ้าของหลัก) และ “โอนงาน” (คนเดิมออก); จ่ายงานทำจาก OSS ส่วนการเพิ่ม Member บนการ์ดเองยังเป็นผู้เกี่ยวข้อง → U10. **ประเภทย่อยของงานซ่อม** (Q-TP-16) เลือกจากรายการใน OSS ไม่บังคับ: 14 ข้อเดิมของ `maintenance-catalog.ts` + ปั๊มน้ำ, ประปา/ท่อรั่ว, ประตู/กุญแจ, หลังคา/รั่วซึม และ “อื่นๆ” พิมพ์เอง; ไม่เพิ่ม label ใน Trello; SLA อยู่ที่ระดับหัวข้อ → M05 | ผู้ใช้ตอบ “ตามที่เสนอ” 23 ธ.ค. 2569 |
| `D-TP-55` | **นาฬิกา SLA (M01)** — รายละเอียดที่ผู้ทำเลือกให้สอดคล้อง C8, `D-TP-15/17/19/20/22/33` และ PRD §6: (1) นโยบายหนึ่งข้อต่อหัวข้อ × ความเร่ง (`sla_policies/{topic}--{priority}`) GM Admin ตั้งเท่านั้น มีผลเมื่อเปิดสวิตช์; ค่าจากความเร่งเป็นแค่ข้อเสนอ; (2) งานคัดลอกกติกาและปฏิทิน (ของสถานที่ถ้ามี ไม่มีใช้ของบริษัท) ตอนเริ่มมี SLA แล้วไม่เขียนทับ; (3) เปลี่ยนหัวข้อ/ความเร่งกลางทาง = เป้าใหม่นับจากเวลาสร้างการ์ดเหมือนเดิม เก็บเป็นส่วนปรับข้างของเดิมพร้อมเหตุผล (GM เท่านั้น); คู่ใหม่ไม่มีนโยบาย = ไม่มีเป้า แต่ที่เกินไปแล้วยังเกิน; งานที่ยังไม่มี SLA ได้ SLA ตอนนี้ถ้าคู่ใหม่มีนโยบาย; เปลี่ยนกลับ = ใช้กติกาแรก; (4) ใช้ครบพอดี = ยังไม่เกิน; `sla_breached_at` คือเวลาที่ข้ามจริง คำนวณย้อนจากประวัติช่วงรอ/พัก ไม่ใช่เวลาที่ระบบเห็น จึง**ไม่มี job หรือ Scheduler เพิ่ม**; ช่วงที่เสร็จ/ยกเลิกแล้วเปิดกลับไม่นับ; (5) “ประสานช่างแล้ว” บันทึกได้ครั้งเดียวหลังรับงาน ต้องมีข้อความว่าประสานใคร/อะไร (GM เท่านั้น) นับเป็นความคืบหน้า ไม่เปลี่ยนสถานะ; แก้หัวข้อ/ความเร่งไม่นับเป็นความคืบหน้าและไม่แจ้งใคร; (6) ข้อมูล SLA อยู่ใน `gm_request_details` กับสรุปของ GM เท่านั้น ไม่อยู่ในสรุปสาธารณะ, `viewer_jobs` หรือตัวงาน; (7) การ์ด: ตามกำหนด / ใกล้ครบ (เหลือ ≤ 25%) / เกิน / พัก; เกินชนะพัก; งานที่จบแล้วบอกเฉพาะเมื่อเคยเกิน | M01 (23 ธ.ค. 2569) — ทักท้วงได้ |
| `D-TP-56` | **หน้าตั้งนโยบาย SLA (M02)** — รายละเอียดที่ผู้ทำเลือกตาม design v3 B3 และ `D-TP-22/33`: (1) ค่าที่เสนอขึ้นเป็น “ยังไม่ตั้ง · เสนอ: …” และสวิตช์ปิด ไม่ถูกบันทึกเอง; บันทึกเฉพาะช่องที่ GM Admin แก้ หลังหน้าทบทวนที่บอกทีละช่องว่าเดิมเป็นอะไรจะเป็นอะไร; (2) ตั้งทีละหัวข้อ (5 ความเร่ง) **ไม่มีปุ่มยืนยันทั้งหมดรวดเดียว**; “P5 · No rush” ไม่มีค่าที่เสนอ; (3) ช่องใดกรอกไม่ครบ/ผิด = ไม่บันทึกเลยทั้งชุด; (4) ถ้ามีคนอื่นแก้ช่องเดียวกันหลังจากเปิดดู ระบบไม่เขียนทับ (`SLA_POLICY_CHANGED`, 409) แสดงค่าล่าสุดและเก็บสิ่งที่พิมพ์ไว้; (5) เลือก “ประสานช่างแล้ว” ได้ แต่หน้าบอกว่าปุ่มบันทึกยังไม่มี ระหว่างนี้นาฬิกาหยุดเมื่องานเสร็จ; (6) ทุกสถานที่ใช้ปฏิทินบริษัทไปก่อน ยังไม่ทำหน้าปฏิทินรายสถานที่ | M02 (23 ธ.ค. 2569) — ทักท้วงได้ |
| `D-TP-57` | **หน้า `/maintenance` (M03)** — รายละเอียดที่ผู้ทำเลือกตาม design v3 A5/C3 และ `D-TP-15/35/44`: (1) หน้าเดียวแต่ **สองหน้าจอสองแหล่งข้อมูล**: ทีม GM อ่าน `gm_request_summaries` เฉพาะหมวดทรัพย์สิน & อาคารแบบสด; คนอื่นอ่านเฉพาะ `viewer_jobs` + `GET /api/viewer/counts` งานลับจึงไม่ถูกส่งและไม่อยู่ในจำนวนใดเลย; (2) แถบสรุป 4 ช่อง (งานเปิด / เกิน SLA / ใกล้ครบ / พัก) เป็นปุ่มเลือกดู ตัวเลขคือจำนวนงานที่จะเห็นเมื่อกด; งานที่พักและเกินนับทั้งสองช่อง; มีข้อมูลมากกว่าที่โหลด = แสดง “+”; (3) ค่าเริ่มต้นแสดงงานเปิด งานเสร็จ/ปิด/ยกเลิกดูผ่านตัวกรองสถานะ; ตัวกรองแยกจากของบอร์ด และไม่อยู่ใน URL; (4) อายุงาน = วันทำการตามปฏิทินบริษัทตั้งแต่สร้างจนจบ รวมช่วงรอ/พัก; (5) SLA แสดง **วันเวลาที่ครบ/เริ่มเกิน** แทน “เหลืออีกกี่วัน” เพราะวันทำการที่เหลือต้องใช้ปฏิทินของงานนั้นซึ่งไม่อยู่ในข้อมูลการ์ด; (6) ตาราง ≥1280px ต่ำกว่านั้นใช้การ์ดเดิม คำสั่งชุดเดียวกับบอร์ด (U04); (7) คนนอกทีมเห็น ชื่องาน/เลข/หัวข้อ/สถานที่/สถานะ/วันที่เปิด ไม่เห็น PIC, SLA, ฝ่ายที่รอ หรือลิงก์เข้างาน. **ยังไม่ทำ:** ให้ Admin เลือกหมวด/หัวข้ออื่นมาแสดงในหน้านี้ (Pivot §4), quick-create (U05), ปุ่มเปิด Trello (ช่วง Y), SLA สำหรับ viewer (U07/FU-63) | ผู้ใช้สั่ง “ทำ M03 ต่อได้เลย” 23 ธ.ค. 2569; ทีมแก้ได้ถ้าต้องการแบบอื่น |
| `D-TP-58` | **รายละเอียดช่าง (M05)** — รายละเอียดที่ผู้ทำเลือกตาม `D-TP-51/54`: (1) ใช้กับงานเปิดหัวข้อ #ซ่อมบำรุง เท่านั้น คำสั่งเดียว `set_repair_details` ส่งข้อมูลทั้งชุดตามที่ควรเป็น ช่องที่ไม่ส่ง = ว่าง; ไม่มีช่องบังคับ; (2) เก็บที่เดียวใน `gm_request_details/{id}` (Rules: GM อ่านเท่านั้น); สรุปของบอร์ด GM มีแค่ประเภทกับ “มีรายละเอียดแล้ว”; `gm_history` บันทึกชื่อช่องที่เปลี่ยน ไม่บันทึกค่า; (3) การแก้รายละเอียดไม่แจ้งใคร ไม่ขึ้นในประวัติที่ผู้ขออ่านได้ ไม่ทำให้มีจุด “มีอัปเดตใหม่” และไม่เริ่มนับงานค้างใหม่; (4) **สถานที่** ใช้ `location_id` ของงาน จึงเห็นได้เท่ากับสถานที่ของงานตามเดิม การเปลี่ยนอยู่ในประวัติปกติ; เลือกได้เฉพาะสถานที่ที่เปิดใช้ แต่งานที่อยู่สถานที่ซึ่งปิดไปแล้วแก้ช่องอื่นได้; (5) ป้าย “รอรายละเอียดช่าง” ขึ้นจนกว่าจะกรอกประเภท/อาการ/จุด/ชื่อ/เบอร์ อย่างน้อยหนึ่งช่อง (สถานที่อย่างเดียวไม่นับ) และหายเมื่องานจบ; (6) ระบบเสนอประเภทจากคำในชื่องาน ต้องกดใช้เอง; (7) GM สองคนแก้พร้อมกัน: ช่องที่เราไม่ได้แตะใช้ค่าล่าสุด ช่องที่ชนกันคงสิ่งที่พิมพ์ไว้และแสดงค่าของอีกคนก่อนให้บันทึกทับ; (8) เบอร์ต้องเป็นตัวเลข/เครื่องหมายเบอร์โทร รับ “ต่อ 12” ได้. **ข้อจำกัด:** ระบบกันได้เฉพาะช่องของตัวเอง ถ้ามีคนพิมพ์ชื่อหรือเบอร์ช่างลงในชื่องานหรือผลการทำงาน ข้อความนั้นยังเห็นได้ตามสิทธิ์ของช่องนั้น | ผู้ใช้สั่ง “ทำ M05 ต่อได้เลย” 23 ธ.ค. 2569; ทีมแก้ได้ถ้าต้องการแบบอื่น |
| `D-TP-59` | **จ่ายงาน / โอนงาน (U10)** — รายละเอียดที่ผู้ทำเลือกตาม `D-TP-52/54`: (1) งานมี `assignee_id` (เจ้าของหลัก) เหมือนเดิม และ `handler_id` (ผู้รับงานต่อ) ได้อีกหนึ่งคน ต้องเป็น GM ที่ใช้งานอยู่และไม่ใช่คนเดียวกัน; คำสั่งใหม่ `delegate_request` = จ่ายงาน/เปลี่ยนคน/เอาออก ส่วน `assign_request` = โอนงาน (เปลี่ยนเจ้าของหลัก; โอนให้ผู้รับงานต่อ = เหลือคนนั้นคนเดียว; โอนให้คนอื่น ผู้รับงานต่อยังอยู่); (2) งานที่ยังไม่มีผู้รับผิดชอบต้องเลือกเจ้าของหลักก่อน จ่ายงานไม่ได้; (3) “ของฉัน”, ตัวกรองตามคน, มุมมองตามคน และ “กำลังทำตอนนี้” นับทั้งสองคน (มุมมองตามคนงานเดียวจึงอยู่สองกลุ่ม แต่ยอดรวมนับงานเดียว); ผู้รับงานต่อกดรับงานได้โดยไม่กลายเป็นเจ้าของหลัก; (4) ใครปิดหรือยกเลิกก็จบทั้งงาน และระบบแจ้งอีกคน; “ยังไม่เรียบร้อย” และ “ฝ่ายที่รอตอบแล้ว” แจ้งทั้งสองคน; (5) จ่ายงานแจ้งผู้รับงานต่อ, เจ้าของหลัก (ถ้าคนอื่นเป็นคนกด) และคนเดิมที่ถูกเปลี่ยน ไม่แจ้งคนกดและไม่แจ้งผู้ขอ; (6) สถานะและ SLA ไม่เปลี่ยน นับเป็นความคืบหน้าของ GM เหมือนมอบหมาย (`D-TP-50`); (7) **ชื่อผู้รับงานต่อเห็นเฉพาะทีม GM** (`gm_request_summaries`, `gm_request_details`, `gm_history`) ผู้ขอและ viewer เห็นเจ้าของหลักคนเดียว — แต่ถ้าผู้รับงานต่อกดคำสั่งเอง (รับ/เสร็จ ฯลฯ) ประวัติของงานบันทึกคนกดตามเดิมเหมือน GM ทุกคน; (8) บัญชีถูกปิดหรือเลิกเป็น GM (`D-A10-2`): เจ้าของหลักหาย → ผู้รับงานต่อเป็นเจ้าของหลักแทนและงานเดินต่อ; ผู้รับงานต่อหาย → เหลือเจ้าของหลัก; แจ้งเฉพาะคนที่ยังอยู่ และจำนวนงานค้างของบัญชีนับทั้งสองแบบ. การ์ด Trello ต่อบอร์ดและกติกางานลับของ `D-TP-52` ยังเป็นของ Y02 | ผู้ใช้สั่ง “ทำ U10 ต่อได้เลย” 23 ธ.ค. 2569; ทีมแก้ได้ถ้าต้องการแบบอื่น |
| `D-TP-60` | **ทะเบียนช่าง (M06)** — Q-TP-17 ตามที่เสนอ + รายละเอียดที่ผู้ทำเลือก: (1) เก็บใน `technicians/{id}` ทีม GM อ่านอย่างเดียวตาม Rules เขียนผ่าน API (`POST /api/gm/technicians`: `save_technician`, `set_technician_active`, `delete_technician`) GM ทุกคนทำได้; บังคับเฉพาะชื่อ; ลิงก์รับเฉพาะ http/https; (2) ไม่เกิน **200 รายการ** (อ่านครั้งเดียวทั้งทะเบียน ไม่ใช่ listener); ชื่อและเบอร์ซ้ำกันทั้งคู่ = ไม่รับ ชื่อซ้ำแต่คนละเบอร์รับได้; (3) งานเก็บแค่ **ID ของช่าง** (`technician_id`) ชื่อ/เบอร์อ่านจากทะเบียนตอนเปิด แก้เบอร์ที่เดียวทุกงานเห็นค่าใหม่; เลือกจากทะเบียนแล้วพิมพ์ชื่อ/เบอร์ซ้ำในงานเดียวกันไม่ได้; (4) ช่างที่ **ปิดใช้** ไม่ขึ้นให้เลือกใหม่ (API ปฏิเสธด้วย) งานที่เลือกไว้แล้วยังเห็น; (5) **ลบ** = หายถาวร งานเดิมขึ้นว่า “ช่างที่ลบออกจากทะเบียนแล้ว” ไม่มีชื่อ/เบอร์ค้าง; ถามยืนยันก่อน และไม่บันทึกชื่อไว้ใน log หรือประวัติคำสั่ง; (6) **ชื่อ/เบอร์ที่พิมพ์ในงาน** ลบเองเมื่อครบ 90 วันตามปฏิทินหลังงานปิดหรือยกเลิก (งานที่เสร็จแต่รอผู้ขอยืนยันยังไม่เริ่มนับ) โดยงาน `typed_contact_purge` ใน tick เดิม ตรวจงานล่าสุดก่อนลบ: เปิดงานกลับ = ไม่ลบ ปิดอีกครั้งนับใหม่; ประเภท/อาการ/จุดยังอยู่ และไม่ขึ้นเป็นความเคลื่อนไหวของงาน; (7) GM สองคนแก้พร้อมกัน: แบบเดียวกับ `D-TP-58` (7) และในงาน ช่าง/ชื่อ/เบอร์ถือเป็นคำตอบเดียว ชื่อของคนหนึ่งจะไม่ไปจับคู่กับเบอร์ของอีกคน; (8) “เก็บเข้าทะเบียนช่าง” ในงานบันทึกช่างทันที แต่งานเองต้องกดบันทึกตามเดิม. ข้อจำกัดเดิมของ `D-TP-58` ยังใช้: ชื่อ/เบอร์ที่พิมพ์ลงในชื่องาน ผลการทำงาน หรือช่องอาการ/จุดที่เสีย ระบบไม่ลบให้ | ผู้ใช้ยืนยัน 23 ธ.ค. 2569; ทีมแก้รายละเอียดได้ถ้าต้องการแบบอื่น |
| `D-TP-61` | **สร้างงาน GM แบบเร็ว (U05)** — รายละเอียดที่ผู้ทำเลือกตาม A21/design v3 A6: (1) เป็นหน้าต่างทับหน้าที่ GM อยู่ ปิดแล้วกลับหน้าเดิม เปิดด้วย URL ตรงได้หน้าต่างทับบอร์ด; (2) บังคับแค่ชื่องาน หมวด และคำตอบว่า **ลับหรือไม่** ซึ่งไม่มีค่าเริ่มต้น (D-S04-3) หัวข้อไม่บังคับ เลือกหัวข้อก่อนระบบเติมหมวดให้; (3) ก่อนสร้าง ฟอร์มบอกว่าใครจะเห็นงานนี้ตามกฎเดียวกับ projection (`publicDisclosure`, D-TP-35); (4) `create_gm_task` รับ `location_id` (ต้องเปิดใช้), `assignee_id` (ไม่เลือก = ผู้สร้าง, D-S07-2) และ `handler_id` (คนละคนกับเจ้าของ) ทั้งคู่ต้องเป็น GM ที่ใช้งานอยู่ คนที่ลาเลือกได้และระบบบอก (D-S07-4); ผู้รับงานต่อเห็นเฉพาะทีม GM; (5) แจ้งคนละหนึ่งข้อความ: เจ้าของ “มอบหมายให้คุณ” ผู้รับงานต่อ “จ่ายงานให้คุณ” ไม่แจ้งผู้สร้าง; (6) งานลับที่มีผู้เกี่ยวข้องต้องติ๊กยืนยันให้สิทธิ์ และเปลี่ยนรายชื่อแล้วต้องยืนยันใหม่; (7) สร้างงานซ่อมบำรุงแล้วใส่รายละเอียดช่างต่อได้ทันที; (8) ป้าย “สร้างงาน GM / เปิดแทน” เป็น “สร้างงาน GM” เพราะการเปิดแทนผู้ขอปิดอยู่ (`D-TP-18`) ([U05](../sessions/U05.md)) | ผู้ทำเลือกตามสเปก 23 ธ.ค. 2569; ทีมแก้รายละเอียดได้ถ้าต้องการแบบอื่น |
| `D-TP-62` | **หน้ารายละเอียดงาน (U06)** — รายละเอียดที่ผู้ทำเลือกตาม UI-07/design v3 A4: (1) ทั้งหน้ามาจาก `GET /api/requests/{id}/page` ที่ตัดข้อมูลตามสิทธิ์ที่ server และตอบเป็นชื่อ ไม่มี ID/อีเมล: ทีม GM ได้ครบรวมผู้รับงานต่อ ช่วงพัก `gm_history` และผลการแจ้ง Slack; ผู้ขอ/ผู้เกี่ยวข้องที่มีสิทธิ์ได้รายละเอียด คอมเมนต์ ประวัติ ช่วงรอ; คนอื่นได้ข้อมูลสรุปเฉพาะงานที่เปิดชื่อได้ (D-TP-35) นอกนั้นตอบเหมือนไม่มีงานนั้น; (2) หน้าของ GM ฟัง `gm_request_summaries/{id}` เอกสารเดียว แล้วโหลดหน้าใหม่เมื่องานเปลี่ยน คนนอกทีมไม่มี listener โหลดเมื่อเปิด/กลับมาที่หน้า/บันทึก; (3) คอมเมนต์ (`add_comment`) ไม่เกิน 2,000 ตัวอักษร เขียนได้ทุกสถานะ แก้/ลบไม่ได้ ไม่ส่งข้อความแจ้ง ไม่เปลี่ยน `revision` (sheet ที่ GM อื่นเปิดค้างไม่ชน) ของ GM นับเป็นการขยับงานตาม FU-02 ของคนนอกทีมไม่นับ แต่ขึ้น “มีอัปเดตใหม่” ให้ GM; (4) “มีอัปเดตใหม่” ดับแยกต่อ GM เก็บใน `gm_seen/{person}/requests/{id}` ผ่าน API เท่านั้น บอร์ดอ่านครั้งเดียวต่อการเปิด; (5) ยกเลิก เปิดกลับ และประสานงานแล้วต้องมีข้อความ เหตุผลยกเลิก/เปิดกลับเห็นทุกคนที่อ่านงานได้ เหตุผลพักและบันทึกประสานงานเห็นเฉพาะทีม GM; (6) แสดงล่าสุดอย่างละ 50 ขอเพิ่มได้ถึง 200; (7) กลับไปบอร์ดได้คำค้นและตำแหน่งเดิม จำในหน่วยความจำของแท็บเท่านั้น คำค้นยังไม่เก็บลงเครื่องตาม D-TP-48 ([U06](../sessions/U06.md)) | ผู้ทำเลือกตามสเปก 23 ธ.ค. 2569; ทีมแก้รายละเอียดได้ถ้าต้องการแบบอื่น |
| `D-TP-63` | **หน้า Admin ทะเบียน Trello (U09)** — รายละเอียดที่ผู้ทำเลือกตาม FU-64: (1) ผู้ดูแลเลือก**ไฟล์ JSON ที่ export จากบอร์ด**เพื่อเติม ID แทนการพิมพ์; ไฟล์ถูกอ่านในเบราว์เซอร์เท่านั้น ใช้เฉพาะ ID/ชื่อบอร์ด, label และสมาชิก ไม่ส่งไฟล์และไม่เก็บ พิมพ์ ID เองได้เสมอ; (2) ชื่อ label ใช้**เสนอ**เท่านั้น: เติมให้เมื่อชื่อตรงและมีตัวเดียวบนบอร์ด ที่ขาด/ซ้ำ/เปลี่ยนชื่อ/ถูกลบต้องเลือกเอง ผู้ดูแลเห็นรายการที่จะเปลี่ยนก่อนยืนยัน และระบบบันทึกเฉพาะ ID (`D-TP-13` เดิม); (3) สมาชิก Trello ไม่เดาจากชื่อ; (4) เพิ่มคำสั่ง `rename_board`; บันทึก label map หรือเจ้าของบอร์ดที่อ่านก่อนคนอื่นแก้ = 409 `BOARD_CHANGED` ค่าที่กรอกไว้ยังอยู่; (5) “รอยืนยัน” = ผู้เกี่ยวข้องของงานลับที่ยังเปิด ซึ่งไม่มี grant และไม่ใช่ทีม GM คำนวณจากค่าปัจจุบัน จึงรวมคนที่ทีม GM ตั้งใจไม่ให้อ่านด้วย หน้าจอบอกตรง ๆ และไม่ติ๊กใครไว้ก่อน; ให้สิทธิ์ผ่าน `add_related_persons` เดิม (`D-TP-29`, C3); ดูงานลับที่เปิดอยู่ไม่เกิน 200 งานต่อครั้งและบอกเมื่อเกิน; (6) อ่านและเขียน GM Admin เท่านั้นเหมือน `D-TP-45` | ผู้ใช้สั่งเริ่ม U09 23 ธ.ค. 2569 |
| `D-TP-64` | **แปลงการ์ด Trello ↔ งาน (Y01)** — รายละเอียดที่ผู้ทำเลือกตาม §3 และ `D-TP-5/10/13/28/29/51/52`: (1) การ์ดไม่มีหมวดและไม่มีหัวข้อ = ไม่ซิงก์ ไม่เก็บอะไรจากการ์ดเลย; ไม่มีหมวดแต่มีหลายหัวข้อ, ผิดกติกาข้ออื่น, ไม่มีชื่อ หรือการ์ดของงานที่ซิงก์แล้วถูกเอาหมวดออก = “ยังไม่ระบุประเภท” พร้อมเหตุผลทุกข้อ; (2) **member ที่ยังไม่ผูกกับใคร ไม่ทำให้การ์ดหยุดซิงก์**: งานเดินต่อ คนนั้นไม่ได้สิทธิ์อะไร และขึ้นรายการให้ผู้ดูแลผูก (§3 เดิมรวมไว้ในกล่อง “ยังไม่ระบุประเภท”); (3) เจ้าของหลักคงเดิมตราบที่ยังอยู่บนการ์ด ไม่ว่าลำดับใด; ถูกเอาออก = GM ที่เพิ่งเพิ่มเข้ามา ไม่มีก็ผู้รับงานต่อ ไม่มีก็ GM คนแรกที่เหลือ (“คนแรก” ของ `D-TP-10` ใช้กับงานที่ยังไม่มีเจ้าของ); (4) OSS เขียนเฉพาะส่วนของตัวเอง: label ที่ทีมสร้างเอง, member ที่ยังไม่ผูก, due date และ list อยู่ตามเดิม; label ที่บอร์ดยังไม่มีไม่นับเป็นความต่าง; (5) **`ลับ` ที่อยู่บนการ์ด OSS ไม่เอาออกเอง** เว้นแต่ GM Admin ปลดงานลับใน OSS; (6) การ์ดใหม่ของงานลับมีแค่ “งานภายใน {เลขงาน}” กับลิงก์ ไม่ส่งชื่อจริงและรายละเอียด จนกว่าจะตอบ Q-TP-18; (7) กันวนลูปด้วยการเทียบการ์ดกับงาน (เหมือนกัน = ไม่เขียน) เป็นหลัก; บรรทัดลิงก์ OSS ท้ายคำอธิบายใช้หาการ์ดที่สร้างแล้วแต่คำตอบหาย ไม่ใช้ตัดสินว่าการ์ดไหนเป็นของงานไหน เพราะการ์ดที่ถูกคัดลอกมีบรรทัดนี้ด้วย; (8) `set_request_labels` รับหมวดด้วย (ไม่ส่ง = หมวดเดิม) เปลี่ยนแล้วสิ่งที่คนนอกทีมเห็นเปลี่ยนตามหมวดใหม่ใน transaction เดียวกัน | build plan 2.3 แถว Y01; ข้อ (2), (3), (5), (6) เป็นค่าที่ปลอดภัยกว่าที่ผู้ทำเลือก แก้ได้ก่อน Y02/Y03 |
