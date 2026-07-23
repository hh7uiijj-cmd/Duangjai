import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { messagingApi } from '@line/bot-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
if (!channelAccessToken) {
  console.error('Missing LINE_CHANNEL_ACCESS_TOKEN in env');
  process.exit(1);
}

const client = new messagingApi.MessagingApiClient({ channelAccessToken });
const blobClient = new messagingApi.MessagingApiBlobClient({ channelAccessToken });

const richMenu = {
  size: { width: 2500, height: 843 },
  selected: true,
  name: 'เมนูคำสั่งดวงใจ',
  chatBarText: 'เมนูคำสั่ง',
  areas: [
    { bounds: { x: 0, y: 0, width: 834, height: 422 }, action: { type: 'message', label: 'การบ้าน', text: 'การบ้าน' } },
    { bounds: { x: 834, y: 0, width: 833, height: 422 }, action: { type: 'message', label: 'ดูรูป', text: 'รูป' } },
    { bounds: { x: 1667, y: 0, width: 833, height: 422 }, action: { type: 'message', label: 'ตั้งเตือน', text: 'เตือน ' } },
    { bounds: { x: 0, y: 422, width: 834, height: 421 }, action: { type: 'message', label: 'ทำเสร็จ', text: 'เสร็จ ' } },
    { bounds: { x: 834, y: 422, width: 833, height: 421 }, action: { type: 'message', label: 'เมนู', text: 'เมนู' } },
    { bounds: { x: 1667, y: 422, width: 833, height: 421 }, action: { type: 'message', label: 'ช่วยเหลือ', text: 'ช่วย' } },
  ],
};

async function main() {
  // ลบเมนูเก่าทั้งหมดก่อน กัน rich menu ค้างเกิน quota
  const { richmenus } = await client.getRichMenuList();
  for (const m of richmenus) {
    await client.deleteRichMenu(m.richMenuId);
    console.log('deleted old rich menu:', m.richMenuId);
  }

  const { richMenuId } = await client.createRichMenu(richMenu);
  console.log('created rich menu:', richMenuId);

  const imageBuffer = fs.readFileSync(path.join(__dirname, '../assets/richmenu.png'));
  await blobClient.setRichMenuImage(richMenuId, new Blob([imageBuffer], { type: 'image/png' }));
  console.log('uploaded image');

  await client.setDefaultRichMenu(richMenuId);
  console.log('set as default rich menu for all users — done!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
