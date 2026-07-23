import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync('./data.sqlite');

db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    due_at TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    done_at TEXT,
    photo_id INTEGER,
    attachment_id INTEGER
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    uploaded_at TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'photo',
    mimetype TEXT,
    original_name TEXT
  );
`);

function ensureColumn(table, column, ddl) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

ensureColumn('photos', 'kind', "kind TEXT NOT NULL DEFAULT 'photo'");
ensureColumn('photos', 'mimetype', 'mimetype TEXT');
ensureColumn('photos', 'original_name', 'original_name TEXT');
ensureColumn('reminders', 'done_at', 'done_at TEXT');
ensureColumn('reminders', 'photo_id', 'photo_id INTEGER');
ensureColumn('reminders', 'attachment_id', 'attachment_id INTEGER');

export function addReminder(text, dueAt, attachmentId = null) {
  db.prepare('INSERT INTO reminders (text, due_at, done, created_at, attachment_id) VALUES (?, ?, 0, ?, ?)')
    .run(text, dueAt, new Date().toISOString(), attachmentId);
}

// งานที่ต้องส่ง (ยังไม่เสร็จ) พร้อมไฟล์แนบ (ถ้ามี)
export function listPending() {
  return db.prepare(`
    SELECT r.*, a.filename AS attachment_filename, a.mimetype AS attachment_mimetype, a.original_name AS attachment_name
    FROM reminders r
    LEFT JOIN photos a ON a.id = r.attachment_id
    WHERE r.done = 0
    ORDER BY r.due_at ASC
  `).all();
}

// ผลงานที่เสร็จแล้ว พร้อมรูป/ไฟล์ผลงานที่แนบ (ถ้ามี)
export function listPortfolio() {
  return db.prepare(`
    SELECT r.*, p.filename AS photo_filename, p.mimetype AS photo_mimetype, p.original_name AS photo_name
    FROM reminders r
    LEFT JOIN photos p ON p.id = r.photo_id
    WHERE r.done = 1
    ORDER BY r.done_at DESC
  `).all();
}

export function markDone(id, photoId = null) {
  db.prepare('UPDATE reminders SET done = 1, done_at = ?, photo_id = ? WHERE id = ?')
    .run(new Date().toISOString(), photoId, id);
}

export function deleteReminder(id) {
  db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
}

export function addPhoto(filename, kind = 'photo', mimetype = null, originalName = null) {
  const info = db.prepare(
    'INSERT INTO photos (filename, uploaded_at, kind, mimetype, original_name) VALUES (?, ?, ?, ?, ?)'
  ).run(filename, new Date().toISOString(), kind, mimetype, originalName);
  return Number(info.lastInsertRowid);
}

export function listPhotos() {
  return db.prepare('SELECT * FROM photos ORDER BY id DESC').all();
}

export function getPhoto(id) {
  return db.prepare('SELECT * FROM photos WHERE id = ?').get(id);
}

export function deletePhoto(id) {
  db.prepare('DELETE FROM photos WHERE id = ?').run(id);
}
