import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  addReminder,
  listPending,
  listPortfolio,
  markDone,
  deleteReminder,
  addPhoto,
  listPhotos,
  getPhoto,
  deletePhoto,
} from './db.js';
import { translateDocument } from './translate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    cb(null, file.mimetype.startsWith('image/'));
  },
});

// ---------- งานที่ต้องส่ง / ผลงานที่เสร็จแล้ว ----------
app.get('/api/reminders/pending', (_req, res) => {
  res.json(listPending());
});

app.get('/api/reminders/portfolio', (_req, res) => {
  res.json(listPortfolio());
});

app.post('/api/reminders', (req, res) => {
  const { text, dueAt } = req.body || {};
  if (!text || !dueAt) return res.status(400).json({ error: 'text และ dueAt จำเป็นต้องมี' });
  addReminder(text, dueAt);
  res.status(201).json({ ok: true });
});

// ทำเครื่องหมายเสร็จ — แนบรูปผลงานได้ (ไม่บังคับ)
app.post('/api/reminders/:id/done', upload.single('photo'), (req, res) => {
  let photoId = null;
  if (req.file) {
    photoId = addPhoto(req.file.filename, 'work');
  }
  markDone(req.params.id, photoId);
  res.json({ ok: true });
});

app.delete('/api/reminders/:id', (req, res) => {
  deleteReminder(req.params.id);
  res.json({ ok: true });
});

// ---------- รูป ----------
app.get('/api/photos', (_req, res) => {
  res.json(listPhotos());
});

app.post('/api/photos', upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ไม่พบไฟล์รูป' });
  const kind = req.body?.kind === 'scan' ? 'scan' : 'photo';
  addPhoto(req.file.filename, kind);
  res.status(201).json({ ok: true });
});

app.delete('/api/photos/:id', (req, res) => {
  const photo = getPhoto(req.params.id);
  if (photo) {
    fs.rm(path.join(UPLOAD_DIR, photo.filename), () => {});
    deletePhoto(req.params.id);
  }
  res.json({ ok: true });
});

// ---------- แปลภาษาเอกสาร ----------
app.post('/api/translate', async (req, res) => {
  const { text, source = 'en', target = 'th' } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: 'text จำเป็นต้องมี' });
  try {
    const result = await translateDocument(text, source, target);
    res.json(result);
  } catch (e) {
    console.error('translate error:', e);
    res.status(502).json({ error: 'แปลไม่สำเร็จ ลองใหม่อีกครั้ง (บริการแปลฟรีอาจไม่พร้อมใช้งานชั่วคราว)' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('running on ' + PORT));
