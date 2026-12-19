# GeoWrisX AD — เฟิร์มแวร์ M5Stack StickS3 (v0.2.0)

เฟิร์มแวร์สายรัดข้อมือสำหรับเชื่อม StickS3 เข้ากับเว็บแอป GeoWrisX AD โดยตรง
(ไม่ใช้ Clerk บนบอร์ด — ใช้รหัสอุปกรณ์ `device_key` + `device_secret` รายเครื่อง)

## สิ่งที่เฟิร์มแวร์ทำ

| งาน | ปลายทาง | ความถี่ |
|---|---|---|
| ดึงค่าตั้งค่าผู้ป่วย + แจ้งเวอร์ชันเฟิร์มแวร์ | `GET /api/device-config?fw=0.2.0` | ตอนเชื่อมต่อครั้งแรก และทุก 10 นาที |
| ตั้งค่าผ่าน SoftAP `GeoWrisX-Setup` (192.168.4.1) | หน้าเว็บในเครื่อง (ไม่ต้องใช้เน็ต) | กด KEY2 ค้าง 3 วิ หรือยังไม่มีค่าใน NVS |
| ตั้งค่าผ่าน USB (Web Serial) | `GEO_CONFIG {ssid,pass,key,secret}` ทาง Serial 115200 | ทุกครั้งที่เสียบ USB |
| รายงานสถานะเครื่อง (ออนไลน์ + แบตเตอรี่) | `POST /api/device-event` (`DEVICE_STATUS`) | ทุก 60 วินาที |
| ดึงคิวคำสั่ง | `GET /api/device-commands` | ทุก 20 วินาที |
| ส่งพิกัด GPS (จาก GY-NEO-6M) | `POST /api/device-event` (`GPS_BATCH`) | เก็บจุดทุก 15 วินาที, ส่งทุก 30 วินาที หรือเมื่อครบ 30 จุด |
| กดปุ่ม KEY1 (G11) | บังคับซิงก์ทันที | ตามที่กด |

ทุกคำขอแนบ header `x-device-key` และ `x-device-secret`
ค่าเริ่มต้นชี้ไปที่ `https://geowrisx-ad-final.pages.dev` (แก้ได้ใน `platformio.ini` ด้วย `-DGEO_BASE_URL=...`)

## 1. ลงทะเบียนสายรัดในเว็บแอป (ทำก่อน flashed)

1. เข้า https://geowrisx-ad-final.pages.dev แล้วล็อกอิน
2. ไปที่ **ตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ**
3. เลือกผู้ป่วย แล้วเพิ่มอุปกรณ์: ประเภท **สายรัด**, ตั้งชื่อ เช่น `สายรัด StickS3`
4. กด **สร้างรหัสเชื่อมต่อ** (หรือปุ่มสร้างรหัสในแถวอุปกรณ์) แล้วคัดลอก **device_key** (`GW-XXXX-XXXX`) และ **device_secret** (`gxs_...`) เก็บไว้ — รหัสลับจะแสดงครั้งเดียว
5. ห้ามส่งรหัสลับให้ใคร / ห้ามใส่ในแชตหรือ commit

## 2. ต่อสาย GY-NEO-6M เข้ากับพอร์ต Grove ของ StickS3

พอร์ต Grove (HY2.0-4P) ของ StickS3 คือ PORT.A: ไฟ 5V + ขา G9 (เหลือง) / G10 (ขาว) — ไม่ใช่ I2C
เฟิร์มแวร์นี้ตั้ง UART1 ที่ 9600 baud: RX = G10, TX = G9

| GY-NEO-6M | สาย Grove | StickS3 |
|---|---|---|
| VCC | แดง | 5V |
| GND | ดำ | GND |
| TX | ขาว | G10 (RX ของ ESP32) |
| RX | เหลือง | G9 (TX ของ ESP32) |

หมายเหตุ
- ต่อ GPS ไว้ก่อน หรือจะทดสอบเฉพาะ Wi-Fi + สถานะออนไลน์โดยยังไม่ต่อ GPS ก็ได้ (หน้าจอจะขึ้น `GPS no fix`)
- GY-NEO-6M กินไฟตอนจับสัญญาณได้ถึงหลักสิบ mA — พอร์ต Grove จ่ายได้ ~0.38A แต่แนะนำให้ต่อ USB-C ช่วงทดสอบ/debug
- ถ้าใช้สายจัมเปอร์ jumper ที่มีขั้ว Grove หัวแยก 4 สาย ให้เช็กสีสายกับตารางก่อนทุกครั้ง

## 3. เชื่อมต่อง่าย (v0.2.0 — ไม่ต้องแก้โค้ด)

