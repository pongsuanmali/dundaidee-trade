// DunDaiDee Trade: ดึงราคา + ปันผล (XD) + ตัวแทนตลาด (กองทุน SET50 · TDEX) จาก Yahoo Finance ลง Google Sheet, เปิดเป็นลิงก์ JSON ให้แอป และส่งสัญญาณเข้า Telegram
// ความลับทั้งหมดเก็บใน Script Properties (Apps Script → ตั้งค่าโปรเจกต์ → คุณสมบัติของสคริปต์) ห้ามพิมพ์ลงในโค้ดนี้
//   TELEGRAM_TOKEN  token จาก @BotFather
//   GEMINI_KEY      API key จาก aistudio.google.com (ใช้อ่านภาพที่ส่งเข้าบอท)
//   APP_SECRET      รหัสลับที่แอปต้องส่งมาทุกครั้ง (สร้างได้ด้วยฟังก์ชัน createAppSecret) ถ้าไม่ตั้ง สคริปต์จะปฏิเสธทุกคำขอ
const secret = k => PropertiesService.getScriptProperties().getProperty(k) || '';
const GEMINI_MODEL = 'gemini-2.5-flash';

const SYMBOLS = ['ADVANC','AOT','AWC','BANPU','BBL','BDMS','BEM','BH','BJC','BLA','BTS','CBG','CCET','COM7','CPALL','CPF','CPN','CRC','DELTA','EGCO','GPSC','GULF','HMPRO','IVL','KBANK','KKP','KTB','KTC','LH','MINT','MTC','OR','OSP','PTT','PTTEP','PTTGC','RATCH','SCB','SCC','SCGP','TCAP','TIDLOR','TISCO','TLI','TOP','TRUE','TTB','TU','VGI','WHA',
  'AMATA','AP','BCH','BCP','BGRIM','CENTEL','CHG','DOHOME','EA','ERW','GLOBAL','GUNKUL','JMT','KCE','M','PLANB','QH','SAWAD','SPALI','STA','TOA','WHAUP'];
// ตัวแทนตลาดสำหรับตัวกรอง "ตลาดขาลง": Yahoo ส่งดัชนี ^SET.BK มาแค่จุดเดียว จึงใช้กองทุน SET50 (TDEX) ที่มีราคาย้อนหลังครบแทน
const INDEX = { sym: 'SET', yahoo: 'TDEX.BK' };
const SECTORS = { 'ธนาคาร': 'KBANK BBL KTB SCB TTB TISCO KKP TCAP', 'พลังงาน': 'PTT PTTEP TOP BCP OR BANPU PTTGC IVL', 'โรงไฟฟ้า': 'GULF GPSC EGCO RATCH BGRIM EA GUNKUL WHAUP', 'พาณิชย์': 'CPALL CRC HMPRO GLOBAL DOHOME COM7 BJC', 'การแพทย์': 'BDMS BH BCH CHG', 'เงินทุน': 'KTC MTC SAWAD TIDLOR JMT', 'อสังหาฯ': 'CPN LH AP SPALI QH AWC AMATA WHA', 'ขนส่ง': 'AOT BEM BTS', 'สื่อสาร': 'ADVANC TRUE', 'ท่องเที่ยว': 'MINT CENTEL ERW', 'อาหาร': 'CPF TU CBG OSP M STA', 'อิเล็กทรอนิกส์': 'DELTA KCE CCET', 'ประกัน': 'BLA TLI', 'สื่อ': 'PLANB VGI', 'วัสดุก่อสร้าง': 'SCC SCGP TOA' };
const SECTOR_OF = {}; Object.keys(SECTORS).forEach(k => SECTORS[k].split(' ').forEach(s => { SECTOR_OF[s] = k; }));
const DEFAULT_WATCH = ['KTB', 'PTT', 'AOT', 'CPALL', 'ADVANC', 'KBANK', 'SCB', 'GULF'];
const DEFAULT_ST = { period: 30, zone: 25, stop: 100, stopV: 2,alertPct: 1.5, fill: 70, comm: 0.17, minNet: 1, adjXD: true, netFilter: true, alertSell: true, alertBuy: true, alertBreak: true, alertLeader: true, tgOn: true, tgDaily: false,
  trendFilter: true, trendLen: 50, slip: 1, trailStop: false, marketFilter: true, liqFilter: true, minValue: 20, earnFilter: true, earnDays: 5, sectorWarn: true };

