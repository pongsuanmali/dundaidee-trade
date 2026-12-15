// สร้าง index.html จาก "Stock Zones v2.dc.html" (ต้นฉบับจาก Claude Design)
// รัน: node make-index.mjs   แล้ว commit ทั้งสองไฟล์
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('./Stock Zones v2.dc.html', import.meta.url), 'utf8');
const head = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>DunDaiDee Trade</title>
<meta name="description" content="แอปวิเคราะห์จุดซื้อ–ขายหุ้น SET50/SET100">
<link rel="manifest" href="manifest.json">
<link rel="icon" type="image/png" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-192.png">
<meta name="theme-color" content="#14181f">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="DunDaiDee">
<style>
/* มือถือ: แตะสองทีไม่ซูม (ยังถ่างนิ้วซูมได้) และไม่ซูมเองตอนแตะช่องพิมพ์ (iOS ซูมถ้าตัวอักษรเล็กกว่า 16px) */
html, body, button, a, input, textarea, select, [role="button"] { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
@media (pointer: coarse) { input:not([type="range"]), textarea, select { font-size: 16px !important; } }
</style>`;

const marker = /<meta charset="utf-8">\s*<meta name="viewport"[^>]*>/;
if (!marker.test(src)) throw new Error('ไม่พบ meta charset/viewport ในต้นฉบับ');
const out = src.replace(marker, () => head);
writeFileSync(new URL('./index.html', import.meta.url), out);
console.log('index.html', out.length, 'bytes');