ทำได้ 2 ทางจากเว็บแอป **ตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ › เชื่อมต่อง่าย**

1. **SoftAP (มือถือ/คอมอะไรก็ได้)**: เพิ่มอุปกรณ์ประเภทสายรัด → คัดลอก **โค้ดเชื่อมต่อ** (`GW-XXXX-XXXX:gxs_...`) → กด KEY2 ค้าง 3 วิ (หรือเปิดเครื่องครั้งแรกที่ยังไม่มีค่า) → ต่อ Wi-Fi `GeoWrisX-Setup` → เปิด `192.168.4.1` → ใส่ Wi-Fi บ้าน + วางโค้ด → บันทึก (เก็บลง NVS และรีสตาร์ทเอง)
2. **USB (Chrome/Edge)**: เสียบ USB-C → กรอก Wi-Fi + วางโค้ดในหน้าเว็บ → กด “ตั้งค่าผ่าน USB” → เว็บส่ง `GEO_CONFIG {...}` ทาง Serial → เครื่องตอบ `GEO_CONFIG_OK` แล้วรีสตาร์ท

ค่าเชื่อมต่อถูกเก็บใน NVS (`Preferences` namespace `geowrisx`) — ไม่ต้อง build ใหม่เมื่อเปลี่ยน Wi-Fi/รหัส
ถ้า NVS ว่างจะ fallback ไปใช้ `include/secrets.h` (ถ้ามี) — ไฟล์นี้ถูก ignore ไม่ขึ้น git

> รีเซ็ตค่าเดิม: ส่ง `GEO_PORTAL` ทาง Serial หรือกด KEY2 ค้าง 3 วิ แล้วบันทึกค่าใหม่

## 4. อัปโหลดเข้าเครื่อง

ติดตั้ง PlatformIO (เครื่องนี้ติดตั้งไว้แล้วผ่าน `python -m pip install platformio`)

```powershell
cd "C:\Users\USER\OneDrive\Documents\Default Project\GeoWrisX-AD-Final\firmware\sticks3"
python -m platformio run -t upload
```

- ใช้สาย USB-C **แบบส่งข้อมูล (data)** ต่อกับคอม ถ้าเครื่องไม่เด้งพอร์ต: กดปุ่ม Power ค้างจนไฟ LED สีเขียวกระพริบ แล้วปล่อย (โหมด download) ค่อยสั่ง upload ซ้ำ
- ดู log จากเครื่องด้วย `python -m platformio device monitor -b 115200` (หรือ `Ctrl+C` เพื่อออก)
- ครั้งแรก PlatformIO จะดาวน์โหลด toolchain ESP32-S3 (~หลายร้อย MB) — รอครั้งเดียว

ถ้าใช้ VS Code + ส่วนขยาย PlatformIO: เปิดโฟลเดอร์ `firmware/sticks3` แล้วกด Upload (ลูกศรขวา)

## ผลที่ควรเห็น

- หน้าจอ StickS3: `GeoWrisX`, `WiFi OK`, `SRV OK`, `BAT xx%`, `GPS no fix`/`GPS FIX nsat`, `SYNC hh:mm:ss +7`, `KEY ...XXXX`
- ในเว็บแอป **ตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ**: อุปกรณ์ขึ้นสถานะออนไลน์ แบตเตอรี่ และ `เฟิร์มแวร์ 0.2.0`
- หน้าแรก/หน้าผู้ป่วย: `เชื่อมล่าสุด` อัปเดตทุกนาที
- ถ้าต่อ GPS และออกไปกลางแจ้งรอ fix 30 วินาที–3 นาที: จุดพิกัดจะขึ้นในหน้าแผนที่/เส้นทาง
- Serial log ตัวอย่าง

```
[ boot ] GeoWrisX StickS3 fw 0.2.0 · 1a2b3c4d · base=https://geowrisx-ad-final.pages.dev
[cfg] OK version=xxxx patient=...
[hb] online · bat=82% chg=0
[gps] +1 (1 buffered) lat=14.07... lng=100.60... sats=7
[gps] sent 1 points · 11:20:01 · left=0
```

## แก้ปัญหาเบื้องต้น

