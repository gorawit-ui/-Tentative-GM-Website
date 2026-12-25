# ขั้นตอนขึ้น dev และวิธีถอยกลับ

ฉบับร่าง 25 ธ.ค. 2569 (เตรียมงาน G02, ข้อ 9 เพิ่มจาก FU-89 และ FU-92) — **ยังไม่เคยรันกับ Google Cloud จริง และยังไม่ได้รับอนุมัติให้ deploy**

- ใช้กับ dev เท่านั้น prod เป็นหน้าที่ผู้ดูแล และ `npm run deploy:dev` ปฏิเสธ project ที่ชื่อเหมือน prod
- คำสั่งในไฟล์นี้เป็นร่างสำหรับ “Docker image + Cloud Run + Firebase CLI” ถ้าพี่ทิมตอบวิธีอื่น ([คำถามข้อ 3](QUESTIONS-INFRA-DEV.md)) ต้องแก้ข้อ 4 และ 8
- ข้อที่เขียนว่า “ลองแล้วบน emulator” = ลองกับ `gm-api`/`gm-worker` ที่ build แล้วและฐานข้อมูลว่าง 25 ธ.ค. 2569 ที่เหลือมาจากโค้ด, help ของ CLI และเอกสาร Google ตามข้อ 12

## 1. เริ่มได้เมื่อครบ 3 อย่าง

- [ ] พี่ทิมตอบ [คำถาม](QUESTIONS-INFRA-DEV.md) ข้อ 1–9 และสร้างของในรายการ ก. แล้ว
- [ ] งานโค้ดในข้อ 2 ที่ต้องทำก่อน เสร็จและ `npm run verify` ผ่าน
- [ ] เจ้าของโครงการอนุมัติ deploy dev **แยกอีกครั้ง** โดยระบุ project ID จริง

ทีม GM ต้องเตรียม: อีเมลของ GM Admin คนแรก, บัญชีทดสอบ `@tdfb.co` อย่างน้อย GM Staff 1, ผู้ดู 1, พนักงานทั่วไป 1, บัญชีบริษัทที่ไม่อยู่ในรายชื่อ 1 และบัญชี Gmail ส่วนตัว 1 (ไม่จดชื่อหรืออีเมลลง repo)

## 2. งานโค้ดที่ต้องทำก่อน

**เหลือแถวเดียว: ตัว deploy (แถว 4) รอคำตอบพี่ทิม** ที่เหลือทำแล้วและทดสอบบนเครื่องจำลอง 25 ธ.ค. 2569 ([บันทึก](sessions/G02-prep.md), [FU-88](FOLLOW-UPS.md))

| # | เรื่อง | สถานะ |
|---|---|---|
| 1 | เว็บรับ config ของ project จริง | ทำแล้ว — ค่าในข้อ 3, `apps/web/src/config.ts` |
| 2 | Docker image | ทำแล้ว — `Dockerfile`, `.dockerignore`; image เดียวใช้ทั้ง 2 service |
| 3 | Hosting: หน้าเว็บ, `/api/**` → `gm-api`, header และ CSP | ทำแล้ว — `firebase.json`; **region เขียนไว้เป็น `asia-southeast1` ถ้าคำถามข้อ 4 ตอบอย่างอื่นต้องแก้ตรงนี้ด้วย** |
| 4 | `deploy:dev` ยังไม่มีตัว deploy และ `infra/deploy/dev-targets.json` ยังว่าง | **ยังไม่ทำ** คำสั่งหยุดทุกครั้ง (ตั้งใจ) จนได้คำตอบข้อ 1, 3 |
| 5 | path ตรวจสุขภาพ | ทำแล้ว — `/health` ทั้ง 2 service (`/healthz` เลิกใช้ เพราะ Cloud Run สงวน path บางตัวที่ลงท้ายด้วย z) |
| 6 | GM Admin คนแรกและ `settings/routing` | ทำแล้ว — `npm run setup:first` (ข้อ 5) |
| 7 | `gm-api` เริ่มได้โดยไม่มี bucket รูป | ทำแล้ว — ไม่ตั้ง = API รูปตอบ 503 ส่วนอื่นใช้ได้ปกติ |
| 8 | Rules ฉุกเฉินแบบปิดทุกอย่าง | ทำแล้ว — `infra/emergency/` (ข้อ 10 วิธีที่ 4) |

