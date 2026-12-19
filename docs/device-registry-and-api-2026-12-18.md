# Device Registry + Device API (18 ธ.ค. 2569)

งานรอบนี้ปิดช่องว่างที่ทำให้ "อุปกรณ์จริงคุยกับคลาวด์ไม่ได้" โดยไม่ต้องมี Clerk session บนบอร์ด

## 1. สิ่งที่เพิ่ม/แก้

### ฐานข้อมูล (`db/schema.sql` ท้ายสุด — apply แล้วบน Neon)
- `public.devices` เพิ่ม `device_key`, `secret_hash`, `firmware_version`, `is_archived`, `paired_at`, `notes`, `updated_at`
  - `device_key` รูปแบบ `GW-XXXX-XXXX` (hex 4 ไบต์) มี unique index
  - `secret_hash` เก็บ SHA-256 hex ของ `device_secret` เท่านั้น (ไม่เก็บ plaintext)
- `public.device_commands` เพิ่ม `device_id` (ระบุเครื่องปลายทาง), `acknowledged_at`, `result`

### Pages Functions
| Route | Auth | หน้าที่ |
|---|---|---|
| `GET /api/devices?patient_id=` | Clerk | รายการอุปกรณ์ของผู้ป่วย (หรือทุกผู้ป่วยที่ดูแล) ไม่มี `secret_hash` |
| `POST /api/devices` | Clerk (เจ้าของหลัก) | สร้างอุปกรณ์ → คืน `device_key` + `device_secret` **ครั้งเดียว** (เก็บแค่ hash) |
| `PATCH /api/devices` | Clerk (เจ้าของหลัก) | เปลี่ยนชื่อ, `is_archived`, `notes`, `rotate_secret: true` → คืนรหัสใหม่ครั้งเดียว |
| `GET /api/device-config?fw=x.y.z` | Device headers | bundle เดียวกับ `device-profile` (schedules/ambience/routines/version) + ข้อมูลอุปกรณ์ · บันทึก `firmware_version` |
| `GET /api/device-commands` | Device headers | expire คำสั่งหมดอายุ, claim คำสั่ง `queued` → `sent` (สูงสุด 20) |
| `POST /api/device-commands` | Device headers | ack `{ command_id, status: executed/failed/expired, detail? }` |
| `POST /api/device-event` | Device headers **หรือ** `x-device-ingest-secret` เดิม | เพิ่มทางยืนยันตัวตนด้วย device key/secret (ไม่ต้องส่ง `device_id` หรือส่งต้องตรง) |
| `POST /api/device-command` | Clerk | เพิ่ม `device_id` (ไม่บังคับ) เลือกเครื่องปลายทาง · `UNLOCK_COMPARTMENT` ต้องเป็น `pillbox` เท่านั้น |

### Library ใหม่
- `functions/api/_lib/device-auth.js` — สร้าง key/secret, SHA-256, เทียบ hash แบบ constant-time, `authenticateDevice(request, env)` (rate-limit ผู้ที่ลองรหัสผิดต่อ IP), error 401 ข้อความเดียวกันไม่บอกว่า key หรือ secret ผิด
- `functions/api/_lib/profile-bundle.js` — แยก query bundle เดิมจาก `device-profile.js` ใช้ร่วมกับ `device-config.js`

## 2. Header ที่เฟิร์มแวร์ต้องส่ง
```
x-device-key: GW-1A2B-3C4D
x-device-secret: gxs_...
```
ทุก endpoint ของอุปกรณ์ใช้สอง header นี้ ไม่มี `Authorization: Bearer` ของ Clerk

## 3. ตัวอย่างเรียกด้วย curl (แทนค่าจริงเอง)
```bash
curl -s "https://geowrisx-ad-final.pages.dev/api/device-config?fw=0.1.0" \
  -H "x-device-key: GW-XXXX-XXXX" -H "x-device-secret: <DEVICE_SECRET>"

curl -s "https://geowrisx-ad-final.pages.dev/api/device-commands" \
  -H "x-device-key: GW-XXXX-XXXX" -H "x-device-secret: <DEVICE_SECRET>"

curl -s -X POST "https://geowrisx-ad-final.pages.dev/api/device-commands" \
  -H "x-device-key: GW-XXXX-XXXX" -H "x-device-secret: <DEVICE_SECRET>" \
  -H "content-type: application/json" \
  -d '{"command_id":"<uuid>","status":"executed","detail":"done"}'

curl -s -X POST "https://geowrisx-ad-final.pages.dev/api/device-event" \
  -H "x-device-key: GW-XXXX-XXXX" -H "x-device-secret: <DEVICE_SECRET>" \
  -H "content-type: application/json" \
  -d '{"event_type":"DEVICE_STATUS","status":"online","battery_percent":80}'
```

## 4. สัญญาเฟิร์มแวร์ (Prototype v0)
1. เก็บ `device_key`, `device_secret` ใน NVS (ไม่ hardcode ใน source)
2. บูต → ต่อ WiFi → `GET /api/device-config?fw=<ver>`
   - เก็บ `version` คู่กับ bundle ใน NVS; ถ้า `version` เดิม ข้ามการเขียน flash
   - เวลาอ้างอิง: DS3231 ในเครื่อง + UTC+7 คงที่; `local_time/dow/now_min` ใช้ตรวจ drift