| อาการ | ตรวจสอบ |
|---|---|
| Serial ขึ้น `HTTP 401` | `DEVICE_KEY`/`DEVICE_SECRET` ไม่ตรง หรืออุปกรณ์ถูก archive / rotate secret ไปแล้ว — สร้างรหัสใหม่ในเว็บแล้วแก้ `secrets.h` |
| Serial ขึ้น `HTTP 404` | อุปกรณ์ถูกลบ หรือ URL ผิด — เช็ก `GEO_BASE_URL` |
| Serial ขึ้น `HTTP 400` | ข้อมูลส่งไม่ผ่าน validation (เช่น battery นอก 0–100, recorded_at ผิด) — ดูข้อความหลัง `400` |
| `SRV ...` ค้าง / `(network)` | Wi-Fi ต่อได้แต่ HTTPS ออกไม่ได้ — ตรวจเน็ต, ลอง hotspot มือถือ, เช็กว่า Wi-Fi เป็น 2.4 GHz |
| `WiFi ...` ไม่หาย | SSID/รหัสผ่านผิด หรือ router เป็น 5 GHz อย่างเดียว — ใช้ hotspot 2.4 GHz ทดสอบ |
| `GPS no fix` ตลอด | เสาอากาศยังไม่เห็นฟ้า / ต่อ RX-TX สลับ / บอด 9600 — ออกกลางแจ้งหรือใกล้หน้าต่าง รอ 1–3 นาที |
| อัปโหลดไม่ผ่าน `Failed to connect` | คนละพอร์ต/สายชาร์จอย่างเดียว/ต้องกด Power ค้างให้ LED เขียวกะพริบก่อนปล่อย |

## หมายเหตุของเครื่องนี้ (19 ธ.ค. 2569)

- ดิสก์ C: ใกล้เต็ม จึงย้าย PlatformIO core ไป `E:\platformio` และตั้ง environment variable ระดับผู้ใช้ `PLATFORMIO_CORE_DIR=E:\platformio` ให้แล้ว
- โฟลเดอร์ build `.pio/` ก็กินที่หลายสิบ–ร้อย MB ถ้า C: ยังไม่พอ ให้ย้ายโฟลเดอร์นี้ไป build บนไดรฟ์ E: (หรือล้างไฟล์ขยะบน C: ก่อน)
- ติดตั้ง PlatformIO ผ่าน `python -m pip install platformio` แล้ว (ใช้คำสั่ง `python -m platformio ...` ได้เลย)

## ผลการ build ล่าสุด (19 ธ.ค. 2569)

- `python -m platformio run` ผ่าน: `m5stack-sticks3` (espressif32 6.12.0 / Arduino-ESP32 3.20017 / M5Unified 0.3.1 / M5PM1 1.0.7 / TinyGPSPlus 1.1.0 / ArduinoJson 7.4.3)
- RAM 16.7% (54,800 / 327,680 ไบต์) · Flash 35.9% (1,198,417 / 3,342,336 ไบต์)
- build ครั้งแรกใช้เวลา ~9 นาที (ดาวน์โหลด toolchain/framework ครั้งเดียว) ครั้งต่อไปเร็วขึ้นมาก

## ข้อจำกัดของ v0.1.0 (ตั้งใจให้เป็นเวอร์ชันเชื่อมต่อก่อน)

- TLS ใช้ `setInsecure()` (เข้ารหัสแต่ยังไม่ pin root CA) — ต้องเปลี่ยนเป็น `setCACert()` ก่อนใช้งานจริง
- รหัส Wi-Fi/อุปกรณ์ฝังตอน compile (`secrets.h`) ยังไม่มีหน้าจอตั้งค่า Wi-Fi บนตัวเครื่อง
- แบตใน StickS3 มี 250 mAh — ถ้าต่อ Wi-Fi + ส่งข้อมูลต่อเนื่องจะอยู่ได้ไม่นาน (ระดับชั่วโมง) ระหว่างนำเสนอควรต่อ USB-C / power bank
- ยังไม่มี sleep/ประหยัดพลังงาน, ตรวจจับการหกล้ม (BMI270), แจ้งเตือนออกนอกพื้นที่อัตโนมัติจากตัวเครื่อง (เซิร์ฟเวอร์คำนวณ geofence จาก `GPS_BATCH` ให้อยู่แล้วเมื่อมีจุดพอ), หรือส่งเสียง/สั่น
- ข้อมูล GPS ที่ค้างใน RAM จะหายถ้าไฟดับ (ยังไม่มี store-and-forward ลง NVS)

## ไฟล์ที่เกี่ยวข้อง

- `platformio.ini` — ค่า build + ไลบรารี (M5Unified, M5PM1, TinyGPSPlus, ArduinoJson)
- `src/main.cpp` — โค้ดทั้งหมด
- `include/secrets.example.h` — แม่แบบ secrets
- `docs/device-registry-and-api-2026-12-18.md` — สัญญา API ฝั่งเซิร์ฟเวอร์
- `scripts/device-sim.mjs` — ตัวจำลองอุปกรณ์ไว้ทดสอบ API ก่อนของจริง
