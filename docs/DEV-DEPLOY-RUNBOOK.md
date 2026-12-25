# ขั้นตอนขึ้น dev และวิธีถอยกลับ

ฉบับร่าง 25 ธ.ค. 2569 (เตรียมงาน G02) — **ยังไม่เคยรันกับ Google Cloud จริง และยังไม่ได้รับอนุมัติให้ deploy**

- ใช้กับ dev เท่านั้น prod เป็นหน้าที่ผู้ดูแล และ `npm run deploy:dev` ปฏิเสธ project ที่ชื่อเหมือน prod
- คำสั่งในไฟล์นี้เป็นร่างสำหรับ “Docker image + Cloud Run + Firebase CLI” ถ้าพี่ทิมตอบวิธีอื่น ([คำถามข้อ 3](QUESTIONS-INFRA-DEV.md)) ต้องแก้ข้อ 4 และ 8
- ข้อที่เขียนว่า “ลองแล้วบน emulator” = ลองกับ `gm-api`/`gm-worker` ที่ build แล้วและฐานข้อมูลว่าง 25 ธ.ค. 2569 ที่เหลือมาจากโค้ด, help ของ CLI และเอกสาร Google ตามข้อ 12

## 1. เริ่มได้เมื่อครบ 3 อย่าง

- [ ] พี่ทิมตอบ [คำถาม](QUESTIONS-INFRA-DEV.md) ข้อ 1–9 และสร้างของในรายการ ก. แล้ว
- [ ] งานโค้ดในข้อ 2 ที่ต้องทำก่อน เสร็จและ `npm run verify` ผ่าน
- [ ] เจ้าของโครงการอนุมัติ deploy dev **แยกอีกครั้ง** โดยระบุ project ID จริง

ทีม GM ต้องเตรียม: อีเมลของ GM Admin คนแรก, บัญชีทดสอบ `@tdfb.co` อย่างน้อย GM Staff 1, ผู้ดู 1, พนักงานทั่วไป 1, บัญชีบริษัทที่ไม่อยู่ในรายชื่อ 1 และบัญชี Gmail ส่วนตัว 1 (ไม่จดชื่อหรืออีเมลลง repo)

## 2. งานโค้ดที่ต้องทำก่อน

ตรวจจากโค้ดที่ commit `520b3af` — **ตอนนี้ยัง deploy ไม่ได้ ถึงจะมี project แล้วก็ตาม** รวมไว้ใน [FU-88](FOLLOW-UPS.md)

| # | สิ่งที่ขาด | ถ้าไม่ทำ | เริ่มได้โดยไม่แตะ cloud |
|---|---|---|---|
| 1 | เว็บรับเฉพาะ project `demo-*` และที่อยู่บนเครื่องตัวเอง (`apps/web/src/config.ts`, FU-37) | build ของ dev เปิดไม่ได้ | ได้ ยกเว้นค่า config จริง |
| 2 | ไม่มี `Dockerfile` / `.dockerignore`; `firebase-admin` ไม่ได้รวมใน bundle จึงต้องมี `node_modules` ฝั่ง production ใน image | ไม่มีอะไรให้ Cloud Run รัน | ได้ |
| 3 | `firebase.json` ไม่มีส่วน `hosting`: หน้าเว็บทุก path → `index.html`, `/api/**` → `gm-api`, header และ CSP ที่ยอม `apis.google.com` | ไม่มีเว็บ และ API คนละโดเมน | ได้ |
| 4 | `deploy:dev` ยังไม่มีตัว deploy และ `infra/deploy/dev-targets.json` ยังว่าง | คำสั่งหยุดทุกครั้ง (ตั้งใจ) | โครงได้; ค่าจริงรอคำถามข้อ 1, 3 |
| 5 | `/healthz` — Cloud Run สงวน path บางตัวที่ลงท้ายด้วย z และมีรายงานว่า `/healthz` ได้ 404 ของ Google | ตรวจสุขภาพจากข้างนอกไม่ได้ | ได้ (เพิ่ม `/health`) |
| 6 | ไม่มีทางตั้ง **GM Admin คนแรก** และ **`settings/routing`** จากหน้าเว็บ | ไม่มีใครเข้าหน้า Admin ได้ และสร้างงานไม่ได้เลย (503) | ได้ (เขียน script ใช้ครั้งเดียว) หรือให้ผู้ดูแลใส่ 2 เอกสารตามข้อ 5 |
| 7 | `gm-api` ไม่ยอมเริ่มถ้าไม่มี `GM_ATTACHMENT_BUCKET` ทั้งที่รุ่นนี้ไม่ใช้รูป | เริ่มไม่ขึ้น | ได้ หรือตั้งชื่อ bucket ตามข้อ 3 |
| 8 | ไม่มี Rules ฉุกเฉินแบบปิดทุกอย่าง — หน้าเว็บอ่าน Firestore ตรง ปิด API หรือเว็บอย่างเดียวไม่หยุดการอ่าน | ถ้าข้อมูลรั่ว หยุดได้ช้า | ได้ |