3. ทุก 30–60 วิ: `GET /api/device-commands` → ทำคำสั่ง (SET_AMBIENCE / TEST_ALERT / PLAY_CALM_AUDIO) → `POST /api/device-commands` ack `executed`/`failed`
4. heartbeat: `POST /api/device-event` `DEVICE_STATUS` ทุก 60 วิ (มือถือ/บอร์ดส่ง battery%)
5. เหตุการณ์ผู้ป่วย (MED_EVENT ฯลฯ) ส่งผ่าน `POST /api/device-event` ด้วย headers ชุดเดียวกัน
6. ออฟไลน์: ทำงานตามตารางใน NVS ต่อ + เก็บคิวอีเวนต์ แล้วค่อย flush เมื่อกลับมาออนไลน์

### การส่งคำสั่งจากฝั่งผู้ดูแล
- `device_id` ระบุเครื่อง → ได้เฉพาะเครื่องนั้น
- ไม่ระบุ `device_id` (พฤติกรรมเดิม) → เครื่องแรกของผู้ป่วยที่ poll จะ claim ไป
- `UNLOCK_COMPARTMENT` ส่งถึงเฉพาะ `pillbox` (ทั้งขา GET และ ack)
- คำสั่งที่หมดอายุจะถูก mark `expired` ตอน poll/ack และไม่ถูกส่ง

## 5. ตัวจำลองอุปกรณ์ (ไม่ต้องมีบอร์ด)
```powershell
cd GeoWrisX-AD-Final
$env:DEVICE_KEY = "GW-XXXX-XXXX"
$env:DEVICE_SECRET = "gxs_..."
node scripts/device-sim.mjs --once   # sync config + poll/ack + ส่ง DEVICE_STATUS
node scripts/device-sim.mjs          # วนทุก 10 วิ (POLL_SEC ปรับได้)
```
ไม่พิมพ์ secret ออกจอ · `BASE_URL` เปลี่ยนไปทดสอบ local ได้

## 6. หน้าเว็บ (`src/components/DeviceManager.jsx` ในหน้าตั้งค่า)
- การ์ด "อุปกรณ์และรหัสเชื่อมต่อ": เลือกผู้ป่วย → ดูสถานะ/แบต/เชื่อมล่าสุด/เฟิร์มแวร์/`device_key`
- เพิ่มอุปกรณ์ (กล่องยา / สายรัด / เกตเวย์) → แสดง `device_key` + `device_secret` ครั้งเดียว พร้อมปุ่มคัดลอก/คัดลอกทั้งชุด (JSON) และแจ้งเตือนให้บันทึกก่อนปิด
- สร้างรหัสใหม่ (rotate secret) และเก็บเข้าคลัง/กู้คืน (มีขั้นยืนยัน)
- การ์ดหน้าหลัก: ปุ่ม "อุปกรณ์" ใต้ผู้ป่วย (เจ้าของหลัก) → เปิดหน้าตั้งค่าที่ผู้ป่วยรายนั้น; อุปกรณ์เก่าที่ยังไม่มีรหัสขึ้นคำเตือนสีเหลือง
- ข้อความ toast อนุมัติกล่องยาเลิกอ้าง MQTT/Device Gateway

## 7. ผลตรวจ (18–19 ธ.ค. 2569)
- `node --env-file=.dev.vars scripts/run-schema.mjs` → schema applied ok (118 statements)
- `npm run check` → 43 Pages Functions + build ผ่าน
- ทดสอบกับ `wrangler pages dev` + device fixture ชั่วคราว (ลบแล้ว):
  - `device-config` 200 (ขอบเขตผู้ป่วยถูก, บันทึก firmware), secret ผิด/ไม่ส่ง → 401
  - `device-commands`: claim ครั้งเดียว (2 คำสั่ง), คำสั่งหมดอายุถูก mark expired, poll ซ้ำได้ 0, legacy untargeted ถูก claim + ผูก `device_id`
  - ack `executed` บันทึก `acknowledged_at/result`, ack ซ้ำ 404, status ผิด 400
  - `device-event` ด้วย device auth สำเร็จ + อัปเดต battery/status, `device_id` ไม่ตรง 400, shared secret ผิด 401
  - `GET/POST/PATCH /api/devices` ไม่มี Clerk → 401
  - SQL ของ rename/rotate ผ่าน; หลัง rotate secret เดิม 401, secret ใหม่ 200
- ภาพหน้าจอ DeviceManager 320/390/1280 ผ่าน (credential box ไม่ล้นจอ 320; ตรวจ light + dark)
- 19 ธ.ค. 2569: พอร์ตงานนี้เข้า repo GeoWrisX-AD-Final ครบ (backend ชุดเดียวกัน, DeviceManager ปรับใช้ Card/Button/Badge ของ Final, เพิ่มปุ่มอุปกรณ์ใน HomeView/PatientsView, กรองอุปกรณ์ archived) + ทดสอบ local ซ้ำผ่าน (fixture ชั่วคราวลบแล้ว)

## 8. งานที่ยังเหลือ
- ยังไม่ได้ทดสอบปุ่ม POST/PATCH `/api/devices` ผ่าน Clerk session จริงในเบราว์เซอร์ (หน้า authenticated ถูก Clerk กั้น) — ตรวจ logic ด้วย SQL/401 แล้ว รอทดสอบกับบัญชีจริง
- ไม่มี audit log การ rotate secret (เพิ่มภายหลังได้)
- `device-event` ยังไม่กัน replay ด้วย nonce (มี `client_ref` กันข้อมูลซ้ำระดับแถว + rate limit ต่ออุปกรณ์)
- ฝั่งกล่องยา: ยังไม่ได้เขียนเฟิร์มแวร์ v0 ที่เรียก endpoint ชุดนี้ (`device-sim.mjs` ใช้ตรวจฝั่งเซิร์ฟเวอร์แทนได้)
