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
  listSubjects,
} from './db.js';
import { translateDocument } from './translate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

// รองรับรูปภาพ + ไฟล์เอกสารทั่วไป (จำกัดชนิดไฟล์ไว้กันไม่ให้อัปโหลดไฟล์ที่รันสคริปต์ได้ เช่น .html/.svg)
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname) || '';
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype.startsWith('image/') || ALLOWED_DOC_MIMES.has(file.mimetype);
    if (!ok) return cb(new Error('UNSUPPORTED_FILE_TYPE'));
    cb(null, true);
  },
});

// ---------- งานที่ต้องส่ง / ผลงานที่เสร็จแล้ว ----------
app.get('/api/reminders/pending', (_req, res) => {
  res.json(listPending());
});

app.get('/api/reminders/portfolio', (_req, res) => {
  res.json(listPortfolio());
});

// เพิ่มงานใหม่ — แนบไฟล์ประกอบได้ (ไม่บังคับ) เช่น ใบงาน/เอกสารที่ได้รับมา และระบุวิชาได้
app.post('/api/reminders', upload.single('attachment'), (req, res) => {
  const { text, dueAt, subject } = req.body || {};
  if (!text || !dueAt) return res.status(400).json({ error: 'text และ dueAt จำเป็นต้องมี' });
  let attachmentId = null;
  if (req.file) {
    attachmentId = addPhoto(req.file.filename, 'attachment', req.file.mimetype, req.file.originalname, subject);
  }
  addReminder(text, dueAt, attachmentId, subject);
  res.status(201).json({ ok: true });
});

// ทำเครื่องหมายเสร็จ — แนบไฟล์ผลงานได้ (ไม่บังคับ)
app.post('/api/reminders/:id/done', upload.single('photo'), (req, res) => {
  let photoId = null;
  if (req.file) {
    photoId = addPhoto(req.file.filename, 'work', req.file.mimetype, req.file.originalname);
  }
  markDone(req.params.id, photoId);
  res.json({ ok: true });
});

app.delete('/api/reminders/:id', (req, res) => {
  deleteReminder(req.params.id);
  res.json({ ok: true });
});

// ---------- ไฟล์ทั้งหมด (รูปภาพ/สแกน/ผลงาน/เอกสารทั่วไป) ----------
app.get('/api/photos', (_req, res) => {
  res.json(listPhotos());
});

app.post('/api/photos', upload.single('photo'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'ไม่พบไฟล์' });
  const kind = req.body?.kind === 'scan' ? 'scan' : 'photo';
  addPhoto(req.file.filename, kind, req.file.mimetype, req.file.originalname, req.body?.subject);
  res.status(201).json({ ok: true });
});

app.get('/api/subjects', (_req, res) => {
  res.json(listSubjects());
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

// ต้องอยู่หลังสุด — ดัก error จาก multer (ชนิดไฟล์ไม่รองรับ/ไฟล์ใหญ่เกิน) ให้ตอบเป็น JSON ที่อ่านง่าย
app.use((err, _req, res, next) => {
  if (err?.message === 'UNSUPPORTED_FILE_TYPE') {
    return res.status(400).json({ error: 'ไม่รองรับชนิดไฟล์นี้ (รองรับรูปภาพ, PDF, Word, PowerPoint, Excel, ข้อความ)' });
  }
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: 'ไฟล์มีปัญหา: ' + err.message });
  }
  next(err);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('running on ' + PORT));