ไม่กั้น dev แต่ต้องรู้: Cloud Tasks ยังไม่ต่อ (FU-20) แจ้งเตือนรอรอบ tick; Slack/อีเมลยังไม่ต่อ (FU-33, FU-34); สำรองข้อมูลรายวันเขียนแล้วแต่ปิดไว้จนตั้ง bucket (ข้อ 9.1); Trello เปิดบน project จริงไม่ได้จนถึง Y05

## 3. ค่าที่ต้องตั้ง

| ที่ | ค่า | ใน dev | หมายเหตุ |
|---|---|---|---|
| ทั้งสอง service | `GM_ENVIRONMENT` | `dev` | เลขงานขึ้นต้น `DEV-` |
| | `HOST` | ไม่ต้องตั้ง | image ตั้ง `0.0.0.0` ไว้แล้ว; `PORT` Cloud Run ใส่ให้เอง |
| `gm-api` | `GM_ATTACHMENT_BUCKET` | ไม่ตั้ง | รุ่นนี้ไม่ใช้รูป; ตั้งแล้วแต่ไม่ใช่ชื่อ bucket = ไม่ยอมเริ่ม |
| | `GM_ALLOWED_ORIGINS` | `https://gm-dev.tdfb.co` | เป็นค่าเริ่มต้นอยู่แล้ว ตั้งเมื่อโดเมนจริงต่างไป; รับ localhost ไม่ได้ |
| | `GM_REPAIR_INTAKE` | ไม่ตั้ง (ปิด) | ฟอร์มแจ้งซ่อมยังไม่เปิดใช้ |
| `gm-worker` | `GM_NOTIFICATION_ADAPTER` | `local` | เขียน log อย่างเดียว ไม่มีข้อความออกไปหาใคร; `disabled` = ปิดสนิท |
| | `GM_NOTIFY_SANDBOX` | ไม่ตั้ง | ไม่ตั้ง = ไม่ส่งถึงใครเลย |
| | `GM_WEB_BASE_URL` | `https://gm-dev.tdfb.co` | ลิงก์ในข้อความ |
| | `GM_BACKUP_BUCKET` | ไม่ตั้งในครั้งแรก | ชื่อ bucket สำรอง ไม่ใส่ `gs://`; ไม่ตั้ง = ไม่สำรอง (ข้อ 9.1) |
| | `GOOGLE_CLOUD_PROJECT` | project ID ของ dev เมื่อตั้งค่าข้างบน | ขาดหรือผิดรูปแบบ = ไม่ยอมเริ่ม |
| ห้ามตั้ง | `GM_TRELLO_*` | — | เปิดกับ project จริงแล้ว `gm-api` ไม่ยอมเริ่ม จนกว่าจะถึง Y05 |
| เว็บ (ตอน build) | `VITE_GM_ENVIRONMENT` | `dev` | ไม่ตั้ง = build สำหรับเครื่องตัวเอง ซึ่ง deploy ไม่ได้ |
| | `VITE_GM_FIREBASE_PROJECT_ID` | project ID ของ dev | ชื่อเหมือน prod = build หยุด |
| | `VITE_GM_FIREBASE_API_KEY` | ค่า `apiKey` ของ Firebase Web App | ไม่ใช่ความลับ แต่ไม่ commit ลง repo |
| | `VITE_GM_FIREBASE_AUTH_DOMAIN` | `gm-dev.tdfb.co` | โดเมนของเราเอง **ไม่ใช่** `…firebaseapp.com` ที่ console ให้มา ต้องตรงกับที่ผู้ใช้เปิด |
| | ห้ามตั้ง: `VITE_GM_API_BASE_URL`, `VITE_GM_*_EMULATOR_*` | — | API อยู่โดเมนเดียวกับเว็บ; ตั้งแล้ว build หยุด |
| | `VITE_GM_PROD_BASE_URL` | ไม่ตั้ง | QR จึงมีลายน้ำ “ตัวอย่าง” |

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
- [ ] มีข้อมูลที่ไม่อยากเสีย: export ก่อน (คำสั่งในข้อ 9.3 ลำดับที่ 2)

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
docker build --platform=linux/amd64 -t $IMAGE . && docker push $IMAGE
```

`--platform` จำเป็นเมื่อ build จาก Mac ชิป Apple; ขนาดที่ build ได้บนเครื่องจำลองประมาณ 95 MB แบบบีบอัด (448 MB บนดิสก์)

**ครั้งแรก** (ยังไม่มี service จึงใช้ `--no-traffic` ไม่ได้ — gcloud ปฏิเสธ):

```sh
gcloud run deploy gm-worker --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID \
  --command=node --args=--enable-source-maps,apps/worker/dist/main.js \
  --service-account=gm-worker-run@$GM_DEV_PROJECT_ID.iam.gserviceaccount.com \
  --no-allow-unauthenticated --cpu=1 --memory=512Mi --concurrency=4 --min=0 --max=1 --timeout=600 \
  --set-env-vars=GM_ENVIRONMENT=dev,GM_NOTIFICATION_ADAPTER=local,GM_WEB_BASE_URL=https://gm-dev.tdfb.co

