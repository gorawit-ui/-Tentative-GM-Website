# ACL matrix — ใครอ่าน/เขียนอะไรใน Firestore ได้ (client)

> ไฟล์นี้สร้างอัตโนมัติจาก `tests/rules/fixtures/acl-matrix.ts` ด้วย `npm run docs:acl-matrix` — ห้ามแก้ด้วยมือ; `tests/rules/fixtures/acl-matrix-doc.test.ts` ตรวจว่าเอกสารตรงกับ fixture เสมอ และ Rules tests (S10–S11) ใช้ fixture ชุดเดียวกัน

ที่มา: Part 6 §6.4/§6.5/§6.10, C3, C4, C6, U1, A2, D-S06-4, D-S08-4, D-S09-1 ถึง D-S09-8, D-ACL-1 ถึง D-ACL-7, D-S10-1 ถึง D-S10-5, D-S11-1 ถึง D-S11-3, S12

## หลักการ

- เอกสารนี้แสดง **เฉพาะสิ่งที่อนุญาต** ทุกอย่างที่ไม่อยู่ในเอกสาร = **ปฏิเสธ** (default deny) รวมถึง path ที่ไม่มีกติกา
- **การเขียนจาก client** (create / update / delete) ปฏิเสธทุก collection ทุก role — ทุกการเปลี่ยนแปลงผ่าน API ซึ่งตรวจสิทธิ์ด้วยกติกา domain ชุดเดียวกัน (Admin SDK ข้าม Rules)
- **อ่าน**: `get` = เปิด document หนึ่งรายการ, `list` = query ทั้ง collection โดยไม่กรอง (Rules ไม่กรองผลให้) และ**ต้องมี limit ไม่เกิน 200** ไม่มี limit หรือเกินถูกปฏิเสธทุก collection (D-S10-4) หน้า “ดูทั้งหมด” แบ่งหน้าละ 50
- บัญชีต้อง login ด้วย Google อีเมล @tdfb.co ที่ verified (ตรวจหลังแปลงเป็นตัวพิมพ์เล็ก TDFB.CO จึงเป็นโดเมนเดียวกัน ส่วนโดเมนหน้าตาคล้ายถูกปฏิเสธ, D-S10-5) และ `access/{uid}.enabled` = true; role อ่านจาก `access/{uid}` ไม่ใช่ custom claim
- ขนาด matrix: 16 role × 64 collection/path × 5 operation = 5120 ช่อง อนุญาต 261 ช่อง ที่เหลือปฏิเสธ

## สิทธิ์พื้นฐาน: ทุกบัญชีที่ใช้งานได้

บัญชีที่ใช้งานได้ (active) = `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `employee`, `viewer`, `viewer_related`, `viewer_unconfirmed`, `team_label_member`, `gm_staff`, `gm_admin` ทุกคนได้สิทธิ์ชุดนี้เหมือนกัน

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `viewer_jobs/{id} (งานที่เปิดชื่อได้)` | get, list | — | สรุปสำหรับคนนอกทีมของงานที่เปิดชื่อได้ (D-TP-35 `title`): ทุกบัญชีที่ใช้งานได้ (TP04, D-TP-44) |
| `viewer_jobs/{id} ของงานที่เห็นแค่จำนวน (ไม่มี document)` | list | — | งานที่เห็นแค่จำนวน (เช่น งานทรัพย์สินไม่มีหัวข้อ) ไม่มี document: เปิดด้วย ID ตรงถูกปฏิเสธทุก role (TP04); list collection ได้ตามแถวบน |
| `viewer_jobs/{id} ของงานลับ / #HR & Payroll (ไม่มี document)` | list | — | งานลับ/#HR & Payroll ไม่มี document: เปิดด้วย ID ตรงถูกปฏิเสธทุก role (TP04) |
| `access/{uid ของตัวเอง}` | get | — | access ของตัวเองเท่านั้น (บัญชีที่ปิดใช้งานก็อ่านได้ เพื่อให้หน้าเว็บบอกว่าถูกปิด, D-S09-6) |
| `user_state/{person_id ของตัวเอง}/requests/{id}` | get, list | — | สถานะอ่านแล้วของตัวเองเท่านั้น |
| `locations/{id}` | get, list | — | ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4) |
| `areas/{id}` | get, list | — | ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4) |
| `qr_codes/{id}` | get, list | — | ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4) |
| `content_pages/{id}` | get, list | — | ติดต่อ GM/FAQ และประกาศ: ทุกบัญชีที่ใช้งานได้ (§6.4); spec ไม่มีสถานะฉบับร่าง/ยังไม่เผยแพร่ จึงไม่มีอะไรต้องซ่อน (D-ACL-4) |
| `announcements/{id}` | get, list | — | ติดต่อ GM/FAQ และประกาศ: ทุกบัญชีที่ใช้งานได้ (§6.4); spec ไม่มีสถานะฉบับร่าง/ยังไม่เผยแพร่ จึงไม่มีอะไรต้องซ่อน (D-ACL-4) |

## ตาม role

### ผู้ขอของงานตัวอย่าง (`requester`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |

### related person ของงานตัวอย่าง และยืนยันสิทธิ์งานลับแล้ว (D-ACL-2) (`related_person`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |

### related person ที่ไม่ได้รับการยืนยันให้คงสิทธิ์ตอนติดธงลับ (D-ACL-2) (`related_unconfirmed`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |

### ผู้แจ้งเพิ่ม (watcher) อ่านได้เฉพาะสรุป (`watcher`)

ได้เฉพาะสิทธิ์พื้นฐาน ไม่มีอะไรเพิ่ม

### ผู้รับแจ้งของช่วงรอ (ถูกเพิ่มเป็น related ตาม C3) (`waiting_party`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |

### พนักงานทั่วไปที่ไม่เกี่ยวกับงาน (`employee`)

ได้เฉพาะสิทธิ์พื้นฐาน ไม่มีอะไรเพิ่ม

### Viewer ที่ไม่เกี่ยวกับงาน (`viewer`)

ได้เฉพาะสิทธิ์พื้นฐาน ไม่มีอะไรเพิ่ม

### Viewer ที่ถูกเพิ่มเป็น related ชัดเจน และยืนยันสิทธิ์งานลับแล้ว (Part 2 F05, C3, D-ACL-2) (`viewer_related`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |

### Viewer ที่เป็น related แต่ยังไม่ได้ยืนยันสิทธิ์งานลับ (D-ACL-2) (`viewer_unconfirmed`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `requests/{id} (งานไม่ลับ)` | get | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |

### คนในทีมที่ติด team_labels แต่ไม่ใช่ related (C4) (`team_label_member`)

ได้เฉพาะสิทธิ์พื้นฐาน ไม่มีอะไรเพิ่ม

### GM Staff (`gm_staff`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `request_summaries/{id} (งานไม่ลับ)` | get, list | — | สรุปเดิมของงานไม่ลับ (มีชื่องานทุกหมวด): GM เท่านั้นตั้งแต่ TP04 (D-TP-44); API ยังอ่านให้หน้าฟอร์มแจ้งซ่อม |
| `requests/{id} (งานไม่ลับ)` | get, list | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get, list | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |
| `request_summaries/{id} ของงานลับ (ไม่มี document)` | get, list | — | งานลับไม่มี document ที่นี่ เปิดแล้วไม่พบอะไร (กติกาเดียวกับ collection นี้) |
| `gm_request_summaries/{id}` | get, list | — | สรุปของ GM รวมงานลับ/stale: GM เท่านั้น |
| `gm_request_details/{id}` | get, list | — | รายชื่อ watcher, หมายเหตุธงลับ (D-S09-5) และรายละเอียดช่างรวมชื่อ/เบอร์ (M05, D-TP-51): GM เท่านั้น |
| `people_picker/{person_id}` | get, list | — | ชื่อ อีเมล และทีมสำหรับช่องเลือกคน: GM เท่านั้น เพราะช่องเลือกคนมีแค่ในงานของ GM (D-ACL-1) |
| `technicians/{technician_id}` | get, list | — | ทะเบียนช่าง (ชื่อ เบอร์ LINE): GM เท่านั้น เขียนผ่าน API (M06, Q-TP-17) |
| `gm_profiles/{person_id}` | get, list | — | สถานะที่อยู่ วันลา และงานที่ปักว่ากำลังทำของ GM แต่ละคน: GM เท่านั้น เขียนผ่าน API (U08, D-TP-69) |
| `board_counters/public` | get | — | ตัวเลข “งานภายใน X รายการ” (งานลับที่ยังเปิด, D-S09-4): GM เท่านั้นตั้งแต่ TP04 (D-TP-35 งานลับไม่นับแม้ในจำนวน); get document public เท่านั้น ไม่ list (D-ACL-3) |
| `renewal_items/{id}` | get, list | — | ทะเบียนต่ออายุ: GM เท่านั้น |
| `renewal_items/{id}/cycles/{cycle_id}` | get, list | — | รอบต่ออายุ: GM เท่านั้น |

### GM Admin (`gm_admin`)

สิทธิ์พื้นฐาน และเพิ่ม:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `request_summaries/{id} (งานไม่ลับ)` | get, list | — | สรุปเดิมของงานไม่ลับ (มีชื่องานทุกหมวด): GM เท่านั้นตั้งแต่ TP04 (D-TP-44); API ยังอ่านให้หน้าฟอร์มแจ้งซ่อม |
| `requests/{id} (งานไม่ลับ)` | get, list | — | รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM |
| `requests/{id} (งานลับ)` | get, list | — | รายละเอียดงานลับ: GM, ผู้ขอ และคนใน confidential_grant_ids เท่านั้น ทุก role (D-ACL-2) |
| `request_summaries/{id} ของงานลับ (ไม่มี document)` | get, list | — | งานลับไม่มี document ที่นี่ เปิดแล้วไม่พบอะไร (กติกาเดียวกับ collection นี้) |
| `gm_request_summaries/{id}` | get, list | — | สรุปของ GM รวมงานลับ/stale: GM เท่านั้น |
| `gm_request_details/{id}` | get, list | — | รายชื่อ watcher, หมายเหตุธงลับ (D-S09-5) และรายละเอียดช่างรวมชื่อ/เบอร์ (M05, D-TP-51): GM เท่านั้น |
| `people_picker/{person_id}` | get, list | — | ชื่อ อีเมล และทีมสำหรับช่องเลือกคน: GM เท่านั้น เพราะช่องเลือกคนมีแค่ในงานของ GM (D-ACL-1) |
| `technicians/{technician_id}` | get, list | — | ทะเบียนช่าง (ชื่อ เบอร์ LINE): GM เท่านั้น เขียนผ่าน API (M06, Q-TP-17) |
| `gm_profiles/{person_id}` | get, list | — | สถานะที่อยู่ วันลา และงานที่ปักว่ากำลังทำของ GM แต่ละคน: GM เท่านั้น เขียนผ่าน API (U08, D-TP-69) |
| `board_counters/public` | get | — | ตัวเลข “งานภายใน X รายการ” (งานลับที่ยังเปิด, D-S09-4): GM เท่านั้นตั้งแต่ TP04 (D-TP-35 งานลับไม่นับแม้ในจำนวน); get document public เท่านั้น ไม่ list (D-ACL-3) |
| `renewal_items/{id}` | get, list | — | ทะเบียนต่ออายุ: GM เท่านั้น |
| `renewal_items/{id}/cycles/{cycle_id}` | get, list | — | รอบต่ออายุ: GM เท่านั้น |

