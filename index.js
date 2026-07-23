import express from 'express';
import { middleware, messagingApi } from '@line/bot-sdk';

const lineConfig = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  channelSecret: process.env.LINE_CHANNEL_SECRET,
};

const client = new messagingApi.MessagingApiClient({
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
});

const SHEET_URL = process.env.SHEET_URL;
const SHEET_SECRET = process.env.SHEET_SECRET;
const MY_USER_ID = process.env.MY_USER_ID || '';

const app = express();

// ---------- เรียก Google Sheet ----------
async function sheet(action, data = {}) {
  const res = await fetch(SHEET_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: SHEET_SECRET, action, ...data }),
  });
  return res.json();
}

// ---------- แปลงข้อความเป็นวันเวลา ----------
function parseTime(text) {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  let target = new Date(now);

  // วันที่แบบ 23/07/2569, 23/7/2026, 23/7
  const dm = text.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (dm) {
    const day = parseInt(dm[1]);
    const mon = parseInt(dm[2]) - 1;
    let year = now.getFullYear();
    if (dm[3]) {
      year = parseInt(dm[3]);
      if (year < 100) year += 2500;
      if (year > 2400) year -= 543;
    }
    target = new Date(year, mon, day);
  } else if (text.includes('มะรืน')) {
    target.setDate(target.getDate() + 2);
  } else if (text.includes('พรุ่งนี้')) {
    target.setDate(target.getDate() + 1);
  }

  // เวลาแบบ 16:30 / 16.30 / 4 โมง
  const tm = text.match(/(\d{1,2})[:.](\d{2})/);
  if (tm) {
    target.setHours(parseInt(tm[1]), parseInt(tm[2]), 0, 0);
  } else {
    const hm = text.match(/(\d{1,2})\s*โมง/);
    if (hm) target.setHours(parseInt(hm[1]), 0, 0, 0);
    else target.setHours(9, 0, 0, 0);
  }

  return new Date(target.getTime() - 7 * 3600 * 1000).toISOString();
}

function showTime(iso) {
  return new Date(new Date(iso).getTime() + 7 * 3600 * 1000)
    .toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' });
}

const HELP = `📌 คำสั่งที่ใช้ได้

📷 รูป → ฝาก/ดูรูป
📝 เตือน [เรื่อง] [เวลา] → ตั้งเตือน
📋 การบ้าน → ดูรายการค้าง
✅ เสร็จ [เลข] → ทำเครื่องหมายเสร็จ
🏠 เมนู → ดูคำสั่งทั้งหมด (หน้านี้)

ตัวอย่าง: เตือน ส่งงาน พรุ่งนี้ 16:30`;

// ---------- ปุ่มลัดคำสั่ง (Quick Reply) ----------
const QUICK_REPLY = {
  items: [
    { type: 'action', action: { type: 'message', label: '📋 การบ้าน', text: 'การบ้าน' } },
    { type: 'action', action: { type: 'message', label: '📷 ดูรูป', text: 'รูป' } },
    { type: 'action', action: { type: 'message', label: '📝 ตั้งเตือน', text: 'เตือน ' } },
    { type: 'action', action: { type: 'message', label: '✅ ทำเสร็จ', text: 'เสร็จ ' } },
    { type: 'action', action: { type: 'message', label: '❓ ช่วยเหลือ', text: 'ช่วย' } },
  ],
};

// ---------- คำสั่งพ้อง (พิมพ์แบบไหนก็ได้ผลเหมือนกัน) ----------
const HOMEWORK_ALIASES = ['การบ้าน', 'รายการ', 'งาน', 'list', 'tasks', 'task'];
const PHOTO_ALIASES = ['รูป', 'ดูรูป', 'photo', 'pic', 'picture'];
const MENU_ALIASES = ['เมนู', 'menu', 'ช่วย', 'ช่วยเหลือ', 'help', '?'];
const MYID_ALIASES = ['myid', 'ไอดี', 'id'];

function normalize(t) {
  const low = t.toLowerCase();
  if (HOMEWORK_ALIASES.includes(t) || HOMEWORK_ALIASES.includes(low)) return 'การบ้าน';
  if (PHOTO_ALIASES.includes(t) || PHOTO_ALIASES.includes(low)) return 'รูป';
  if (MENU_ALIASES.includes(t) || MENU_ALIASES.includes(low)) return 'เมนู';
  if (MYID_ALIASES.includes(t) || MYID_ALIASES.includes(low)) return 'myid';
  return t;
}