gcloud run deploy gm-api --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID \
  --command=node --args=--enable-source-maps,apps/api/dist/main.js \
  --service-account=gm-api-run@$GM_DEV_PROJECT_ID.iam.gserviceaccount.com \
  --no-allow-unauthenticated --cpu=1 --memory=512Mi --concurrency=20 --min=0 --max=3 \
  --set-env-vars=GM_ENVIRONMENT=dev,GM_ALLOWED_ORIGINS=https://gm-dev.tdfb.co
```

- [ ] ผู้ดูแลเปิด `gm-api` ให้เรียกได้ ตามคำถามข้อ 6 (`gm-worker` ต้องปิดต่อไป)

**ครั้งต่อไป** ส่งขึ้นโดยยังไม่รับงาน ตรวจก่อน แล้วค่อยสลับ:

```sh
gcloud run deploy gm-api --image=$IMAGE --region=$REGION --project=$GM_DEV_PROJECT_ID --no-traffic --tag=next
curl -i https://next---<ที่อยู่ของ gm-api>/health        # ต้องได้ 200 และ "service":"gm-api"
gcloud run services update-traffic gm-api --to-revisions=<revision ใหม่>=100 --region=$REGION --project=$GM_DEV_PROJECT_ID
```

ทำแบบเดียวกันกับ `gm-worker` หลังใช้ `--no-traffic` หนึ่งครั้ง revision ใหม่จะไม่รับงานเองอีก **รวมถึงตอนแก้ค่า environment** ต้องสั่ง `update-traffic` ทุกครั้ง

### 4.4 เว็บ

```sh
VITE_GM_ENVIRONMENT=dev VITE_GM_FIREBASE_PROJECT_ID=$GM_DEV_PROJECT_ID \
  VITE_GM_FIREBASE_API_KEY=<apiKey ของ dev> VITE_GM_FIREBASE_AUTH_DOMAIN=gm-dev.tdfb.co \
  npm run build -w @gm/web
