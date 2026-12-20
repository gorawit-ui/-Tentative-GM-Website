# A00 — ลำดับงานด่าน A ที่แนะนำ

วันที่ 7 ต.ค. 2569 · ที่มา: [SESSION-TASKS](../SESSION-TASKS.md) ด่าน A, [WEEK-0](../WEEK-0.md), [FOLLOW-UPS](../FOLLOW-UPS.md) · สถานะ gate: S10–S12 ผ่านแล้ว (UI เริ่มได้)

หลัก: ทำ task ที่ทำได้บน emulator ด้วยข้อมูลสังเคราะห์ก่อน (ไม่ต้องรอ W0) แล้วจึงทำงานที่ต้องใช้ค่าจริงของบริษัท; งานที่ติด W0 ยังเขียนโค้ด/test ได้ แต่ “ปิด” ได้เมื่อได้คำตอบ W0 ตามหลักฐานในตาราง WEEK-0

## W0 ที่ด่าน A ต้องใช้

| W0 | Block ด่าน A? | กระทบ task |
|---|---|---|
| `P7-INFRA-01` deploy pipeline, project IDs, domain/DNS, region, bucket, IAM | ใช่ สำหรับ cloud deploy/pilot | A26, A27; A11 (domain ของ QR ต้องยืนยันก่อนพิมพ์), FU-16 (สิทธิ์เซ็น URL) |
| `P7-ADMIN-01` รายชื่อ `@tdfb.co` CSV + role | ใช่ (people/ACL ที่เชื่อถือได้) | A10 (ข้อมูลจริง), A27; A01/A21 ใช้ชื่อจาก `people` |
| `P7-ADMIN-02` mailbox กลาง / Gmail | ไม่ (adapter disabled) | A08 ส่ง sandbox จริงได้หลังอนุมัติ; A24 degraded mode |
| `P7-ADMIN-03` Slack app / IDs | ไม่ (disabled/ในแอป) | A07 ส่ง sandbox จริงได้หลังอนุมัติ; A24 |
| `P7-ADMIN-04` วันหยุด, FAQ/contact, default owner/types, GM roles | ใช่เฉพาะ calendar จริง, people/roles, FAQ/contact | A01/A05 (calendar + default owner จริงก่อน pilot), A11 (ลงวันหยุดจริง), A23 (FAQ/contact), A27 |

## ลำดับที่แนะนำ