ไม่กั้น dev แต่ต้องรู้: Cloud Tasks ยังไม่ต่อ (FU-20) แจ้งเตือนรอรอบ tick; Slack/อีเมลยังไม่ต่อ (FU-33, FU-34); งานสำรองข้อมูลรายวันยังไม่ได้เขียน (FU-89); Trello เปิดบน project จริงไม่ได้จนถึง Y05

## 3. ค่าที่ต้องตั้ง

| ที่ | ค่า | ใน dev | หมายเหตุ |
|---|---|---|---|
| ทั้งสอง service | `GM_ENVIRONMENT` | `dev` | เลขงานขึ้นต้น `DEV-` |
| | `HOST` | `0.0.0.0` | ค่าเริ่มต้น `127.0.0.1` ทำให้ Cloud Run เรียกไม่ถึง; `PORT` Cloud Run ใส่ให้เอง |
| `gm-api` | `GM_ATTACHMENT_BUCKET` | ชื่อ bucket ปิดของ dev | ไม่ตั้ง = เริ่มไม่ขึ้น |
| | `GM_ALLOWED_ORIGINS` | `https://gm-dev.tdfb.co` | เป็นค่าเริ่มต้นอยู่แล้ว ตั้งเมื่อโดเมนจริงต่างไป; รับ localhost ไม่ได้ |
| | `GM_REPAIR_INTAKE` | ไม่ตั้ง (ปิด) | ฟอร์มแจ้งซ่อมยังไม่เปิดใช้ |
| `gm-worker` | `GM_NOTIFICATION_ADAPTER` | `local` | เขียน log อย่างเดียว ไม่มีข้อความออกไปหาใคร; `disabled` = ปิดสนิท |
| | `GM_NOTIFY_SANDBOX` | ไม่ตั้ง | ไม่ตั้ง = ไม่ส่งถึงใครเลย |
| | `GM_WEB_BASE_URL` | `https://gm-dev.tdfb.co` | ลิงก์ในข้อความ |
| ห้ามตั้ง | `GM_TRELLO_*` | — | เปิดกับ project จริงแล้ว `gm-api` ไม่ยอมเริ่ม จนกว่าจะถึง Y05 |
| เว็บ (ตอน build) | ค่า Firebase ของ dev, API แบบโดเมนเดียวกัน | รองานข้อ 2 แถว 1 | `VITE_GM_PROD_BASE_URL` ไม่ตั้ง QR จึงมีลายน้ำ “ตัวอย่าง” |

ขนาด service (Part 6 §6.2): `gm-api` 1 vCPU / 512 MiB, concurrency 20, min 0, max 3 — `gm-worker` 1 vCPU / 512 MiB, concurrency 4, min 0, max 1, timeout 600 วินาที

## 4. ขึ้น dev

ลำดับสำคัญ: **Rules + index → API/worker → เว็บ** เพื่อให้เว็บรุ่นใหม่ไม่เจอหลังบ้านรุ่นเก่า

ตั้งตัวแปรก่อน และใส่ `--project` เองทุกคำสั่ง ห้ามตั้ง project เริ่มต้น:

```sh
export GM_DEV_PROJECT_ID=<project dev ที่อนุมัติ>
export REGION=<region ตามคำถามข้อ 4>
export COMMIT=$(git rev-parse --short HEAD)
export IMAGE=$REGION-docker.pkg.dev/$GM_DEV_PROJECT_ID/gm/gm-one-stop:$COMMIT
```