npx firebase deploy --only hosting -m "$COMMIT" --non-interactive --project=$GM_DEV_PROJECT_ID
```

ค่าผิดหรือขาด = build หยุดพร้อมบอกชื่อค่า และ `firebase deploy` ตรวจอีกชั้นก่อนส่งไฟล์: build สำหรับเครื่องตัวเองหรือของ project อื่นส่งขึ้นไม่ได้ (`scripts/check-hosting-build.mjs`) **`npm run build` ทั้ง repo เขียนทับโฟลเดอร์เดียวกัน** จึงให้ build เว็บเป็นคำสั่งสุดท้ายก่อน deploy

ไม่ใช้ preview channel ทดสอบ login หรือบันทึกงาน: ที่อยู่ของ preview ไม่อยู่ใน `GM_ALLOWED_ORIGINS` API จะตอบ 403 (ลองแล้วบน emulator)

## 5. ใช้ครั้งแรก: ตั้ง GM Admin คนแรก

ผู้ดูแลสั่งครั้งเดียว หลังข้อ 4.2 (project ต้องอยู่ใน `infra/deploy/dev-targets.json` แล้ว):

```sh
gcloud auth application-default login        # บัญชีผู้ดูแลเอง ไม่ใช้ไฟล์ key
GM_DEV_PROJECT_ID=$GM_DEV_PROJECT_ID npm run setup:first
```

script ถามอีเมลและชื่อของ GM Admin คนแรก แล้วให้พิมพ์ project ID ยืนยัน จากนั้นสร้าง 2 อย่างที่ไม่มีหน้าจอไหนสร้างได้: คนแรกใน `people` และ `settings/routing`

- สั่งซ้ำได้ ไม่แก้ของที่มีอยู่
- มี GM Admin แล้ว = หยุดด้วย `ADMIN_EXISTS` คนต่อไปเพิ่มในหน้า Admin
- คนนั้นอยู่ในรายชื่อด้วย role อื่นหรือถูกปิดอยู่ = หยุดด้วย `PERSON_EXISTS`
- ไม่แสดงอีเมลหรือชื่อออกหน้าจอหรือ log
- prod ใช้ script นี้ไม่ได้ วิธีของ prod ตกลงกับผู้ดูแลตอนเตรียม pilot

ไม่ต้องสร้าง `access/…` ระบบสร้างเองตอน login ครั้งแรก

## 6. ใช้ครั้งแรก: ที่ GM Admin ตั้งในหน้าเว็บ

1. login ด้วยบัญชีที่ใส่ไว้ → ต้องเห็นเมนู Admin
2. `/admin/calendars` — วันทำการและวันหยุด **ก่อนตั้งข้อนี้ สร้างงานไม่ได้** (API ตอบ `CALENDAR_NOT_CONFIGURED`)
3. `/admin/users` — เพิ่มบัญชีทดสอบ ตั้ง role และตั้ง GM Admin คนที่สอง เผื่อคนแรกเข้าไม่ได้
4. `/admin/locations` — สร้างสถานที่ตั้งต้น 5 แห่ง
5. `/admin/content` — ช่องทางติดต่อที่แสดงก่อน login
6. `/admin/sla` — เวลาเป้าหมาย (เว้นได้ งานจะยังไม่มีกำหนด SLA)
7. `/admin/health` — หลังสั่งรอบทำงานในข้อ 7.3 ทุกช่องต้องเป็น “ปกติ” ยกเว้น “ข้อมูลสำรอง” ที่เป็นเหลืองจนกว่าจะเปิดข้อ 9.1

dev ใช้งานทดสอบ ไม่ใส่รายชื่อพนักงานทั้งบริษัทหรืองานลับจริง

## 7. ตรวจหลัง deploy

### 7.1 ใช้งานได้

- [ ] `https://gm-dev.tdfb.co` เปิดได้ HTTPS ถูกต้อง และเปิดลิงก์ลึก (เช่น `/admin/users`) ตรงๆ ได้
- [ ] ตรวจ header ก่อน login เพราะเป็นครั้งแรกที่ใช้ Hosting จริง (เครื่องจำลองใช้ตัวจับ path ตัวเดียวกับ CLI แต่ไม่ใช่ Hosting):

```sh
curl -sI https://gm-dev.tdfb.co/ | grep -i "content-security\|cache-control"              # มี CSP และ no-cache
curl -sI https://gm-dev.tdfb.co/admin/users | grep -i "content-security\|cache-control"   # เหมือนกัน
curl -sI https://gm-dev.tdfb.co/__/auth/iframe | grep -i "content-security"               # ต้องไม่มี CSP ของเรา
curl -s  https://gm-dev.tdfb.co/gm-build.json | head -c 60                                # ต้องเป็นหน้าเว็บ ไม่ใช่ JSON
curl -sI https://gm-dev.tdfb.co/api/public/contact                                        # 200 จาก gm-api
```

- [ ] ระหว่าง login และใช้งาน เปิด console ดูว่าไม่มี error ที่ขึ้นต้น “Refused to …” หรือพูดถึง Content Security Policy ถ้า Google login ติด CSP ให้แก้ค่าใน `firebase.json` แล้ว deploy ใหม่ ไม่ลบ CSP ทั้งบรรทัด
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
| เว็บ | Firebase console → Hosting → ประวัติ release → Rollback หรือ `npx firebase hosting:clone <site>@<version เดิม> <site>:live --project=$GM_DEV_PROJECT_ID` | ไม่ต้อง build ใหม่ คนที่เปิดค้างต้องโหลดหน้าใหม่; ถ้ารูปหรือฟอนต์หายเฉพาะบางเครื่องหลังถอย ให้ล้าง cache ของ browser (ไฟล์ใน `/assets` ถูกจำไว้ 1 ปี รวมคำตอบ 404 ที่เจอช่วงสลับรุ่น) |
| `gm-api`, `gm-worker` | `gcloud run services update-traffic <service> --to-revisions=<revision เดิม>=100 --region=$REGION --project=$GM_DEV_PROJECT_ID` | ค่า environment กลับไปเป็นของ revision นั้นด้วย; ห้ามลบ image ที่ revision เดิมใช้ |
| Rules | `git worktree add ../gm-prev <commit เดิม>` แล้ว deploy `--only firestore:rules` จากโฟลเดอร์นั้น | ตรวจข้อ 7.2 ซ้ำทุกครั้ง |
| Index | ไม่ต้องถอย ปล่อยตัวที่เพิ่มไว้ | การลบ index ทำให้เว็บรุ่นที่ยังใช้อยู่พัง |
| ข้อมูล | แก้ในแอปถ้าทำได้ การ import กลับเป็นทางสุดท้าย (ข้อ 9) | โค้ดใหม่ต้องอ่านข้อมูลเดิมได้ และโค้ดเดิมต้องอ่านข้อมูลใหม่ได้ |

