const reminderForm = document.getElementById('reminder-form');
const formEl = document.getElementById('form-reminder');
const textInput = document.getElementById('reminder-text');
const dueInput = document.getElementById('reminder-due');
const subjectInput = document.getElementById('reminder-subject');
const attachmentInput = document.getElementById('reminder-attachment');
const pendingListEl = document.getElementById('pending-list');
const pendingEmptyEl = document.getElementById('pending-empty');
const pendingSubjectFilter = document.getElementById('pending-subject-filter');
const portfolioGrid = document.getElementById('portfolio-grid');
const portfolioEmpty = document.getElementById('portfolio-empty');
const portfolioSubjectFilter = document.getElementById('portfolio-subject-filter');
const photoGrid = document.getElementById('photo-grid');
const photoEmpty = document.getElementById('photo-empty');
const photoSubjectFilter = document.getElementById('photo-subject-filter');
const photoInput = document.getElementById('photo-input');
const scanInput = document.getElementById('scan-input');
const translateInput = document.getElementById('translate-input');
const submitWorkInput = document.getElementById('submit-work-input');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');
const subjectDatalist = document.getElementById('subject-datalist');

let allPending = [];
let allPortfolio = [];
let allPhotos = [];

// ---------- แท็บ ----------
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

// ---------- วิชา (autocomplete + ตัวกรอง) ----------
async function refreshSubjectOptions() {
  const subjects = await fetch('/api/subjects').then((r) => r.json());
  subjectDatalist.innerHTML = subjects.map((s) => `<option value="${escapeHtml(s)}">`).join('');
  for (const sel of [pendingSubjectFilter, portfolioSubjectFilter, photoSubjectFilter]) {
    const current = sel.value;
    sel.innerHTML = '<option value="">ทุกวิชา</option>' +
      subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
    sel.value = current;
  }
}