### บัญชีที่ปิดใช้งาน (เคยเป็น related และ GM) (`inactive`)

ไม่ได้สิทธิ์พื้นฐาน ได้เฉพาะ:

| Collection / path | อ่าน | เขียน | เงื่อนไข |
|---|---|---|---|
| `access/{uid ของตัวเอง}` | get | — | access ของตัวเองเท่านั้น (บัญชีที่ปิดใช้งานก็อ่านได้ เพื่อให้หน้าเว็บบอกว่าถูกปิด, D-S09-6) |

### บัญชีนอก @tdfb.co (แม้มี access document) (`outsider`)

ไม่มีสิทธิ์อ่านหรือเขียนอะไรเลย — ปฏิเสธทั้งหมด

### อีเมล @tdfb.co ที่ยังไม่ verified (`unverified`)

ไม่มีสิทธิ์อ่านหรือเขียนอะไรเลย — ปฏิเสธทั้งหมด

### ไม่ได้ login (`anonymous`)

ไม่มีสิทธิ์อ่านหรือเขียนอะไรเลย — ปฏิเสธทั้งหมด

## งานลับ — ใครเห็นอะไรได้บ้าง

งานลับไม่มี `request_summaries/{id}` เลย (C6, C11) คนทั่วไปเห็นเพียงตัวเลข “งานภายใน X รายการ” จาก `board_counters/public` ซึ่งนับเฉพาะงานลับที่ยังเปิด (D-S09-4) ไม่มีชื่อ เลขงาน หรือ ID

รายละเอียดงานลับอ่านได้เฉพาะ GM, ผู้ขอ และคนใน `confidential_grant_ids` — ทุก role ไม่ใช่แค่ Viewer (D-ACL-2) คนที่ถูกเพิ่มเป็น related ในงานลับพร้อมการยืนยันแยก (C3) ถูกบันทึกใน `confidential_grant_ids`; เมื่องานทั่วไปถูกติดธงลับภายหลัง GM ต้องยืนยันรายชื่อ related เดิมว่าจะคงสิทธิ์ใคร คนที่ไม่ได้รับการยืนยันยังอยู่ในรายชื่อ related แต่อ่านรายละเอียดไม่ได้