| ลำดับ | Task | Depends | ทำบน emulator ได้เลย? | ติด W0 | ติด follow-up |
|---|---|---|---|---|---|
| 1 | **A01** API auth + create persistence/outbox | S12 | ได้ (ทำใน session นี้) | ค่า calendar/default owner จริงจาก P7-ADMIN-04 ก่อน pilot | FU-16 (ต่อ HTTP — ทำแล้วใน A01; สิทธิ์ IAM เซ็น URL รอ P7-INFRA-01) |
| 2 | A02 worker queue / tick lease / retry | A01 | ได้ (ทำแล้ว) | — | FU-01 (ย้าย pipeline เป็น module ร่วม ก่อน B15); FU-20 ส่วน tick ปิดแล้ว |
| 3 | A03 lifecycle persistence / revision | A01 | ได้ (ทำแล้ว รวม auto-close job) | — | FU-04 (assign), FU-02 (คอมเมนต์ GM = ความคืบหน้า) |
| 4 | A06 unread / pending confirms / delivery badge | A01, S12 | ได้ (ทำแล้ว) | — | FU-08 ปิดแล้ว; FU-23 ส่วน badge ทำแล้ว |
| 5 | A04 waiting / follow / response + history | A03, A02 | ได้ (ทำแล้ว) | — | FU-12, FU-09, FU-26 ปิดแล้ว; ใหม่ FU-30 (เวลาเตือนจาก settings), FU-31 (คู่ชื่อฝ่ายที่รอ) |
| 6 | A05 stale / auto-close / presence tick | A02, A03 | ได้ (ทำแล้ว) | P7-ADMIN-04 วันหยุดจริงก่อน pilot | stale ใช้ปฏิทินบริษัทปัจจุบัน (FU-27 เหลือ snapshot สำหรับ B01); ใหม่ FU-32 (หน้าแก้ปฏิทิน A11) |
| 7 | A07 Slack outbound (disabled/local mode) | A01, A02 | ได้ (ทำแล้ว: adapter + test กับ Slack ปลอม; runtime ยัง local/disabled) | P7-ADMIN-03 สำหรับ sandbox จริง | FU-17; FU-32 ปิด (D-A05-3); ใหม่ FU-33 (ต่อ Slack จริง + sandbox allowlist) |
| 8 | A08 Gmail outbound (disabled/local mode) | A01, A02 | ได้ (ทำแล้ว: adapter + test กับ Gmail ปลอม, เพดานของแอป, dev sandbox D-A07-8; runtime ยัง local/disabled) | P7-ADMIN-02 สำหรับ sandbox จริง | FU-17; ใหม่ FU-34 (ต่อ Gmail จริง), FU-35 (ช่องหมายเหตุตอนเข้ารอ), FU-36 (หน้าจอใช้ `formatThaiDateTime`) |
| 9 | A09 Google login / 4 roles / route shell | S12, A01 | ได้ (ทำแล้ว: Auth emulator; เว็บรับเฉพาะ `demo-*` จนถึง P7-INFRA-01) | P7-INFRA-01 สำหรับ project จริง (FU-37) | FU-36 บางส่วน (หน้าแรก + test ห้ามจัดรูปแบบวันที่เอง); ใหม่ FU-37 (config จริง), FU-38 (ผูกบัญชี login แรก → A10), FU-39 (แก้ช่องทางติดต่อก่อน login → A23), FU-40 (bundle) |
| 10 | A11 locations / areas / QR / company calendar (Admin) | A09 | ได้ (ทำแล้ว: ข้อมูลสังเคราะห์, emulator) | P7-ADMIN-04 วันหยุดจริง; P7-INFRA-01 domain ก่อนพิมพ์ QR (FU-42) | ปิด FU-25 (หน้าสุขภาพระบบ), FU-30 (เวลาส่งการเตือน); ใหม่ FU-42 (โดเมน prod ก่อนพิมพ์ QR), FU-43 (`/q/:qr_id` + catalog → A12), FU-44 (ช่วงเวลา outbox) |
| 11 | A10 Admin people CSV / roles | A09 | ได้ (ทำแล้ว: CSV สังเคราะห์, emulator) | P7-ADMIN-01 CSV จริง (encoding/คอลัมน์ Q-A10-3) | ปิด FU-10, FU-11, FU-38, FU-44 (D-A11-6); ใหม่ FU-45 (แถบแดงหน้าแรก GM → A23), FU-46 (role ↔ routing) |
| 12 | A12 public QR landing + repair step 1–3 | A09, A11 | ได้ (ทำแล้ว: emulator) | — | ปิด FU-19, FU-43, FU-46 (D-A10-1); FU-21 ทำตอนเปิดฟอร์ม เหลือตอนส่ง (A14) |
| 13 | A13 duplicate watch backend + interstitial | A12, A01 | ได้ (ทำแล้ว: emulator) | — | contribution หมายเหตุ (FU-15 รูป → A15); FU-49 recheck ตอนส่ง → A14 |
| 14 | A14 repair step 4 + submission/retry/title | A12, A13 | ได้ (ทำแล้ว: emulator) | — | ปิด FU-47, FU-49, FU-21 ส่วนแจ้งซ่อม; FU-50 (จุดฝั่ง GM) → A18 |
| 15 | A15 photo compression / picker / progress | A14, S12 | ได้ | — | FU-14, FU-15, FU-18 |
| 16 | A16 my requests / related summary / unread UI | A09, A03, A06 | ได้ | — | FU-08 |
| 17 | A17 details / comments / history | A16, A15 | ได้ | — | FU-02, FU-15, FU-23 (ตารางผลการส่ง + ส่งอีกครั้ง), FU-29 (ติดต่อผู้ขอแล้ว) |
| 18 | A18 mobile GM board | A09, A03, S09 | ได้ | — | FU-13, FU-04 |
| 19 | A19 desktop Kanban / bounded listeners | A18 | ได้ | — | FU-13 |
| 20 | A21 GM create cross-team + on-behalf | A09, A01, A04 | ได้ | P7-ADMIN-04 default owner/types จริงก่อน pilot | FU-06, FU-21 |
| 21 | A20 card actions + waiting sheet | A18, A03, A04 | ได้ | — | FU-04, FU-06, FU-31, FU-35 (API ของ FU-12/FU-09 และ preview ทำแล้วใน A04) |
| 22 | A22 waiting-party response UI | A17, A04 | ได้ | — | — |
| 23 | A23 home focus / presence / contact FAQ **+ กล่องสรุป GM จากข้อมูลที่มี** (D-SC-14) | A09, A06, S07 | ได้ (FAQ สังเคราะห์) | P7-ADMIN-04 FAQ/contact จริง | FU-28 (`gm_profile_summaries`), FU-45 (แถบแดง), FU-50 (จุดฝั่ง GM) |
| 24 | A24 notification degraded mode + privacy transitions E2E | A19, A23, A02 | ได้ (Slack/Gmail disabled) | P7-ADMIN-02/03 สำหรับกรณีอนุมัติแล้วจริง | FU-09 |
| 25 | A25 mobile/a11y/regression gate | A15, A20, A22, A24 | ได้ | — | — |
| 26 | A26 dev staging / pilot rehearsal | A25, A05, A10, A11 | **ไม่ได้** (cloud) | **P7-INFRA-01** | FU-16 (IAM), FU-17, FU-20 (Cloud Tasks client), FU-22 (checklist settings/ปฏิทิน), FU-24 (worker IAM/Scheduler/indexes) |
| 27 | A27 pilot approval / onboarding | A26 + W0 A blockers | **ไม่ได้** | **P7-INFRA-01, P7-ADMIN-01, P7-ADMIN-04** | ปิด follow-up ด่าน A ทั้งหมด; checklist ก่อน pilot FU-22 (tick ≤ 30 นาที, Cloud Tasks ต่อแล้ว) |

