// ---------- ระบบแปลภาษาเอกสาร (OCR ในเบราว์เซอร์ + แปลผ่าน server) ----------
const DocTranslator = (() => {
  const LANGS = [
    { code: 'en', tess: 'eng', label: 'อังกฤษ' },
    { code: 'th', tess: 'tha', label: 'ไทย' },
    { code: 'zh', tess: 'chi_sim', label: 'จีน' },
    { code: 'ja', tess: 'jpn', label: 'ญี่ปุ่น' },
    { code: 'ko', tess: 'kor', label: 'เกาหลี' },
    { code: 'fr', tess: 'fra', label: 'ฝรั่งเศส' },
  ];

  let tesseractLoading = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (tesseractLoading) return tesseractLoading;
    tesseractLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('โหลดระบบอ่านตัวอักษรไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'));
      document.head.appendChild(script);
    });
    return tesseractLoading;
  }

  function tessCode(code) {
    return LANGS.find((l) => l.code === code)?.tess || 'eng';
  }

  function langOptionsHtml(selected) {
    return LANGS.map((l) => `<option value="${l.code}" ${l.code === selected ? 'selected' : ''}>${l.label}</option>`).join('');
  }

  function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function makeOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'scanner-overlay';
    overlay.innerHTML = `<div class="scanner-box"><h3>🌐 แปลภาษาเอกสาร</h3><div class="translate-body"></div></div>`;
    document.body.appendChild(overlay);
    return { overlay, body: overlay.querySelector('.translate-body') };
  }

  function pickLanguages() {
    return new Promise((resolve) => {
      const { overlay, body } = makeOverlay();
      body.innerHTML = `
        <p class="translate-hint">เลือกภาษาต้นฉบับและภาษาที่ต้องการแปลเป็น</p>
        <label class="lang-row">ภาษาต้นฉบับ (ในรูป)
          <select id="dt-source">${langOptionsHtml('en')}</select>
        </label>
        <label class="lang-row">แปลเป็นภาษา
          <select id="dt-target">${langOptionsHtml('th')}</select>
        </label>
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-act="cancel">ยกเลิก</button>
          <button type="button" class="primary-btn" data-act="next">ถัดไป ➜</button>
        </div>
      `;
      overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => {
        overlay.remove();
        resolve(null);
      });
      overlay.querySelector('[data-act="next"]').addEventListener('click', () => {
        const source = overlay.querySelector('#dt-source').value;
        const target = overlay.querySelector('#dt-target').value;
        overlay.remove();
        resolve({ source, target });
      });
    });
  }

  async function runOcr(blob, sourceCode) {
    const { overlay, body } = makeOverlay();
    body.innerHTML = `<p class="translate-status">🔍 กำลังโหลดระบบอ่านตัวอักษร...</p>`;
    const statusEl = body.querySelector('.translate-status');
    try {
      await loadTesseract();
      statusEl.textContent = '🔍 กำลังอ่านตัวอักษรจากรูป... 0%';
      const imgUrl = URL.createObjectURL(blob);
      const { data } = await window.Tesseract.recognize(imgUrl, tessCode(sourceCode), {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            statusEl.textContent = `🔍 กำลังอ่านตัวอักษรจากรูป... ${Math.round(m.progress * 100)}%`;
          }
        },
      });
      overlay.remove();
      return data.text || '';
    } catch (err) {
      body.innerHTML = `
        <p class="translate-status">❌ ${escapeHtml(err.message || 'อ่านตัวอักษรไม่สำเร็จ')}</p>
        <div class="scanner-actions"><button type="button" class="ghost-btn" data-act="close">ปิด</button></div>
      `;
      overlay.querySelector('[data-act="close"]').addEventListener('click', () => overlay.remove());
      return null;
    }
  }

  function reviewAndTranslate(extractedText, source, target) {
    const { overlay, body } = makeOverlay();

    function renderEditor() {
      body.innerHTML = `
        <p class="translate-hint">ตรวจสอบ/แก้คำที่อ่านผิดก่อนแปล เพื่อให้คำแปลแม่นยำขึ้น</p>
        <textarea id="dt-source-text" class="translate-textarea" rows="7">${escapeHtml(extractedText)}</textarea>
        <label class="lang-row">แปลเป็นภาษา
          <select id="dt-target2">${langOptionsHtml(target)}</select>
        </label>
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-act="cancel">ปิด</button>
          <button type="button" class="primary-btn" data-act="translate">🌐 แปล</button>
        </div>
      `;
      overlay.querySelector('[data-act="cancel"]').addEventListener('click', () => overlay.remove());
      overlay.querySelector('[data-act="translate"]').addEventListener('click', async () => {
        const text = overlay.querySelector('#dt-source-text').value.trim();
        const newTarget = overlay.querySelector('#dt-target2').value;
        if (!text) return;
        await renderTranslating(text, source, newTarget);
      });
    }

    async function renderTranslating(text, source, target) {
      body.innerHTML = `<p class="translate-status">🌐 กำลังแปล...</p>`;
      try {
        const res = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, source, target }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'แปลไม่สำเร็จ');
        renderResult(text, json.translatedText, json.clipped);
      } catch (err) {
        body.innerHTML = `
          <p class="translate-status">❌ ${escapeHtml(err.message)}</p>
          <div class="scanner-actions">
            <button type="button" class="ghost-btn" data-act="back">⬅ กลับไปแก้ข้อความ</button>
          </div>
        `;
        overlay.querySelector('[data-act="back"]').addEventListener('click', renderEditor);
      }
    }

    function renderResult(original, translated, clipped) {
      body.innerHTML = `
        ${clipped ? '<p class="translate-hint">⚠️ เอกสารยาวเกินไป ระบบแปลให้เฉพาะช่วงแรก</p>' : ''}
        <div class="translate-result">
          <div class="translate-card">
            <div class="translate-card-head">ต้นฉบับ <button class="copy-btn" data-copy="0">คัดลอก</button></div>
            <div class="translate-card-text" data-text="0">${escapeHtml(original)}</div>
          </div>
          <div class="translate-card highlight">
            <div class="translate-card-head">คำแปล <button class="copy-btn" data-copy="1">คัดลอก</button></div>
            <div class="translate-card-text" data-text="1">${escapeHtml(translated)}</div>
          </div>
        </div>
        <div class="scanner-actions">
          <button type="button" class="ghost-btn" data-act="back">⬅ แปลใหม่</button>
          <button type="button" class="primary-btn" data-act="done">เสร็จสิ้น</button>
        </div>
      `;
      overlay.querySelectorAll('.copy-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const textEl = overlay.querySelector(`[data-text="${btn.dataset.copy}"]`);
          try {
            await navigator.clipboard.writeText(textEl.textContent);
            btn.textContent = 'คัดลอกแล้ว ✓';
          } catch {
            btn.textContent = 'คัดลอกไม่ได้ ลองเลือกข้อความเอง';
          }
          setTimeout(() => { btn.textContent = 'คัดลอก'; }, 1500);
        });
      });
      overlay.querySelector('[data-act="back"]').addEventListener('click', renderEditor);
      overlay.querySelector('[data-act="done"]').addEventListener('click', () => overlay.remove());
    }

    renderEditor();
  }

  async function open(file) {
    const langs = await pickLanguages();
    if (!langs) return;

    const blob = await DocScanner.open(file);
    if (!blob) return;

    const text = await runOcr(blob, langs.source);
    if (text === null) return;
    if (!text.trim()) {
      alert('อ่านตัวอักษรจากรูปนี้ไม่ได้ ลองถ่ายรูปให้ชัดขึ้นหรือลากมุมให้ตรงกับกระดาษมากขึ้น');
      return;
    }

    reviewAndTranslate(text, langs.source, langs.target);
  }

  return { open };
})();