หลังถอย: ตรวจข้อ 7.1–7.2 แบบย่อ จดเวลาที่ใช้ และบันทึกในข้อ 11 **การขึ้น dev ครั้งแรกต้องซ้อมถอยทั้งเว็บและ API อย่างน้อยหนึ่งครั้ง** (deploy commit เดียวกันซ้ำให้มี 2 รุ่น แล้วสลับไปมา)

## 9. สำรองและกู้คืน

ลองแล้วบน emulator ด้วย export/import จริงของ emulator (25 ธ.ค. 2569) **ยังไม่เคยลองกับ Firestore จริง**

### 9.1 เปิดการสำรองทุกคืน

ผู้ดูแลทำครั้งเดียวต่อ project หลังได้คำตอบ[คำถามข้อ 10](QUESTIONS-INFRA-DEV.md):

```sh
gcloud storage buckets update gs://<bucket สำรอง> --lifecycle-file=infra/backup-bucket-lifecycle.json --project=$GM_DEV_PROJECT_ID
gcloud storage buckets describe gs://<bucket สำรอง> --format="default(lifecycle_config)" --project=$GM_DEV_PROJECT_ID
```

แล้วตั้ง `GM_BACKUP_BUCKET` และ `GOOGLE_CLOUD_PROJECT` ให้ `gm-worker` (ข้อ 3)

- กฎใน bucket ลบชุดที่เก่ากว่า 7 วันเอง ระบบเราไม่มีสิทธิ์ลบ **ไม่ตั้งกฎ = เก็บไปเรื่อยๆ และเสียค่าที่เก็บเพิ่ม** กฎลบเฉพาะไฟล์ใต้ `firestore/`; `--lifecycle-file` เขียนทับกฎเดิมทั้งชุด จึงใช้ bucket ที่มีไว้สำรองอย่างเดียว
- รอบทำงานแรกหลัง 03:00 สั่งสำรอง รอบถัดไปเห็นว่าเสร็จ จึงใช้อย่างน้อย 2 รอบ **dev ไม่มี Scheduler ต้องสั่ง tick เอง** (ข้อ 7.3)
- `/admin/health` ช่อง “ข้อมูลสำรอง”: เหลือง = ยังไม่เคยสำรองสำเร็จ, แดง = ชุดล่าสุดเก่ากว่า 30 ชั่วโมง ดูรหัสในช่องงานที่ล้มเหลวหรือ log: `EXPORT_HTTP_403` = สิทธิ์ของ `gm-worker-run` ไม่พอ, `EXPORT_ALREADY_RUNNING` = มี export/import อื่นค้างอยู่
- dev ที่ไม่สั่ง tick ทุกวันจะเป็นแดงเสมอ ไม่ใช่ความผิดปกติ

### 9.2 ทำไม import อย่างเดียวไม่พอ

import เขียนทับเอกสารที่ชื่อตรงกัน แต่ไม่ลบเอกสารที่เกิดหลังสำรอง ผลคือ:

- งานที่ตั้งเป็นลับหลังสำรอง **กลับไปให้คนนอกทีมเห็น**
- คนที่ถูกปิดบัญชีหรือลดสิทธิ์หลังสำรอง **กลับเข้าได้**
- เลขงานใหม่ซ้ำกับงานที่เกิดหลังสำรอง
- ข้อความที่ส่งไปแล้วถูกส่งซ้ำ และเบอร์ช่างที่ลบไปแล้วกลับมา
- การ์ด Trello ไม่ได้ย้อนตาม: งานเดียวได้การ์ดสองใบ งานที่ย้ายบอร์ดไปแล้วถูกยกเลิก และการ์ดได้ความเห็นเดิมซ้ำ