หมายเหตุ

- A07/A08 ทำส่วน disabled/local mode และ outbox state ได้ทันที (ไม่ส่งจริง ไม่แจ้งคนจริง) ส่วนการส่ง sandbox รอ P7-ADMIN-02/03 — ไม่ขวางด่าน A ตาม WEEK-0
- A11 ก่อน A10: QR/สถานที่/ปฏิทินเป็นข้อมูลที่ A12 ต้องใช้; รายชื่อพนักงานจริง (A10) ปิดได้เมื่อได้ CSV จาก P7-ADMIN-01
- A21 ย้ายมาก่อน A20 เพราะการสร้างงาน GM ใช้คำสั่งที่ A01 ทำไว้แล้ว และ A20 ต้องใช้ FU-04 (FU-12 ทำแล้วใน A04)
- งานที่ต้องใช้ค่าจริงของบริษัท (วันหยุด, default owner, GM roles, FAQ) ใช้ข้อมูลสังเคราะห์ที่ติดป้ายชัดใน dev/emulator และห้ามอนุมานวันหยุดจาก fixture (P7-ADMIN-04)

## Scope Addendum พ.ย. 2569 — ผลต่อแผน (3 พ.ย. 2569)

ที่มา [Scope-Addendum-2026-11](../spec/Scope-Addendum-2026-11.md) (`D-SC-1` ถึง `D-SC-14`, คำถาม Q-SC-1 ถึง Q-SC-16)