const SHEET = 'prices';
const DIV_SHEET = 'divs';
const INTRA_SHEET = 'intraday';
const EARN_SHEET = 'earnings'; // กรอกเอง: symbol | date (yyyy-mm-dd) วันประกาศงบที่จะถึง
const FUND_SHEET = 'fund'; // งบการเงินจาก Yahoo (กำไร ส่วนผู้ถือหุ้น หนี้ จำนวนหุ้น) อัปเดตเองสัปดาห์ละครั้ง
const FUND_TYPES = ['NetIncome', 'StockholdersEquity', 'TotalDebt', 'OrdinarySharesNumber', 'OperatingCashFlow'];
const BACKUP_SHEET = 'backup'; // แอปสำรองหุ้นที่ถือ สมุดบันทึก รายการติดตาม และค่าตั้งไว้ที่นี่
const RANGE = '2y'; // ย้อนหลังราว 490 วันทำการ ให้ทดสอบย้อนหลังมีจำนวนไม้มากพอจะเชื่อผล
const TZ = 'Asia/Bangkok';
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const day = ts => Utilities.formatDate(new Date(ts * 1000), TZ, 'yyyy-MM-dd');
const props = () => PropertiesService.getScriptProperties();

// ---------- ดึงราคา ----------
function updatePrices() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
  const dsh = ss.getSheetByName(DIV_SHEET) || ss.insertSheet(DIV_SHEET);
  if (!ss.getSheetByName(EARN_SHEET)) ss.insertSheet(EARN_SHEET).getRange(1, 1, 1, 2).setValues([['symbol', 'date']]);
  const out = [['symbol', 'date', 'open', 'high', 'low', 'close', 'volume']];
  const divs = [['symbol', 'date', 'amount']];
  const names = SYMBOLS.concat([INDEX.sym]);
  const reqs = SYMBOLS.map(s => s + '.BK').concat([INDEX.yahoo]).map(y => ({
    url: 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(y) + '?range=' + RANGE + '&interval=1d&events=div',
    muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' }
  }));
  // ถ้ารันก่อน 17:00 แท่งของวันนี้ยังไม่ครบวัน (ตลาดปิด 16:30 + ATC) จึงไม่เก็บ ใช้ถึงราคาปิดของวันก่อน
  const now = new Date(); const today = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const partial = Number(Utilities.formatDate(now, TZ, 'HHmm')) < 1700;
  UrlFetchApp.fetchAll(reqs).forEach((res, i) => {
    if (res.getResponseCode() !== 200) return;
    const result = (JSON.parse(res.getContentText()).chart || {}).result;
    if (!result) return;
    const t = result[0].timestamp || [];
    const q = result[0].indicators.quote[0];
    t.forEach((ts, k) => {
      if (q.high[k] == null || q.low[k] == null) return;
      if (partial && day(ts) === today) return;
      out.push([names[i], "'" + day(ts), r2(q.open[k]), r2(q.high[k]), r2(q.low[k]), r2(q.close[k]), q.volume[k] || 0]);
    });
    const dv = ((result[0].events || {}).dividends) || {};
    Object.keys(dv).forEach(k => divs.push([names[i], "'" + day(dv[k].date), dv[k].amount]));
  });
  sh.clearContents();
  sh.getRange(1, 1, out.length, 7).setValues(out);
  dsh.clearContents();
  dsh.getRange(1, 1, divs.length, 3).setValues(divs);
  props().setProperty('updated', new Date().toISOString());
  const fu = props().getProperty('fundUpdated');
  if (!fu || Date.now() - new Date(fu).getTime() > 6 * 86400000) { try { updateFundamentals(); } catch (e) { console.log('fund: ' + e); } }
  checkAlerts(false);
}
// งบการเงินรายปี/รายไตรมาสของทุกหุ้น ใช้จัดอันดับ "งบดี ราคาไม่แพง" ในแอป (รันเองได้ ถ้าอยากได้ทันที)
function updateFundamentals() {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); const sh = ss.getSheetByName(FUND_SHEET) || ss.insertSheet(FUND_SHEET);
  const types = FUND_TYPES.map(t => 'annual' + t).concat(FUND_TYPES.map(t => 'quarterly' + t)).join(',');
  const until = Math.floor(Date.now() / 1000) + 86400 * 400;
  const reqs = SYMBOLS.map(s => ({ url: 'https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/' + s + '.BK?type=' + types + '&period1=1420070400&period2=' + until, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } }));
  const out = [['symbol', 'type', 'date', 'value']];
  UrlFetchApp.fetchAll(reqs).forEach((res, i) => {
    if (res.getResponseCode() !== 200) return;
    const ts = (JSON.parse(res.getContentText()).timeseries || {}).result || [];
    ts.forEach(x => { const t = x.meta && x.meta.type && x.meta.type[0]; (t && x[t] || []).forEach(e => { if (e && e.asOfDate && e.reportedValue && e.reportedValue.raw != null) out.push([SYMBOLS[i], t, "'" + e.asOfDate, e.reportedValue.raw]); }); });
  });
  if (out.length < 100) throw new Error('ดึงงบได้น้อยผิดปกติ (' + (out.length - 1) + ' แถว) ไม่เขียนทับของเดิม');
  sh.clearContents(); sh.getRange(1, 1, out.length, 4).setValues(out);
  props().setProperty('fundUpdated', new Date().toISOString());
}