### 4.1 ก่อนกด

- [ ] `git status` สะอาด อยู่ที่ commit ที่ตกลงกัน และ `npm run verify` ผ่านที่ commit นี้
- [ ] `gcloud auth list` เป็นบัญชีที่อนุมัติ ไม่มีไฟล์ key หรือ token ใน environment
- [ ] `npm audit --omit=dev` เทียบกับที่บันทึกไว้ใน FU-17
- [ ] จดของเดิมไว้ถอย (ข้ามได้ในครั้งแรก) ลงตารางข้อ 11:

```sh
gcloud run revisions list --service=gm-api    --region=$REGION --project=$GM_DEV_PROJECT_ID
gcloud run revisions list --service=gm-worker --region=$REGION --project=$GM_DEV_PROJECT_ID
```

- [ ] จดตัวเลข reads / writes / deletes ของ Firestore ก่อน deploy
- [ ] มีข้อมูลที่ไม่อยากเสีย: export ก่อน (ข้อ 9)

อย่าใช้ `firebase deploy --dry-run` เป็นการ “ลองดูเฉยๆ” ก่อนได้รับอนุมัติ — help ของ CLI บอกว่าอาจเปิด API บน project ปลายทาง

### 4.2 Rules และ index

```sh
npx firebase deploy --only firestore --non-interactive --project=$GM_DEV_PROJECT_ID
gcloud firestore indexes composite list --project=$GM_DEV_PROJECT_ID
gcloud firestore fields ttls list --project=$GM_DEV_PROJECT_ID
```

- [ ] index ครบ 15 ตัวและพร้อมใช้ทุกตัว **ก่อน**ไปต่อ emulator ไม่ตรวจ index จึงเป็นครั้งแรกที่รู้ว่าขาดตัวไหน
- [ ] TTL 3 ตัว: `commands`, `outbox`, `integration_inbox` ที่ฟิลด์ `expire_at`
- ห้ามใส่ `--force`: CLI จะลบ index ที่ไม่มีในไฟล์
- `infra/storage.rules` (ปิดทุกอย่าง) deploy เฉพาะเมื่อผู้ดูแลผูก bucket กับ Firebase Storage

### 4.3 API และ worker

```sh
docker build -t $IMAGE . && docker push $IMAGE
```

**ครั้งแรก** (ยังไม่มี service จึงใช้ `--no-traffic` ไม่ได้ — gcloud ปฏิเสธ):

```sh
gcloud run deploy gm-worker --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID \
  --command=node --args=--enable-source-maps,apps/worker/dist/main.js \
  --service-account=gm-worker-run@$GM_DEV_PROJECT_ID.iam.gserviceaccount.com \
  --no-allow-unauthenticated --cpu=1 --memory=512Mi --concurrency=4 --min=0 --max=1 --timeout=600 \
  --set-env-vars=GM_ENVIRONMENT=dev,HOST=0.0.0.0,GM_NOTIFICATION_ADAPTER=local,GM_WEB_BASE_URL=https://gm-dev.tdfb.co

gcloud run deploy gm-api --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID \
  --command=node --args=--enable-source-maps,apps/api/dist/main.js \
  --service-account=gm-api-run@$GM_DEV_PROJECT_ID.iam.gserviceaccount.com \
  --no-allow-unauthenticated --cpu=1 --memory=512Mi --concurrency=20 --min=0 --max=3 \
  --set-env-vars=GM_ENVIRONMENT=dev,HOST=0.0.0.0,GM_ATTACHMENT_BUCKET=<bucket>,GM_ALLOWED_ORIGINS=https://gm-dev.tdfb.co
```

- [ ] ผู้ดูแลเปิด `gm-api` ให้เรียกได้ ตามคำถามข้อ 6 (`gm-worker` ต้องปิดต่อไป)

**ครั้งต่อไป** ส่งขึ้นโดยยังไม่รับงาน ตรวจก่อน แล้วค่อยสลับ:

```sh
gcloud run deploy gm-api --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID --no-traffic --tag=next
curl -i https://next---<ที่อยู่ของ gm-api>/api/public/contact        # ต้องได้ 200
gcloud run services update-traffic gm-api --to-revisions=<revision ใหม่>=100 --region=$REGION --project=$GM_DEV_PROJECT_ID
```