| Role | รายละเอียด `requests/{id}` | สรุปของ GM | รายชื่อ watcher / หมายเหตุธงลับ | ตัวเลข “งานภายใน” |
|---|---|---|---|---|
| ผู้ขอของงานตัวอย่าง (`requester`) | ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| related person ของงานตัวอย่าง และยืนยันสิทธิ์งานลับแล้ว (D-ACL-2) (`related_person`) | ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| related person ที่ไม่ได้รับการยืนยันให้คงสิทธิ์ตอนติดธงลับ (D-ACL-2) (`related_unconfirmed`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| ผู้แจ้งเพิ่ม (watcher) อ่านได้เฉพาะสรุป (`watcher`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| ผู้รับแจ้งของช่วงรอ (ถูกเพิ่มเป็น related ตาม C3) (`waiting_party`) | ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| พนักงานทั่วไปที่ไม่เกี่ยวกับงาน (`employee`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| Viewer ที่ไม่เกี่ยวกับงาน (`viewer`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| Viewer ที่ถูกเพิ่มเป็น related ชัดเจน และยืนยันสิทธิ์งานลับแล้ว (Part 2 F05, C3, D-ACL-2) (`viewer_related`) | ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| Viewer ที่เป็น related แต่ยังไม่ได้ยืนยันสิทธิ์งานลับ (D-ACL-2) (`viewer_unconfirmed`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| คนในทีมที่ติด team_labels แต่ไม่ใช่ related (C4) (`team_label_member`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| GM Staff (`gm_staff`) | ได้ | ได้ | ได้ | ได้ |
| GM Admin (`gm_admin`) | ได้ | ได้ | ได้ | ได้ |
| บัญชีที่ปิดใช้งาน (เคยเป็น related และ GM) (`inactive`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| บัญชีนอก @tdfb.co (แม้มี access document) (`outsider`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| อีเมล @tdfb.co ที่ยังไม่ verified (`unverified`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |
| ไม่ได้ login (`anonymous`) | ไม่ได้ | ไม่ได้ | ไม่ได้ | ไม่ได้ |

## Watcher — เห็นอะไรได้บ้าง

watcher คือคนที่กด “แจ้งปัญหาเดียวกัน” กับงานแจ้งซ่อมที่ไม่ลับ (U1) ได้เพียงสรุปสาธารณะ ไม่ได้สิทธิ์รายละเอียด

อ่านได้:

- `viewer_jobs/{id} (งานที่เปิดชื่อได้)` (get, list) — สรุปสำหรับคนนอกทีมของงานที่เปิดชื่อได้ (D-TP-35 `title`): ทุกบัญชีที่ใช้งานได้ (TP04, D-TP-44)
- `viewer_jobs/{id} ของงานที่เห็นแค่จำนวน (ไม่มี document)` (list) — งานที่เห็นแค่จำนวน (เช่น งานทรัพย์สินไม่มีหัวข้อ) ไม่มี document: เปิดด้วย ID ตรงถูกปฏิเสธทุก role (TP04); list collection ได้ตามแถวบน
- `viewer_jobs/{id} ของงานลับ / #HR & Payroll (ไม่มี document)` (list) — งานลับ/#HR & Payroll ไม่มี document: เปิดด้วย ID ตรงถูกปฏิเสธทุก role (TP04)
- `access/{uid ของตัวเอง}` (get) — access ของตัวเองเท่านั้น (บัญชีที่ปิดใช้งานก็อ่านได้ เพื่อให้หน้าเว็บบอกว่าถูกปิด, D-S09-6)
- `user_state/{person_id ของตัวเอง}/requests/{id}` (get, list) — สถานะอ่านแล้วของตัวเองเท่านั้น
- `locations/{id}` (get, list) — ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4)
- `areas/{id}` (get, list) — ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4)
- `qr_codes/{id}` (get, list) — ข้อมูลอ้างอิง: ทุกบัญชีที่ใช้งานได้ (§6.4)
- `content_pages/{id}` (get, list) — ติดต่อ GM/FAQ และประกาศ: ทุกบัญชีที่ใช้งานได้ (§6.4); spec ไม่มีสถานะฉบับร่าง/ยังไม่เผยแพร่ จึงไม่มีอะไรต้องซ่อน (D-ACL-4)
- `announcements/{id}` (get, list) — ติดต่อ GM/FAQ และประกาศ: ทุกบัญชีที่ใช้งานได้ (§6.4); spec ไม่มีสถานะฉบับร่าง/ยังไม่เผยแพร่ จึงไม่มีอะไรต้องซ่อน (D-ACL-4)

อ่านไม่ได้ (ตัวอย่างที่เกี่ยวกับงานที่ติดตาม):

- `requests/{id} (งานไม่ลับ)` — รายละเอียดงาน พร้อมคู่ person_id + display_name ของผู้สร้าง ผู้ขอ ผู้รับผิดชอบ และ related (D-S10-1, D-S11-1; ไม่มีรายชื่อ watcher/หมายเหตุธงลับ): GM, ผู้ขอ, related รวมฝ่ายที่รอ; ถอด related แล้วอ่านไม่ได้ทันที (FU-03); list ทั้ง collection ได้เฉพาะ GM
- `requests/{id}/history/{event_id}` — history ผ่าน API ตรวจ parent ACL เท่านั้น
- `requests/{id}/comments/{id}` — คอมเมนต์ผ่าน API เท่านั้น
- `gm_request_summaries/{id}` — สรุปของ GM รวมงานลับ/stale: GM เท่านั้น
- `gm_request_details/{id}` — รายชื่อ watcher, หมายเหตุธงลับ (D-S09-5) และรายละเอียดช่างรวมชื่อ/เบอร์ (M05, D-TP-51): GM เท่านั้น

จำนวน “มีผู้แจ้งเพิ่ม X คน” อยู่ใน `request_summaries/{id}` เป็นตัวเลข `watcher_count` เท่านั้น รายชื่อ watcher อยู่ใน `gm_request_details/{id}` ที่ GM อ่านได้คนเดียว (D-S09-5)

## Storage

รูปและไฟล์แนบเข้าถึงผ่าน API เท่านั้น (Part 6 §6.10, D-ACL-5):

- client อ่าน เขียน list หรือลบ object ใน Storage ผ่าน Firebase SDK ไม่ได้ทุก role (`infra/storage.rules` ปฏิเสธทั้งหมด) — ทดสอบใน Rules tests ทุก subject × ตัวอย่าง path
- bucket เป็น private และ uniform bucket-level access ไม่มี public ACL และไม่ใช้ Firebase download-token URL อายุยาว (§6.10)
- ดูรูป/ไฟล์: API ตรวจ ACL ปัจจุบันของงาน (หรือ contribution ของตัวเองสำหรับ watcher) ทุกครั้งที่ขอลิงก์ แล้วออก **signed URL แบบ GET เฉพาะ object นั้น อายุสั้น 5 นาที** (Part 6 §6.10, D-S10-3) เป็น bearer จนหมดอายุ จึงมี revoke window ไม่เกินอายุลิงก์; หน้าเว็บขอ URL ใหม่เองเมื่อหมดอายุ; ห้าม log URL; response เป็น private, no-store
- อัปโหลด: browser ส่งไฟล์ตรงไป Storage ไม่ผ่าน API ทั้งไฟล์ ด้วย **signed URL แบบ PUT เฉพาะ object อายุ 15 นาที** (D-S10-3: รูปย่อแล้วไฟล์เล็ก เผื่อเน็ตช้าที่คลังและโรงงาน) ที่ API ออกให้หลังตรวจสิทธิ์ ผูก actor + request/contribution จำกัดขนาด/ชนิด เป็นสถานะ pending
- pending ไม่เปิดให้ผู้อื่น; server finalize ตรวจขนาดจริงและ decode ภาพก่อนเปิดอ่าน; orphan ลบหลัง 24 ชม. ผ่าน cleanup เดิม; เดา path ไม่ได้สิทธิ์
- ไม่ persistent-cache รูปหรือรายละเอียดลับใน PWA
- ทดสอบ upload/finalize/signed URL กับ path ของคนอื่นใน S12 (API/Storage authorization emulator)

ตัวอย่าง path ที่ Rules tests ยืนยันว่าปฏิเสธทุก role: `requests/req-acl-general/attachments/att-acl-1.jpg`, `requests/req-acl-secret/attachments/att-acl-2.jpg`, `pending/uid-requester/upload-1.jpg`, `contributions/req-acl-general/acl.watcher@tdfb.co/photo-1.jpg`, `renewals/ri-1/document.pdf`, `unknown/path.bin`

## API (Admin SDK) — ใครเรียก endpoint อ่านข้อมูล/ไฟล์ได้

API ใช้ Admin SDK จึงข้าม Rules ทุก endpoint ตรวจสิทธิ์เอง: ตรวจ ID token (Google, @tdfb.co หลัง lower(), verified) และอ่าน `access/{uid}` ใหม่ทุกคำขอ แล้วใช้กติกา domain ชุดเดียวกับ Rules; งานที่อ่านไม่ได้ตอบ 404 เหมือนไม่มีงาน — `tests/emulator/api-access.test.ts` ทดสอบทุก role × ทุก endpoint ตามตารางนี้ (`tests/rules/fixtures/api-matrix.ts`)

| Endpoint | ใครเรียกได้ | เงื่อนไข |
|---|---|---|
| `request_detail.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | รายละเอียดงาน (งานไม่ลับ) |
| `request_detail.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | รายละเอียดงานลับ: GM, ผู้ขอ, grant (D-ACL-2) |
| `history.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | history ตามสิทธิ์รายละเอียดของงาน |
| `history.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | history ของงานลับ |
| `waiting_intervals.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | ช่วงรอและผู้รับแจ้งของแต่ละช่วง (A04) ตามสิทธิ์รายละเอียดของงาน |
| `waiting_intervals.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | ช่วงรอของงานลับ |
| `comments.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | คอมเมนต์ตามสิทธิ์รายละเอียดของงาน |
| `comments.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | คอมเมนต์ของงานลับ |
| `my_requests` | `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `employee`, `viewer`, `viewer_related`, `viewer_unconfirmed`, `team_label_member`, `gm_staff`, `gm_admin` | คำขอของฉัน: เฉพาะงานที่ยังมีสิทธิ์ ณ ตอนขอ (watcher เห็นแค่สรุป) |
| `viewer_counts` | `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `employee`, `viewer`, `viewer_related`, `viewer_unconfirmed`, `team_label_member`, `gm_staff`, `gm_admin` | TP04: จำนวนงานเปิดที่เห็นแค่จำนวน ต่อหมวด (D-TP-35 `count_only`) — ตัวเลขเท่านั้น งานลับ/#HR & Payroll ไม่นับ: ทุกบัญชีที่ใช้งานได้ |
| `trello_registry` | `gm_admin` | TP05: ทะเบียนบอร์ด/label/member ของ Trello (GET /api/admin/trello) — GM Admin เท่านั้น ไม่ใช่ GM ทั่วไป |
| `sla_policies` | `gm_admin` | M01: ตารางนโยบาย SLA หัวข้อ × ความเร่งด่วน (GET /api/admin/sla) — GM Admin เท่านั้น ไม่ใช่ GM ทั่วไป |
| `work_calendar` | `gm_staff`, `gm_admin` | U03: ปฏิทินบริษัท (วันทำการ/วันหยุด ไม่มีชื่อวันหยุด) สำหรับบอร์ด GM (GET /api/gm/calendar) — GM เท่านั้น |
| `gm_boards` | `gm_staff`, `gm_admin` | Y02: บอร์ด Trello ที่การ์ดของงานใหม่ไปอยู่ได้ (ชื่อบอร์ดและเจ้าของ, D-TP-30) สำหรับฟอร์มสร้างงาน (GET /api/gm/boards) — GM เท่านั้น |
| `gm_members` | `gm_staff`, `gm_admin` | U04: GM ที่ใช้งานอยู่ (ชื่อ, สถานะที่อยู่/ลา ตอนนี้) สำหรับ sheet มอบหมาย (GET /api/gm/members) — GM เท่านั้น |
| `job_page.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | U06: หน้ารายละเอียดงาน (GET /api/requests/{id}/page) ตัดตามผู้ขอ: GM เห็นส่วนเฉพาะ GM ด้วย, ผู้ขอ/ผู้เกี่ยวข้องเห็นรายละเอียด; งานนี้ไม่มี viewer_jobs คนอื่นได้ 404 |
| `job_page.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | หน้ารายละเอียดของงานลับ: GM, ผู้ขอ, grant |
| `job_page.title` | `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `employee`, `viewer`, `viewer_related`, `viewer_unconfirmed`, `team_label_member`, `gm_staff`, `gm_admin` | หน้าสรุปของงานที่เปิดเผยหัวข้อได้ (มี viewer_jobs, D-TP-35): ทุกบัญชีที่ใช้งานได้ — คนนอกทีมที่ไม่เกี่ยวข้องได้เฉพาะสรุป |
| `gm_seen` | `gm_staff`, `gm_admin` | U06/FU-50: งานที่ GM คนนี้เปิดอ่านถึงไหนแล้ว (GET /api/gm/seen) — ของตัวเองเท่านั้น GM เท่านั้น |
| `gm_seen_mark.general` | `gm_staff`, `gm_admin` | U06/FU-50: บันทึกว่า GM คนนี้เปิดอ่านแล้ว — GM เท่านั้น |
| `awaiting_confirmation` | `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `employee`, `viewer`, `viewer_related`, `viewer_unconfirmed`, `team_label_member`, `gm_staff`, `gm_admin` | จำนวนงานรอฉันยืนยัน (D-S10-2) |
| `view_url.general` | `requester`, `related_person`, `related_unconfirmed`, `waiting_party`, `viewer_related`, `viewer_unconfirmed`, `gm_staff`, `gm_admin` | ลิงก์ดูรูป GET 5 นาที: คนที่อ่านงานนั้นได้ |
| `view_url.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related`, `gm_staff`, `gm_admin` | ลิงก์ดูรูปของงานลับ |
| `upload_url.attachment.general` | `requester`, `gm_staff`, `gm_admin` | ลิงก์อัปโหลด PUT 15 นาที: GM และผู้ขอ (related ใช้คอมเมนต์แทน, D-S12-2); งานที่ปิด/ยกเลิกแล้วไม่รับ (D-S12-4) |
| `upload_url.attachment.confidential` | `requester`, `gm_staff`, `gm_admin` | ลิงก์อัปโหลดของงานลับ: GM และผู้ขอ |
| `upload_url.watch_contribution.general` | `watcher` | รูปของผู้แจ้งเพิ่มตอนกดติดตาม 1 ครั้ง ไม่เกิน 3 รูป (U1, D-S12-3) — watcher เท่านั้น ดูรูปตัวเองหลังส่งไม่ได้ |
| `mark_seen.general` | `requester`, `related_person`, `related_unconfirmed`, `watcher`, `waiting_party`, `viewer_related`, `viewer_unconfirmed` | บันทึกว่าเปิดดูแล้ว (จุด “มีอัปเดตใหม่”, A06): เจ้าของ user_state ที่ความสัมพันธ์ยังจริง — ผู้ขอ, related ที่อ่านได้, watcher ของงานไม่ลับ; GM ไม่มี user_state |
| `mark_seen.confidential` | `requester`, `related_person`, `waiting_party`, `viewer_related` | บันทึกว่าเปิดดูแล้วของงานลับ: ผู้ขอและ grant (watcher ไม่มีสิทธิ์) |
| `waiting_preview.general` | `gm_staff`, `gm_admin` | ดูก่อนยืนยันรอผู้อื่น (A04): ผู้รับแจ้ง/คนที่จะเป็น related/ต้องยืนยัน grant หรือไม่ — GM เท่านั้น |
| `waiting_preview.confidential` | `gm_staff`, `gm_admin` | ดูก่อนยืนยันรอผู้อื่นของงานลับ — GM เท่านั้น |
| `related_preview.general` | `gm_staff`, `gm_admin` | ดูก่อนยืนยันเพิ่มผู้เกี่ยวข้อง (FU-12) — GM เท่านั้น |
| `gm_history.general` | `gm_staff`, `gm_admin` | ประวัติเฉพาะ GM (D-A04-8 เหตุผลปลดธงลับ; watcher contribution) — GM เท่านั้น |
| `gm_history.confidential` | `gm_staff`, `gm_admin` | ประวัติเฉพาะ GM ของงานลับ — GM เท่านั้น |
| `related_preview.confidential` | `gm_staff`, `gm_admin` | ดูก่อนยืนยันเพิ่มผู้เกี่ยวข้องของงานลับ: ใครต้องได้ grant (D-ACL-2) — GM เท่านั้น |

## หน้าจอ → แหล่งข้อมูล

แต่ละหน้าโหลดข้อมูลจากไหนภายใต้สิทธิ์ในเอกสารนี้ (D-ACL-6) — `screen-sources.test.ts` ตรวจว่าทุกแหล่ง Firestore ในตารางนี้อนุญาตจริงสำหรับทุกคนที่เปิดหน้านั้น ข้อมูลที่โหลดไม่ได้ภายใต้สิทธิ์นี้เขียนเป็นคำถาม (docs/sessions/S10.md) ไม่แก้สิทธิ์เอง

| หน้าจอ | ใครเปิด | Firestore (path · operation) | ผ่าน API | คำถามค้าง |
|---|---|---|---|---|
| บอร์ดสาธารณะ /jobs (UI-08 มุมมองสรุป, U07) | ทุกบัญชีที่ใช้งานได้ | `viewer_jobs/{id} (งานที่เปิดชื่อได้)` · list: เฉพาะงานที่เปิดชื่อได้ (D-TP-35 `title`): งานเปิดไม่เกิน 200 งานเสร็จทีละ 50 อ่านครั้งเดียว ไม่ใช่ listener; ไม่มีชื่อ PIC และ priority (D-TP-68)<br>`locations/{id}` · list: ชื่อสถานที่ในรายการและตัวกรอง | TP04: จำนวนงานเปิดที่เห็นแค่จำนวน ต่อหมวด (GET /api/viewer/counts) — งานลับ/#HR & Payroll ไม่นับ | — |
| บอร์ด GM (UI-08 มุมมองจัดการ) | GM Staff / GM Admin | `gm_request_summaries/{id}` · list: การ์ดทุกงานรวมงานลับ/stale: listener 4 ชุด (เปิด / รอยืนยัน / ปิด 7 วัน / ยกเลิก 7 วัน) ชุดละไม่เกิน 200 + โหลดเพิ่ม; “ดูทั้งหมด” ทีละ 50 ไม่ใช่ listener (U03)<br>`people_picker/{person_id}` · list: ช่องเลือกคนใน sheet รอผู้อื่น/เพิ่มคนในงานลับ (D-ACL-1): อ่านครั้งเดียวต่อการเปิดบอร์ด (U04)<br>`locations/{id}` · list: ชื่อสถานที่<br>`areas/{id}` · list: ชื่อบริเวณ<br>`gm_request_details/{id}` · get: M05: รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น ไม่ใช่ listener (ชื่อ/เบอร์ช่างอยู่ที่นี่ที่เดียว)<br>`gm_request_summaries/{id}` · get: M05: สถานที่ล่าสุดของงานใน sheet เดียวกัน | U03: ปฏิทินบริษัท (GET /api/gm/calendar) เพื่อแสดงวันทำการ<br>U04: รายชื่อ GM ที่ใช้งานอยู่และใครลา (GET /api/gm/members) ใน sheet มอบหมาย<br>U04: ดูก่อนยืนยันรอผู้อื่น (POST /api/requests/{id}/waiting-preview)<br>ทุก action (รับ/มอบหมาย/รอ/เสร็จ/ยกเลิก/เปิดกลับ/ติดธงลับ) เป็น command ผ่าน API<br>U06: อ่านแต่ละงานถึงไหนแล้ว (GET /api/gm/seen) สำหรับ “มีอัปเดตใหม่” | — |
| งานซ่อมบำรุง /maintenance — ทีม GM (M03) | GM Staff / GM Admin | `gm_request_summaries/{id}` · list: เฉพาะหมวดทรัพย์สิน & อาคาร: listener 4 ชุดแบบเดียวกับบอร์ด GM ชุดละไม่เกิน 200 + โหลดเพิ่ม<br>`people_picker/{person_id}` · list: ช่องเลือกคนใน sheet ของคำสั่ง (เหมือนบอร์ด GM)<br>`locations/{id}` · list: ชื่อและลำดับสถานที่<br>`gm_request_details/{id}` · get: M05: รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น ไม่ใช่ listener (ชื่อ/เบอร์ช่างอยู่ที่นี่ที่เดียว)<br>`gm_request_summaries/{id}` · get: M05: สถานที่ล่าสุดของงานใน sheet เดียวกัน | คำสั่งบนการ์ดผ่าน /api/commands; ปฏิทินบริษัท (GET /api/gm/calendar) สำหรับอายุงานเป็นวันทำการ | — |
| ทะเบียนช่าง /maintenance/technicians และช่องเลือกช่างใน sheet รายละเอียดช่าง — ทีม GM (M06) | GM Staff / GM Admin | `technicians/{technician_id}` · list: ทั้งทะเบียน (ไม่เกิน 200) อ่านครั้งเดียวเมื่อเปิดหน้าหรือ sheet และหลังบันทึก ไม่ใช่ listener | เพิ่ม/แก้/ปิดใช้/ลบ ผ่าน POST /api/gm/technicians | — |
| ฟอร์มสร้างงาน GM ทับหน้าที่เปิดอยู่ — ทีม GM (U05) | GM Staff / GM Admin | `locations/{id}` · list: เลือกสถานที่ที่เปิดใช้ อ่านครั้งเดียวเมื่อเปิดฟอร์ม<br>`people_picker/{person_id}` · list: ช่องผู้เกี่ยวข้อง อ่านเมื่อเปิดส่วน “เพิ่มเติม” เท่านั้น | รายชื่อ GM ที่ใช้งานอยู่และใครลา (GET /api/gm/members)<br>Y02: บอร์ด Trello ที่เลือกได้ (GET /api/gm/boards) ว่างเมื่อยังไม่เปิดซิงก์<br>สร้างงานผ่านคำสั่ง create_gm_task (POST /api/commands) | — |
| งานซ่อมบำรุง /maintenance — คนนอกทีม GM (M03) | ทุกบัญชีที่ใช้งานได้ นอกทีม GM | `viewer_jobs/{id} (งานที่เปิดชื่อได้)` · list: งานเปิดของหมวดทรัพย์สิน & อาคารที่เปิดชื่อได้ ทีละ 50 อ่านครั้งเดียว ไม่ใช่ listener<br>`locations/{id}` · list: ชื่อและลำดับสถานที่ | จำนวนงานเปิดที่เห็นแค่จำนวนของหมวดนี้ (GET /api/viewer/counts) — งานลับไม่อยู่ในรายการและไม่นับ | — |
| หน้าแรกของคนนอกทีม GM (U07) | ทุกบัญชีที่ใช้งานได้ นอกทีม GM | `viewer_jobs/{id} (งานที่เปิดชื่อได้)` · list: งานเปิดที่เปิดชื่อได้ (ไม่เกิน 200) ใช้นับตามสถานที่/หมวดและค้นหา + 5 งานที่อัปเดตล่าสุด อ่านครั้งเดียว ไม่ใช่ listener<br>`locations/{id}` · list: ชื่อและลำดับสถานที่ | จำนวนงานเปิดที่เห็นแค่จำนวน ต่อหมวด (GET /api/viewer/counts) — งานลับ/#HR & Payroll ไม่อยู่ในตัวเลขใด | — |
| ภาพรวม / — งาน และทีม GM ตอนนี้ (UI-02, U08) | GM Staff / GM Admin | `gm_request_summaries/{id}` · list: listener 4 ชุดเดียวกับบอร์ด GM ตัวเลขทุกกล่องนับจากการ์ดชุดนี้จึงตรงกับบอร์ด<br>`gm_profiles/{person_id}` · list: listener: สถานะที่อยู่ วันลา และงานที่ปักของ GM (ไม่เกิน 200)<br>`locations/{id}` · list: ชื่อสถานที่<br>`people_picker/{person_id}` · list: ช่องเลือกคนใน sheet ของคำสั่ง (เหมือนบอร์ด GM)<br>`gm_request_details/{id}` · get: รายละเอียดช่างของงาน #ซ่อมบำรุง อ่านเมื่อเปิด sheet เท่านั้น | ชื่อ GM ที่ใช้งานอยู่ (GET /api/gm/members) และปฏิทินบริษัท (GET /api/gm/calendar)<br>เปลี่ยนสถานะที่อยู่/วันลา/งานที่ปัก ของตัวเองเท่านั้น (POST /api/gm/profile)<br>คำสั่งบนการ์ดผ่าน /api/commands | — |
| ติดต่อทีม GM /team (UI-09, U08) | ทุกบัญชีที่ใช้งานได้ | `content_pages/{id}` · get: content_pages/team: หน้าที่ ช่องทางติดต่อ ลิงก์ และ FAQ ที่ GM Admin พิมพ์เอง อ่านครั้งเดียว | — | — |
| จัดการเนื้อหา /admin/content (UI-12 §13.5, U08) | GM Admin | `content_pages/{id}` · get: content_pages/contact (ก่อนเข้าสู่ระบบ) และ content_pages/team (หลังเข้าสู่ระบบ) แยกคนละเอกสาร | บันทึกผ่าน POST /api/admin/commands (save_prelogin_contacts, save_team_page) | — |
| หน้าแรก — แถบ “มี X งานรอคุณยืนยัน” (UI-02) — ยังไม่ทำจนกว่าจะมีหน้าคำขอของฉัน (FU-84) | ผู้ขอ (ทุกบัญชีที่ใช้งานได้) | — | จำนวนงานที่ requester_id = ฉัน, status = completed และยังไม่มี closed_at (Part 2 Addendum) จาก endpoint ส่วนบุคคลเดียวกับคำขอของฉัน (D-S10-2) | — |
| คำขอของฉัน — แท็บที่ฉันขอ (UI-06) | ทุกบัญชีที่ใช้งานได้ | `user_state/{person_id ของตัวเอง}/requests/{id}` · list: รายการงานของฉัน (relation type) และ last_seen_activity_seq สำหรับจุด “มีอัปเดตใหม่” | สรุปการ์ดของแต่ละงาน (สถานะ ผู้รับผิดชอบ รอใคร กำหนดยืนยัน) — API ตรวจ ACL ปัจจุบันก่อนคืน (§6.4 แถว user_state) | — |
| คำขอของฉัน — แท็บเกี่ยวข้องกับฉัน รวมงานที่ติดตาม (UI-06) | ทุกบัญชีที่ใช้งานได้ | `user_state/{person_id ของตัวเอง}/requests/{id}` · list: งานที่ฉันเป็น related หรือ watcher (relation type) | งานที่ติดตาม: “ติดตามอยู่ — ดูข้อมูลสรุป” จาก GET /api/me/requests (TP04: request_summaries เป็นของ GM แล้ว; หน้านี้อยู่หลังสวิตช์ฟอร์มแจ้งซ่อม, D-TP-18)<br>สรุปการ์ดของงานที่ฉันเป็น related — API ตรวจ ACL ปัจจุบัน (งานลับเฉพาะเมื่อได้รับการยืนยัน, D-ACL-2) | — |
| รายละเอียดงาน /requests/{id} — ทีม GM (UI-07, U06) | GM Staff / GM Admin | `gm_request_summaries/{id}` · get: listener ของงานเดียวที่เปิดอยู่: สถานะ ผู้รับผิดชอบ SLA และ revision ที่คำสั่งใช้<br>`gm_request_details/{id}` · get: รายละเอียดช่างของงาน #ซ่อมบำรุง (รวมงานที่จบแล้ว) อ่านเมื่อเปิดหน้าและเมื่องานเปลี่ยน ไม่ใช่ listener<br>`technicians/{technician_id}` · get: ช่างในทะเบียนที่งานนี้เลือกไว้ คนเดียว<br>`locations/{id}` · list: ชื่อสถานที่ใน sheet มอบหมาย<br>`people_picker/{person_id}` · list: ช่องเลือกคนใน sheet รอผู้อื่น/เปลี่ยนฝ่ายที่รอ | ทั้งหน้า (GET /api/requests/{id}/page): รายละเอียด คอมเมนต์ ประวัติรวม gm_history ช่วงรอ ช่วงพัก ผลการแจ้ง Slack<br>อ่านถึงไหนแล้ว (POST /api/requests/{id}/gm-seen, GET /api/gm/seen) สำหรับ “มีอัปเดตใหม่” บนบอร์ด<br>ทุกคำสั่งและคอมเมนต์ผ่าน /api/commands | — |
| รายละเอียดงาน /requests/{id} — ผู้ขอ ผู้เกี่ยวข้อง และฝ่ายที่ถูกรอ (UI-07, U06) | ผู้ขอของงาน / related ทุก role / ผู้รับแจ้งของช่วงรอปัจจุบัน | — | ทั้งหน้า (GET /api/requests/{id}/page) — API ตรวจ parent ACL ทุกครั้ง งานลับเฉพาะคนที่ GM ยืนยัน (D-ACL-2); ไม่มีข้อมูลเฉพาะทีม GM และไม่มี ID ของคน<br>อ่านถึงไหนแล้ว (POST /api/requests/{id}/seen)<br>คอมเมนต์ / ฝั่งฉันเรียบร้อยแล้ว / ยืนยัน / ยังไม่เรียบร้อย เป็น command | — |
| รายละเอียดงาน /requests/{id} — คนอื่น (UI-07 มุมมอง summary-only, U06) | ทุกบัญชีที่ใช้งานได้ นอกทีม GM ที่ไม่มีสิทธิ์อ่านรายละเอียด | — | GET /api/requests/{id}/page: เฉพาะงานที่เปิดชื่อได้ (viewer_jobs, D-TP-35) ได้ข้อมูลสรุป; งานอื่นตอบเหมือนไม่มีงานนั้น<br>watcher ของงานที่ไม่เปิดชื่อ: ยังไม่มีมุมมองสรุป (FU-63; หลังสวิตช์ฟอร์มแจ้งซ่อม) | — |
| ต่ออายุ (Infrastructure R4) | GM Staff / GM Admin | `renewal_items/{id}` · list: รายการ active เรียงตาม expires_on (§6.11)<br>`renewal_items/{id}/cycles/{cycle_id}` · list: รอบต่ออายุของรายการ<br>`gm_request_summaries/{id}` · get: สถานะงานต่ออายุที่เปิดแล้ว | เพิ่ม/แก้/ปิดรอบ/archive/import เป็น command | — |
| Dashboard / Scorecard / CSV (UI-11, ด่าน B) | GM (full scope) และ Viewer (public scope) | — | aggregate ตาม scope + visibility_epoch — client ไม่อ่าน dashboard_public / dashboard_gm / scorecards ตรง (§6.4) | — |