function readSheet(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  return sh ? sh.getDataRange().getValues().slice(1) : [];
}
const iso = v => v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v).replace(/^'/, '').slice(0, 10);

function readEarn() {
  const earn = {};
  readSheet(EARN_SHEET).forEach(r => { const s = String(r[0] || '').toUpperCase().trim(); const d = iso(r[1]); if (s && /^\d{4}-\d{2}-\d{2}$/.test(d)) (earn[s] = earn[s] || []).push(d); });
  Object.keys(earn).forEach(s => earn[s].sort());
  return earn;
}
function readBackup() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BACKUP_SHEET); if (!sh) return null;
  try { return JSON.parse(sh.getRange(1, 1).getValue() || 'null'); } catch (e) { return null; }
}
function writeBackup(b) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); const sh = ss.getSheetByName(BACKUP_SHEET) || ss.insertSheet(BACKUP_SHEET);
  sh.getRange(1, 1).setValue(JSON.stringify(b)); sh.getRange(1, 2).setValue(new Date());
}

// ---------- ลิงก์สำหรับแอป ----------
// ตรวจรหัสลับ APP_SECRET ที่แอปส่งมา (GET: ?key=... / POST: ช่อง key ใน JSON) ถ้ายังไม่ได้ตั้ง APP_SECRET จะปฏิเสธทุกคำขอ
function authorized(key) {
  const want = secret('APP_SECRET'); const got = String(key || '');
  if (want.length < 16 || got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}
function denied() { return ContentService.createTextOutput(JSON.stringify({ error: 'unauthorized' })).setMimeType(ContentService.MimeType.JSON); }
// รันครั้งเดียวเพื่อสร้าง APP_SECRET แบบสุ่ม (ถ้ามีอยู่แล้วจะไม่เขียนทับ) แล้วดูค่าได้ที่ ตั้งค่าโปรเจกต์ → คุณสมบัติของสคริปต์
function createAppSecret() {
  if (secret('APP_SECRET')) throw new Error('มี APP_SECRET อยู่แล้ว ถ้าจะเปลี่ยนให้แก้ใน Script Properties เอง');
  props().setProperty('APP_SECRET', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
}
function doGet(e) {
  if (!authorized((e && e.parameter && e.parameter.key) || '')) return denied();
  const data = {}, div = {}, market = [];
  readSheet(SHEET).forEach(r => {
    const row = { d: iso(r[1]), open: r[2], high: r[3], low: r[4], close: r[5], vol: r[6] };
    if (r[0] === INDEX.sym) market.push(row); else (data[r[0]] = data[r[0]] || []).push(row);
  });
  readSheet(DIV_SHEET).forEach(r => (div[r[0]] = div[r[0]] || []).push({ d: iso(r[1]), amount: r[2] }));
  const intra = {};
  readSheet(INTRA_SHEET).forEach(r => {
    const d = iso(r[0]), s = r[1]; const m = intra[s] = intra[s] || {};
    const dd = m[d] = m[d] || { d, buyPct: r[6], sellPct: r[7], levels: [] };
    dd.levels.push({ p: r[2], buy: r[3], sell: r[4], ns: r[5] });
  });
  Object.keys(intra).forEach(s => { intra[s] = Object.keys(intra[s]).sort().slice(-20).map(k => intra[s][k]); });
  const fund = {};
  readSheet(FUND_SHEET).forEach(r => { const s = r[0], t = r[1]; if (!s || !t) return; const m = fund[s] = fund[s] || {}; (m[t] = m[t] || []).push([iso(r[2]), r[3]]); });
  const b = readBackup();
  return ContentService.createTextOutput(JSON.stringify({ updated: props().getProperty('updated'), data, div, intra, market, earn: readEarn(), fund, saved: b })).setMimeType(ContentService.MimeType.JSON);
}

// แอปส่งรายการหุ้นที่ติดตาม ค่าตั้ง หุ้นที่ถือ และสมุดบันทึกมาที่นี่ (sync) หรือขอให้ส่งข้อความทดสอบ (test)
function doPost(e) {
  let b = {}; try { b = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { return denied(); }
  if (!authorized(b.key)) return denied();
  const old = readBackup() || {};
  // ใช้เวลาที่แก้บนเครื่อง (b.at) ถ้าในชีตมีของที่ใหม่กว่าจากอีกเครื่อง ไม่เขียนทับ
  const at = /^\d{4}-\d{2}-\d{2}T/.test(String(b.at || '')) ? String(b.at) : new Date().toISOString();
  const stale = !!(old.at && at < old.at);
  if (!stale) {
    if (Array.isArray(b.watch)) props().setProperty('watch', JSON.stringify(b.watch));
    if (b.st) props().setProperty('st', JSON.stringify(b.st));
    if (b.hold) props().setProperty('hold', JSON.stringify(b.hold));
    if (Array.isArray(b.watch) || b.hold || Array.isArray(b.trades))
      writeBackup({ at: at, watch: b.watch || old.watch || [], st: b.st || old.st || {}, hold: b.hold || old.hold || {}, trades: Array.isArray(b.trades) ? b.trades : (old.trades || []) });
  }
  if (b.action === 'test') checkAlerts(true);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, stale: stale })).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Telegram ----------
// รันครั้งเดียวหลังใส่ TELEGRAM_TOKEN และทักบอทใน Telegram แล้ว 1 ข้อความ
function setupTelegram() {
  if (!secret('TELEGRAM_TOKEN')) throw new Error('เพิ่ม TELEGRAM_TOKEN ใน Script Properties ก่อน');
  const r = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + secret('TELEGRAM_TOKEN') + '/getUpdates').getContentText());
  const m = (r.result || []).reverse().find(u => u.message && u.message.chat);
  if (!m) throw new Error('ยังไม่พบข้อความ ให้ทักบอทใน Telegram ก่อน 1 ข้อความ แล้วรันใหม่');
  props().setProperty('chatId', String(m.message.chat.id));
  sendTelegram('<b>DunDaiDee Trade เชื่อมต่อสำเร็จ</b>\nจะส่งสัญญาณให้ทุกวันทำการหลังตลาดปิด');
}

