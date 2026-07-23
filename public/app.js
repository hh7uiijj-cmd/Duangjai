const reminderForm = document.getElementById('reminder-form');
const formEl = document.getElementById('form-reminder');
const textInput = document.getElementById('reminder-text');
const dueInput = document.getElementById('reminder-due');
const attachmentInput = document.getElementById('reminder-attachment');
const pendingListEl = document.getElementById('pending-list');
const pendingEmptyEl = document.getElementById('pending-empty');
const portfolioGrid = document.getElementById('portfolio-grid');
const portfolioEmpty = document.getElementById('portfolio-empty');
const photoGrid = document.getElementById('photo-grid');
const photoEmpty = document.getElementById('photo-empty');
const photoInput = document.getElementById('photo-input');
const scanInput = document.getElementById('scan-input');
const translateInput = document.getElementById('translate-input');
const submitWorkInput = document.getElementById('submit-work-input');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');

// ---------- แท็บ ----------
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove('hidden');
  });
});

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
});

// ---------- งานที่ต้องส่ง ----------
async function loadPending() {
  const res = await fetch('/api/reminders/pending');
  const items = await res.json();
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
  const items = await res.json();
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

// ---------- รูปทั้งหมด ----------
photoInput.addEventListener('change', async () => {
  const file = photoInput.files[0];
  if (!file) return;
  const body = new FormData();
  body.append('photo', file);
  await fetch('/api/photos', { method: 'POST', body });
  photoInput.value = '';
  loadPhotos();
});

scanInput.addEventListener('change', async () => {
  const file = scanInput.files[0];
  scanInput.value = '';
  if (!file) return;
  const blob = await DocScanner.open(file);
  if (!blob) return;
  const body = new FormData();
  body.append('photo', blob, 'scan.jpg');
  body.append('kind', 'scan');
  await fetch('/api/photos', { method: 'POST', body });
  loadPhotos();
});

translateInput.addEventListener('change', async () => {
  const file = translateInput.files[0];
  translateInput.value = '';
  if (!file) return;
  await DocTranslator.open(file);
});

async function loadPhotos() {
  const res = await fetch('/api/photos');
  const items = await res.json();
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
      ${p.kind === 'scan' ? '<span class="scan-badge">🧾 สแกน</span>' : ''}
      ${p.kind === 'work' ? '<span class="scan-badge work-badge">🏆 ผลงาน</span>' : ''}
      ${p.kind === 'attachment' ? '<span class="scan-badge attach-badge">📎 แนบ</span>' : ''}
      <button class="del-photo" data-del-photo="${p.id}">✕</button>
    `;
    photoGrid.appendChild(div);
  }
}

photoGrid.addEventListener('click', async (e) => {
  if (e.target.dataset.delPhoto) {
    await fetch(`/api/photos/${e.target.dataset.delPhoto}`, { method: 'DELETE' });
    loadPhotos();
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
