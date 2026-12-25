# คำถามถึงพี่ทิม ก่อนขึ้นระบบทดลอง (dev) ของ GM One Stop Service

ฉบับ 25 ธ.ค. 2569 — ส่งต่อได้ทั้งไฟล์ ยังไม่มีการสร้างหรือ deploy อะไรบน Google Cloud จริง

ระบบสร้างเสร็จและทดสอบในเครื่องจำลองแล้ว ขั้นต่อไปคือขึ้น dev ให้ทีม GM ลองกับ Google login และฐานข้อมูลจริง
เลยขอคำตอบ 9 ข้อแรกก่อนเริ่ม ส่วนข้อ 10–14 ตามมาทีหลังได้

- ถ้าเห็นด้วยกับที่เสนอ ตอบแค่ “ตามที่เสนอ”
- **ไม่ต้องส่งรหัสผ่าน token ไฟล์ key หรือเลข billing account กลับมา** ขอแค่ชื่อกับการตัดสินใจ

## ต้องได้ก่อนเริ่ม

**1. ใช้ Google Cloud project ไหนเป็น dev**
ที่เสนอ: สร้าง project ใหม่ชื่อ `tdfb-gm-dev` ใต้ organization และ billing เดิมของบริษัท ไม่ใช้ร่วมกับ project ของแอปอื่นที่มีข้อมูลพนักงาน
เหตุผล: Cloud Run และการสำรอง Firestore ใช้ได้เฉพาะ project ที่ผูก billing แล้ว
ตอบ (project ID จริง):

**2. ใครสร้างของใน project และเสร็จได้ประมาณเมื่อไร**
ที่เสนอ: พี่ทิมหรือผู้ดูแลเป็นคนสร้างครั้งแรกตามรายการ ก. ท้ายไฟล์ ทีมจะไม่สร้างเอง
ตอบ:

**3. ปกติบริษัท deploy ขึ้น Cloud Run อย่างไร**
ที่เสนอ: ทีม build Docker image จากเครื่องที่อนุมัติ → Artifact Registry → Cloud Run ส่วนเว็บขึ้น Firebase Hosting ด้วย Firebase CLI
ถ้ามี pipeline เดิมอยู่แล้ว (Cloud Build, GitHub Actions หรืออื่นๆ) จะปรับมาใช้แบบเดียวกัน ข้อนี้กำหนดว่าเราต้องเขียน script แบบไหน
ตอบ:

**4. ใช้ region สิงคโปร์ (`asia-southeast1`) ทั้ง Firestore และ Cloud Run ได้ไหม**
ที่เสนอ: ใช้ เพราะใกล้ผู้ใช้ และมีอยู่ในรายชื่อ region ที่ Firebase Hosting ส่งต่อไป Cloud Run ได้
ต้องเลือกให้แน่ก่อนสร้าง เพราะ **location ของ Firestore เปลี่ยนทีหลังไม่ได้**
ตอบ:

**5. ใช้โดเมน `gm-dev.tdfb.co` ได้ไหม และใครเป็นคนแก้ DNS**
ที่เสนอ: ใช้ `gm-dev.tdfb.co` ชี้ไปที่ Firebase Hosting
หน้าเว็บ, Google login และ API ใช้โดเมนนี้ร่วมกัน ถ้าเปลี่ยนทีหลังต้องตั้งค่า login ใหม่
ตอบ (โดเมน + คนดูแล DNS):

**6. บริษัทมีกฎห้ามเปิด Cloud Run ให้เรียกจากอินเทอร์เน็ตโดยตรงไหม** (organization policy “Domain restricted sharing”)
ระบบมี 2 service: `gm-api` ต้องเรียกจาก browser ได้ โดยตัวโปรแกรมตรวจ Google login ของบริษัททุกคำขอเอง ส่วน `gm-worker` ปิด ให้เรียกได้เฉพาะบัญชีระบบ
ที่เสนอ: ถ้ามีกฎนี้ ให้ปิดการตรวจ IAM ของ `gm-api` ตัวเดียว (`--no-invoker-iam-check`) ซึ่ง Google แนะนำสำหรับกรณีนี้ โดยไม่ต้องยกเว้นกฎทั้ง project
ตอบ:

**7. ตั้งค่า Google login ให้ได้ไหม**
ที่เสนอ: OAuth consent screen แบบ **Internal** (เฉพาะบัญชี `@tdfb.co`), เปิด Google provider ใน Firebase Auth, เพิ่ม `gm-dev.tdfb.co` ใน authorized domains และเพิ่ม redirect URI `https://gm-dev.tdfb.co/__/auth/handler`
ตอบ (คนตั้ง):