function sendTelegram(text) {
  const chatId = props().getProperty('chatId');
  if (!secret('TELEGRAM_TOKEN') || !chatId) return false;
  UrlFetchApp.fetch('https://api.telegram.org/bot' + secret('TELEGRAM_TOKEN') + '/sendMessage', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true })
  });
  return true;
}

// ---------- คำนวณสัญญาณ (ตรรกะเดียวกับในแอป) ----------
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
// ช่วงราคาซื้อขาย (tick) ของ SET ตั้งแต่ 16 พ.ย. 2569 (ตรงกับในแอป)
const tickOf = p => p < 2 ? .01 : p < 10 ? .02 : p < 25 ? .05 : p < 50 ? .1 : p < 100 ? .25 : p < 200 ? .5 : p < 400 ? 1 : 2;
const rt = p => { const t = tickOf(p); return Math.round(p / t) * t; };
const f2 = n => n.toFixed(2);
function pctl(arr, p) { const a = arr.slice().sort((x, y) => x - y); const i = (a.length - 1) * p; const lo = Math.floor(i); return a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * (i - lo); }
function adjust(rows, divs) {
  if (!divs || !divs.length) return rows;
  return rows.map(r => { const a = divs.filter(x => r.iso < x.iso).reduce((s, x) => s + x.amount, 0); return a ? { iso: r.iso, open: r.open - a, high: r.high - a, low: r.low - a, close: r.close - a, vol: r.vol } : r; });
}
function trendOf(rows, s) {
  const L = s.trendLen || 50; if (!rows || rows.length < L + 5) return null;
  const sma = k => mean(rows.slice(rows.length - k - L, rows.length - k).map(r => r.close));
  const now = sma(0), ago = sma(5);
  return { sma: now, down: rows[rows.length - 1].close < now && now < ago };
}
// ค่าที่บันทึกจากรุ่นก่อน (ไม่มี stopV): แถบตัดขาดทุนเดิมไม่มีผลจริง จึงคืนเป็น 100% และช่วงเฉลี่ย 20 วันเดิมเปลี่ยนเป็น 30
function fixSt(o) {
  o = o || {}; const st = Object.assign({}, DEFAULT_ST, o);
  if (o.stopV !== 2) { st.stop = DEFAULT_ST.stop; if (o.period == null || o.period === 20) st.period = DEFAULT_ST.period; st.stopV = 2; }
  return st;
}
// ctx: { mkt: แนวโน้มของตลาด (กองทุน SET50 · TDEX) วันล่าสุด }
function analyze(rows, s, ctx) {
  const N = Math.min(s.period, rows.length); const w = rows.slice(-N);
  const last = rows[rows.length - 1], prev = rows[rows.length - 2] || last;
  const ah = mean(w.map(r => r.high)), al = mean(w.map(r => r.low));
  const span = Math.max(ah - al, tickOf(last.close)); const z = s.zone / 100;
  const tk = tickOf(last.close);
  const stop = Math.floor((al - Math.max(span * s.stop / 100, tk * 2)) / tk + 1e-9) * tk; const pos = (last.close - al) / span;
  const nearRes = last.close >= ah * (1 - s.alertPct / 100), nearSup = last.close <= al * (1 + s.alertPct / 100);
  const sellFill = rt(pctl(w.map(r => r.high), 1 - s.fill / 100));
  let k = last.close < stop ? 'warn' : (last.close > ah || pos >= 1 - z || nearRes) ? 'sell' : (pos <= z || nearSup) ? 'buy' : 'hold';
  const cm = s.comm / 100, sl = s.slip || 0;
  const inP = last.close + sl * tickOf(last.close), outP = sellFill - sl * tickOf(sellFill);
  const net = (outP * (1 - cm) - inP * (1 + cm)) / (inP * (1 + cm));
  let why = '';
  if (k === 'buy' && s.netFilter && net < s.minNet / 100) k = 'hold';
  const trend = trendOf(rows, s);
  if (k === 'buy' && s.trendFilter && trend && trend.down) { k = 'hold'; why = 'ขาลง'; }
  if (k === 'buy' && s.marketFilter && ctx && ctx.mkt && ctx.mkt.down) { k = 'hold'; why = 'ตลาดลง'; }
  const vols = w.map(r => r.vol || 0); const avgVal = mean(w.map(r => r.close * (r.vol || 0)));
  if (k === 'buy' && s.liqFilter && vols.some(v => v > 0) && avgVal < s.minValue * 1e6) { k = 'hold'; why = 'สภาพคล่องต่ำ'; }
  return { k, why, last, ah, al, stop, sellFill, net, avgVal, falling: last.close < prev.close };
}
const rets = rows => rows.slice(1).map((r, i) => r.close / rows[i].close - 1);
function corr(a, b) {
  const n = Math.min(a.length, b.length); if (n < 10) return 0; a = a.slice(-n); b = b.slice(-n);
  const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; sa += x * x; sb += y * y; }
  return sa && sb ? sab / Math.sqrt(sa * sb) : 0;
}
function leaderOf(sym, rowsOf, st, ctx) {
  const sec = SECTOR_OF[sym]; if (!sec) return null;
  const rS = rets(rowsOf(sym)).slice(-60); let best = null;
  SECTORS[sec].split(' ').filter(p => p !== sym).forEach(p => {
    const rows = rowsOf(p); if (!rows || rows.length < 20) return;
    const rP = rets(rows); const c = corr(rP.slice(-rS.length - 1, -1), rS);
    if (c > 0.3 && (!best || c > best.c)) best = { sym: p, c, ret: rP[rP.length - 1], k: analyze(rows, st, ctx).k };
  });
  if (best) best.down = best.ret <= -0.012 || best.k === 'warn';
  return best;
}
// จุดตัดขาดทุนแบบเลื่อนตาม: สูงสุดของจุดตัดตั้งแต่วันที่บันทึกต้นทุน
function trailStopOf(rows, h, st, ctx) {
  let i0 = h.since ? rows.findIndex(r => r.iso === h.since) : -1; if (i0 < 0) i0 = rows.length - 1;
  let best = h.stop > 0 ? +h.stop : -Infinity;
  for (let i = Math.max(1, i0); i < rows.length; i++) best = Math.max(best, analyze(rows.slice(0, i + 1), st, ctx).stop);
  return isFinite(best) ? best : null;
}
function bizDaysUntil(d) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); if (d < today) return -1;
  const a = new Date(today + 'T00:00:00'), b = new Date(d + 'T00:00:00'); let n = 0;
  while (a < b) { a.setDate(a.getDate() + 1); if (a.getDay() % 6 !== 0) n++; }
  return n;
}