script ในข้อ 9.3 แก้ทั้งหมดนี้ด้วยกฎเดียว: **หลังกู้คืน ไม่มีใครเห็นหรือทำได้มากกว่าก่อนกู้คืน** สิ่งที่เคยเปิดให้กว้างขึ้นหลังสำรอง คนต้องเปิดใหม่เอง

### 9.3 กู้คืน

ผู้ดูแลเป็นคนทำ เพราะต้องมีสิทธิ์ export/import และ script ใช้ `gcloud auth application-default login` เหมือนข้อ 5

1. **ปิดระบบ** ไว้จนถึงข้อ 8: ปิดการเรียก `gm-api` และ deploy Rules ฉุกเฉิน (ข้อ 10 วิธีที่ 3 และ 4), ไม่สั่ง tick (prod: หยุด Scheduler) แล้วรอ 15 นาทีให้รอบที่ค้างจบ
2. **สำรองของตอนนี้ไว้ก่อน** เผื่อกู้ผิดชุด เลือกเวลาย้อนหลังไม่กี่นาที ตรงนาทีพอดี:

   ```sh
   gcloud firestore export gs://<bucket สำรอง>/before-restore-1 --snapshot-time=<เช่น 2027-01-05T03:20:00Z> --project=$GM_DEV_PROJECT_ID
   ```

   ชุดนี้อยู่นอก `firestore/` กฎ 7 วันจึงไม่ลบ ต้องลบเองเมื่อไม่ใช้แล้ว
3. **จดว่าก่อนกู้ใครเห็นอะไรได้** — ข้ามไม่ได้ถ้ายังอ่านฐานข้อมูลได้:

   ```sh
   GM_DEV_PROJECT_ID=$GM_DEV_PROJECT_ID npm run restore:before
   ```
4. **นำชุดที่เลือกกลับมา**:

   ```sh
   gcloud storage ls gs://<bucket สำรอง>/firestore/
   gcloud firestore import gs://<bucket สำรอง>/firestore/<วันที่>-<ลำดับ> --project=$GM_DEV_PROJECT_ID
   ```
5. **ดูว่าต้องแก้อะไร** (ไม่เขียนอะไร) แล้ว **แก้** โดยเลือกหนึ่งบรรทัดตามเหตุที่กู้คืน:

   ```sh
   GM_DEV_PROJECT_ID=$GM_DEV_PROJECT_ID npm run restore:check
   # ฐานข้อมูลเสีย: การ์ด Trello ใหม่กว่า ให้งานตามการ์ด
   GM_DEV_PROJECT_ID=$GM_DEV_PROJECT_ID npm run restore:repair -- --jobs-follow-cards
   # ย้อนความผิดพลาดที่ไปถึงการ์ดแล้ว (เช่น ยกเลิกงานผิดจำนวนมาก): ให้การ์ดตามงาน
   GM_DEV_PROJECT_ID=$GM_DEV_PROJECT_ID npm run restore:repair -- --cards-follow-jobs
   ```

   ไม่แน่ใจว่าทางไหน **ถามทีม GM ก่อน**: `--cards-follow-jobs` ทับสิ่งที่ทีมแก้บนการ์ดหลังเวลาที่สำรอง ไม่ว่าเลือกทางไหน `ลับ` ที่ติดบนการ์ดยังมีผล และ script ไม่ได้แก้การ์ดเอง การ์ดจะเปลี่ยนตอนสั่ง tick ในข้อ 7

   ต้องจบด้วย `Done and checked again.` ถ้าหยุดกลางทาง สั่ง `restore:repair` ซ้ำได้ ทำต่อจากเดิม **เก็บข้อความที่พิมพ์ออกมาไว้ทั้งสองคำสั่ง** เพราะหลังแก้แล้วบางรายการดูซ้ำไม่ได้อีก (มีแค่เลขงานและจำนวน ไม่มีชื่อหรืออีเมล)