ทำแบบเดียวกันกับ `gm-worker` หลังใช้ `--no-traffic` หนึ่งครั้ง revision ใหม่จะไม่รับงานเองอีก **รวมถึงตอนแก้ค่า environment** ต้องสั่ง `update-traffic` ทุกครั้ง

### 4.4 เว็บ

```sh
npm run build -w @gm/web        # พร้อมค่า config ของ dev จากข้อ 2 แถว 1
npx firebase deploy --only hosting -m "$COMMIT" --non-interactive --project=$GM_DEV_PROJECT_ID
```

ไม่ใช้ preview channel ทดสอบ login หรือบันทึกงาน: ที่อยู่ของ preview ไม่อยู่ใน `GM_ALLOWED_ORIGINS` API จะตอบ 403 (ลองแล้วบน emulator)

## 5. ใช้ครั้งแรก: ข้อมูลที่ผู้ดูแลต้องใส่ด้วยมือ 2 รายการ

ลองแล้วบน emulator ตั้งแต่ฐานข้อมูลว่างจนสร้างงานแรกได้ (`DEV-0001`) ใส่ผ่านหน้า Firestore ใน console:

| เอกสาร | ฟิลด์ |
|---|---|
| `people/<อีเมล GM Admin คนแรก ตัวพิมพ์เล็ก>` | `email` (string, เหมือนชื่อเอกสาร), `name` (string), `role` = `gm_admin` (string), `active` = `true` (**boolean**) |
| `settings/routing` | `default_owner_by_type` (map ว่าง) |

ไม่ต้องสร้าง `access/…` ระบบสร้างเองตอน login ครั้งแรก

## 6. ใช้ครั้งแรก: ที่ GM Admin ตั้งในหน้าเว็บ

1. login ด้วยบัญชีที่ใส่ไว้ → ต้องเห็นเมนู Admin
2. `/admin/calendars` — วันทำการและวันหยุด **ก่อนตั้งข้อนี้ สร้างงานไม่ได้** (API ตอบ `CALENDAR_NOT_CONFIGURED`)
3. `/admin/users` — เพิ่มบัญชีทดสอบ ตั้ง role และตั้ง GM Admin คนที่สอง เผื่อคนแรกเข้าไม่ได้
4. `/admin/locations` — สร้างสถานที่ตั้งต้น 5 แห่ง
5. `/admin/content` — ช่องทางติดต่อที่แสดงก่อน login
6. `/admin/sla` — เวลาเป้าหมาย (เว้นได้ งานจะยังไม่มีกำหนด SLA)
7. `/admin/health` — ต้องเป็น “ปกติ” หลังสั่งรอบทำงานในข้อ 7.3

dev ใช้งานทดสอบ ไม่ใส่รายชื่อพนักงานทั้งบริษัทหรืองานลับจริง

## 7. ตรวจหลัง deploy

### 7.1 ใช้งานได้

- [ ] `https://gm-dev.tdfb.co` เปิดได้ HTTPS ถูกต้อง และเปิดลิงก์ลึก (เช่น `/admin/users`) ตรงๆ ได้
- [ ] Google login ผ่านบน Chrome, **iPhone/Safari และ Android จริง** (emulator พิสูจน์แทนไม่ได้, FU-87)
- [ ] สร้างงาน → รับงาน → รอผู้อื่น → เสร็จ; GM สองคนเปิดบอร์ดพร้อมกันเห็นงานเปลี่ยนโดยไม่ต้องโหลดใหม่
- [ ] เปิดครบทุกหน้าในเมนูด้วยข้อมูลจริง ดู console ว่าไม่มี error เรื่อง index

### 7.2 ข้อมูลไม่รั่ว — ข้อใดไม่ผ่านให้ไปข้อ 10 ทันที

- [ ] บัญชี Gmail ส่วนตัวเข้าไม่ได้; บัญชีบริษัทที่ไม่อยู่ในรายชื่อเห็นแค่ “บัญชีนี้ยังไม่ได้เปิดใช้งาน”
- [ ] `GET /api/admin/people` โดยไม่ login ได้ 401; ผู้ดูและพนักงานได้ 403
- [ ] ผู้ดูและพนักงานเปิด URL ของ GM ไม่ได้ และไม่เห็นงานลับในรายการหรือเมื่อเปิดลิงก์ตรง
- [ ] อ่านฐานข้อมูลตรงโดยไม่ login ต้องได้ 403:

