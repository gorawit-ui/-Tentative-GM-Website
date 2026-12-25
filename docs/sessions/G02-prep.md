# เตรียม G02 — งานโค้ดก่อนขึ้น dev (25 ธ.ค. 2569)

ที่มา: [FU-88](../FOLLOW-UPS.md) และ [runbook ข้อ 2](../DEV-DEPLOY-RUNBOOK.md); สิ่งที่ตัดสินใน session นี้ = `D-TP-75` ถึง `D-TP-79` ใน [DECISIONS](../spec/DECISIONS.md) Emulator และ Docker บนเครื่องเท่านั้น **ไม่ deploy ไม่สร้างหรือต่อ project จริง**

## ผล

ทำแล้ว 7 จาก 8 ข้อ **ยังขึ้น dev ไม่ได้** เพราะเหลือตัว deploy ของ `deploy:dev` (ข้อ 4) ซึ่งต้องรู้วิธี deploy ของบริษัทก่อน

| # | ทำอะไร | อยู่ที่ |
|---|---|---|
| 1 | เว็บ build สำหรับ dev/prod ได้ โดยค่าผิดหรือขาดทำให้ build หยุด; build ปกติยังใช้กับ emulator เท่านั้นเหมือนเดิม | `apps/web/src/config.ts`, `apps/web/build-check.ts` |
| 2 | Docker image เดียวของ `gm-api` และ `gm-worker` | `Dockerfile`, `.dockerignore` |
| 3 | Hosting: หน้าเว็บ, `/api/**` → `gm-api`, CSP, cache; ก่อนส่งไฟล์ตรวจว่า build เป็นของ project นั้นจริง | `firebase.json`, `scripts/check-hosting-build.mjs` |
| 5 | `/health` แทน `/healthz` ทั้ง 2 service | `packages/contracts` (`HEALTH_PATH`) |
| 6 | `npm run setup:first` ตั้ง GM Admin คนแรกและ `settings/routing` | `scripts/first-setup.ts`, `apps/api/src/admin/first-setup.ts` |
| 7 | `gm-api` เริ่มได้โดยไม่มี bucket รูป; เฉพาะ API รูปตอบ 503 หลังตรวจสิทธิ์แล้ว | `apps/api/src/endpoints/attachment-storage.ts` |
| 8 | Rules ฉุกเฉินที่ปฏิเสธทุกการอ่านและเขียนจาก browser | `infra/emergency/` |

ผู้ใช้ไม่เห็นอะไรเปลี่ยน หน้าตาและพฤติกรรมของแอปเหมือนเดิม

## พิสูจน์อย่างไร

- **image**: build จริงด้วย Docker บนเครื่อง แล้วรันทั้ง 2 service จาก image เดียวกับ emulator — `/health` ตอบ 200 ทั้งคู่, หน้า Admin โดยไม่ login ได้ 401, สั่ง tick แล้วทำงาน, รันเป็นผู้ใช้ `node`, ใช้หน่วยความจำตอนว่างประมาณ 60–66 MiB จาก 512; วางไฟล์ `.env` ไว้ในโฟลเดอร์แล้วไม่ถูกส่งเข้า build
- **GM Admin คนแรก**: ฐานข้อมูลว่าง → สั่ง script → คนนั้น login แล้วเปิดหน้า Admin ได้; สั่งซ้ำไม่เปลี่ยนอะไร; เพิ่ม GM Admin คนที่สองหรือยกระดับคนเดิมไม่ได้; project ที่ไม่ได้อนุมัติถูกปฏิเสธก่อนถามอะไร (`tests/emulator/first-setup.test.ts`)
- **Hosting และ CSP**: e2e ทั้งชุดเปิดเว็บผ่านตัวเสิร์ฟที่อ่าน `firebase.json` ตัวจริง และมี build แบบ dev อีกชุดที่ใช้ CSP ตรงตัว — หน้าต่าง login, Firestore และ API ไม่ถูก CSP กั้น ครบ 4 ขนาดจอ (`tests/e2e/specs/g02-hosting.spec.ts`; ปลายทางของ Google เป็นตัวแทน ไม่มีคำขอออกนอกเครื่อง)
- **Rules ฉุกเฉิน**: ทุก role × ทุก collection ของ ACL matrix ถูกปฏิเสธ (`tests/rules/firestore-emergency.test.ts`); ลองแล้วว่า `infra/emergency/firebase.json` โหลดได้ด้วย Firebase CLI กับ emulator

## Tests

รันทุกส่วนของ `npm run verify` แยกส่วนขนานกัน (ไม่ได้สั่ง `npm run verify` คำสั่งเดียว)

| ส่วน | ผล |
|---|---|
| `check:deps`, `build` (รวม typecheck) | ผ่าน (956 แพ็กเกจ) |
| `test:unit` | 2,850 ผ่าน |
| `test:rules` (Rules + emulator) | 6,645 ผ่าน |
| `test:e2e` ชุดเต็ม 4 ขนาดจอ | 830 ผ่าน / 130 ข้าม (เทสต์เฉพาะขนาดจออื่นและ spec ถ่ายภาพ) / 0 ล้ม |

e2e ชุดเต็มรัน 2 รอบ ตัวเลขข้างบนคือรอบสุดท้ายกับโค้ดที่ commit รอบแรกล้ม 1 (`u07-viewer`): ตัวช่วยของเทสต์ใส่ข้อมูลลง Firestore emulator ด้วยการเชื่อมต่อเก่าที่ emulator เพิ่งปิด (`other side closed`) ก่อนเปิดหน้าเว็บ — แก้ให้เปิดการเชื่อมต่อใหม่ทุกครั้ง ไม่ได้แตะแอป

## ยังไม่ได้พิสูจน์ — ต้องดูตอนขึ้น dev จริง

- Google login จริงใต้ CSP ของเรา: script ของ Google ในชุดทดสอบเป็นตัวแทน
- Hosting จริงตีความ path แบบยกเว้น (`!/__/**`) เหมือนเครื่องจำลองหรือไม่ — มีคำสั่ง `curl` ให้ตรวจใน runbook ข้อ 7.1
- image บน Cloud Run จริง และ script ตั้ง GM Admin กับ project จริง

## ต้องรู้

- region ของ `gm-api` ใน `firebase.json` เขียนเป็น `asia-southeast1` ตามที่เสนอพี่ทิม (คำถามข้อ 4) ถ้าตอบอย่างอื่นต้องแก้
- ไฟล์ใน `/assets` ที่หาไม่เจอช่วงสลับรุ่นอาจถูก browser จำไว้ว่าไม่มี; แก้ด้วยการล้าง cache (runbook ข้อ 8)
- dev dependency ใหม่: `superstatic` 10.0.0 (MIT) สำหรับ e2e และ `esbuild` 0.28.2 ระบุใน `gm-api`/`gm-worker` ให้ image ติดตั้งเฉพาะที่ใช้; ทั้งสองตัวไม่อยู่ใน image หรือเว็บที่ build

## ถัดไป

G02 เริ่มได้เมื่อ: พี่ทิมตอบ[คำถาม](../QUESTIONS-INFRA-DEV.md)ข้อ 1–9 → ทำ FU-88 ข้อ 4 → **อนุมัติ deploy dev แยกอีกครั้ง**
