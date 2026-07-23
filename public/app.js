const reminderForm = document.getElementById('reminder-form');
const formEl = document.getElementById('form-reminder');
const textInput = document.getElementById('reminder-text');
const dueInput = document.getElementById('reminder-due');
const listEl = document.getElementById('reminder-list');
const emptyEl = document.getElementById('reminder-empty');
const showDoneCheckbox = document.getElementById('show-done');
const photoGrid = document.getElementById('photo-grid');
const photoEmpty = document.getElementById('photo-empty');
const photoInput = document.getElementById('photo-input');
const scanInput = document.getElementById('scan-input');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightbox-img');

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
  await fetch('/api/reminders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: textInput.value, dueAt: new Date(dueInput.value).toISOString() }),
  });
  formEl.reset();
  reminderForm.classList.add('hidden');
  loadReminders();
});

showDoneCheckbox.addEventListener('change', loadReminders);

async function loadReminders() {
  const res = await fetch(`/api/reminders?all=${showDoneCheckbox.checked}`);
  const items = await res.json();
  listEl.innerHTML = '';
  emptyEl.classList.toggle('hidden', items.length > 0);
  const now = Date.now();
  for (const item of items) {
    const li = document.createElement('li');
    const overdue = !item.done && new Date(item.due_at).getTime() < now;
    li.className = `list-item${overdue ? ' overdue' : ''}${item.done ? ' done' : ''}`;
    li.innerHTML = `
      <div>
        <div class="item-text">${escapeHtml(item.text)}</div>
        <div class="item-time">⏰ ${formatTime(item.due_at)}</div>
      </div>
      <div class="item-actions">
        ${item.done ? '' : `<button class="icon-btn" data-done="${item.id}">✅</button>`}
        <button class="icon-btn" data-del="${item.id}">🗑</button>
      </div>
    `;
    listEl.appendChild(li);
  }
}

listEl.addEventListener('click', async (e) => {
  const doneId = e.target.dataset.done;
  const delId = e.target.dataset.del;
  if (doneId) {
    await fetch(`/api/reminders/${doneId}/done`, { method: 'POST' });
    loadReminders();
  } else if (delId) {
    await fetch(`/api/reminders/${delId}`, { method: 'DELETE' });
    loadReminders();
  }
});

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

async function loadPhotos() {
  const res = await fetch('/api/photos');
  const items = await res.json();
  photoGrid.innerHTML = '';
  photoEmpty.classList.toggle('hidden', items.length > 0);
  for (const p of items) {
    const div = document.createElement('div');
    div.className = 'photo-thumb';
    div.innerHTML = `
      <img src="/uploads/${p.filename}" data-full="/uploads/${p.filename}">
      ${p.kind === 'scan' ? '<span class="scan-badge">🧾 สแกน</span>' : ''}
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

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

loadReminders();
loadPhotos();