- **ด่าน A คงเดิม** ยกเว้น A23 ที่เพิ่มกล่องสรุปสำหรับ GM เฉพาะข้อมูลที่มีอยู่แล้ว (แจ้งซ่อมค้าง, รอผู้อื่น, ยังไม่มอบหมาย, ไม่ขยับ) — ลำดับงาน A ไม่เปลี่ยน
- **ด่าน B**: B14–B24 เขียนใหม่ให้ครอบงานตามรอบ 3 แบบ (รวม task ต่ออายุเดิม) และเพิ่ม B27–B35 ใน [SESSION-TASKS](../SESSION-TASKS.md); ลำดับที่แนะนำในส่วนงานตามรอบ: B14 → B27 → B15 → B16 → B17 → B28 → B18 → B19 → B20 → B21 → B31 → B32 → B22 → B29 → B30 → B23 → B24 → B33 → B34 → B35 (ท้ายสุด)
- task ที่ต้องรอคำตอบก่อนปิด: B14 (Q-SC-3, Q-SC-6, Q-SC-7, Q-SC-8), B15 (Q-SC-9, Q-SC-10), B16 (Q-SC-1, Q-SC-2, Q-SC-12), B17 (Q-SC-13), B27 (Q-SC-14), B29 (Q-SC-15), B33 (Q-SC-16), B34 (Q-SC-4)
- **รอยืนยันย้าย Phase 2** (ยังอยู่ในแผน ไม่ลบ): B10 ฟอร์มขอ/ส่งเอกสาร, B12 ประกาศ, B13 PWA, T01–T03 Trello (Q-SC-5)
- จำนวน session ด่าน B: เดิม 26 → **35** (ถ้าย้าย B10/B12/B13 → 32); Build Plan เดิมวาง 26 sessions ใน W8–W11 — ส่วนที่เพิ่มต้องให้ GM Admin/Tim ตัดสิน capacity หรือขอบเขต (Part 7 §7.3)


## Trello Pivot ธ.ค. 2569 — ผลต่อแผน (19 ธ.ค. 2569)

ที่มา: GM OSS Brief (19 ธ.ค. 2569) → [Trello-Pivot-2026-12](../spec/Trello-Pivot-2026-12.md), `D-TP-1`–`D-TP-15` ใน [DECISIONS](../spec/DECISIONS.md)

- **รอบนี้ทำ brief ขั้น 2.1 เท่านั้น** (เอกสาร): ไม่แก้โค้ด, ไม่แก้ CLAUDE.md (Q-TP-8), ไม่ลบ task เดิม
- **หยุดไว้**: A15, A16, A17, A22 และการต่อยอดฟอร์มแจ้งซ่อม/QR (FU-51, FU-42) จนกว่าจะตอบ D3 / D13; A12–A14 ทำแล้ว รอ D3 ว่าตัดหรือปิดหลัง feature flag
- **ทำได้โดยไม่รอ**: งานที่ไม่ขึ้นกับฟอร์ม/requester เช่น domain สถานะ `on_hold` และ SLA หัวข้อ × priority ใน `packages/domain`/`packages/time` (test-first) — เริ่มหลังตอบ Q-TP-1 / Q-TP-5 / D2 เพราะกระทบ lifecycle
- **ลำดับถัดไป**: brief 2.2 (แก้โค้ดตาม §6 ของ Trello-Pivot) → 2.3 (แผน task ใหม่แทน A15–A27, B, T01–T03) → ช่วง 3 ซิงก์สองทาง; ทีม GM ทำ 0.1–0.4 (label master, bot, Inbox list) คู่ขนาน
- คำถามที่ขวางมากที่สุด: D2, D3, D11, D12, Q-TP-1, Q-TP-3 (สิทธิ์งานลับ — หยุดงานที่พึ่งข้อนี้ตาม CLAUDE.md), Q-TP-4, Q-TP-7

**อัปเดต 20 ธ.ค. 2569:** ตอบคำถามแล้ว `D-TP-16`–`D-TP-30` (CLAUDE.md บรรทัดเป้าหมายแก้แล้ว, เริ่มใช้ปี 2570) — **ปลดล็อก brief 2.2**: domain `on_hold` (พัก SLA), `priority`/`topic`/`source`, Complete = ปิด, การ์ดลับ Member = รอยืนยัน, feature flag ปิดฟอร์ม/QR — ทำแบบ test-first ได้เลย; ยังเปิด: D11 (ข้อเสนอ Trello-Pivot §8.1), Q-TP-7 (FU-52), Q-TP-12 (login ทีม GM), Q-TP-13 (กรอบเวลา priority กับ SLA)