// ---------- Webhook ----------
app.post('/webhook', middleware(lineConfig), async (req, res) => {
  res.status(200).end();
  for (const event of req.body.events || []) {
    try {
      await handle(event);
    } catch (e) {
      console.error('handle error:', e);
    }
  }
});

app.get('/', (_q, s) => s.send('bot running'));

// ---------- ตัวเตือนอัตโนมัติ ----------
app.get('/cron', async (_q, s) => {
  try {
    const r = await sheet('dueReminders');
    const items = r.items || [];
    for (const item of items) {
      if (MY_USER_ID) {
        await client.pushMessage({
          to: MY_USER_ID,
          messages: [{ type: 'text', text: `⏰ ถึงเวลาแล้ว!\n\n${item.text}` }],
        });
      }
      await sheet('markNotified', { row: item.row });
    }
    s.send('ok ' + items.length);
  } catch (e) {
    console.error('cron error:', e);
    s.send('error');
  }
});

// ---------- จัดการข้อความ ----------
async function handle(event) {
  if (event.type !== 'message') return;

  const reply = (text) =>
    client.replyMessage({
      replyToken: event.replyToken,
      messages: [{ type: 'text', text, quickReply: QUICK_REPLY }],
    });

  // รับรูป
  if (event.message.type === 'image') {
    await sheet('addPhoto', { messageId: event.message.id, caption: '' });
    return reply('📷 เก็บรูปแล้ว!\nพิมพ์ "รูป" เพื่อดูย้อนหลัง');
  }

  if (event.message.type !== 'text') return;
  const raw = event.message.text.trim();
  const t = normalize(raw);

  // เมนูปุ่มลัด
  if (t === 'เมนู') {
    return reply(HELP);
  }

  // ดูรูป
  if (t === 'รูป') {
    const r = await sheet('lastPhotos');
    const items = (r.items || []).filter((x) => x.messageId);
    if (!items.length) return reply('ยังไม่มีรูปที่ฝากไว้');
    const msgs = items.slice(-3).map((x) => ({
      type: 'image',
      originalContentUrl: `https://api-data.line.me/v2/bot/message/${x.messageId}/content`,
      previewImageUrl: `https://api-data.line.me/v2/bot/message/${x.messageId}/content`,
    }));
    msgs[msgs.length - 1].quickReply = QUICK_REPLY;
    return client.replyMessage({ replyToken: event.replyToken, messages: msgs });
  }

  // ตั้งเตือน
  if (/^(เตือน|remind)/i.test(raw)) {
    const body = raw.replace(/^(เตือน|remind)\s*/i, '');
    if (!body) return reply('พิมพ์แบบนี้:\nเตือน ส่งงาน 25/07/2569 16:30');
    const dueAt = parseTime(body);
    await sheet('addReminder', { text: body, dueAt });
    return reply(`✅ จดแล้ว\n\n${body}\n⏰ เตือน ${showTime(dueAt)}`);
  }

  // ดูรายการ
  if (t === 'การบ้าน') {
    const r = await sheet('listReminders');
    const items = r.items || [];
    if (!items.length) return reply('ไม่มีการบ้านค้างอยู่ 🎉');
    const list = items
      .map((x, i) => `${i + 1}. ${x.text}\n   ⏰ ${showTime(x.dueAt)}`)
      .join('\n\n');
    return reply(`📋 การบ้านที่ค้าง\n\n${list}\n\nพิมพ์ "เสร็จ [เลข]" เมื่อทำเสร็จ`);
  }

  // ทำเครื่องหมายเสร็จ
  if (/^(เสร็จ|done)/i.test(raw)) {
    const n = parseInt(raw.replace(/\D/g, ''));
    const r = await sheet('listReminders');
    const items = r.items || [];
    if (!n || !items[n - 1]) return reply('ไม่พบรายการนั้น\nพิมพ์ "การบ้าน" ดูเลขก่อน');
    await sheet('doneReminder', { row: items[n - 1].row });
    return reply(`✅ เสร็จแล้ว: ${items[n - 1].text}`);
  }

  // ดู user id
  if (t === 'myid') {
    return reply(event.source.userId);
  }

  return reply(HELP);
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('running on ' + PORT));