```sh
curl -i "https://firestore.googleapis.com/v1/projects/$GM_DEV_PROJECT_ID/databases/(default)/documents/requests"
```

- [ ] เรียก `gm-worker` จากที่อยู่สาธารณะโดยไม่มีสิทธิ์ ต้องถูกปฏิเสธ
- [ ] ปิดบัญชีทดสอบใน `/admin/users` แล้วคนนั้นใช้ต่อไม่ได้ทันที
- [ ] Cloud Logging ไม่มีอีเมล ชื่องาน หรือ token

### 7.3 รอบทำงานเบื้องหลัง

dev ไม่มี Scheduler ให้สั่งเอง เปิดหน้าต่างแรกค้างไว้ แล้วสั่งในหน้าต่างที่สอง:

```sh
gcloud run services proxy gm-worker --port=8788 --region=$REGION --project=$GM_DEV_PROJECT_ID
npm run tick:local -w @gm/worker
```

- [ ] ได้ `tick 200` และ `ran: true`; `sent` เป็น 0 (dev ไม่ส่งถึงใคร)
- [ ] สั่งซ้ำทันที ไม่ทำงานเดิมซ้ำ

### 7.4 ปริมาณการใช้ — ทุกครั้งที่ deploy

- [ ] GM 3 คนเปิดบอร์ดทิ้งไว้ 15 นาทีโดยไม่มีใครแก้งานและไม่สั่ง tick: **writes ต้องเป็น 0** และ reads ต้องไม่เพิ่มเป็นจังหวะ (บอร์ดอ่านส่วนงานเสร็จใหม่วันละครั้ง หรือเมื่อกลับมาที่แท็บหลังเกิน 1 ชั่วโมง ถือว่าปกติ)
- [ ] แก้งาน 1 ใบ: reads เพิ่มตามจำนวนคนที่เปิดอยู่ ไม่เพิ่มเรื่อยๆ
- [ ] เปลี่ยนหน้า/กรอง/สลับแท็บไปมา แล้ว reads ไม่ทวีคูณ
- [ ] Cloud Run: min 0, max 3 / 1 และจำนวน instance กลับเป็น 0 เมื่อไม่มีคนใช้
- [ ] ดูอีกครั้งวันรุ่งขึ้น: reads ไม่เกิน 12,000, writes 2,000, deletes 500 ต่อวัน (กรอบใน Part 6 §6.12) และดู Billing reports ด้วย เพราะ export/import ไม่ขึ้นในกราฟ usage ของ Firestore

## 8. ถอยกลับ

ถอยสวนลำดับที่ขึ้น: **เว็บ → API/worker → Rules** ถอยเฉพาะส่วนที่มีปัญหาก็พอ ถ้าเป็นข้อมูลรั่วให้ไปข้อ 10 ก่อน

| ส่วน | วิธีถอย | ต้องรู้ |
|---|---|---|
| เว็บ | Firebase console → Hosting → ประวัติ release → Rollback หรือ `npx firebase hosting:clone <site>@<version เดิม> <site>:live --project=$GM_DEV_PROJECT_ID` | ไม่ต้อง build ใหม่ คนที่เปิดค้างต้องโหลดหน้าใหม่ |
| `gm-api`, `gm-worker` | `gcloud run services update-traffic <service> --to-revisions=<revision เดิม>=100 --region=$REGION --project=$GM_DEV_PROJECT_ID` | ค่า environment กลับไปเป็นของ revision นั้นด้วย; ห้ามลบ image ที่ revision เดิมใช้ |
| Rules | `git worktree add ../gm-prev <commit เดิม>` แล้ว deploy `--only firestore:rules` จากโฟลเดอร์นั้น | ตรวจข้อ 7.2 ซ้ำทุกครั้ง |
| Index | ไม่ต้องถอย ปล่อยตัวที่เพิ่มไว้ | การลบ index ทำให้เว็บรุ่นที่ยังใช้อยู่พัง |
| ข้อมูล | แก้ในแอปถ้าทำได้ การ import กลับเป็นทางสุดท้าย (ข้อ 9) | โค้ดใหม่ต้องอ่านข้อมูลเดิมได้ และโค้ดเดิมต้องอ่านข้อมูลใหม่ได้ |