**8. ให้ใครกด deploy dev และใช้สิทธิ์ตามรายการ ข. ได้ไหม**
ที่เสนอ: คนในทีม 1–2 คนใช้บัญชี Google ของตัวเอง ได้สิทธิ์เฉพาะ project dev ไม่มีไฟล์ key ไม่มี Owner หรือ Editor และไม่มีสิทธิ์ใน prod
ตอบ (ใครบ้าง — ส่งชื่อให้ทีมโดยตรง ไม่ต้องเขียนลงไฟล์นี้):

**9. งบและคนรับเตือน**
ที่เสนอ: ตั้ง budget alert ของ project dev ที่ 100 / 300 / 1,000 บาทต่อเดือน ส่งถึงพี่ทิมและผู้ดูแลอีกหนึ่งคน (เป็นการเตือน ไม่ได้ตัดการใช้งาน)
ที่ประเมินไว้คือ **ประมาณ 39–195 บาทต่อเดือน รวม dev และ prod** แต่มี 2 เรื่องที่ขอให้ช่วยดู:

- Cloud Run ที่สิงคโปร์คิดราคา **Tier 2 ซึ่งแพงกว่า** และส่วนฟรีหักเป็นเงินตามราคา Tier 1 ตัวเลขข้างบนเผื่อค่า Cloud Run ไว้ 3.20 ดอลลาร์โดยยังไม่ได้เทียบราคาสิงคโปร์
- ส่วนฟรีของ Cloud Run, Cloud Tasks และ Scheduler นับรวมทั้ง billing account โครงการอื่นใช้ไปแค่ไหนแล้ว

ตอบ (คนรับเตือน + ราคาโอเคไหม):

## ตามมาทีหลังได้ ไม่กั้นการเริ่ม dev

**10. สำรองข้อมูล** — ที่เสนอ: export Firestore ทุกคืนหลังตี 3 เก็บ 7 วัน ใน bucket ปิดที่สิงคโปร์ ข้อมูลหายได้ไม่เกิน 24 ชั่วโมง และกู้เสร็จภายใน 1 วันทำการ
ขอ 3 อย่าง: bucket ที่ใช้สำรองอย่างเดียว, กฎลบอัตโนมัติจากไฟล์ `infra/backup-bucket-lifecycle.json` และสิทธิ์ตามตาราง ข.
ต้องได้ก่อน: ซ้อมกู้คืนบน dev
ตอบ:

**11. Cloud Tasks** (ทำให้แจ้งเตือนออกทันที ไม่ต้องรอรอบ 15 นาที) — ที่เสนอ: queue เดียวชื่อ `gm-outbox` ที่สิงคโปร์ เรียก `gm-worker` ด้วยบัญชีระบบแยก
ต้องได้ก่อน: เปิดแจ้งเตือนจริง
ตอบ:

**12. กล่องอีเมลกลางสำหรับส่งแจ้งเตือน** — มีกล่องกลางเดิมกล่องไหนใช้ส่งได้ และใครดูแลสิทธิ์ (ต้องการแค่ `gmail.send`) ระหว่างที่ยังไม่มี ระบบแจ้งในเว็บอย่างเดียว ไม่ใช้บัญชีพนักงานส่งแทน
ต้องได้ก่อน: เปิดแจ้งเตือนทางอีเมล
ตอบ:

**13. prod** — ที่เสนอ: project แยก `tdfb-gm-prod`, โดเมน `gm.tdfb.co`, พี่ทิมหรือผู้ดูแลเป็นคน deploy เท่านั้น, Cloud Scheduler 1 งานทุก 15 นาที (timeout 600 วินาที ไม่ retry)
ต้องได้ก่อน: เตรียม pilot
ตอบ:

**14. ที่เก็บ token ของ Slack / Trello / Gmail** — ที่เสนอ: Secret Manager ของแต่ละ project ผู้ดูแลเป็นคนใส่ค่าเอง
ต้องได้ก่อน: ต่อบริการนั้นจริง
ตอบ:

## ก. รายการที่ขอให้ผู้ดูแลสร้างใน project dev

ชื่อเป็นข้อเสนอ เปลี่ยนตามมาตรฐานบริษัทได้

