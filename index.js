import 'dotenv/config';
import express from 'express';
import { middleware, messagingApi } from '@line/bot-sdk';
import Anthropic from '@anthropic-ai/sdk';

const lineConfig = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
  channelSecret: process.env.LINE_CHANNEL_SECRET,
};

const lineClient = new messagingApi.MessagingApiClient({
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN,
});

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const app = express();

app.post('/webhook', middleware(lineConfig), async (req, res) => {
  res.status(200).end();
  const events = req.body.events || [];
  for (const event of events) {
    try {
      await handleEvent(event);
    } catch (err) {
      console.error('handleEvent error:', err);
    }
  }
});

app.get('/', (_req, res) => res.send('HUSO LINE bot is running'));

async function handleEvent(event) {
  if (event.type !== 'message' || event.message.type !== 'text') return;
  const userText = event.message.text.trim();
  const replyToken = event.replyToken;
  const answer = await askClaude(userText);
  await lineClient.replyMessage({
    replyToken,
    messages: [{ type: 'text', text: answer }],
  });
}

async function askClaude(userText) {
  const systemPrompt = `คุณคือผู้ช่วยส่วนตัวในไลน์ของเจ้าหนาที่คณะมนุษยศาสตร์ฯ
พูดจาเป็นกันเองเหมือนเพื่อนร่วมงาน กระชับ ชัดเจน เป็นภาษาไทย
ถ้าผู้ใช้ส่งข้อความยาว/รายงาน/บันทึกประชุมมา ให้สรุปเป็นหัวข้อสนๆ
ถ้าเป็นคำถามทั่วไป ให้ตอบตรงประเด็น`;

  const msg = await anthropic.messages.create({
    model: 'claude-sonnet-4-5',
    max_tokens: 1024,
    system: systemPrompt,
    messages: [{ role: 'user', content: userText }],
  });

  return msg.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim() || 'ขอโทษครบ ผมยังตอบไม่ได้ ลองพิมพ์ใหม่อีกที';
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bot listening on port ${PORT}`));