function checkAlerts(force) {
  const p = props();
  const hold = JSON.parse(p.getProperty('hold') || '{}');
  const watch = (JSON.parse(p.getProperty('watch') || 'null') || DEFAULT_WATCH).concat(Object.keys(hold)).filter((x, i, arr) => arr.indexOf(x) === i);
  const st = fixSt(JSON.parse(p.getProperty('st') || '{}'));
  const dow = Number(Utilities.formatDate(new Date(), TZ, 'u'));
  if (!force && (!st.tgOn || dow >= 6)) return;
  const data = {}, div = {};
  readSheet(SHEET).forEach(r => (data[r[0]] = data[r[0]] || []).push({ iso: iso(r[1]), open: +r[2], high: +r[3], low: +r[4], close: +r[5], vol: +r[6] || 0 }));
  readSheet(DIV_SHEET).forEach(r => (div[r[0]] = div[r[0]] || []).push({ iso: iso(r[1]), amount: +r[2] }));
  const earn = readEarn();
  const mktRows = data[INDEX.sym]; const ctx = { mkt: trendOf(mktRows, st) };
  const cache = {};
  const rowsOf = s => cache[s] || (cache[s] = data[s] ? (st.adjXD ? adjust(data[s], div[s]) : data[s]) : null);
  const lines = []; const buys = [];
  watch.forEach(sym => {
    const rows = rowsOf(sym); if (!rows || rows.length < 5) return;
    const a = analyze(rows, st, ctx); const px = f2(a.last.close);
    const h = hold[sym]; const cm = st.comm / 100; const held = h && h.cost > 0 && h.qty > 0;
    const nextEarn = (earn[sym] || []).map(d => ({ d, n: bizDaysUntil(d) })).find(x => x.n >= 0);
    if (a.k === 'buy' && st.earnFilter && nextEarn && nextEarn.n <= st.earnDays) { a.k = 'hold'; a.why = 'ใกล้ประกาศงบ'; }
    const mine = held ? (() => { const bc = h.cost * (1 + cm) * h.qty, pl = a.last.close * (1 - cm) * h.qty - bc; return '\nที่คุณถือ ' + h.qty + ' หุ้น ทุน ' + f2(+h.cost) + ': ' + (pl >= 0 ? '+' : '') + (pl / bc * 100).toFixed(2) + '% (' + (pl >= 0 ? '+' : '') + Math.round(pl).toLocaleString() + ' บาท)'; })() : '';
    const n0 = lines.length;
    if (a.k === 'sell' && st.alertSell) lines.push(`<b>${sym}</b> ${px} · ${a.falling ? 'ควรขายก่อนราคาลง' : 'ใกล้แนวต้าน เตรียมขาย'}\nจุดขาย ${f2(a.ah)} · ขายได้จริง ${f2(a.sellFill)}`);
    if (a.k === 'buy' && st.alertBuy) {
      const sameSec = Object.keys(hold).filter(k => k !== sym && SECTOR_OF[k] && SECTOR_OF[k] === SECTOR_OF[sym] && hold[k].cost > 0 && hold[k].qty > 0);
      lines.push(`<b>${sym}</b> ${px} · โซนเข้าซื้อ\nเป้าขาย ${f2(a.sellFill)} · ตัดขาดทุน ${f2(a.stop)} · กำไรสุทธิ ${(a.net * 100).toFixed(2)}%` +
        (nextEarn && nextEarn.n <= 20 ? `\nประกาศงบ ${nextEarn.d}` : '') +
        (st.sectorWarn && sameSec.length ? `\nถือ ${sameSec.join(', ')} กลุ่มเดียวกันอยู่แล้ว ระวังเสี่ยงซ้ำกลุ่ม` : ''));
      buys.push({ sym, net: a.net });
    }
    if (a.k === 'warn' && st.alertBreak) lines.push(`<b>${sym}</b> ${px} · หลุดแนวรับ\nต่ำกว่าจุดตัดขาดทุน ${f2(a.stop)}`);
    if (held && st.trailStop && a.k !== 'warn') {
      const ts = trailStopOf(rows, h, st, ctx);
      if (ts && a.last.close < ts) lines.push(`<b>${sym}</b> ${px} · หลุดจุดตัดแบบเลื่อนตาม\nต่ำกว่า ${f2(ts)} ควรขายเพื่อเก็บกำไร/จำกัดขาดทุน`);
    }
    if (mine && lines.length > n0) lines[n0] += mine;
    if (st.alertLeader) { const L = leaderOf(sym, rowsOf, st, ctx); if (L && L.down) lines.push(`<b>${sym}</b> · หุ้นนำลง ระวังพรุ่งนี้\n${L.sym} ลง ${(L.ret * 100).toFixed(2)}% ปกติ ${sym} มักลงตามในวันถัดไป`); }
  });
  if (st.sectorWarn) {
    const bySec = {}; buys.forEach(b => { const sc = SECTOR_OF[b.sym]; if (sc) (bySec[sc] = bySec[sc] || []).push(b); });
    Object.keys(bySec).filter(sc => bySec[sc].length >= 2).forEach(sc => {
      const l = bySec[sc].sort((x, y) => y.net - x.net);
      lines.push(`<b>สัญญาณซื้อซ้ำกลุ่ม${sc}</b>\n${l.map(x => x.sym).join(', ')} มักขึ้นลงพร้อมกัน ถ้าจะซื้อเลือกตัวเดียว ตัวที่กำไรสุทธิคาดสูงสุดคือ ${l[0].sym}`);
    });
  }
  const mktLine = ctx.mkt ? `\nตลาด (SET50 · TDEX) ${ctx.mkt.down ? 'อยู่ในขาลง' + (st.marketFilter ? ' · งดสัญญาณซื้อ' : '') : 'ไม่อยู่ในขาลง'}` : '';
  const head = `<b>DunDaiDee Trade · ${Utilities.formatDate(new Date(), TZ, 'd/M/yyyy')}</b>${mktLine}`;
  if (lines.length) sendTelegram(head + '\n\n' + lines.join('\n\n'));
  else if (force || st.tgDaily) sendTelegram(head + '\nวันนี้ไม่มีหุ้นที่ติดตามเข้าเงื่อนไข');
}