function askSubject() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'scanner-overlay';
    overlay.innerHTML = `
      <div class="scanner-box">
        <h3>📚 วิชาไหน?</h3>
        <p class="translate-hint">ไม่บังคับ ข้ามได้</p>
        <input type="text" id="ask-subject-input" list="subject-datalist" class="translate-textarea subject-ask-input" placeholder="เช่น คณิตศาสตร์">
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-act="skip">ข้าม</button>
          <button type="button" class="primary-btn" data-act="ok">ตกลง</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const input = overlay.querySelector('#ask-subject-input');
    input.focus();
    overlay.querySelector('[data-act="skip"]').addEventListener('click', () => {
      overlay.remove();
      resolve('');
    });
    overlay.querySelector('[data-act="ok"]').addEventListener('click', () => {
      const v = input.value.trim();
      overlay.remove();
      resolve(v);
    });
  });
}

pendingSubjectFilter.addEventListener('change', renderPending);
portfolioSubjectFilter.addEventListener('change', renderPortfolio);
photoSubjectFilter.addEventListener('change', renderPhotos);

// ---------- ฟอร์มเพิ่มงาน ----------
document.getElementById('btn-add-reminder').addEventListener('click', () => {
  reminderForm.classList.toggle('hidden');
  if (!reminderForm.classList.contains('hidden')) textInput.focus();
});

document.getElementById('cancel-reminder').addEventListener('click', () => {
  reminderForm.classList.add('hidden');
  formEl.reset();
});

formEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = new FormData();
  body.append('text', textInput.value);
  body.append('dueAt', new Date(dueInput.value).toISOString());
  if (subjectInput.value.trim()) body.append('subject', subjectInput.value.trim());
  if (attachmentInput.files[0]) body.append('attachment', attachmentInput.files[0]);
  const res = await fetch('/api/reminders', { method: 'POST', body });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    alert(json.error || 'บันทึกไม่สำเร็จ');
    return;
  }
  formEl.reset();
  reminderForm.classList.add('hidden');
  loadPending();
  refreshSubjectOptions();
});

// ---------- งานที่ต้องส่ง ----------
async function loadPending() {
  const res = await fetch('/api/reminders/pending');
  allPending = await res.json();
  renderPending();
}

function renderPending() {
  const filter = pendingSubjectFilter.value;
  const items = filter ? allPending.filter((i) => i.subject === filter) : allPending;
  pendingListEl.innerHTML = '';
  pendingEmptyEl.classList.toggle('hidden', items.length > 0);
  const now = Date.now();
  for (const item of items) {
    const li = document.createElement('li');
    const overdue = new Date(item.due_at).getTime() < now;
    li.className = `list-item${overdue ? ' overdue' : ''}`;
    li.innerHTML = `
      <div>
        <div class="item-text">${escapeHtml(item.text)}</div>
        <div class="item-time">⏰ ${formatTime(item.due_at)}</div>
        ${item.subject ? `<span class="subject-badge">📚 ${escapeHtml(item.subject)}</span>` : ''}
        ${item.attachment_filename ? `<a class="attachment-chip" href="/uploads/${item.attachment_filename}" target="_blank" rel="noopener">${fileIcon(item.attachment_mimetype)} ${escapeHtml(item.attachment_name || 'ไฟล์แนบ')}</a>` : ''}
      </div>
      <div class="item-actions">
        <button class="icon-btn" data-submit="${item.id}" title="ส่งงานพร้อมไฟล์">📎</button>
        <button class="icon-btn" data-done="${item.id}" title="ทำเครื่องหมายเสร็จ">✅</button>
        <button class="icon-btn" data-del="${item.id}" title="ลบ">🗑</button>
      </div>
    `;
    pendingListEl.appendChild(li);
  }
}

let pendingSubmitId = null;

pendingListEl.addEventListener('click', async (e) => {
  const doneId = e.target.dataset.done;
  const delId = e.target.dataset.del;
  const submitId = e.target.dataset.submit;
  if (doneId) {
    await fetch(`/api/reminders/${doneId}/done`, { method: 'POST' });
    loadPending();
    loadPortfolio();
  } else if (delId) {
    await fetch(`/api/reminders/${delId}`, { method: 'DELETE' });
    loadPending();
  } else if (submitId) {
    pendingSubmitId = submitId;
    submitWorkInput.value = '';
    submitWorkInput.click();
  }
});

submitWorkInput.addEventListener('change', async () => {
  const file = submitWorkInput.files[0];
  if (!file || !pendingSubmitId) return;
  const body = new FormData();
  body.append('photo', file);
  await fetch(`/api/reminders/${pendingSubmitId}/done`, { method: 'POST', body });
  pendingSubmitId = null;
  loadPending();
  loadPortfolio();
});

// ---------- ผลงานที่เสร็จแล้ว ----------
async function loadPortfolio() {
  const res = await fetch('/api/reminders/portfolio');
  allPortfolio = await res.json();
  renderPortfolio();
}

function renderPortfolio() {
  const filter = portfolioSubjectFilter.value;
  const items = filter ? allPortfolio.filter((i) => i.subject === filter) : allPortfolio;
  portfolioGrid.innerHTML = '';
  portfolioEmpty.classList.toggle('hidden', items.length > 0);
  for (const item of items) {
    const div = document.createElement('div');
    div.className = 'photo-thumb portfolio-card';
    const isImage = item.photo_mimetype && item.photo_mimetype.startsWith('image/');
    div.innerHTML = item.photo_filename
      ? (isImage
          ? `<img src="/uploads/${item.photo_filename}" data-full="/uploads/${item.photo_filename}">`
          : `<a class="file-card" href="/uploads/${item.photo_filename}" target="_blank" rel="noopener"><div class="file-icon">${fileIcon(item.photo_mimetype)}</div><div class="file-name">${escapeHtml(item.photo_name || 'ไฟล์แนบ')}</div></a>`)
      : `<div class="no-photo-tile">✅</div>`;
    div.innerHTML += `
      ${item.subject ? `<span class="subject-badge on-thumb">📚 ${escapeHtml(item.subject)}</span>` : ''}
      <div class="portfolio-caption">${escapeHtml(item.text)}</div>
      <button class="del-photo" data-del-reminder="${item.id}">✕</button>
    `;
    portfolioGrid.appendChild(div);
  }
}

portfolioGrid.addEventListener('click', async (e) => {
  if (e.target.dataset.delReminder) {
    await fetch(`/api/reminders/${e.target.dataset.delReminder}`, { method: 'DELETE' });
    loadPortfolio();
  } else if (e.target.dataset.full) {
    lightboxImg.src = e.target.dataset.full;
    lightbox.classList.remove('hidden');
  }
});

// ---------- ไฟล์ทั้งหมด ----------
photoInput.addEventListener('change', async () => {
  const file = photoInput.files[0];
  if (!file) return;
  const subject = await askSubject();
  const body = new FormData();
  body.append('photo', file);
  if (subject) body.append('subject', subject);
  await fetch('/api/photos', { method: 'POST', body });
  photoInput.value = '';
  loadPhotos();
  refreshSubjectOptions();
});

scanInput.addEventListener('change', async () => {
  const file = scanInput.files[0];
  scanInput.value = '';
  if (!file) return;
  const blob = await DocScanner.open(file);
  if (!blob) return;
  const subject = await askSubject();
  const body = new FormData();
  body.append('photo', blob, 'scan.jpg');
  body.append('kind', 'scan');
  if (subject) body.append('subject', subject);
  await fetch('/api/photos', { method: 'POST', body });
  loadPhotos();
  refreshSubjectOptions();
});

translateInput.addEventListener('change', async () => {
  const file = translateInput.files[0];
  translateInput.value = '';
  if (!file) return;
  await DocTranslator.open(file);
});

async function loadPhotos() {
  const res = await fetch('/api/photos');
  allPhotos = await res.json();
  renderPhotos();
}

function renderPhotos() {
  const filter = photoSubjectFilter.value;
  const items = filter ? allPhotos.filter((p) => p.subject === filter) : allPhotos;
  photoGrid.innerHTML = '';
  photoEmpty.classList.toggle('hidden', items.length > 0);
  for (const p of items) {
    const div = document.createElement('div');
    const isImage = p.mimetype && p.mimetype.startsWith('image/');
    div.className = 'photo-thumb';
    div.innerHTML = isImage
      ? `<img src="/uploads/${p.filename}" data-full="/uploads/${p.filename}">`
      : `<a class="file-card" href="/uploads/${p.filename}" target="_blank" rel="noopener"><div class="file-icon">${fileIcon(p.mimetype)}</div><div class="file-name">${escapeHtml(p.original_name || p.filename)}</div></a>`;
    div.innerHTML += `
      ${p.subject ? `<span class="subject-badge on-thumb">📚 ${escapeHtml(p.subject)}</span>` : ''}
      ${p.kind === 'scan' ? '<span class="scan-badge">🧾 สแกน</span>' : ''}
      ${p.kind === 'work' ? '<span class="scan-badge work-badge">🏆 ผลงาน</span>' : ''}
      ${p.kind === 'attachment' ? '<span class="scan-badge attach-badge">📎 แนบ</span>' : ''}
      ${isImage ? `<button class="translate-photo-btn" data-translate-photo="${p.filename}" title="แปลภาษาไฟล์นี้">🌐</button>` : ''}
      <button class="del-photo" data-del-photo="${p.id}">✕</button>
    `;
    photoGrid.appendChild(div);
  }
}

photoGrid.addEventListener('click', async (e) => {
  if (e.target.dataset.delPhoto) {
    await fetch(`/api/photos/${e.target.dataset.delPhoto}`, { method: 'DELETE' });
    loadPhotos();
  } else if (e.target.dataset.translatePhoto) {
    const blob = await fetch(`/uploads/${e.target.dataset.translatePhoto}`).then((r) => r.blob());
    await DocTranslator.open(blob);
  } else if (e.target.dataset.full) {
    lightboxImg.src = e.target.dataset.full;
    lightbox.classList.remove('hidden');
  }
});

lightbox.addEventListener('click', () => lightbox.classList.add('hidden'));

function formatTime(iso) {
  return new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
}

function fileIcon(mimetype) {
  if (!mimetype) return '📄';
  if (mimetype.startsWith('image/')) return '🖼';
  if (mimetype === 'application/pdf') return '📕';
  if (mimetype.includes('word')) return '📝';
  if (mimetype.includes('presentation') || mimetype.includes('powerpoint')) return '📊';
  if (mimetype.includes('sheet') || mimetype.includes('excel')) return '📈';
  if (mimetype === 'text/plain') return '📃';
  return '📄';
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

loadPending();
loadPortfolio();
loadPhotos();
refreshSubjectOptions();
