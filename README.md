# DunDaiDee Trade

แอปวิเคราะห์จุดซื้อ–ขายหุ้น SET50/SET100 ใช้คนเดียว

- `index.html` หน้าแอปที่เปิดได้เอง (สร้างจากไฟล์ด้านล่างด้วย `node make-index.mjs`) ใช้ `support.js` ที่อยู่ข้างกัน
- `Stock Zones v2.dc.html` ต้นฉบับจาก Claude Design แก้ที่นี่ แล้วรัน `node make-index.mjs` เพื่ออัปเดต `index.html`
- `manifest.json`, `sw.js`, `icon-*.png` สำหรับติดตั้งลงมือถือ/เดสก์ท็อป และเปิดออฟไลน์ (ต้องเปิดผ่าน https)
- `apps-script/Code.gs` ดึงราคา + ดัชนี SET จาก Yahoo ลง Google Sheet, ส่งสัญญาณเข้า Telegram
- `apps-script/วิธีตั้งค่า.md` วิธีตั้งค่า Google Sheet / Telegram / รหัสลับ

ต้นฉบับ: โปรเจกต์ Claude Design https://claude.ai/artifact/NNGn6KhidrLFkuxC6jibYx

## ความลับ
ที่เก็บนี้เป็นสาธารณะ จึงไม่มีความลับในไฟล์ใดเลย
- `TELEGRAM_TOKEN`, `GEMINI_KEY`, `APP_SECRET` อยู่ใน Script Properties ของ Apps Script
- แอปเก็บ `APP_SECRET` ไว้ใน localStorage ของเบราว์เซอร์แต่ละเครื่อง (ใส่ในหน้าตั้งค่า) ไม่ได้อยู่ในโค้ด
- Apps Script ปฏิเสธคำขอที่ไม่มีรหัสลับ จึงไม่มีใครอ่านข้อมูลพอร์ตจากลิงก์ `/exec` ได้แม้ลิงก์หลุด

## ห้าม
- ห้ามใส่ token จริงลงใน Code.gs ที่ commit
- ห้าม commit ไฟล์สำรอง `dundaidee-backup-*.json`