หลังถอย: ตรวจข้อ 7.1–7.2 แบบย่อ จดเวลาที่ใช้ และบันทึกในข้อ 11 **การขึ้น dev ครั้งแรกต้องซ้อมถอยทั้งเว็บและ API อย่างน้อยหนึ่งครั้ง** (deploy commit เดียวกันซ้ำให้มี 2 รุ่น แล้วสลับไปมา)

## 9. ซ้อมสำรองและกู้คืน

ทำบน dev ก่อน pilot โดยผู้ดูแล เพราะเป็นสิทธิ์ export/import

1. จดจำนวนงานและคน แล้วสำรอง โดยเลือกเวลาย้อนหลังไม่กี่นาที ตรงนาทีพอดี (ไม่ใส่เวลา ข้อมูลในไฟล์อาจมาจากคนละช่วง):

   ```sh
   gcloud firestore export gs://<bucket สำรอง>/rehearsal-1 --snapshot-time=<เช่น 2027-01-05T03:20:00Z> --project=$GM_DEV_PROJECT_ID
   ```

2. หลังสำรองเสร็จ: ตั้งงานทดสอบ 1 ใบเป็นลับ, สร้างงานใหม่ 1 ใบ, ปิดบัญชีทดสอบ 1 คน
3. หยุดของที่ทำงานเอง: ตั้ง `gm-worker` เป็น `GM_NOTIFICATION_ADAPTER=disabled` และไม่สั่ง tick (prod: หยุด Scheduler ด้วย) ไม่อย่างนั้นข้อความที่เคยส่งแล้วอาจถูกส่งซ้ำ
4. กู้: `gcloud firestore import gs://<bucket สำรอง>/rehearsal-1 --project=$GM_DEV_PROJECT_ID`
5. ตรวจผล แล้วจับเวลารวมเทียบเป้า 1 วันทำการ

**import เขียนทับเอกสารที่ชื่อตรงกัน แต่ไม่ลบเอกสารที่เกิดหลังสำรอง** จำลองบน emulator (เขียนเอกสารชุดเดิมทับ) แล้วเกิดปัญหาจริง 3 อย่าง:

| สิ่งที่เกิด | ต้องทำหลังกู้ ก่อนเปิดให้ใช้ |
|---|---|
| **งานที่ตั้งเป็นลับหลังสำรองกลับเป็นงานปกติ** และขึ้นให้คนนอกทีมเห็น | จดเลขงานที่ตั้งลับหลังเวลาสำรอง แล้วตั้งลับซ้ำก่อนเปิดระบบ |
| **คนที่ถูกปิดบัญชีหลังสำรองกลับเข้าได้อีก** เพราะสิทธิ์ย้อนไปวันสำรอง | จดรายชื่อที่ปิดหรือลด role หลังเวลาสำรอง แล้วปิดซ้ำก่อนเปิดระบบ |
| **เลขงานซ้ำ** ตัวนับถอยกลับ งานใหม่ได้เลขเดียวกับงานที่เกิดหลังสำรอง (`DEV-0002` สองใบ) | ให้ผู้ดูแลแก้ `system_counters/request_sequence` → `last_issued` เป็นเลขสูงสุดที่มีอยู่ |

ถ้ากู้ระบบที่มีคนใช้จริง ต้องปิดทั้ง `gm-api` และการอ่าน (ข้อ 10 วิธีที่ 3 และ 4) ไว้จนแก้ครบทั้งสามเรื่อง หน้าเว็บจึงใช้แก้ไม่ได้ ต้องมี script หารายการและแก้ให้ ซึ่ง**ยังไม่ได้เขียน** ([FU-89](FOLLOW-UPS.md)) ระหว่างนี้ใช้ขั้นตอนนี้ซ้อมบน dev เท่านั้น

ไม่อยู่ในไฟล์สำรอง: บัญชี Google login, ค่า config, secret, ไฟล์ใน bucket และหน้าเว็บ

## 10. หยุดทันทีเมื่อ