- [ ] Project ผูก billing + budget alert 100 / 300 / 1,000 บาท และเพิ่ม Firebase ให้ project
- [ ] เปิด API: Cloud Run, Artifact Registry, Firestore, Firebase Hosting, Firebase Rules, Identity Toolkit (Firebase Auth), Cloud Storage
- [ ] Firestore: Native mode, **Standard edition**, database `(default)`, location ตามข้อ 4, เปิด delete protection
- [ ] Artifact Registry: repository แบบ Docker ชื่อ `gm` ที่ region เดียวกัน พร้อมกฎลบ image เก่า
- [ ] บัญชีระบบ (service account) 2 ตัว: `gm-api-run` และ `gm-worker-run`
- [ ] Cloud Storage bucket ปิด 2 ที่ (uniform access, ห้าม public): `<project>-backup` สำหรับสำรองข้อมูล และ `<project>-attachments` ซึ่ง**ยังไม่ต้องสร้างก็ได้** เพราะรุ่นนี้ไม่ใช้รูป
- [ ] Firebase Web App 1 ตัว (ได้ค่า config ของเว็บ ซึ่งไม่ใช่ความลับ)
- [ ] Google login ตามข้อ 7
- [ ] Firebase Hosting ผูกโดเมนตามข้อ 5
- [ ] **ไม่ต้อง**สร้าง Cloud Scheduler ใน dev

## ข. สิทธิ์ที่ขอ (เฉพาะ project dev)

| ใคร | สิทธิ์ | ขอบเขต |
|---|---|---|
| คน deploy | `roles/run.developer` | `gm-api`, `gm-worker` (ครั้งแรกที่ยังไม่มี service ต้องให้ระดับ project dev หรือผู้ดูแลสร้างให้ก่อน) |
| | `roles/iam.serviceAccountUser` | เฉพาะบัญชีระบบ 2 ตัวข้างบน |
| | `roles/artifactregistry.writer` | repository `gm` |
| | `roles/firebasehosting.admin`, `roles/serviceusage.apiKeysViewer` | project dev |
| | `roles/firebaserules.admin`, `roles/datastore.indexAdmin` | project dev |
| | `roles/run.invoker` | `gm-worker` (สั่งรอบทำงานเองใน dev แทน Scheduler) |
| `gm-api-run` | `roles/datastore.user` | project dev |
| `gm-worker-run` | `roles/datastore.user` | project dev |
| | สิทธิ์สั่ง export และดูผลเท่านั้น: `datastore.databases.export`, `datastore.operations.get`, `datastore.operations.list` (custom role) **ไม่ให้** import หรือลบฐานข้อมูล | project dev — ให้เมื่อเปิดสำรอง (ข้อ 10) |
| บัญชีบริการของ Firestore (Google สร้างให้) | เขียนและอ่าน object | เฉพาะ bucket สำรอง |
| ผู้ดูแล | เปิด `gm-api` ให้เรียกได้ตามข้อ 6, สร้างของในรายการ ก., สั่ง script ตั้ง GM Admin คนแรกหนึ่งครั้ง (ต้องมี `roles/datastore.user`), สั่ง export/import | project dev |

- ชื่อสิทธิ์ของการสำรองสองแถวข้างบนยังไม่ได้ยืนยันกับเอกสาร Google (เปิดหน้าไม่ได้) ขอให้พี่ทิมตรวจก่อนให้สิทธิ์
- สิทธิ์ `run.developer` เปลี่ยนการเปิดสาธารณะของ service ไม่ได้ ผู้ดูแลจึงต้องตั้งของข้อ 6 ให้หนึ่งครั้งหลัง deploy ครั้งแรก
- ถ้าขาดสิทธิ์ตอน deploy จะขอเพิ่มเฉพาะตัวที่ถูกปฏิเสธ ไม่ขอ Owner หรือ Editor

## ที่มาของข้อมูล

- ราคา Cloud Run ตาม region และวิธีหักส่วนฟรี: <https://cloud.google.com/run/pricing>
- เปิด service สาธารณะเมื่อมีกฎ Domain restricted sharing: <https://docs.cloud.google.com/run/docs/authenticating/public>
- region ที่ Firebase Hosting ส่งต่อไป Cloud Run ได้: <https://firebase.google.com/docs/hosting/full-config>
- ใช้โดเมนตัวเองกับ Firebase login: <https://firebase.google.com/docs/auth/web/redirect-best-practices>

หน้าราคาเปิดอ่านเต็มแล้ว (25 ธ.ค. 2569) อีก 3 หน้าอ่านจากผลค้น ไม่ได้เปิดหน้าเต็ม ขอให้ตรวจกับหน้าปัจจุบันอีกครั้งก่อนตั้งค่า