6. **ดูรายการ “To look at by hand”** ที่ script พิมพ์ไว้ และให้ GM แก้หลังเปิดระบบ ยกเว้นงานที่ชื่อกลับไปเป็นชื่อเดิมซึ่งไม่ควรให้คนอื่นเห็น ให้ตกลงกันก่อนเปิด
7. **สั่ง tick ก่อนเปิด** อย่างน้อย 3 ครั้ง ห่างกันครั้งละ 5 นาทีขึ้นไป เพื่อให้งานกับการ์ด Trello ตรงกันก่อนมีคนเข้า สั่งต่อจนใน Firestore ไม่มีเอกสาร `integration_state/trello_relink` และไม่มี `scheduled_work/trello_sync-…` ที่ `state` เป็น `scheduled` และเลยเวลา `next_run_at` แล้ว
8. **เปิดระบบ**: Rules ปกติ → `gm-api` → เปิด Scheduler (prod) แล้วตรวจข้อ 7.1–7.2

**ทำข้อ 3 ไม่ได้** (ฐานข้อมูลอ่านไม่ได้หรือหายไปแล้ว): ใส่ `--without-capture` เพิ่มทั้งสองคำสั่ง เช่น `npm run restore:check -- --without-capture` และ `npm run restore:repair -- --without-capture --jobs-follow-cards`

- งานที่มีร่องรอยว่าถูกแก้หลังสำรอง จะเป็นลับทั้งหมด เห็นได้เฉพาะทีม GM กับผู้ขอ จนกว่า GM จะเปิด
- script ถามเลขงานสูงสุดที่เจอในอีเมล แชท หรือชื่อการ์ด Trello เพื่อไม่ให้ออกเลขซ้ำ
- tick ในข้อ 7 ค้นการ์ดที่สร้างหลังชุดสำรองบนทุกบอร์ดก่อน แล้วจึงซิงก์ **ถ้าเปิดระบบก่อนค้นเสร็จ งานที่เป็นลับบนการ์ดอาจยังไม่ลับในเว็บ**
- ถ้า `trello_relink` ไม่หายหลัง 3 tick ดูรหัสใน `scheduled_work/trello_reconcile-relink`: `TRELLO_BOARD_UNREAD` = มีบอร์ดที่บัญชีบอทอ่านไม่ได้ หรือ token ใช้ไม่ได้ แก้แล้วสั่ง tick ใหม่ ระบบค้นซ้ำเองทุก tick และ**งาน Trello ทั้งหมดรอจนอ่านครบทุกบอร์ดที่เปิดใช้** ถ้าเลิกใช้บอร์ดนั้นแล้ว ให้ GM Admin ปิดบอร์ดที่ `/admin/trello`
- การ์ดของงานที่หายไปกับฐานข้อมูลกลายเป็นงานใหม่ได้เลขใหม่; การ์ดลับได้ชื่อ “งานภายใน …” เพราะชื่อจริงไม่เคยอยู่บนการ์ด
- ป้ายและเจ้าของบอร์ดเป็นของชุดสำรอง ให้ดูที่ `/admin/trello` ทันทีที่เปิดระบบ
- ถ้าฐานข้อมูลหายทั้งหมด **ไม่มีร่องรอยเหลือให้รู้ว่างานไหนถูกตั้งลับหรือใครถูกปิดบัญชีหลังสำรอง** ต้องถามทีม GM และแก้ก่อนเปิดระบบ

script หยุดพร้อมรหัส:

| รหัส | แปลว่า |
|---|---|
| `NO_CAPTURE` | ยังไม่ได้ทำ `restore:before` |
| `IMPORT_NOT_SEEN` | ยังไม่ได้ import หรือ import ยังไม่เสร็จ |
| `REPAIR_FIRST` | รอบก่อนยังแก้ไม่จบ ทำ `restore:repair` ให้เสร็จก่อน |
| `CAPTURE_THERE` | มีข้อมูลจาก `restore:before` อยู่แล้ว ไม่ต้องใช้ `--without-capture` |
| `JOB_NOT_REPAIRED` | งานเลขนั้นแก้ไม่ได้ สั่งซ้ำหนึ่งครั้ง ถ้าหยุดที่เดิม **ห้ามเปิดระบบ** แจ้งคนดูแลโค้ด |
| `CARDS_UNDECIDED` | งานที่ย้อนกลับมีการ์ด Trello แต่ยังไม่ได้เลือก `--jobs-follow-cards` หรือ `--cards-follow-jobs` (ข้อ 5) ยังไม่ได้เขียนอะไร |
| `NOT_CLEAN_YET` | แก้แล้วแต่ตรวจซ้ำยังไม่ครบ อาจมีคนหรือ tick เขียนอยู่ ตรวจข้อ 1 แล้วสั่งซ้ำ |