// รันครั้งเดียว: ดึงราคาและส่งแจ้งเตือนทุกวันเวลา 18:00
function setupDailyTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'updatePrices').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('updatePrices').timeBased().everyDays(1).atHour(18).inTimezone(TZ).create();
}

// ---------- อ่านภาพ "ปริมาณตามราคา" ที่ส่งเข้าบอท ----------
// รันครั้งเดียว (หลัง setupTelegram): ให้สคริปต์เช็กข้อความใหม่ในบอททุก 1 นาที
function setupPhotoReader() {
  if (!secret('GEMINI_KEY')) throw new Error('เพิ่ม GEMINI_KEY ใน Script Properties ก่อน');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'pollTelegram').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('pollTelegram').timeBased().everyMinutes(1).create();
  sendTelegram('พร้อมรับภาพแล้ว ส่งภาพหน้าจอ <b>ปริมาณตามราคา</b> มาได้เลย\nถ้าในภาพไม่มีชื่อหุ้น ให้พิมพ์ชื่อหุ้นในคำบรรยายภาพ เช่น KTB');
}

const TG = () => 'https://api.telegram.org/bot' + secret('TELEGRAM_TOKEN');

function pollTelegram() {
  const p = props(); const chatId = p.getProperty('chatId'); if (!secret('TELEGRAM_TOKEN') || !chatId) return;
  const off = Number(p.getProperty('tgOffset') || 0);
  const r = JSON.parse(UrlFetchApp.fetch(TG() + '/getUpdates?timeout=0&offset=' + (off + 1), { muteHttpExceptions: true }).getContentText());
  (r.result || []).forEach(u => {
    p.setProperty('tgOffset', String(u.update_id));
    const m = u.message; if (!m || String(m.chat.id) !== chatId) return;
    try { handleMessage(m); } catch (e) { sendTelegram('อ่านภาพไม่สำเร็จ: ' + e.message); }
  });
}

