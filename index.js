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

// เรียก Google Sheet
async function sheet(action, data = {}) {
  const res = await fetch(SHEET_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: SHEET_SECRET, action, ...data }),
  });
  return res.json();
}

// แปลงข้อความเวลาเป็นวนที่
function parseTime(text) {
  const now = new Date();
  const d = new Date(now.getTime() + 7 * 3600 * 1000); // เวลาไทย
  let target = new Date(d);

  if (text.includes('พรุ่งนี้')) target.setDate(target.getDate() + 1);
  if (text.includes('มะรน')) target.setDate(target.getDate() + 2);

  const m = text.match(/(\d{1,2})[:.](\d{2})/);
  if (m) {
    target.setHours(parseInt(m[1]), parseInt(m[2]), 0, 0);
  } else {
    const h = text.match(/(\d{1,2})\s*โมง/);
    if (h) target.setHours(parseInt(h[1]), 0, 0, 0);
    else target.setHours(9, 0, 0, 0);
  }
  return new Date(target.getTime() - 7 * 3600 * 1000).toISOString();
}

const HELP = `📌 วิธีใช้
• ส่งรูปมา = ฝากรูปไว้
• พิมพ์ "รูป" = ดูรูปที่ฝากไว้
• พิมพ์ "เตือน ส่งงานพรุ่งนี้ 9:00" = ตั้งเตือน
• พิมพ์ "การบ้าน" = ดูรายการทั้งหมด
• พิมพ์ "เสร็จ 1" = ทำเครื่องหมายเสร็จ
• พิมพ์ "ชวย" = ดูเมนูนี้`;

app.post('/webhook', middleware(lineConfig), async (req, res) => {
  res.status(200).end();
  for (const event of req.body.events || []) {
    try {
      await handle(event);
    } catch (e) {
      console.error(e);
    }
  }
});

app.get('/', (_q, s) => s.send('bot running'));

// ตรวจเตือนทุกนาที
app.get('/cron', async (_q, s) => {
  try {
    const r = await sheet('dueReminders');
    for (const item of r.items || []) {
      if (MY_USER_ID) {
        await client.pushMessage({
          to: MY_USER_ID,
          messages: [{ type: 'text', text: `⏰ เตือน: ${item.text}` }],
        });
      }
      await sheet('markNotified', { row: item.row });
    }
    s.send('ok ' + (r.items || []).length);
  } catch (e) {
    s.send('error');
  }
});

async function handle(event) {
  if (event.type !== 'message') return;
  const reply = (text) =>
    client.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text }] });

  // ---- รับรูป ----
  if (event.message.type === 'image') {
    await sheet('addPhoto', { messageId: event.message.id, caption: '' });
    return reply('📷 เก็บรูปแล้ว! พิมพ์ "รูป" เพื่อดูย้อนหลัง');
  }

  if (event.message.type !== 'text') return;
  const t = event.message.text.trim();

  // ---- ดูรูป ----
  if (t === 'รูป') {
    const r = await sheet('lastPhotos');
    const items = (r.items || []).filter((x) => x.messageId);
    if (!items.length) return reply('ยังไม่มีรูปที่ฝากไว้');
    const msgs = items.slice(-3).map((x) => ({
      type: 'image',
      originalContentUrl: `https://api-data.line.me/v2/bot/message/${x.messageId}/content`,
      previewImageUrl: `https://api-data.line.me/v2/bot/message/${x.messageId}/content`,
    }));
    return client.replyMessage({ replyToken: event.replyToken, messages: msgs });
  }

  // ---- ตั้งเตือน ----
  if (t.startsWith('เตือน')) {
    const body = t.replace(/^เตือน\s*/, '');
    if (!body) return reply('พิมพ์แบบนี้: เตือน ส่งงานพรุ่งนี้ 9:00');
    const dueAt = parseTime(body);
    await sheet('addReminder', { text: body, dueAt });
    const show = new Date(new Date(dueAt).getTime() + 7 * 3600 * 1000);
    return reply(`✅ จดแล้ว: ${body}\n⏰ เตือน ${show.toLocaleString('th-TH')}`);
  }

  // ---- ดูรายการ ----
  if (t === 'การบ้าน' || t === 'รายการ') {
    const r = await sheet('listReminders');
    const items = r.items || [];
    if (!items.length) return reply('ไม่มีการบ้านคางอยู่ 🎉');
    const list = items
      .map((x, i) => `${i + 1}. ${x.text}\n   ⏰ ${new Date(new Date(x.dueAt).getTime() + 7 * 3600 * 1000).toLocaleString('th-TH')}`)
      .join('\n');
    return reply(`📋 การบ้านที่ค้าง\n\n${list}\n\nพิมพ์ "เสร็จ [เลข]" เมื่อทำเสรจ`);
  }

  // ---- ทำเครื่องหมายเสร็จ ----
  if (t.startsWith('เสร็จ')) {
    const n = parseInt(t.replace(/\D/g, ''));
    const r = await sheet('listReminders');
    const items = r.items || [];
    if (!n || !items[n - 1]) return reply('ไม่พบรายการนั้น พิมพ์ "การบ้าน" ดูเลขก่อน');
    await sheet('doneReminder', { row: items[n - 1].row });
    return reply(`✅ เสร็จแล้ว: ${items[n - 1].text}`);
  }

  // ---- ดู ID ตัวเอง ----
  if (t === 'myid') {
    return reply(event.source.userId);
  }

  return reply(HELP);
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('running on ' + PORT));