### 9.4 ซ้อมบน dev ก่อน pilot

1. เปิดข้อ 9.1 แล้วสั่ง tick 2 ครั้งห่างกันอย่างน้อย 5 นาที จน `/admin/health` ขึ้นเวลาของชุดล่าสุด
2. หลังสำรอง: ตั้งงานทดสอบ 1 ใบเป็นลับ, สร้างงานใหม่ 1 ใบ, ปิดบัญชีทดสอบ 1 คน และถ้าเปิดซิงก์กับ**บอร์ดทดสอบ**แล้ว: เปลี่ยนชื่อการ์ด 1 ใบ, ย้ายงาน 1 ใบไปให้ GM อีกคน
3. ทำข้อ 9.3 ทั้งหมด จับเวลารวมเทียบเป้า 1 วันทำการ
4. ต้องเห็น: งานลับยังลับ, บัญชีที่ปิดยังเข้าไม่ได้, งานที่สร้างใหม่ถัดไปได้เลขไม่ซ้ำ และประวัติของงานลับมีบรรทัด “กู้คืนข้อมูลจากชุดสำรอง…”; บนบอร์ดทดสอบ: จำนวนการ์ดเท่าเดิม ไม่มีความเห็นซ้ำ และงานที่ย้ายไม่ถูกยกเลิก
5. วันที่ 8 หลังเปิด: ใน bucket เหลือไม่เกิน 8 ชุด

**ใช้กับ prod ยังไม่ได้**: script รับเฉพาะ project dev ที่อนุมัติ วิธีของ prod ต้องตกลงกับผู้ดูแลก่อน pilot ([FU-91](FOLLOW-UPS.md))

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
4. **ห้ามอ่านทั้งหมด** — deploy Rules แบบปิดทุกอย่าง นี่คือวิธีเดียวที่หยุดหน้าเว็บที่เปิดค้างจากการอ่าน Firestore:

   ```sh
   npx firebase deploy --config infra/emergency/firebase.json --only firestore:rules --non-interactive --project=$GM_DEV_PROJECT_ID
   ```

   ปิดเฉพาะการอ่าน/เขียนตรงจาก browser: `gm-api` และ `gm-worker` ยังทำงาน ถ้าต้องหยุดทั้งหมดให้ทำข้อ 3 ด้วย; เปิดกลับ = `npx firebase deploy --only firestore:rules --non-interactive --project=$GM_DEV_PROJECT_ID` แล้วตรวจข้อ 7.2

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
- สิทธิ์ที่ `gm-worker-run` ต้องมีเพื่อสั่ง export และดูผล กับสิทธิ์ที่ Firestore ต้องมีเพื่อเขียน/อ่าน bucket สำรอง (ชื่อที่เขียนใน[คำถามข้อ 10](QUESTIONS-INFRA-DEV.md) เปิดเอกสารยืนยันไม่ได้)
- export/import ของ Firestore จริงทำงานเหมือนของ emulator, เวลาที่ใช้ และค่าใช้จ่าย
- กฎลบใน bucket ทำงานตามที่เขียน (ดูได้ในวันที่ 8)
- เวลาที่โดเมนและใบรับรอง HTTPS พร้อมใช้, เวลาที่สร้าง index เสร็จ
- เวลาที่ Rules ใหม่มีผลกับหน้าที่เปิดค้างไว้ (สำคัญกับข้อ 10)
- Google login แบบ popup ผ่านโดเมนของเราบนมือถือจริง และ script ของ Google (`apis.google.com`) ทำงานใต้ CSP ของเราหรือไม่ — เครื่องจำลองใช้ตัวแทนของ script นี้
- Hosting จริงตีความ path แบบยกเว้น (`!/__/**`) ใน `firebase.json` เหมือนที่ทดสอบหรือไม่ (ตรวจด้วย `curl` ในข้อ 7.1)
- image รันบน Cloud Run จริง (ทดสอบแล้วแค่กับ Docker บนเครื่องและ emulator)
- ความเร็วและค่าใช้จ่ายจริงที่สิงคโปร์
