import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync('./data.sqlite');

db.exec(`
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    due_at TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    uploaded_at TEXT NOT NULL
  );
`);

export function addReminder(text, dueAt) {
  db.prepare('INSERT INTO reminders (text, due_at, done, created_at) VALUES (?, ?, 0, ?)')
    .run(text, dueAt, new Date().toISOString());
}

export function listReminders({ includeDone = false } = {}) {
  const sql = includeDone
    ? 'SELECT * FROM reminders ORDER BY done ASC, due_at ASC'
    : 'SELECT * FROM reminders WHERE done = 0 ORDER BY due_at ASC';
  return db.prepare(sql).all();
}

export function markDone(id) {
  db.prepare('UPDATE reminders SET done = 1 WHERE id = ?').run(id);
}

export function deleteReminder(id) {
  db.prepare('DELETE FROM reminders WHERE id = ?').run(id);
}

export function addPhoto(filename) {
  db.prepare('INSERT INTO photos (filename, uploaded_at) VALUES (?, ?)')
    .run(filename, new Date().toISOString());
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