function handleMessage(m) {
  let fileId = null, mime = 'image/jpeg';
  if (m.photo && m.photo.length) fileId = m.photo[m.photo.length - 1].file_id;
  else if (m.document && /^image\//.test(m.document.mime_type || '')) { fileId = m.document.file_id; mime = m.document.mime_type; }
  if (!fileId) { if (m.text) sendTelegram('ส่งภาพหน้าจอ <b>ปริมาณตามราคา</b> ของหุ้นมาได้เลย\nใส่คำบรรยายภาพเป็นชื่อหุ้นได้ เช่น KTB หรือ KTB 2026-12-10'); return; }
  const cap = (m.caption || '').toUpperCase();
  const capSym = (cap.match(/\b[A-Z][A-Z0-9]{0,7}\b/) || [])[0];
  const capDate = ((m.caption || '').match(/\d{4}-\d{2}-\d{2}/) || [])[0];
  const path = JSON.parse(UrlFetchApp.fetch(TG() + '/getFile?file_id=' + fileId).getContentText()).result.file_path;
  const blob = UrlFetchApp.fetch('https://api.telegram.org/file/bot' + secret('TELEGRAM_TOKEN') + '/' + path).getBlob();
  const j = readChart(Utilities.base64Encode(blob.getBytes()), mime);
  if (j.error) throw new Error(j.error);
  const sym = (capSym || String(j.symbol || '')).toUpperCase().replace(/\.BK$/, '');
  if (!sym || SYMBOLS.indexOf(sym) < 0) throw new Error('ไม่รู้ว่าเป็นหุ้นตัวไหน ส่งใหม่พร้อมพิมพ์ชื่อหุ้นในคำบรรยายภาพ');
  const levels = (j.levels || []).filter(l => l && l.price > 0);
  if (!levels.length) throw new Error('ไม่พบกราฟปริมาณตามราคาในภาพ');
  const d = capDate || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  saveIntra(d, sym, j.buyPct, j.sellPct, levels);
  const tb = levels.reduce((s, l) => s + (+l.buy || 0), 0), ts = levels.reduce((s, l) => s + (+l.sell || 0), 0), tn = levels.reduce((s, l) => s + (+l.ns || 0), 0);
  const bp = j.buyPct != null ? +j.buyPct : tb / (tb + ts + tn) * 100, sp = j.sellPct != null ? +j.sellPct : ts / (tb + ts + tn) * 100;
  const mx = k => levels.reduce((a, l) => (+l[k] || 0) > (+a[k] || 0) ? l : a, levels[0]);
  sendTelegram('<b>' + sym + '</b> บันทึกแล้ว (' + d + ')\nซื้อ ' + bp.toFixed(1) + '% · ขาย ' + sp.toFixed(1) + '%\nซื้อหนาสุด ' + (+mx('buy').price).toFixed(2) + ' · ขายหนาสุด ' + (+mx('sell').price).toFixed(2) + '\n' + levels.length + ' ช่วงราคา');
}

function readChart(b64, mime) {
  const prompt = 'คุณอ่านภาพหน้าจอแอปหุ้นไทย ตอบเป็น JSON เท่านั้น รูปแบบ ' +
    '{"symbol":"ชื่อย่อหุ้น หรือ null","last":ราคาล่าสุด หรือ null,"buyPct":%ซื้อ หรือ null,"sellPct":%ขาย หรือ null,' +
    '"levels":[{"price":ราคา,"buy":ปริมาณซื้อ,"sell":ปริมาณขาย,"ns":ปริมาณ non-side}]} ' +
    'กติกา: กราฟ "ปริมาณตามราคา" เป็นแท่งซ้อน ดูคำอธิบายสีในภาพว่าสีไหนคือ ซื้อ ขาย Non-side (ปกติ น้ำเงิน=ซื้อ ชมพู=ขาย ขาว=Non-side) ' +
    'ประมาณปริมาณของแต่ละสีในแต่ละแท่งจากสเกลแกนตั้ง ป้ายราคาแกนนอนอาจแสดงเว้นแท่ง ให้เติมราคาของแท่งที่ไม่มีป้ายตามช่วงห่างเท่ากัน ' +
    'ใส่ทุกแท่งรวมแท่งที่เล็กมาก buyPct/sellPct เอาจากส่วน "%การซื้อขาย" ถ้ามองเห็น ถ้าภาพไม่มีกราฟนี้ให้ตอบ {"error":"เหตุผลสั้นๆ"}';
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODEL + ':generateContent?key=' + secret('GEMINI_KEY'), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: b64 } }] }], generationConfig: { response_mime_type: 'application/json', temperature: 0 } })
  });
  const out = JSON.parse(res.getContentText());
  if (out.error) throw new Error('Gemini: ' + out.error.message);
  return JSON.parse(out.candidates[0].content.parts[0].text);
}

function saveIntra(d, sym, buyPct, sellPct, levels) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(); const sh = ss.getSheetByName(INTRA_SHEET) || ss.insertSheet(INTRA_SHEET);
  let rows = sh.getDataRange().getValues();
  if (!rows.length || rows[0][0] !== 'date') rows = [['date', 'symbol', 'price', 'buy', 'sell', 'ns', 'buyPct', 'sellPct']];
  const keep = [rows[0]].concat(rows.slice(1).filter(r => !(iso(r[0]) === d && r[1] === sym)));
  levels.forEach(l => keep.push(["'" + d, sym, r2(+l.price), Math.round(+l.buy || 0), Math.round(+l.sell || 0), Math.round(+l.ns || 0), buyPct == null ? '' : +buyPct, sellPct == null ? '' : +sellPct]));
  sh.clearContents(); sh.getRange(1, 1, keep.length, 8).setValues(keep);
}