- คนนอกทีมเห็นงานลับ ข้อมูลที่ GM เห็นอย่างเดียว หรืออ่านฐานข้อมูลตรงได้
- บัญชีที่ไม่ใช่ `@tdfb.co` หรือถูกปิดแล้วยังใช้ได้
- มีข้อความจริงออกไปหาคนที่ไม่ได้อยู่ในรายชื่อทดสอบ
- reads/writes เพิ่มเองตอนไม่มีคนใช้ หรือมี budget alert

วิธีหยุด เรียงตามแรง:

1. **คนเดียว** — ปิดบัญชีใน `/admin/users` มีผลทั้ง API และฐานข้อมูล
2. **แจ้งเตือน** — `gm-worker` ตั้ง `GM_NOTIFICATION_ADAPTER=disabled` (แล้ว `update-traffic` ไป revision ใหม่) และไม่สั่ง tick
3. **ห้ามบันทึก** — ผู้ดูแลปิดการเรียก `gm-api` จากภายนอก; หน้าเว็บที่เปิดอยู่**ยังอ่านข้อมูลได้**
4. **ห้ามอ่านทั้งหมด** — deploy Rules แบบปิดทุกอย่าง (ข้อ 2 แถว 8) นี่คือวิธีเดียวที่หยุดหน้าเว็บที่เปิดค้างจากการอ่าน Firestore

จากนั้นแจ้งเจ้าของโครงการและพี่ทิม เก็บ log และเวลาไว้ก่อนแก้

## 11. บันทึกผลทุกครั้ง

ใส่ในบันทึก session หรือ PR ไม่ใส่ชื่อคน อีเมล หรือ secret

| รายการ | ก่อน | หลัง |
|---|---|---|
| วันเวลา / commit / ผู้อนุมัติ | | |
| revision `gm-api` / `gm-worker` | | |
| Hosting version | | |
| Rules มาจาก commit | | |
| Firestore reads / writes / deletes (หลัง 15 นาที และวันรุ่งขึ้น) | | |
| ข้อ 7.1–7.4 ผ่านครบไหม ถ้าไม่ผ่านข้อไหน | | |
| ซ้อมถอยใช้เวลา / ซ้อมกู้ใช้เวลา | | |

## 12. ที่มา และสิ่งที่ยังไม่ยืนยัน

ยืนยันจากโปรแกรมที่ติดตั้งจริง (gcloud 570.0.0, firebase-tools 15.32.1): ชื่อคำสั่งและ flag ทั้งหมดข้างบน, ครั้งแรกใช้ `--no-traffic` ไม่ได้, `--force` ลบ index, `hosting:clone` รับ `<site>@<version>`

อ่านจากเอกสาร Google:

- [path ที่ Cloud Run สงวน](https://docs.cloud.google.com/run/docs/known-issues), [service สาธารณะ](https://docs.cloud.google.com/run/docs/authenticating/public), [export/import Firestore](https://firebase.google.com/docs/firestore/manage-data/export-import), [Hosting กับ Cloud Run](https://firebase.google.com/docs/hosting/cloud-run) (คำขอผ่าน Hosting ตัดที่ 60 วินาที ถึงจะตั้ง Cloud Run ไว้นานกว่า) — อ่านจากผลค้น ไม่ได้เปิดหน้าเต็ม
- [ราคา Cloud Run](https://cloud.google.com/run/pricing) — เปิดอ่านเต็มหน้า

ยังไม่ยืนยัน ต้องดูตอนมี project จริง:

- สิทธิ์ขั้นต่ำพอให้ CLI deploy ผ่านทุกขั้นหรือไม่ และคำสั่ง `proxy` ใช้กับบัญชีที่มีแค่ `run.invoker` ได้หรือไม่
- สิทธิ์ที่ Firestore ต้องมีเพื่อเขียน/อ่าน bucket สำรอง
- เวลาที่โดเมนและใบรับรอง HTTPS พร้อมใช้, เวลาที่สร้าง index เสร็จ
- เวลาที่ Rules ใหม่มีผลกับหน้าที่เปิดค้างไว้ (สำคัญกับข้อ 10)
- Google login แบบ popup ผ่านโดเมนของเราบนมือถือจริง
- ความเร็วและค่าใช้จ่ายจริงที่สิงคโปร์
